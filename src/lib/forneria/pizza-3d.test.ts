import { describe, expect, it } from "vitest";
import { VIEW3D_MAX_LAYERS, classifyIngredient, pizzaForm, planPizzaLayers, splitIngredients } from "./pizza-3d";

describe("splitIngredients", () => {
  it("découpe sur virgules, points médians et « et », en nettoyant les espaces", () => {
    expect(splitIngredients("Tomate,  mozzarella · jambon et champignons ")).toEqual(["Tomate", "mozzarella", "jambon", "champignons"]);
    expect(splitIngredients("")).toEqual([]);
  });
});

describe("classifyIngredient", () => {
  it("reconnaît fromages, bases et garnitures, accents ou non", () => {
    expect(classifyIngredient("Mozzarella")).toBe("cheese");
    expect(classifyIngredient("chèvre")).toBe("cheese");
    expect(classifyIngredient("Fior di latte")).toBe("cheese");
    expect(classifyIngredient("Tomate San Marzano")).toBe("sauce");
    expect(classifyIngredient("Crème de truffe")).toBe("sauce");
    expect(classifyIngredient("Sauce barbecue")).toBe("sauce");
    expect(classifyIngredient("jambon blanc")).toBe("topping");
    expect(classifyIngredient("tomates cerises")).toBe("topping");
    expect(classifyIngredient("basilic frais")).toBe("topping");
  });

  it("ignore huile, sel, poivre et la mention de la pâte", () => {
    expect(classifyIngredient("huile d'olive")).toBe("skip");
    expect(classifyIngredient("un filet d'huile d'olive")).toBe("skip");
    expect(classifyIngredient("Pâte fine")).toBe("skip");
    expect(classifyIngredient("fleur de sel")).toBe("skip");
  });
});

describe("planPizzaLayers", () => {
  it("met la pâte en premier puis les couches dans l'ordre de la fiche", () => {
    expect(planPizzaLayers("Tomate San Marzano, fior di latte, basilic frais, huile d'olive")).toEqual([
      { label: "Pâte", kind: "dough" },
      { label: "Tomate San Marzano", kind: "sauce" },
      { label: "Fior di latte", kind: "cheese" },
      { label: "Basilic frais", kind: "topping" },
    ]);
  });

  it("une base citée après les garnitures est un filet : garniture", () => {
    const layers = planPizzaLayers("Tomate, mozzarella, ventricina piquante, un filet de miel, sauce piquante");
    expect(layers.map((l) => `${l.kind}:${l.label}`)).toEqual([
      "dough:Pâte",
      "sauce:Tomate",
      "cheese:Mozzarella",
      "topping:Ventricina piquante",
      "topping:Un filet de miel",
      "topping:Sauce piquante",
    ]);
  });

  it("remonte la base même citée après un fromage ? non : seule une base avant tout solide compte", () => {
    // « Mozzarella, crème » : la crème arrive après un fromage → garniture (nappage).
    expect(planPizzaLayers("Mozzarella, crème fraîche").map((l) => l.kind)).toEqual(["dough", "cheese", "topping"]);
  });

  it("regroupe d'abord les fromages quand la pile déborde", () => {
    const layers = planPizzaLayers("Tomate, mozzarella, gorgonzola, jambon, champignons, olives, artichauts");
    expect(layers).toHaveLength(VIEW3D_MAX_LAYERS);
    expect(layers.map((l) => l.label)).toEqual(["Pâte", "Tomate", "Mozzarella & gorgonzola", "Jambon", "Champignons", "Olives & artichauts"]);
    expect(layers[2].kind).toBe("cheese");
    expect(layers[5].kind).toBe("topping");
  });

  it("fusionne les dernières garnitures en une seule couche quand ça déborde encore", () => {
    const layers = planPizzaLayers("Tomate, mozzarella, a, b, c, d, e, f");
    expect(layers).toHaveLength(VIEW3D_MAX_LAYERS);
    expect(layers[5].label).toBe("C, d, e & f");
  });

  it("la tomate qualifiée en tête de liste reste la base (relevé sur de vraies cartes)", () => {
    expect(planPizzaLayers("Tomates San Marzano DOP, mozzarella fior di latte, basilic frais.").map((l) => l.kind)).toEqual(["dough", "sauce", "cheese", "topping"]);
  });

  it("les mentions qui ne sont pas des ingrédients ne font pas de couche", () => {
    const labels = (text: string) => planPizzaLayers(text).map((l) => l.label);
    expect(labels("Crème fraiche, mozzarella, Oignons rouges et à la sortie du four, Jambon blanc supérieur")).toEqual([
      "Pâte",
      "Crème fraiche",
      "Mozzarella",
      "Oignons rouges",
      "Jambon blanc supérieur",
    ]);
    expect(labels("En forme d'étoile, tomate San Marzano, mozzarella")).toEqual(["Pâte", "Tomate San Marzano", "Mozzarella"]);
    expect(labels("Chausson farci, sauce tomate, jambon")).toEqual(["Pâte", "Sauce tomate", "Jambon"]);
    expect(labels("NAPOLITAINE OU REINE - 26 CM")).toEqual(["Pâte"]);
    expect(labels("vous pouvez avoir 2 parfums par plaque, coupée en 24 ou 48 morceaux, à commander 48h avant")).toEqual(["Pâte"]);
  });

  it("sans ingrédient exploitable, il ne reste que la pâte", () => {
    expect(planPizzaLayers("huile d'olive, sel")).toEqual([{ label: "Pâte", kind: "dough" }]);
  });
});

describe("pizzaForm", () => {
  it("reconnaît un calzone au nom ou aux ingrédients (relevés sur de vraies cartes)", () => {
    expect(pizzaForm({ name: "Calzone", ingredients: "Sauce tomate, mozzarella, jambon" })).toBe("calzone");
    expect(pizzaForm({ name: "CALZONE", ingredients: "sauce tomate, mozzarella, jambon, champignons, oeuf en chausson" })).toBe("calzone");
    expect(pizzaForm({ name: "Le Chausson", ingredients: "Chausson farci, sauce tomate, mozzarella" })).toBe("calzone");
    expect(pizzaForm({ name: "Reine", ingredients: "Tomate, mozzarella, jambon" })).toBe("pizza");
  });
});
