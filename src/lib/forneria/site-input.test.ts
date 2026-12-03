import { describe, expect, it } from "vitest";
import { mergePages, parseMenuItem, parseSchedule, parseSiteSettings, parseTeamMember } from "./site-input";

describe("parseSiteSettings", () => {
  it("traduit les clés françaises en champs de config", () => {
    const r = parseSiteSettings({ nom: " Pizza Nonna ", accroche: "Pizzas & snacks", couleur_principale: "#122C49", police: "bistrot", frais_livraison: "2,5", publie: true });
    expect(r).toEqual({
      ok: true,
      patch: { name: "Pizza Nonna", tagline: "Pizzas & snacks", brandColor: "#122c49", font: "bistrot", deliveryFee: 2.5, published: true },
    });
  });

  it("remet une couleur, une police ou un logo au défaut avec une chaîne vide", () => {
    const r = parseSiteSettings({ couleur_secondaire: "", police: "", logo: "" });
    expect(r).toMatchObject({ ok: true, patch: { secondaryColor: null, font: null, logo: null } });
  });

  it("refuse une clé inconnue en listant les réglages possibles", () => {
    const r = parseSiteSettings({ couleur: "#fff" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/Réglage inconnu « couleur ».*couleur_principale/);
  });

  it("refuse une couleur, une police ou un nom invalides", () => {
    expect(parseSiteSettings({ couleur_principale: "navy" }).ok).toBe(false);
    expect(parseSiteSettings({ police: "comic" }).ok).toBe(false);
    expect(parseSiteSettings({ nom: "   " }).ok).toBe(false);
    expect(parseSiteSettings({ email: "pas-un-email" }).ok).toBe(false);
  });

  it("sort les photos, les pages et les blocs pour les fusionner", () => {
    const r = parseSiteSettings({
      photos: { hero: "https://exemple.fr/a.webp", infosHeader: "" },
      pages: { accueil: { menuTitle: "La carte" } },
      modes: { livraison: false },
      reservation: { enabled: false, seats: 20 },
      demo: true,
    });
    expect(r).toEqual({
      ok: true,
      patch: {},
      photos: { hero: "https://exemple.fr/a.webp", infosHeader: null },
      pages: { accueil: { menuTitle: "La carte" } },
      blocks: { modes: { livraison: false }, reservation: { enabled: false, seats: 20 } },
      demo: true,
    });
  });

  it("refuse un emplacement photo, un champ de bloc ou une URL inconnus", () => {
    expect(parseSiteSettings({ photos: { fond: "https://exemple.fr/a.webp" } }).ok).toBe(false);
    expect(parseSiteSettings({ photos: { hero: "ftp://exemple.fr/a.webp" } }).ok).toBe(false);
    expect(parseSiteSettings({ modes: { drive: true } }).ok).toBe(false);
    expect(parseSiteSettings({ creneaux: { interval: 7.5 } }).ok).toBe(false);
  });
});

describe("parseSchedule", () => {
  it("garde les jours fournis, trie les créneaux", () => {
    const r = parseSchedule({ lun: { closed: false, slots: [["18:00", "21:00"], ["12:00", "14:00"]] }, mar: { closed: true, slots: [["12:00", "14:00"]] } });
    expect(r).toEqual({
      lun: { closed: false, slots: [["12:00", "14:00"], ["18:00", "21:00"]] },
      mar: { closed: true, slots: [] },
    });
  });

  it("refuse un jour inconnu, un créneau à l'envers ou des créneaux qui se chevauchent", () => {
    expect(parseSchedule({ lundi: { closed: true, slots: [] } })).toMatchObject({ ok: false });
    expect(parseSchedule({ ven: { closed: false, slots: [["18:00", "01:00"]] } })).toMatchObject({ ok: false, error: expect.stringMatching(/23:59/) });
    expect(parseSchedule({ sam: { closed: false, slots: [["12:00", "15:00"], ["14:00", "22:00"]] } })).toMatchObject({ ok: false });
    expect(parseSchedule({ dim: { closed: false, slots: [] } })).toMatchObject({ ok: false });
  });
});

describe("mergePages", () => {
  it("fusionne champ par champ et retire un champ passé à null", () => {
    const current = { accueil: { heroCta: "Voir la carte", menuTitle: "Pizzas" }, concept: { enabled: true } };
    expect(mergePages(current, { accueil: { menuTitle: "La carte", heroCta: null }, equipe: { enabled: false } })).toEqual({
      accueil: { menuTitle: "La carte" },
      concept: { enabled: true },
      equipe: { enabled: false },
    });
  });
});

describe("parseMenuItem", () => {
  it("traduit un article complet", () => {
    const r = parseMenuItem(
      {
        nom: "Burger Cheese",
        type: "plat",
        ingredients: "Pain burger, cheddar",
        prix: 10,
        tailles: [{ libelle: "Cheese", prix: 10 }, { libelle: "Cheese bacon", prix: "11" }],
        badges: [{ libelle: "Le midi", ton: "amber" }],
        tva: "immediat",
        image: "https://exemple.fr/burger.webp",
      },
      { create: true },
    );
    expect(r).toEqual({
      ok: true,
      fields: {
        name: "Burger Cheese",
        type: "plat",
        ingredients: "Pain burger, cheddar",
        price: 10,
        sizes: [{ label: "Cheese", price: 10 }, { label: "Cheese bacon", price: 11 }],
        badges: [{ label: "Le midi", tone: "amber" }],
        vat_category: "immediat",
        image: "https://exemple.fr/burger.webp",
      },
    });
  });

  it("exige nom, type et prix à la création, pas en modification", () => {
    expect(parseMenuItem({ nom: "Reine" }, { create: true }).ok).toBe(false);
    expect(parseMenuItem({ prix: 12 }, { create: false })).toEqual({ ok: true, fields: { price: 12 } });
  });

  it("refuse un type, un ton ou un champ inconnus", () => {
    expect(parseMenuItem({ nom: "A", type: "pizzas", prix: 1 }, { create: true }).ok).toBe(false);
    expect(parseMenuItem({ badges: [{ libelle: "X", ton: "rouge" }] }, { create: false }).ok).toBe(false);
    const r = parseMenuItem({ nom: "A", type: "pizza", prix: 1, couleur: "x" }, { create: true, label: "Article 3" });
    expect(r).toEqual({ ok: false, error: "Article 3 : champ inconnu « couleur »." });
  });

  it("traduit le ciblage d'un supplément", () => {
    expect(parseMenuItem({ supplement_pour: { types: ["pizza", "nope"], articles: ["id-1"] } }, { create: false })).toEqual({
      ok: true,
      fields: { applies_to: { types: ["pizza"], item_ids: ["id-1"] } },
    });
  });
});

describe("parseTeamMember", () => {
  it("exige un nom et accepte le reste vide", () => {
    expect(parseTeamMember({ nom: "Clara" }, "Membre 1")).toEqual({ ok: true, member: { name: "Clara", role: "", bio: "", photo_url: null } });
    expect(parseTeamMember({ role: "Pizzaiola" }, "Membre 2").ok).toBe(false);
  });
});
