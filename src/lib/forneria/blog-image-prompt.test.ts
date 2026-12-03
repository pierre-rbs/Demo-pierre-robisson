import { describe, expect, it } from "vitest";
import {
  DESCRIPTION_MAX,
  SCENE_MAX,
  buildBlogCoverPrompt,
  buildBlogInlinePrompt,
  buildCoverBriefUser,
  buildInlineBriefUser,
  buildSourceAnalysisUser,
  extractLabels,
  normalizeDescription,
  normalizeScene,
} from "./blog-image-prompt";

describe("buildBlogCoverPrompt", () => {
  const prompt = buildBlogCoverPrompt("Un carnet de commandes ouvert, une calculatrice et une ardoise de prix.");

  it("insère la scène dans sa section, une fois", () => {
    expect(prompt).toContain("SCÈNE :\n- Un carnet de commandes ouvert");
    expect(prompt.match(/carnet de commandes/g)).toHaveLength(1);
  });

  it("porte la grammaire figée — technique, palette, cadrage", () => {
    expect(prompt).toContain("#f8f1e2");
    expect(prompt).toContain("#c63d26");
    expect(prompt).toContain("#141210");
    expect(prompt).toContain("Sérigraphie");
    expect(prompt).toContain("recadrée en 2:1");
    expect(prompt).toContain("TECHNIQUE");
    expect(prompt).toContain("PALETTE");
    expect(prompt).toContain("DESSIN ET COMPOSITION");
  });

  it("est un dessin, jamais une photo", () => {
    expect(prompt).toContain("ILLUSTRATION IMPRIMÉE");
    expect(prompt).not.toContain("high-key");
    expect(prompt).not.toMatch(/photographie éditoriale/i);
  });

  it("interdit le texte, les personnes et la photo de carte", () => {
    expect(prompt).toContain("Aucun texte, aucun mot, aucun chiffre");
    expect(prompt).toContain("Aucune personne, aucun visage, aucune main");
    expect(prompt).toContain("pas une couverture d'article");
    expect(prompt).toContain("VÉRIFICATION FINALE");
  });

  it("n'admet aucune exception à l'interdit du texte, même avec des guillemets", () => {
    const quoted = buildBlogCoverPrompt("Une ardoise portant « Menu du jour ».");
    expect(quoted).not.toContain("LIBELLÉS");
    expect(quoted).toContain("Aucun caractère écrit nulle part ?");
  });

  it("ne change pas d'un article à l'autre en dehors de la scène", () => {
    const other = buildBlogCoverPrompt("Un thermomètre, un cahier de traçabilité et une paire de gants.");
    const strip = (p: string) => p.replace(/SCÈNE :\n- .*\n/, "");
    expect(strip(prompt)).toBe(strip(other));
  });

  it("nettoie les blancs autour de la scène", () => {
    expect(buildBlogCoverPrompt("  Une ardoise.  ")).toContain("SCÈNE :\n- Une ardoise.\n");
  });
});

describe("buildCoverBriefUser", () => {
  it("donne titre, catégorie, résumé et début du corps en clair", () => {
    const user = buildCoverBriefUser({
      title: "Calculer la marge d'une pizza",
      description: "Une méthode simple pour savoir ce que chaque pizza rapporte.",
      categoryLabel: "Gestion & rentabilité",
      contentHtml: "<h2>Le coût matière</h2><p>Il se calcule au gramme.</p>",
    });
    expect(user).toContain("Titre : Calculer la marge d'une pizza");
    expect(user).toContain("Catégorie : Gestion & rentabilité");
    expect(user).toContain("Résumé : Une méthode simple");
    expect(user).toContain("Le coût matière");
    expect(user).not.toContain("<h2>");
  });

  it("se contente du titre quand le reste manque", () => {
    const user = buildCoverBriefUser({ title: "Brouillon" });
    expect(user).toContain("Titre : Brouillon");
    expect(user).not.toContain("Catégorie");
    expect(user).not.toContain("Résumé");
  });

  it("borne le corps envoyé — un article long ne coûte pas plus qu'un court", () => {
    const user = buildCoverBriefUser({ title: "T", contentHtml: `<p>${"mot ".repeat(3000)}</p>` });
    expect(user.length).toBeLessThan(1800);
  });
});

describe("normalizeScene", () => {
  it("aplatit les blancs — une scène multiligne casserait la puce", () => {
    expect(normalizeScene("Un carnet,\n  une ardoise.")).toBe("Un carnet, une ardoise.");
  });

  it("borne la longueur", () => {
    expect(normalizeScene("a".repeat(500))).toHaveLength(SCENE_MAX);
  });

  it("refuse le vide et ce qui n'est pas du texte", () => {
    expect(normalizeScene("   ")).toBeNull();
    expect(normalizeScene(null)).toBeNull();
    expect(normalizeScene(42)).toBeNull();
  });
});

