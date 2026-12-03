import { describe, expect, it } from "vitest";
import { buildAiImagePrompt } from "./ai-image-prompt";
import { styleUsesBackgroundRef, type AiImageStyleId, type AiImageSubject } from "./ai-image-styles";

const CASES: { style: AiImageStyleId; subject: AiImageSubject; decorMark: string }[] = [
  { style: "top-down", subject: "pizza", decorMark: "pelle à pizza" },
  { style: "top-down", subject: "plat", decorMark: "planche à découper" },
  { style: "top-down", subject: "boisson", decorMark: "fond uni clair" },
  { style: "top-down", subject: "supplement", decorMark: "fond uni clair" },
  { style: "side-bokeh", subject: "pizza", decorMark: "marbre blanc" },
  { style: "side-bokeh", subject: "plat", decorMark: "marbre blanc" },
  { style: "side-bokeh", subject: "boisson", decorMark: "marbre blanc" },
  { style: "side-bokeh", subject: "supplement", decorMark: "marbre blanc" },
];

// Le « Fond clair » (top-down) des boissons et suppléments n'utilise jamais le
// fond de référence — les autres combinaisons le respectent.
const REF_CASES = CASES.filter((c) => styleUsesBackgroundRef(c.style, c.subject));
const PLAIN_CASES = CASES.filter((c) => !styleUsesBackgroundRef(c.style, c.subject));

describe("buildAiImagePrompt", () => {
  it("sans fond : décor décrit en texte, aucune mention d'une deuxième image", () => {
    for (const c of CASES) {
      const prompt = buildAiImagePrompt(c.style, c.subject);
      expect(prompt, `${c.style}/${c.subject}`).toContain(c.decorMark);
      expect(prompt, `${c.style}/${c.subject}`).toContain("DÉCOR ET COMPOSITION");
      expect(prompt, `${c.style}/${c.subject}`).not.toContain("DEUXIÈME image");
      expect(prompt, `${c.style}/${c.subject}`).toContain("La photo fournie");
    }
  });

  it("avec fond : le décor de référence remplace la description texte", () => {
    for (const c of REF_CASES) {
      const prompt = buildAiImagePrompt(c.style, c.subject, undefined, { hasBackgroundRef: true });
      expect(prompt, `${c.style}/${c.subject}`).toContain("DEUXIÈME image");
      expect(prompt, `${c.style}/${c.subject}`).toContain("À\n  L'IDENTIQUE");
      expect(prompt, `${c.style}/${c.subject}`).toContain("DÉCOR DE RÉFÉRENCE");
      expect(prompt, `${c.style}/${c.subject}`).not.toContain("DÉCOR ET COMPOSITION");
      expect(prompt, `${c.style}/${c.subject}`).not.toContain(c.decorMark);
      // La photo de l'article devient « la première image » partout.
      expect(prompt, `${c.style}/${c.subject}`).not.toContain("La photo fournie");
      expect(prompt, `${c.style}/${c.subject}`).toContain("PREMIÈRE image");
    }
  });

  it("le « Fond clair » boisson/supplément ignore le fond de référence : toujours le fond uni nu", () => {
    for (const c of PLAIN_CASES) {
      const prompt = buildAiImagePrompt(c.style, c.subject, undefined, { hasBackgroundRef: true });
      expect(prompt, `${c.style}/${c.subject}`).toBe(buildAiImagePrompt(c.style, c.subject));
      expect(prompt, `${c.style}/${c.subject}`).toContain("fond uni clair");
      expect(prompt, `${c.style}/${c.subject}`).not.toContain("DEUXIÈME image");
    }
  });

  it("avec fond : la fidélité et le cadrage restent exigés", () => {
    for (const c of REF_CASES) {
      const prompt = buildAiImagePrompt(c.style, c.subject, undefined, { hasBackgroundRef: true });
      expect(prompt, `${c.style}/${c.subject}`).toContain("RÈGLE ABSOLUE");
      expect(prompt, `${c.style}/${c.subject}`).toContain("VÉRIFICATION FINALE");
      if (c.subject !== "boisson" && c.subject !== "supplement") {
        expect(prompt, `${c.style}/${c.subject}`).toContain(c.style === "top-down" ? "65 %" : "55 %");
      }
    }
  });

  it("le bloc ingrédients de la fiche survit au mode fond de référence", () => {
    const item = { name: "Regina", ingredients: "tomate, mozzarella, jambon blanc" };
    for (const style of ["top-down", "side-bokeh"] as const) {
      const prompt = buildAiImagePrompt(style, "pizza", item, { hasBackgroundRef: true });
      expect(prompt).toContain("INGRÉDIENTS DE LA FICHE");
      expect(prompt).toContain("jambon blanc");
    }
  });

  it("boisson : le verre servi reste autorisé, l'étiquette reste verrouillée", () => {
    for (const style of ["top-down", "side-bokeh"] as const) {
      const prompt = buildAiImagePrompt(style, "boisson", undefined, { hasBackgroundRef: true });
      expect(prompt).toContain("verre simple et élégant");
      expect(prompt).toContain("L'ÉTIQUETTE, LE LOGO ET TOUS LES TEXTES");
    }
    // Seul le « Fond cuisine » passe par le décor de référence, avec son
    // exception explicite pour le verre servi.
    expect(buildAiImagePrompt("side-bokeh", "boisson", undefined, { hasBackgroundRef: true })).toContain("à la seule exception du verre servi");
  });

  it("supplément : ingrédient seul, coupelle tolérée, aucun ajout décoratif", () => {
    for (const style of ["top-down", "side-bokeh"] as const) {
      const prompt = buildAiImagePrompt(style, "supplement", undefined, { hasBackgroundRef: true });
      expect(prompt).toContain("coupelle simple");
      expect(prompt).toContain("N'ajoute AUCUN autre aliment");
      expect(prompt).toContain("RÈGLE ABSOLUE");
      expect(prompt).toContain("VÉRIFICATION FINALE");
    }
  });
});

