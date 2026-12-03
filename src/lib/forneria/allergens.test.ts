/**
 * Allergènes — la détection depuis les ingrédients sur-déclare mais ne
 * délire pas : accents, pluriels, frontières de mots, exclusions (« lait de
 * coco »), négations par segment (« pâte sans gluten ») et allergènes
 * implicites par cuisine (la pâte, le bun, la tortilla).
 */
import { describe, expect, it } from "vitest";
import {
  allergensPatch,
  consumerInfoGaps,
  detectAllergens,
  detectItemAllergens,
  formatAllergens,
  itemAllergensForDisplay,
  meatFamiliesOnMenu,
  meatOriginLines,
  normalizeAllergens,
  parseMeatOrigins,
  priceNotice,
} from "./allergens";
import type { MenuType } from "./types";

const pizza = { type: "pizza", cuisine: "pizzeria" } as const;

describe("detectAllergens — orthographe", () => {
  it("ignore accents, casse et pluriels", () => {
    expect(detectAllergens("Œufs")).toEqual(["oeufs"]);
    expect(detectAllergens("OEUF bio")).toEqual(["oeufs"]);
    expect(detectAllergens("œuf")).toEqual(["oeufs"]);
    expect(detectAllergens("Crevettes")).toEqual(["crustaces"]);
    expect(detectAllergens("Noix")).toEqual(["fruits_a_coque"]);
  });

  it("respecte les frontières de mots", () => {
    expect(detectAllergens("Marathon")).toEqual([]);
    expect(detectAllergens("Épinards")).toEqual([]);
    expect(detectAllergens("Bleu d'Auvergne")).toEqual(["lait"]);
    expect(detectAllergens("Saumon fumé")).toEqual(["poissons"]);
  });

  it("trie par numéro INCO et dédoublonne", () => {
    expect(detectAllergens("lait, œufs, gluten, lait")).toEqual(["gluten", "oeufs", "lait"]);
  });
});

describe("detectAllergens — exclusions", () => {
  it("ne prend pas pour un allergène ce qui n'en est pas", () => {
    for (const t of ["noix de coco", "noix de muscade", "lait de coco", "nouilles de riz", "farine de pois chiche", "crème de marrons", "pâte de curry"]) {
      expect(detectAllergens(t), t).toEqual([]);
    }
  });

  it("garde l'allergène caché derrière le faux", () => {
    expect(detectAllergens("noix de Saint-Jacques")).toEqual(["mollusques"]);
    expect(detectAllergens("lait d'amande")).toEqual(["fruits_a_coque"]);
    expect(detectAllergens("beurre de cacahuète")).toEqual(["arachides"]);
    expect(detectAllergens("crème de balsamique")).toEqual(["sulfites"]);
    expect(detectAllergens("œufs de saumon")).toEqual(["poissons"]);
  });
});

describe("detectAllergens — dictionnaire", () => {
  it("connaît la cuisine de pizzeria", () => {
    expect(detectAllergens("pesto")).toEqual(["lait", "fruits_a_coque"]);
    expect(detectAllergens("pignons")).toEqual([]);
    expect(detectAllergens("anchois, câpres")).toEqual(["poissons"]);
    expect(detectAllergens("fruits de mer")).toEqual(["crustaces", "mollusques"]);
    expect(detectAllergens("gorgonzola, noix")).toEqual(["lait", "fruits_a_coque"]);
  });

  it("connaît les sauces et les condiments", () => {
    expect(detectAllergens("sauce soja")).toEqual(["gluten", "soja"]);
    expect(detectAllergens("mayonnaise")).toEqual(["oeufs", "moutarde"]);
    expect(detectAllergens("tahini")).toEqual(["sesame"]);
    expect(detectAllergens("céleri rave")).toEqual(["celeri"]);
    expect(detectAllergens("lupin")).toEqual(["lupin"]);
  });

  it("ne suggère les sulfites que sur mention explicite", () => {
    expect(detectAllergens("vinaigre balsamique")).toEqual(["sulfites"]);
    expect(detectAllergens("vinaigre")).toEqual([]);
    expect(detectAllergens("bière")).toEqual(["gluten"]);
  });
});

