import { describe, expect, it } from "vitest";
import { BURGER_MAX_LAYERS, burgerUnits, planBurgerLayers, resolveBurgerIngredient } from "./burger-3d";

const role = (label: string) => resolveBurgerIngredient(label).role;
const visual = (label: string) => resolveBurgerIngredient(label).visual;
const kinds = (text: string) => planBurgerLayers(text).map((l) => `${l.kind}:${l.label}`);

describe("resolveBurgerIngredient — la place et le dessin de chaque ingrédient", () => {
  it("range chaque ingrédient à sa place dans la pile", () => {
    expect(role("Pain brioché")).toBe("bread");
    expect(role("Steak haché")).toBe("patty");
    expect(role("Galette pois chiches & betterave")).toBe("patty");
    expect(role("Cheddar affiné")).toBe("cheese");
    expect(role("Sauce barbecue")).toBe("sauce");
    expect(role("Salade")).toBe("under");
    expect(role("Tomates")).toBe("under");
    expect(role("Oignons rouges")).toBe("under");
    expect(role("Pickles")).toBe("under");
    expect(role("Bacon fumé croustillant")).toBe("over");
    expect(role("Œuf")).toBe("over");
  });

  it("cuits, frits ou confits, les oignons passent sur le steak ; les frites ne sont pas dans le burger", () => {
    expect(role("Oignons frits")).toBe("over");
    expect(role("Oignons fondus")).toBe("over");
    expect(visual("Onion rings")).toMatchObject({ id: "onion-rings", shape: "rings" });
    expect(visual("Oignons rings")).toMatchObject({ id: "onion-rings" });
    expect(role("Frites maison")).toBe("skip");
    expect(role("Sel")).toBe("skip");
  });

  it("une sauce qui porte un nom de fromage reste une sauce ; un fromage frais s'étale", () => {
    expect(visual("Sauce cheddar")).toMatchObject({ shape: "spread", id: "cheese-sauce" });
    expect(visual("Cream cheese")).toMatchObject({ shape: "spread", id: "cream-cheese" });
    expect(visual("Ketchup maison")).toMatchObject({ shape: "spread", id: "ketchup" });
    expect(visual("Sauce maison")).toMatchObject({ shape: "spread", id: "burger-sauce" });
  });

  it("le steak : pané, effiloché, végétal, doublé", () => {
    expect(visual("Poulet fermier pané")).toMatchObject({ id: "chicken-crispy", shape: "crispy" });
    expect(visual("Filet de cabillaud")).toMatchObject({ id: "fish", shape: "crispy" });
    expect(visual("Porc effiloché")).toMatchObject({ id: "pulled", shape: "pulled" });
    expect(visual("Galette pois chiches & betterave")).toMatchObject({ id: "veggie-beet", shape: "patty" });
    expect(visual("Double steak smashé")).toMatchObject({ id: "smash", count: 2 });
    expect(visual("Deux steaks")).toMatchObject({ id: "beef", count: 2 });
    expect(visual("Steak 150 g")).toMatchObject({ id: "beef", count: 1 });
    // « Steak ou poulet au choix » : la première proposition fait foi.
    expect(visual("Steak ou poulet au choix")).toMatchObject({ id: "beef" });
  });

  it("les fromages fondent en tranche ; chèvre et parmesan gardent les pièces de la pizza", () => {
    expect(visual("Cheddar")).toMatchObject({ shape: "slice", id: "cheddar" });
    expect(visual("Double cheddar")).toMatchObject({ shape: "slice", count: 2 });
    expect(visual("Bleu d'Auvergne")).toMatchObject({ shape: "slice", id: "blue" });
    expect(visual("Raclette")).toMatchObject({ shape: "slice", id: "raclette" });
    expect(visual("Chèvre frais")).toMatchObject({ shape: "pieces", id: "chevre" });
  });

  it("le pain : sésame par défaut, brioché sans graines, noir au charbon", () => {
    expect(visual("Pain burger")).toMatchObject({ id: "bun", shape: "bun" });
    expect(visual("Pain brioché")).toMatchObject({ id: "brioche" });
    expect(visual("Pain brioché").colors).toHaveLength(2);
    expect(visual("Bun au charbon")).toMatchObject({ id: "bun-black" });
  });

  it("le reste : les pièces de la pizza, reconnues ou génériques", () => {
    expect(visual("Champignons poêlés")).toMatchObject({ shape: "pieces", id: "mushroom" });
    expect(visual("Jalapeños")).toMatchObject({ shape: "pieces", id: "jalapeno" });
    expect(visual("Miel de châtaignier")).toMatchObject({ shape: "pieces", id: "honey" });
    expect(visual("Chips de panais")).toMatchObject({ shape: "pieces", generic: true });
  });
});

