import { describe, expect, it } from "vitest";
import { enrichUserPrompt, normalizeEnrichment, splitEnrichment } from "./lead-enrich";

describe("normalizeEnrichment", () => {
  it("mappe les trois canaux et normalise les URL", () => {
    const found = normalizeEnrichment({
      website: { url: "pizza-du-coin.fr", confidence: "haute", why: "Nom et adresse concordent." },
      instagram: { url: "https://www.instagram.com/pizzaducoin/", confidence: "moyenne", why: "Pas de ville affichée." },
      facebook: null,
    });
    expect(found.website).toEqual({ url: "https://pizza-du-coin.fr/", confidence: "haute", why: "Nom et adresse concordent." });
    expect(found.instagramUrl?.confidence).toBe("moyenne");
    expect(found.facebookUrl).toBeUndefined();
  });

  it("jette ce qui ne tient pas debout plutôt que de l'enregistrer", () => {
    const found = normalizeEnrichment({
      website: { url: "http://", confidence: "haute", why: "x" },        // URL illisible
      instagram: { url: "https://ok.fr", confidence: "certaine", why: "x" }, // niveau inconnu
      facebook: "https://facebook.com/x",                                  // pas un objet
    });
    expect(found).toEqual({});
  });

  it("survit à une réponse vide ou d'un autre monde", () => {
    expect(normalizeEnrichment(null)).toEqual({});
    expect(normalizeEnrichment("oui")).toEqual({});
    expect(normalizeEnrichment({})).toEqual({});
  });
});

describe("splitEnrichment", () => {
  const vide = { website: null, instagramUrl: null, facebookUrl: null };

  it("n'écrit que ce dont le modèle est sûr, propose le reste", () => {
    const { apply, suggest } = splitEnrichment(vide, {
      website: { url: "https://a.fr/", confidence: "haute", why: "" },
      instagramUrl: { url: "https://b.fr/", confidence: "moyenne", why: "" },
      facebookUrl: { url: "https://c.fr/", confidence: "faible", why: "" },
    });
    expect(apply).toEqual({ website: "https://a.fr/" });
    expect(Object.keys(suggest)).toEqual(["instagramUrl", "facebookUrl"]);
  });

  it("ne remplace JAMAIS un lien déjà connu, même avec une trouvaille sûre", () => {
    const { apply, suggest } = splitEnrichment(
      { website: null, instagramUrl: "https://instagram.com/deja-saisi", facebookUrl: null },
      { instagramUrl: { url: "https://instagram.com/autre", confidence: "haute", why: "" } },
    );
    expect(apply).toEqual({});
    expect(suggest).toEqual({});
  });

  it("ne repropose jamais une URL déjà refusée à la main", () => {
    const { apply, suggest } = splitEnrichment(
      vide,
      {
        website: { url: "https://pas-eux.fr/", confidence: "haute", why: "" },
        instagramUrl: { url: "https://insta.fr/", confidence: "moyenne", why: "" },
      },
      ["https://pas-eux.fr/"],
    );
    // Même sûr de lui, le modèle ne réécrit pas ce qu'on a regardé et rejeté.
    expect(apply).toEqual({});
    expect(suggest.instagramUrl?.url).toBe("https://insta.fr/");
  });
});

describe("enrichUserPrompt", () => {
  it("donne au modèle de quoi écarter un homonyme : adresse, CP, ville", () => {
    const prompt = enrichUserPrompt(
      { name: "Pizzeria", city: "Alès", postalCode: "30100", address: "2 Pl. des Forges" },
      [{ title: "Pizzeria - Alès", link: "https://x.fr", snippet: "2 Pl. des Forges" }],
    );
    expect(prompt).toContain("2 Pl. des Forges, 30100, Alès");
    expect(prompt).toContain("1. Pizzeria - Alès");
    expect(prompt).toContain("https://x.fr");
  });

  it("le dit quand la recherche n'a rien remonté", () => {
    expect(enrichUserPrompt({ name: "X" }, [])).toContain("(aucun)");
  });
});