describe("normalizeDescription", () => {
  it("garde les retours à la ligne — une construction s'écrit en puces", () => {
    expect(normalizeDescription("- Un four.\n- Un comptoir.")).toBe("- Un four.\n- Un comptoir.");
  });

  it("écrase les lignes vides en trop et les blancs de bord", () => {
    expect(normalizeDescription("  - Un four.  \n\n\n\n  - Un comptoir.  \n\n")).toBe(
      "- Un four.\n\n- Un comptoir.",
    );
  });

  it("borne la longueur", () => {
    expect(normalizeDescription("a".repeat(2000))).toHaveLength(DESCRIPTION_MAX);
  });

  it("refuse le vide et ce qui n'est pas du texte", () => {
    expect(normalizeDescription("  \n \n ")).toBeNull();
    expect(normalizeDescription(null)).toBeNull();
    expect(normalizeDescription(42)).toBeNull();
  });
});

describe("extractLabels", () => {
  it("relève les trois familles de guillemets", () => {
    expect(extractLabels('Un four « Four », un bac "Pâte", une ardoise “Prix”.')).toEqual([
      "Four",
      "Pâte",
      "Prix",
    ]);
  });

  it("déduplique sans tenir compte de la casse", () => {
    expect(extractLabels("« Four » à gauche, « four » à droite.")).toEqual(["Four"]);
  });

  it("ignore ce qui est trop long pour être une étiquette", () => {
    expect(extractLabels(`« ${"mot ".repeat(20)}»`)).toEqual([]);
  });

  it("plafonne le nombre de libellés — une image n'est pas une page de texte", () => {
    const many = Array.from({ length: 12 }, (_, i) => `« repère ${i} »`).join(" ");
    expect(extractLabels(many)).toHaveLength(8);
  });

  it("ne rend rien sur un texte sans guillemets", () => {
    expect(extractLabels("Un four à gauche, un comptoir à droite.")).toEqual([]);
  });
});

describe("buildBlogInlinePrompt", () => {
  const scratch = buildBlogInlinePrompt("Un camion pizza aménagé, de trois quarts.");
  const fromSource = buildBlogInlinePrompt(
    "- Un camion aménagé de trois quarts, porte ouverte.\n- Une flèche part du four vers le comptoir.",
    { fromSource: true },
  );

  it("sans image de départ : le sujet est inventé, rien ne parle de référence", () => {
    expect(scratch).toContain("SUJET :\n- Un camion pizza aménagé");
    expect(scratch).not.toContain("IMAGE DE RÉFÉRENCE");
  });

  it("avec image de départ : on refait la construction de celle-là", () => {
    expect(fromSource).toContain("IMAGE DE RÉFÉRENCE");
    expect(fromSource).toContain("tu refais celle-là.");
    expect(fromSource).toContain("CE QU'ON DOIT VOIR :\n- Un camion aménagé de trois quarts");
    expect(fromSource).toContain("- Une flèche part du four vers le comptoir.");
    expect(fromSource).not.toContain("SUJET :\n-");
  });

  it("met la description en puces, quelle que soit la façon dont elle est écrite", () => {
    expect(buildBlogInlinePrompt("Un four.\n• Un comptoir.\n\n* Une pelle.")).toContain(
      "SUJET :\n- Un four.\n- Un comptoir.\n- Une pelle.",
    );
  });

  it("porte la même grammaire sérigraphiée que la couverture, dans les deux régimes", () => {
    for (const prompt of [scratch, fromSource]) {
      expect(prompt).toContain("Sérigraphie");
      expect(prompt).toContain("ILLUSTRATION IMPRIMÉE");
      expect(prompt).toContain("#f8f1e2");
      expect(prompt).toContain("#c63d26");
      expect(prompt).toContain("PALETTE");
      expect(prompt).toContain("VÉRIFICATION FINALE");
      expect(prompt).toContain("Aucune personne, aucun visage, aucune main");
      expect(prompt).not.toContain("high-key");
      expect(prompt).not.toMatch(/photographie éditoriale/i);
    }
  });

  it("ne dicte la composition que lorsqu'on invente — sinon elle contredirait la référence", () => {
    expect(scratch).toContain("Composition affirmée et décentrée");
    expect(fromSource).not.toContain("Composition affirmée et décentrée");
    expect(fromSource).toContain("La composition est celle de la référence");
  });

  it("n'a pas la réserve du haut et du bas : une image de corps n'est pas recadrée", () => {
    expect(scratch).not.toContain("recadrée en 2:1");
    expect(fromSource).not.toContain("recadrée en 2:1");
    expect(buildBlogCoverPrompt("x")).toContain("recadrée en 2:1");
  });

  it("sans libellé, l'interdit du texte est entier et la référence doit l'effacer", () => {
    expect(fromSource).toContain("Aucun texte, aucun mot, aucun chiffre");
    expect(fromSource).toContain("ils DISPARAISSENT");
    expect(fromSource).toContain("Aucun caractère écrit nulle part ?");
    expect(fromSource).not.toContain("LIBELLÉS");
  });

  it("ne change pas d'une image à l'autre en dehors du sujet", () => {
    const other = buildBlogInlinePrompt("Un four à bois, porte ouverte.");
    const strip = (p: string) => p.replace(/- Un [^\n]*\n/, "");
    expect(strip(scratch)).toBe(strip(other));
  });
});