describe("detectAllergens — négations", () => {
  it("« sans » annule dans son segment, et l'implicite du type", () => {
    expect(detectAllergens("Pâte sans gluten", pizza)).toEqual([]);
    expect(detectAllergens("Tomate, mozzarella sans lactose", pizza)).toEqual(["gluten"]);
    expect(detectAllergens("Mozzarella, sans œuf")).toEqual(["lait"]);
  });

  it("une négation attachée à un ingrédient ne couvre pas les autres", () => {
    expect(detectAllergens("Pâte sans gluten, pain à l'ail")).toEqual(["gluten"]);
  });

  it("une négation posée seule porte sur tout le plat", () => {
    expect(detectAllergens("Mozzarella, sans lactose")).toEqual([]);
    expect(detectAllergens("Sans gluten, tomate, mozzarella", pizza)).toEqual(["lait"]);
  });

  it("vegan et végétarien annulent ce qu'ils promettent", () => {
    expect(detectAllergens("Burger vegan, steak de soja", { type: "pizza", cuisine: "burger" })).toEqual(["gluten", "soja"]);
    expect(detectAllergens("Salade végétarienne, sauce césar")).toEqual(["oeufs", "lait"]);
  });
});

describe("detectAllergens — implicites par cuisine", () => {
  it("le produit principal porte sa pâte, son bun, sa tortilla", () => {
    expect(detectAllergens("", pizza)).toEqual(["gluten"]);
    expect(detectAllergens("", { type: "pizza", cuisine: "burger" })).toEqual(["gluten"]);
    expect(detectAllergens("", { type: "pizza", cuisine: "tacos" })).toEqual(["gluten"]);
    expect(detectAllergens("", { type: "pizza", cuisine: "asiatique" })).toEqual([]);
    expect(detectAllergens("", { type: "pizza", cuisine: "sain" })).toEqual([]);
    expect(detectAllergens("", { type: "plat", cuisine: "pizzeria" })).toEqual([]);
  });

  it("le nom de l'article compte", () => {
    expect(detectItemAllergens({ name: "Fromage", ingredients: "", type: "supplement" as MenuType })).toEqual(["lait"]);
    expect(detectItemAllergens({ name: "Vin rouge", ingredients: "", type: "boisson" as MenuType })).toEqual(["sulfites"]);
    expect(detectItemAllergens({ name: "Tiramisu", ingredients: "", type: "dessert" as MenuType })).toEqual(["gluten", "oeufs", "lait"]);
  });
});

describe("normalizeAllergens / formatAllergens", () => {
  it("nettoie un jsonb sale", () => {
    expect(normalizeAllergens(["lait", "lait", "gluten", "xxx", 3, null])).toEqual(["gluten", "lait"]);
    expect(normalizeAllergens("pas un tableau")).toEqual([]);
  });

  it("formate court ou long", () => {
    expect(formatAllergens(["lait", "gluten", "oeufs"])).toBe("gluten, œufs, lait");
    expect(formatAllergens(["lait", "gluten"], "long")).toBe("Céréales contenant du gluten · Lait (y compris lactose)");
  });
});

describe("allergensPatch — la convention serveur", () => {
  it("à la création sans liste, pose la détection non confirmée", () => {
    expect(allergensPatch({ name: "Reine", ingredients: "Tomate, mozzarella, jambon", type: "pizza" }, { cuisine: "pizzeria", isCreate: true })).toEqual({
      allergens: ["gluten", "lait"],
      allergens_confirmed_at: null,
    });
  });

  it("normalise la liste fournie et date la confirmation", () => {
    const now = new Date("2026-09-22T10:00:00Z");
    expect(allergensPatch({ allergens: ["lait", "lait", "zz"], allergens_confirmed: true }, { isCreate: false, now })).toEqual({
      allergens: ["lait"],
      allergens_confirmed_at: "2026-09-22T10:00:00.000Z",
    });
    expect(allergensPatch({ allergens: [], allergens_confirmed: false }, { isCreate: false })).toEqual({ allergens: [], allergens_confirmed_at: null });
  });

  it("ne touche à rien quand le patch ne parle pas d'allergènes", () => {
    const out = allergensPatch({ dispo: false } as Record<string, unknown>, { isCreate: false });
    expect(out).toEqual({});
    expect("allergens_confirmed" in out).toBe(false);
  });
});

