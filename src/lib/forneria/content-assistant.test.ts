import { describe, expect, it } from "vitest";
import {
  ASSISTANT_SCHEMA,
  buildAssistantSystem,
  buildPostContext,
  normalizeReply,
  slidesEqual,
} from "./content-assistant";
import type { ContentGuidelineRow, ContentPostTypeRow } from "./content-types";

const TYPE: ContentPostTypeRow = {
  id: "P1",
  label: "La punchline",
  job: "une phrase sur le problème, zéro produit.",
  background: "tomate",
  backgroundHex: "#C63D26",
  format: "statique",
  monthlyTarget: 3,
  boostable: true,
  structure: "<ul><li>surtitre discret en haut</li><li>la phrase en capitales</li></ul>",
  carouselStructure: "",
  copyRules: "<ul><li>50 à 90 signes</li><li>un constat, jamais une promesse</li></ul>",
  examples: [{ text: "« Au téléphone, personne ne vend le tiramisu. »", note: "la phrase mère" }],
  captionGuidance: "courte, deux ou trois phrases puis une question ouverte.",
  defaultSlides: [],
  templateUrl: "https://example.test/planche",
  position: 1,
};

const GUIDELINES: ContentGuidelineRow[] = [
  { id: "1", section: "cadrage", title: "L'écran de crédibilité", body: "<p>Le profil rassure.</p>", position: 1 },
  { id: "2", section: "invariant", title: "Voix", body: "<p>On ne dit jamais solution.</p>", position: 1 },
  { id: "3", section: "regle_rouge", title: "Aucun témoignage", body: "<p>Pas de faux avis.</p>", position: 1 },
  { id: "4", section: "regle_rouge", title: "Prix en HT", body: "<p>79 € HT/mois, jamais « 79 € ».</p>", position: 2 },
];

describe("buildAssistantSystem", () => {
  const system = buildAssistantSystem(TYPE, GUIDELINES);

  it("embarque la fiche du type travaillé", () => {
    expect(system).toContain("P1 · La punchline");
    expect(system).toContain("50 à 90 signes");
    expect(system).toContain("« Au téléphone, personne ne vend le tiramisu. »");
    expect(system).toContain("courte, deux ou trois phrases");
  });

  it("pose les règles rouges en interdits, avec les invariants et le cadrage", () => {
    expect(system).toContain("Règles rouges — interdits absolus");
    expect(system).toContain("Aucun témoignage");
    expect(system).toContain("Prix en HT");
    expect(system).toContain("Invariants de la marque");
    expect(system).toContain("Cadrage du compte");
  });

  it("numérote les règles dans l'ordre de leur position", () => {
    expect(system).toContain("1. Aucun témoignage");
    expect(system).toContain("2. Prix en HT");
  });

  it("aplatit le HTML de l'éditeur — aucune balise ne part au modèle", () => {
    expect(system).not.toMatch(/<\/?(ul|li|p|strong|em)\b/);
    // Les <li> deviennent des puces UNE PAR LIGNE, pas un bloc agglutiné.
    expect(system).toContain("- surtitre discret en haut\n- la phrase en capitales");
    expect(system).toContain("- 50 à 90 signes\n- un constat, jamais une promesse");
  });

  it("rappelle les contraintes de forme non négociables", () => {
    expect(system).toContain("2200 signes");
    expect(system).toContain("Aucun lien dans la légende");
    expect(system).toContain("HT");
  });

  it("suit la doctrine éditée en base plutôt qu'un texte figé dans le code", () => {
    const patched = buildAssistantSystem(
      { ...TYPE, copyRules: "<ul><li>maximum 40 signes</li></ul>" },
      GUIDELINES,
    );
    expect(patched).toContain("- maximum 40 signes");
    expect(patched).not.toContain("50 à 90 signes");
  });

  it("donne l'anatomie carrousel et le découpage de référence quand le type en a", () => {
    const carrousel = buildAssistantSystem(
      {
        ...TYPE,
        carouselStructure: "<ul><li>slide 1 fond tomate : l'objection seule</li></ul>",
        defaultSlides: [{ n: 1, label: "l'objection", note: "fond tomate" }, { n: 2, label: "la réponse" }],
      },
      GUIDELINES,
    );
    expect(carrousel).toContain("- slide 1 fond tomate : l'objection seule");
    expect(carrousel).toContain("1. l'objection — fond tomate");
    expect(carrousel).toContain("2. la réponse");
    // Un type sans déclinaison ne parle pas d'une anatomie qu'il n'a pas.
    expect(buildAssistantSystem(TYPE, GUIDELINES)).not.toContain("Anatomie quand ce type part en carrousel");
  });

  it("dit à l'assistant comment rendre un découpage", () => {
    expect(system).toContain("Le découpage en slides");
    expect(system).toContain("la phrase du visuel EST la slide 1");
    expect(system).toContain("`slides` : la liste ENTIÈRE du découpage");
  });

  it("ne casse pas sur un type sans exemples ni sur des sections vides", () => {
    const bare = buildAssistantSystem({ ...TYPE, examples: [] }, []);
    expect(bare).toContain("P1 · La punchline");
    expect(bare).not.toContain("Règles rouges");
  });
});

