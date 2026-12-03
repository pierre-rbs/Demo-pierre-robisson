import { describe, expect, it } from "vitest";
import { CUISINES, CUISINE_META, adminMenuTypes, defaultHero, defaultPages, isCuisine, menuTypes, normalizeCuisine, typeLabel, vocab } from "./cuisines";
import { CUISINE_CONTENT } from "./cuisines-content";
import { DEFAULT_MENU, DEFAULT_PAGES, DEFAULT_TEAM, MENU_TYPES } from "./defaults";
import { DEFAULT_HERO, FONTS, ROUNDNESS } from "./theme";

const HEX = /^#[0-9a-fA-F]{6}$/;

describe("registre des cuisines", () => {
  it("normalizeCuisine retombe sur pizzeria pour toute valeur inconnue", () => {
    expect(normalizeCuisine(null)).toBe("pizzeria");
    expect(normalizeCuisine(undefined)).toBe("pizzeria");
    expect(normalizeCuisine("kebab")).toBe("pizzeria");
    expect(normalizeCuisine("burger")).toBe("burger");
    expect(isCuisine("sain")).toBe(true);
    expect(isCuisine("")).toBe(false);
  });

  it("chaque cuisine a les mêmes VALUES de types que le registre historique", () => {
    const values = MENU_TYPES.map((t) => t.value);
    for (const c of CUISINES) {
      expect(menuTypes(c).map((t) => t.value), c).toEqual(values);
      expect(adminMenuTypes(c).at(-1)?.value, c).toBe("supplement");
    }
  });

  it("couleurs hex valides, presets font/roundness existants", () => {
    for (const c of CUISINES) {
      const m = CUISINE_META[c];
      expect(m.brand.primary, c).toMatch(HEX);
      expect(m.brand.secondary, c).toMatch(HEX);
      for (const v of [m.hero.from, m.hero.mid, m.hero.to]) expect(v, c).toMatch(HEX);
      expect(m.heroPresets.length, c).toBe(3);
      if (m.font !== null) expect(FONTS[m.font], c).toBeDefined();
      if (m.roundness !== null) expect(ROUNDNESS[m.roundness], c).toBeDefined();
    }
  });

  it("vocabulaire complet et cohérent pour chaque cuisine", () => {
    for (const c of CUISINES) {
      const v = vocab(c);
      for (const key of ["place", "yourPlace", "places", "theirItem", "aroundItem", "aItem", "wePrepare", "pro", "item", "items", "station", "atStation", "workload", "slotLabel", "cartEmpty", "capacityLabel", "capacityHint", "nameLabel", "thanks", "greeting", "emoji", "proSpace", "reviewPlaceholder", "namePlaceholder", "itemPlaceholder", "ingPlaceholder"] as const) {
        expect(v[key], `${c}.${key}`).toBeTruthy();
      }
      expect(v.capacityTooltip(3), c).toContain("3");
    }
  });

  it("pages par défaut : sections requises présentes pour chaque cuisine", () => {
    for (const c of CUISINES) {
      const p = defaultPages(c);
      for (const section of ["global", "accueil", "concept", "equipe", "actualites", "infos"]) {
        expect(p[section], `${c}.${section}`).toBeDefined();
      }
      expect(p.accueil.menuTitle, c).toBeTruthy();
      expect((p.concept.steps as unknown[])?.length, c).toBe(4);
    }
  });

  it("contenu de seed : 18 articles dont le produit principal en type 'pizza', 4 membres d'équipe", () => {
    for (const c of CUISINES) {
      const content = CUISINE_CONTENT[c];
      expect(content.menu.length, c).toBe(18);
      expect(content.team.length, c).toBe(4);
      expect(content.menu.filter((m) => m.type === "pizza").length, c).toBeGreaterThanOrEqual(8);
      // ids uniques (seed en une passe)
      expect(new Set(content.menu.map((m) => m.id)).size, c).toBe(18);
    }
  });

  it("rétrocompat stricte pizzeria : mêmes objets que les registres historiques", () => {
    expect(CUISINE_META.pizzeria.pages).toBe(DEFAULT_PAGES);
    expect(CUISINE_META.pizzeria.menuTypes).toBe(MENU_TYPES);
    expect(CUISINE_CONTENT.pizzeria.menu).toBe(DEFAULT_MENU);
    expect(CUISINE_CONTENT.pizzeria.team).toBe(DEFAULT_TEAM);
    expect(defaultHero("pizzeria")).toEqual(DEFAULT_HERO);
    expect(CUISINE_META.pizzeria.font).toBeNull();
    expect(CUISINE_META.pizzeria.roundness).toBeNull();
    expect(typeLabel("pizza", "pizzeria")).toBe("Pizzas");
    expect(typeLabel("pizza", "burger")).toBe("Burgers");
    expect(typeLabel("pizza", "sain")).toBe("Bowls");
    expect(typeLabel("supplement", "tacos")).toBe("Suppléments");
  });
});