describe("buildBlogInlinePrompt — les libellés de l'image de départ", () => {
  const withLabels = buildBlogInlinePrompt(
    "- Un four à gauche, marqué « Four ».\n- Un comptoir à droite, marqué « Comptoir ».",
    { fromSource: true },
  );

  it("liste chaque libellé une fois et ouvre l'exception à la règle du texte", () => {
    expect(withLabels).toContain("LIBELLÉS À REPRODUIRE");
    expect(withLabels).toContain("à reproduire mot pour mot");
    expect(withLabels.match(/« Four » — écrit exactement ainsi/g)).toHaveLength(1);
    expect(withLabels.match(/« Comptoir » — écrit exactement ainsi/g)).toHaveLength(1);
  });

  it("remplace l'ordre d'effacement et la question finale", () => {
    expect(withLabels).not.toContain("ils DISPARAISSENT");
    expect(withLabels).not.toContain("Aucun caractère écrit nulle part ?");
    expect(withLabels).toContain("Les seuls caractères écrits sont-ils exactement les libellés listés ?");
  });

  it("effacer les guillemets rend l'image muette", () => {
    const muette = buildBlogInlinePrompt(
      "- Un four à gauche, marqué Four.\n- Un comptoir à droite, marqué Comptoir.",
      { fromSource: true },
    );
    expect(muette).not.toContain("LIBELLÉS");
    expect(muette).toContain("Aucun caractère écrit nulle part ?");
  });

  it("ne donne aucun droit en « partir de zéro » : là, rien ne s'écrit jamais", () => {
    const scratch = buildBlogInlinePrompt("Un four marqué « Four », de face.");
    expect(scratch).not.toContain("LIBELLÉS");
    expect(scratch).toContain("Aucun texte, aucun mot, aucun chiffre");
    expect(scratch).toContain("Aucun caractère écrit nulle part ?");
  });
});

describe("buildInlineBriefUser", () => {
  it("donne le voisinage de l'image, pas l'article entier", () => {
    const user = buildInlineBriefUser({
      title: "Ouvrir un camion pizza",
      caption: "Quinze mètres carrés au sol",
      alt: "Anatomie d'un camion",
      before: "Le four est le poste clé : il pèse entre 8 000 et 15 000 €.",
    });
    expect(user).toContain("Article : Ouvrir un camion pizza");
    expect(user).toContain("Légende de l'image : Quinze mètres carrés au sol");
    expect(user).toContain("Texte alternatif actuel : Anatomie d'un camion");
    expect(user).toContain("Le four est le poste clé");
    expect(user).toContain("Propose le sujet de l'illustration.");
  });

  it("garde la FIN du texte qui précède — l'image illustre ce qui vient juste avant", () => {
    const user = buildInlineBriefUser({ before: `${"blabla ".repeat(400)}le passage qui compte.` });
    expect(user).toContain("le passage qui compte.");
    expect(user.length).toBeLessThan(900);
  });
});

describe("buildSourceAnalysisUser", () => {
  it("donne le même voisinage, mais demande une construction et non un sujet", () => {
    const user = buildSourceAnalysisUser({
      title: "Ouvrir un camion pizza",
      caption: "Quinze mètres carrés au sol",
      before: "Le four est le poste clé.",
    });
    expect(user).toContain("Article : Ouvrir un camion pizza");
    expect(user).toContain("Légende de l'image : Quinze mètres carrés au sol");
    expect(user).toContain("Décris la construction de l'image fournie.");
    expect(user).not.toContain("Propose le sujet");
  });
});