describe("buildPostContext", () => {
  it("donne le texte courant et sa longueur, champ par champ", () => {
    const ctx = buildPostContext({
      headline: "Au téléphone, personne ne vend le tiramisu.",
      caption: "Le coup de feu.",
      visualNote: "surtitre : Pizzeria",
      slides: null,
    });
    expect(ctx).toContain("Au téléphone, personne ne vend le tiramisu.");
    expect(ctx).toContain("(43 signes)");
    expect(ctx).toContain("surtitre : Pizzeria");
    // Un post sans slide le dit : sinon l'assistant ne sait pas s'il relit un
    // visuel unique ou un carrousel dont le découpage manquerait.
    expect(ctx).toContain("visuel unique");
    expect(ctx).not.toContain("carrousel de");
  });

  it("liste les slides d'un carrousel", () => {
    const ctx = buildPostContext({
      headline: "Ta carte, en photo",
      caption: "",
      visualNote: "",
      slides: [
        { n: 1, label: "« Ta carte, en photo »", note: "fond tomate" },
        { n: 2, label: "l'offre" },
      ],
    });
    expect(ctx).toContain("1. « Ta carte, en photo » — fond tomate");
    expect(ctx).toContain("2. l'offre");
  });

  it("marque explicitement un champ vide", () => {
    expect(buildPostContext({ headline: "", caption: "", visualNote: "", slides: null })).toContain("(vide)");
  });
});

describe("normalizeReply", () => {
  it("garde les propositions non vides", () => {
    expect(normalizeReply({ reply: "J'ai corrigé le point final.", headline: "Une phrase.", caption: null }))
      .toEqual({ reply: "J'ai corrigé le point final.", headline: "Une phrase.", caption: null, slides: null });
  });

  it("traite une chaîne vide comme « rien à proposer »", () => {
    const r = normalizeReply({ reply: "Rien à changer.", headline: "", caption: "   " });
    expect(r).toEqual({ reply: "Rien à changer.", headline: null, caption: null, slides: null });
  });

  it("renumérote le découpage proposé et laisse tomber les slides sans libellé", () => {
    const r = normalizeReply({
      reply: "Découpé en trois.",
      headline: null,
      caption: null,
      slides: [
        { n: 7, label: "  l'objection  ", note: "  fond tomate  " },
        { label: "   ", note: "vide" },
        { label: "la réponse", note: null },
      ],
    });
    expect(r?.slides).toEqual([
      { n: 1, label: "l'objection", note: "fond tomate" },
      { n: 2, label: "la réponse" },
    ]);
  });

  it("distingue le découpage vide assumé de la sortie ratée", () => {
    // Liste vide = « repasse en visuel unique », une proposition à part entière.
    expect(normalizeReply({ reply: "Un seul visuel suffit.", headline: null, caption: null, slides: [] })?.slides)
      .toEqual([]);
    // Une liste qui ne contenait que du vide ne demande rien du tout.
    expect(normalizeReply({ reply: "Rien.", headline: null, caption: null, slides: [{ label: "" }] })?.slides)
      .toBeNull();
    expect(normalizeReply({ reply: "Rien.", headline: null, caption: null, slides: "quatre slides" })?.slides)
      .toBeNull();
  });

  it("rejette une sortie sans réponse exploitable", () => {
    expect(normalizeReply(null)).toBeNull();
    expect(normalizeReply({})).toBeNull();
    expect(normalizeReply({ reply: "   " })).toBeNull();
    expect(normalizeReply("une chaîne")).toBeNull();
  });
});

describe("slidesEqual", () => {
  it("tait une proposition qui recopie le découpage existant", () => {
    const a = [{ n: 1, label: "l'objection", note: "fond tomate" }, { n: 2, label: "la réponse" }];
    expect(slidesEqual(a, [...a])).toBe(true);
    // La numérotation ne compte pas : elle est reposée à l'application.
    expect(slidesEqual(a, [{ n: 4, label: "l'objection", note: "fond tomate" }, { n: 5, label: "la réponse" }])).toBe(true);
    expect(slidesEqual(a, [{ n: 1, label: "l'objection" }, { n: 2, label: "la réponse" }])).toBe(false);
    expect(slidesEqual(a, a.slice(0, 1))).toBe(false);
  });

  it("assimile null et découpage vide — les deux disent « visuel unique »", () => {
    expect(slidesEqual(null, [])).toBe(true);
    expect(slidesEqual(null, null)).toBe(true);
    expect(slidesEqual(null, [{ n: 1, label: "l'objection" }])).toBe(false);
  });
});

describe("ASSISTANT_SCHEMA", () => {
  it("autorise null sur les trois propositions et interdit les champs libres", () => {
    expect(ASSISTANT_SCHEMA.properties.headline.type).toEqual(["string", "null"]);
    expect(ASSISTANT_SCHEMA.properties.caption.type).toEqual(["string", "null"]);
    expect(ASSISTANT_SCHEMA.properties.slides.type).toEqual(["array", "null"]);
    expect(ASSISTANT_SCHEMA.additionalProperties).toBe(false);
    expect(ASSISTANT_SCHEMA.required).toEqual(["reply", "headline", "caption", "slides"]);
  });

  it("ferme aussi l'objet slide — sortie stricte oblige", () => {
    const item = ASSISTANT_SCHEMA.properties.slides.items;
    expect(item.required).toEqual(["label", "note"]);
    expect(item.additionalProperties).toBe(false);
    // `n` n'est pas demandé au modèle : le rang est reposé à la normalisation.
    expect(Object.keys(item.properties)).toEqual(["label", "note"]);
  });
});