describe("itemAllergensForDisplay", () => {
  it("rien tant que ce n'est pas relu, la liste (même vide) ensuite", () => {
    expect(itemAllergensForDisplay({ allergens: ["lait"], allergens_confirmed_at: null })).toBeNull();
    expect(itemAllergensForDisplay({ allergens: [], allergens_confirmed_at: "2026-09-22T10:00:00Z" })).toEqual([]);
    expect(itemAllergensForDisplay({ allergens: ["lait", "gluten"], allergens_confirmed_at: "2026-09-22T10:00:00Z" })).toEqual(["gluten", "lait"]);
  });
});

describe("prix et viandes", () => {
  it("« service compris » seulement avec du service en salle", () => {
    expect(priceNotice({ modes: { emporter: true, place: true, livraison: false } })).toBe("Prix nets TTC, service compris");
    expect(priceNotice({ modes: { emporter: true, livraison: true } })).toBe("Prix TTC");
  });

  it("parse les origines et les rend dans l'ordre des familles", () => {
    expect(parseMeatOrigins({ bovine: " France ", porcine: "", xxx: "y", volaille: 3 })).toEqual({ bovine: "France" });
    expect(parseMeatOrigins(null)).toEqual({});
    expect(meatOriginLines({ porcine: "UE", bovine: "France" }).map((l) => `${l.label} : ${l.origin}`)).toEqual(["Bœuf : France", "Porc : UE"]);
  });

  it("devine les viandes servies", () => {
    const menu = [
      { name: "Reine", ingredients: "Tomate, mozzarella, jambon", type: "pizza" as MenuType, dispo: true },
      { name: "Poulet curry", ingredients: "", type: "pizza" as MenuType, dispo: true },
      { name: "Bolognaise", ingredients: "Viande hachée", type: "plat" as MenuType, dispo: false },
    ];
    expect(meatFamiliesOnMenu(menu)).toEqual(["porcine", "volaille"]);
  });
});

describe("consumerInfoGaps", () => {
  const item = (over: Partial<{ name: string; ingredients: string; dispo: boolean; allergens_confirmed_at: string | null }> = {}) => ({
    name: "Margherita",
    ingredients: "Tomate, mozzarella",
    type: "pizza" as MenuType,
    dispo: true,
    allergens_confirmed_at: "2026-09-22T10:00:00Z",
    ...over,
  });

  it("rien à signaler quand tout est relu et les viandes renseignées", () => {
    expect(consumerInfoGaps({ meatOrigins: { porcine: "France" } }, [item(), item({ ingredients: "Jambon" })])).toEqual([]);
  });

  it("compte les articles disponibles jamais relus, au singulier comme au pluriel", () => {
    expect(consumerInfoGaps({ meatOrigins: {} }, [item({ allergens_confirmed_at: null })])).toEqual(["1 article sans allergènes confirmés"]);
    expect(
      consumerInfoGaps({ meatOrigins: {} }, [item({ allergens_confirmed_at: null }), item({ allergens_confirmed_at: null }), item({ allergens_confirmed_at: null }), item({ allergens_confirmed_at: null, dispo: false })]),
    ).toEqual(["3 articles sans allergènes confirmés"]);
  });

  it("réclame l'origine des viandes que la carte semble servir", () => {
    expect(consumerInfoGaps({ meatOrigins: {} }, [item({ ingredients: "Tomate, jambon, poulet" })])).toEqual(["origine des viandes (porc, volaille)"]);
    expect(consumerInfoGaps({ meatOrigins: { porcine: "UE" } }, [item({ ingredients: "Tomate, jambon, poulet" })])).toEqual(["origine des viandes (volaille)"]);
  });
});