describe("burgerUnits", () => {
  it("coupe aux virgules, aux tirets d'incise et aux « & », sauf dans un steak ou un pain", () => {
    expect(burgerUnits("Pain burger, salade, avocat — steak ou poulet au choix")).toEqual(["Pain burger", "salade", "avocat", "steak ou poulet au choix"]);
    expect(burgerUnits("Galette pois chiches & betterave, tomates & oignons")).toEqual(["Galette pois chiches & betterave", "tomates", "oignons"]);
    expect(burgerUnits("Moutarde/miel")).toEqual(["Moutarde", "miel"]);
  });
});

describe("planBurgerLayers — le montage", () => {
  it("monte le burger, quel que soit l'ordre de la fiche : pain, sauce, crudités, steak, fromage, garnitures, pain", () => {
    expect(kinds("Steak, bacon fumé croustillant, cheddar, sauce barbecue, tomates, salade")).toEqual([
      "bun:Pain",
      "sauce:Sauce barbecue",
      "topping:Salade",
      "topping:Tomates",
      "patty:Steak",
      "cheese:Cheddar",
      "topping:Bacon fumé croustillant",
      "bun:Pain",
    ]);
  });

  it("le pain de la fiche dessous et dessus ; les sauces en une couche", () => {
    const layers = planBurgerLayers("Pain brioché, steak, ketchup, moutarde");
    expect(layers[0]).toMatchObject({ kind: "bun", label: "Pain brioché" });
    expect(layers[layers.length - 1]).toMatchObject({ kind: "bun", label: "Pain brioché" });
    expect(layers[1]).toMatchObject({ kind: "sauce", label: "Ketchup & moutarde", parts: ["Ketchup", "Moutarde"] });
  });

  it("chaque couche porte ses ingrédients et sa pastille", () => {
    const [bun, patty] = planBurgerLayers("Steak");
    expect(bun).toMatchObject({ parts: ["Pain"], color: "#c98035" });
    expect(patty).toMatchObject({ kind: "patty", parts: ["Steak"], color: "#6e3b22" });
  });

  it("au-delà de huit couches, les crudités puis les garnitures du dessus se regroupent", () => {
    const layers = planBurgerLayers("Pain burger, salade, tomates, oignons, pickles, steak, cheddar, bacon, œuf, sauce maison");
    expect(layers.length).toBeLessThanOrEqual(BURGER_MAX_LAYERS);
    expect(layers.map((l) => l.label)).toEqual(["Pain burger", "Sauce maison", "Salade, tomates, oignons & pickles", "Steak", "Cheddar", "Bacon", "Œuf", "Pain burger"]);
    const busy = planBurgerLayers("Salade, tomates, oignons, steak, cheddar, bacon, œuf, champignons, oignons frits, jalapeños, ketchup");
    expect(busy.length).toBeLessThanOrEqual(BURGER_MAX_LAYERS);
    expect(busy.at(-2)).toMatchObject({ kind: "topping", parts: ["Bacon", "Œuf", "Champignons", "Oignons frits", "Jalapeños"] });
  });

  it("sans rien entre les pains, il ne reste que les pains", () => {
    expect(planBurgerLayers("Pain brioché, frites")).toHaveLength(2);
    expect(planBurgerLayers("")).toHaveLength(2);
  });
});
