import { describe, expect, it } from "vitest";
import { DOUGH_COLOR, layerIngredients, layerSwatch, resolveIngredient, resolveLayer } from "./pizza-3d-toppings";

const id = (label: string, kind: "sauce" | "cheese" | "topping" = "topping") => resolveIngredient(label, kind).id;

describe("resolveIngredient — le dessin de chaque ingrédient", () => {
  it("reconnaît les classiques, accents, majuscules et ligatures compris", () => {
    expect(id("Burrata des Pouilles", "cheese")).toBe("burrata");
    expect(id("Fior di latte", "cheese")).toBe("mozzarella");
    expect(id("Pancetta")).toBe("pancetta");
    expect(id("Basilic frais")).toBe("basil");
    expect(id("Champignons de Paris")).toBe("mushroom");
    expect(id("Roquette")).toBe("rocket");
    expect(id("Œuf")).toBe("egg");
    expect(id("Bœuf haché")).toBe("beef");
    expect(id("Maïs")).toBe("corn");
    // Charcuteries corses et régionales.
    expect(id("Figatelli")).toBe("salami");
    expect(id("Prisuttu")).toBe("prosciutto");
    expect(id("Lardo di Colonnata")).toBe("pancetta");
  });

  it("la règle la plus précise gagne", () => {
    expect(id("Jambon cru de Parme")).toBe("prosciutto");
    expect(id("Prosciutto cotto")).toBe("ham");
    expect(id("Jambon blanc")).toBe("ham");
    expect(id("Tomates cerises")).toBe("cherry-tomato");
    expect(id("Olives vertes")).toBe("olive-green");
    expect(id("Olives noires")).toBe("olive");
    expect(id("Oignons rouges")).toBe("red-onion");
    // Pièges : un mot contenu dans un autre.
    expect(id("Saumon fumé")).toBe("salmon");
    expect(id("Cornichons")).toBe("pickle");
    expect(id("Noix de Saint-Jacques")).toBe("scallop");
    // « Copeaux » ne dit pas de quoi : c'est le mot d'après qui décide.
    expect(id("Copeaux de parmesan", "cheese")).toBe("parmesan");
    expect(id("Copeaux de truffe")).toBe("truffle");
  });

  it("les bases : couleur de la sauce, générique si inconnue", () => {
    expect(resolveIngredient("Sauce tomate San Marzano", "sauce")).toMatchObject({ id: "tomato", shape: "sauce", colors: ["#c63d26", "#db5238"] });
    expect(id("Crème fraîche", "sauce")).toBe("cream");
    expect(id("Crème de potiron", "sauce")).toBe("pumpkin");
    expect(id("Pesto", "sauce")).toBe("pesto");
    const unknown = resolveIngredient("Sauce du chef", "sauce");
    expect(unknown).toMatchObject({ shape: "sauce", generic: true });
  });

  it("une base citée après les garnitures devient un filet ou des cuillerées", () => {
    expect(resolveIngredient("Crème balsamique", "topping")).toMatchObject({ id: "balsamic", shape: "drizzle" });
    expect(resolveIngredient("Pesto", "topping")).toMatchObject({ id: "pesto", shape: "drizzle" });
    expect(resolveIngredient("Nduja", "topping")).toMatchObject({ id: "nduja", shape: "dollop" });
    expect(resolveIngredient("Un filet de miel", "topping")).toMatchObject({ id: "honey", shape: "drizzle" });
  });

  it("tient les libellés des vraies cartes : graphies, alternatives, sauces nommées après la garniture", () => {
    expect(id("Sauce tomate ou crème", "sauce")).toBe("tomato");
    expect(id("Poulet curry")).toBe("chicken");
    expect(id("N'duja")).toBe("nduja");
    expect(id("Parmégiano", "cheese")).toBe("parmesan");
    expect(id("Buratta", "cheese")).toBe("burrata");
    expect(id("Tallegio", "cheese")).toBe("raclette");
    expect(id("Jambon sec")).toBe("prosciutto");
    expect(id("Épaule de porc confite 6h")).toBe("pork");
    expect(resolveIngredient("Vinaigre balsamique", "topping")).toMatchObject({ id: "balsamic", shape: "drizzle" });
    expect(resolveIngredient("Mayo truffe", "topping")).toMatchObject({ id: "cream", shape: "drizzle" });
    expect(resolveIngredient("Sauce épicé", "topping")).toMatchObject({ id: "spicy", shape: "drizzle" });
  });

  it("sans règle : une forme générique, stable pour un même libellé", () => {
    const a = resolveIngredient("Ventrèche de thon", "topping");
    // « thon » est reconnu, même noyé dans le libellé.
    expect(a.id).toBe("tuna");
    const b = resolveIngredient("Sauté de légumes du marché", "topping");
    expect(b).toMatchObject({ id: "generic", generic: true });
    expect(resolveIngredient("Sauté de légumes du marché", "topping").colors).toEqual(b.colors);
    expect(resolveIngredient("Fromage du coin", "cheese").id).toBe("cheese");
  });
});

describe("couches", () => {
  it("une couche fusionnée garde le dessin de chaque ingrédient", () => {
    expect(layerIngredients({ label: "Olives, câpres & origan", kind: "topping" })).toEqual([
      { label: "Olives", visual: expect.objectContaining({ id: "olive" }) },
      { label: "câpres", visual: expect.objectContaining({ id: "capers" }) },
      { label: "origan", visual: expect.objectContaining({ id: "herbs" }) },
    ]);
    expect(resolveLayer({ label: "Mozzarella & gorgonzola", kind: "cheese" }).map((v) => v.id)).toEqual(["mozzarella", "gorgonzola"]);
    expect(resolveLayer({ label: "Pâte", kind: "dough" })).toEqual([]);
  });

  it("la pastille d'une couche prend la couleur de son premier ingrédient", () => {
    expect(layerSwatch({ label: "Pâte", kind: "dough" })).toBe(DOUGH_COLOR);
    expect(layerSwatch({ label: "Sauce tomate", kind: "sauce" })).toBe("#c63d26");
    expect(layerSwatch({ label: "Basilic", kind: "topping" })).toBe("#3f7a35");
  });
});