describe("sujets par cuisine (produit principal)", () => {
  it("subjectForMenuType route le type technique 'pizza' vers le sujet de la cuisine", async () => {
    const { subjectForMenuType, styleUsesBackgroundRef } = await import("./ai-image-styles");
    expect(subjectForMenuType("pizza", "burger")).toBe("burger");
    expect(subjectForMenuType("pizza", "tacos")).toBe("tacos");
    expect(subjectForMenuType("pizza", "sain")).toBe("bowl");
    expect(subjectForMenuType("pizza", "asiatique")).toBe("asiatique");
    // Rétrocompat + autres types insensibles à la cuisine.
    expect(subjectForMenuType("pizza")).toBe("pizza");
    expect(subjectForMenuType("entree", "burger")).toBe("plat");
    expect(subjectForMenuType("boisson", "burger")).toBe("boisson");
    // Les produits principaux utilisent le fond de référence de leur cuisine.
    for (const s of ["burger", "tacos", "bowl", "asiatique"] as const) {
      expect(styleUsesBackgroundRef("top-down", s), s).toBe(true);
      expect(styleUsesBackgroundRef("side-bokeh", s), s).toBe(true);
    }
  });

  it("chaque produit principal a ses deux prompts dédiés, fidèles et cadrés", () => {
    const marks: Record<string, string> = {
      burger: "papier kraft",
      tacos: "assiette en émail",
      bowl: "torchon en lin",
      asiatique: "bol",
    };
    for (const subject of ["burger", "tacos", "bowl", "asiatique"] as const) {
      const top = buildAiImagePrompt("top-down", subject);
      expect(top, subject).toContain("RÈGLE ABSOLUE");
      expect(top, subject).toContain("VÉRIFICATION FINALE");
      expect(top, subject).toContain(marks[subject]);
      expect(top, subject).toContain("vue zénithale");
      const side = buildAiImagePrompt("side-bokeh", subject);
      expect(side, subject).toContain("RÈGLE ABSOLUE");
      expect(side, subject).toContain("bokeh");
      // Le fond de référence est respecté quand il est fourni.
      const withBg = buildAiImagePrompt("side-bokeh", subject, undefined, { hasBackgroundRef: true });
      expect(withBg, subject).toContain("DEUXIÈME image");
      // Le contexte ingrédients de la fiche est injecté.
      const withCtx = buildAiImagePrompt("top-down", subject, { name: "Test", ingredients: "cheddar affiné" });
      expect(withCtx, subject).toContain("cheddar affiné");
    }
  });
});
