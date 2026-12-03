import { describe, expect, it } from "vitest";
import { SALAD_MAX_LAYERS, planSaladLayers, resolveSaladBed, resolveSaladIngredient, resolveSaladLayer } from "./salad-3d";

const kinds = (text: string, name = "") => planSaladLayers(text, name).map((l) => `${l.kind}:${l.label}`);
const id = (label: string, kind: "cheese" | "topping" | "sauce" = "topping") => resolveSaladIngredient(label, kind).id;

describe("resolveSaladBed — le lit", () => {
  it("des feuilles, des grains ou des pâtes", () => {
    expect(resolveSaladBed("Mesclun")).toMatchObject({ id: "lettuce", kind: "leaves" });
    expect(resolveSaladBed("Roquette")).toMatchObject({ id: "rocket", kind: "leaves" });
    expect(resolveSaladBed("Jeunes pousses")).toMatchObject({ id: "spinach", kind: "leaves" });
    expect(resolveSaladBed("Riz vinaigré")).toMatchObject({ id: "rice", kind: "grain" });
    expect(resolveSaladBed("Riz complet")).toMatchObject({ id: "brown-rice" });
    expect(resolveSaladBed("Quinoa")).toMatchObject({ kind: "grain" });
    expect(resolveSaladBed("Lentilles vertes")).toMatchObject({ id: "lentils" });
    expect(resolveSaladBed("Penne")).toMatchObject({ kind: "pasta" });
    expect(resolveSaladBed("Poulet grillé")).toBeNull();
  });
});

describe("resolveSaladIngredient — ce qui change dans une salade", () => {
  it("l'œuf est dur, la mozzarella en tranches, le poulet en aiguillettes, le chèvre chaud sur sa tartine", () => {
    expect(id("Œuf dur")).toBe("egg-half");
    expect(id("Œuf mollet")).toBe("egg-half");
    expect(id("Œuf au plat")).toBe("egg");
    expect(id("Mozzarella di bufala", "cheese")).toBe("mozzarella-slice");
    expect(id("Billes de mozzarella", "cheese")).toBe("mozzarella-pearls");
    expect(id("Poulet grillé")).toBe("chicken-strip");
    expect(id("Chèvre chaud", "cheese")).toBe("warm-goat");
    expect(id("Thon frais")).toBe("tuna-cubes");
    expect(id("Saumon mariné")).toBe("salmon-cubes");
    expect(id("Dés de comté", "cheese")).toBe("cheese-cubes");
  });

  it("le reste vient du dictionnaire de la pizza, enrichi de ce qu'on trouve dans les bowls", () => {
    expect(id("Tomates cerises")).toBe("cherry-tomato");
    expect(id("Croûtons")).toBe("crouton");
    expect(id("Concombre")).toBe("cucumber");
    expect(id("Carottes râpées")).toBe("carrot");
    expect(id("Pois chiches rôtis")).toBe("chickpeas");
    expect(id("Patate douce")).toBe("sweet-potato");
    expect(id("Edamame")).toBe("edamame");
    expect(id("Légumes rôtis du moment")).toBe("roasted-veg");
    expect(id("Oignon frit")).toBe("fried-onion");
  });

  it("l'assaisonnement est un filet, à sa couleur ; une vinaigrette inconnue est dorée", () => {
    expect(resolveSaladIngredient("Sauce César", "sauce")).toMatchObject({ id: "creamy", shape: "drizzle" });
    expect(resolveSaladIngredient("Vinaigrette balsamique", "sauce")).toMatchObject({ id: "balsamic", shape: "drizzle" });
    expect(resolveSaladIngredient("Sauce yuzu", "sauce")).toMatchObject({ id: "citrus" });
    expect(resolveSaladIngredient("Vinaigrette maison", "sauce")).toMatchObject({ id: "vinaigrette", colors: ["#c9a13b"] });
    // Une base de pizza citée dans une salade : un filet, pas un disque nappé.
    expect(resolveSaladIngredient("Crème fraîche", "topping").shape).toBe("drizzle");
  });
});

describe("planSaladLayers — le plan", () => {
  it("le lit d'abord, les garnitures dans l'ordre de la fiche, l'assaisonnement en dernier", () => {
    expect(kinds("Vinaigrette maison, mesclun, tomates cerises, mozzarella, basilic")).toEqual([
      "bed:Mesclun",
      "topping:Tomates cerises",
      "cheese:Mozzarella",
      "topping:Basilic",
      "sauce:Vinaigrette maison",
    ]);
  });

  it("des feuilles s'ajoutent au lit ; sur des grains, elles deviennent garniture", () => {
    expect(planSaladLayers("Mesclun, roquette, noix")[0]).toMatchObject({ kind: "bed", label: "Mesclun & roquette", parts: ["Mesclun", "Roquette"] });
    expect(kinds("Quinoa, poulet fermier, kale, sauce tahini")).toEqual(["bed:Quinoa", "topping:Poulet fermier", "topping:Kale", "sauce:Sauce tahini"]);
  });

  it("sans lit nommé : « Salade » — du riz pour un poke", () => {
    expect(planSaladLayers("Poulet grillé, parmesan, croûtons, sauce César", "Salade César")[0]).toMatchObject({ kind: "bed", label: "Salade" });
    expect(planSaladLayers("Saumon, avocat", "Poke saumon")[0]).toMatchObject({ kind: "bed", label: "Riz" });
  });

  it("l'huile et le sel ne font pas de couche ; les sauces se regroupent", () => {
    expect(kinds("Salade, tomates, huile d'olive, sel, vinaigre balsamique, sauce moutarde")).toEqual(["bed:Salade", "topping:Tomates", "sauce:Vinaigre balsamique & sauce moutarde"]);
  });

  it("au-delà de six couches : les fromages, puis les dernières garnitures fusionnent — l'assaisonnement reste dessus", () => {
    const layers = planSaladLayers("Salade, tomates, mozzarella, feta, olives, concombre, oignons rouges, poivrons, vinaigrette");
    expect(layers).toHaveLength(SALAD_MAX_LAYERS);
    expect(layers.map((l) => l.label)).toEqual(["Salade", "Tomates", "Mozzarella & feta", "Olives", "Concombre, oignons rouges & poivrons", "Vinaigrette"]);
    expect(layers[4].parts).toEqual(["Concombre", "Oignons rouges", "Poivrons"]);
  });

  it("chaque couche se dessine ingrédient par ingrédient, le lit à part", () => {
    const [bed, cheeses] = planSaladLayers("Salade, mozzarella, feta, tomates, olives, concombre, poivrons, vinaigrette");
    expect(resolveSaladLayer(bed)).toEqual([]);
    expect(resolveSaladLayer(cheeses).map((v) => v.id)).toEqual(["mozzarella-slice", "feta"]);
  });
});
