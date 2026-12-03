import { describe, expect, it } from "vitest";
import { planView3d, view3dDish, view3dLayerIngredients, view3dReady } from "./view-3d";

describe("view3dDish — quel plat dessiner", () => {
  it("le produit principal d'une pizzeria est une pizza, même la « Burger » (relevé sur une vraie carte)", () => {
    expect(view3dDish({ name: "Reine", ingredients: "Tomate, mozzarella, jambon", type: "pizza" }, "pizzeria")).toBe("pizza");
    expect(view3dDish({ name: "Burger", ingredients: "Base tomate, mozza, viande hachée, tomates fraîches, sauce cheddar, cornichons", type: "pizza" }, "pizzeria")).toBe("pizza");
    // Sans cuisine (appels historiques) : une pizzeria.
    expect(view3dDish({ name: "Reine", ingredients: "Tomate, mozzarella" })).toBe("pizza");
  });

  it("le produit principal d'une burgerie est un burger", () => {
    expect(view3dDish({ name: "Bacon Stack", ingredients: "Steak, bacon fumé croustillant, cheddar, sauce barbecue", type: "pizza" }, "burger")).toBe("burger");
    expect(view3dDish({ name: "Crispy Chicken", ingredients: "Poulet fermier pané, coleslaw, cheddar, sauce ranch", type: "pizza" }, "burger")).toBe("burger");
  });

  it("ailleurs, le nom décide : un burger dans les plats d'une pizzeria", () => {
    const plat = { ingredients: "Pain burger, salade, tomates, oignons, avocat — steak ou poulet au choix", type: "plat" };
    expect(view3dDish({ ...plat, name: "Burger Avocado" }, "pizzeria")).toBe("burger");
    expect(view3dDish({ name: "Cheeseburger", ingredients: "Steak, cheddar", type: "plat" }, "tacos")).toBe("burger");
    expect(view3dDish({ name: "Chili Smash", ingredients: "Steak, jalapeños", type: "entree" }, "pizzeria")).toBe("burger");
  });

  it("un pain à burger dans la fiche suffit, où que l'article soit rangé — pas le « bun » d'un bo bun", () => {
    expect(view3dDish({ name: "Le Montagnard", ingredients: "Pain burger, steak, raclette", type: "plat" }, "pizzeria")).toBe("burger");
    expect(view3dDish({ name: "L'Américain", ingredients: "Bun brioché, steak haché, cheddar", type: "pizza" }, "pizzeria")).toBe("burger");
    expect(view3dDish({ name: "Nouilles sautées", ingredients: "Vermicelles, bo bun, bœuf", type: "plat" }, "asiatique")).toBeNull();
  });

  it("ce qui s'annonce pizza n'est jamais un burger (une burgerie qui vend des pizzas)", () => {
    expect(view3dDish({ name: "4 FROMAGES", ingredients: "sauce tomate, mozzarella, emmental, gorgonzola", type: "pizza" }, "burger")).toBeNull();
    expect(view3dDish({ name: "BURGER", ingredients: "sauce tomate, oignons frits, boeuf, mozzarella, cheddar", type: "pizza" }, "burger")).toBeNull();
    expect(view3dDish({ name: "Pizza burger", ingredients: "Steak, cheddar", type: "plat" }, "pizzeria")).toBeNull();
  });

  it("les salades et les bowls, par leur nom", () => {
    expect(view3dDish({ name: "Salade César", ingredients: "Poulet grillé, parmesan, croûtons", type: "entree" }, "pizzeria")).toBe("salad");
    expect(view3dDish({ name: "Petite salade verte", ingredients: "Jeunes pousses, vinaigrette", type: "side" }, "sain")).toBe("salad");
    expect(view3dDish({ name: "Buddha bowl", ingredients: "Quinoa, pois chiches rôtis", type: "pizza" }, "sain")).toBe("salad");
    expect(view3dDish({ name: "Poké saumon", ingredients: "Riz, saumon", type: "pizza" }, "asiatique")).toBe("salad");
    expect(view3dDish({ name: "César revisitée", ingredients: "Sucrine, poulet grillé, parmesan", type: "pizza" }, "sain")).toBe("salad");
    expect(view3dDish({ name: "Salade de fruits de mer", ingredients: "Crevettes, calamars, salade", type: "plat" }, "pizzeria")).toBe("salad");
    // Une burgerie a aussi ses salades.
    expect(view3dDish({ name: "Salade du chef", ingredients: "Salade, poulet", type: "pizza" }, "burger")).toBe("salad");
  });

  it("ni les wraps César, ni la salade de fruits, ni les desserts, boissons et suppléments", () => {
    expect(view3dDish({ name: "Wrap César", ingredients: "Poulet, salade, parmesan", type: "plat" }, "pizzeria")).toBeNull();
    expect(view3dDish({ name: "Salade de fruits", ingredients: "Fruits frais", type: "entree" }, "pizzeria")).toBeNull();
    expect(view3dDish({ name: "Burger au Nutella", ingredients: "Brioche, Nutella", type: "dessert" }, "burger")).toBeNull();
    expect(view3dDish({ name: "Coca", ingredients: "", type: "boisson" }, "burger")).toBeNull();
    expect(view3dDish({ name: "Supplément bacon", ingredients: "Bacon", type: "supplement" }, "burger")).toBeNull();
    // Un plat sans nom de burger ni de salade : rien.
    expect(view3dDish({ name: "Lasagnes", ingredients: "Bœuf, béchamel", type: "plat" }, "pizzeria")).toBeNull();
    expect(view3dDish({ name: "Velouté du jour", ingredients: "Légumes de saison", type: "pizza" }, "sain")).toBeNull();
  });
});