describe("intégration cuisine (thème, pages, labels)", () => {
  it("pageStyle pizzeria sans personnalisation = sortie historique exacte (anti-régression)", async () => {
    const { pageStyle } = await import("./theme");
    const legacy = { brandColor: null, secondaryColor: null, accentColor: null, font: null, roundness: null };
    const out = pageStyle({ ...legacy, cuisine: "pizzeria" });
    expect(out).toEqual({ background: "var(--cream-100)", minHeight: "100vh" });
  });

  it("pageStyle burger sans personnalisation applique l'univers (typo, coins, couleurs)", async () => {
    const { pageStyle } = await import("./theme");
    const out = pageStyle({ brandColor: null, secondaryColor: null, accentColor: null, font: null, roundness: null, cuisine: "burger" }) as Record<string, string>;
    expect(out["--font-display"]).toContain("--font-bebas");
    expect(out["--radius-sm"]).toBeDefined();
    expect(out["--tomato-500"]).toBe(CUISINE_META.burger.brand.primary);
    // La personnalisation du tenant garde la priorité sur l'univers.
    const custom = pageStyle({ brandColor: "#123456", secondaryColor: null, accentColor: null, font: "trattoria", roundness: null, cuisine: "burger" }) as Record<string, string>;
    expect(custom["--tomato-500"]).toBe("#123456");
    expect(custom["--font-display"]).toContain("--font-oswald");
  });

  it("heroColors retombe sur le dégradé de la cuisine", async () => {
    const { heroColors, DEFAULT_HERO } = await import("./theme");
    expect(heroColors({ heroFrom: null, heroMid: null, heroTo: null, cuisine: "pizzeria" })).toEqual(DEFAULT_HERO);
    expect(heroColors({ heroFrom: null, heroMid: null, heroTo: null, cuisine: "sain" })).toEqual(CUISINE_META.sain.hero);
    expect(heroColors({ heroFrom: "#000000", heroMid: null, heroTo: null, cuisine: "sain" }).from).toBe("#000000");
  });

  it("getPage fusionne les défauts de la cuisine sous le jsonb du tenant", async () => {
    const { getPage } = await import("./format");
    const burgerHome = getPage({ pages: {}, cuisine: "burger" }, "accueil") as { menuTitle?: string };
    expect(burgerHome.menuTitle).toBe("Les burgers de la plancha");
    const overridden = getPage({ pages: { accueil: { menuTitle: "Ma carte à moi" } }, cuisine: "burger" }, "accueil") as { menuTitle?: string };
    expect(overridden.menuTitle).toBe("Ma carte à moi");
    const pizza = getPage({ pages: {}, cuisine: "pizzeria" }, "accueil") as { menuTitle?: string };
    expect(pizza.menuTitle).toBe("Les pizzas du four");
  });

  it("specialLabel décline le produit principal par cuisine", async () => {
    const { specialLabel } = await import("./menu-special");
    expect(specialLabel("pizza", "pizzeria")).toBe("Pizza du moment");
    expect(specialLabel("pizza", "burger")).toBe("Burger du moment");
    expect(specialLabel("pizza", "sain")).toBe("Bowl du moment");
    expect(specialLabel(undefined, "tacos")).toBe("Tacos du moment");
    // Les autres types restent inchangés quelle que soit la cuisine.
    expect(specialLabel("dessert", "burger")).toBe("Dessert du moment");
    expect(specialLabel("side", "burger")).toBe("Accompagnement du moment");
    // Rétrocompat : sans cuisine, comportement historique.
    expect(specialLabel("pizza")).toBe("Pizza du moment");
  });
});