describe("view3dReady", () => {
  it("propose les couches d'une pizza activée qui a au moins un ingrédient", () => {
    expect(view3dReady({ view3d_enabled: true, ingredients: "Tomate, mozzarella" })).toEqual({
      layers: [
        { label: "Pâte", kind: "dough" },
        { label: "Tomate", kind: "sauce" },
        { label: "Mozzarella", kind: "cheese" },
      ],
      form: "pizza",
    });
    expect(view3dReady({ view3d_enabled: true, name: "Calzone", ingredients: "Tomate, mozzarella" })?.form).toBe("calzone");
  });

  it("dans une burgerie, le même produit principal est un burger ; une entrée de pizzeria n'a rien", () => {
    const item = { view3d_enabled: true, ingredients: "Steak, cheddar", type: "pizza" };
    expect(view3dReady(item, "pizzeria")?.form).toBe("pizza");
    expect(view3dReady(item, "burger")?.form).toBe("burger");
    expect(view3dReady({ ...item, type: "entree" }, "pizzeria")).toBeNull();
  });

  it("burgers et salades : le plan de leur plat", () => {
    const burger = view3dReady({ view3d_enabled: true, name: "Burger Cheese", type: "plat", ingredients: "Steak, cheddar" }, "pizzeria");
    expect(burger?.form).toBe("burger");
    expect(burger?.layers.map((l) => l.kind)).toEqual(["bun", "patty", "cheese", "bun"]);
    const salad = view3dReady({ view3d_enabled: true, name: "Salade César", type: "entree", ingredients: "Poulet grillé, parmesan" }, "pizzeria");
    expect(salad?.form).toBe("salad");
    expect(salad?.layers[0]).toMatchObject({ kind: "bed", label: "Salade" });
  });

  it("rien si l'option est coupée ou s'il n'y a rien à empiler (un burger : rien entre ses pains)", () => {
    expect(view3dReady({ view3d_enabled: false, ingredients: "Tomate, mozzarella" })).toBeNull();
    expect(view3dReady({ view3d_enabled: true, ingredients: "" })).toBeNull();
    expect(view3dReady({ view3d_enabled: true, ingredients: "huile d'olive, sel" })).toBeNull();
    expect(view3dReady({ view3d_enabled: true, name: "Burger", type: "plat", ingredients: "Pain brioché, frites" }, "pizzeria")).toBeNull();
    expect(view3dReady({ view3d_enabled: true, name: "Salade verte", type: "side", ingredients: "" }, "pizzeria")).toBeNull();
  });
});

describe("view3dLayerIngredients", () => {
  it("chaque plat dit ce qu'il sait dessiner — et signale le reste", () => {
    const burger = planView3d("burger", { ingredients: "Steak, cheddar, sauce du chef" });
    expect(burger.layers.flatMap((l) => view3dLayerIngredients(l, burger.form)).every((x) => !x.generic)).toBe(true);
    const salad = planView3d("salad", { name: "Bowl", ingredients: "Quinoa, légumes du marché" });
    const parts = salad.layers.flatMap((l) => view3dLayerIngredients(l, salad.form));
    expect(parts.find((x) => x.label === "Quinoa")).toMatchObject({ generic: false });
    expect(parts.find((x) => x.label === "Légumes du marché")).toMatchObject({ generic: true });
  });
});
