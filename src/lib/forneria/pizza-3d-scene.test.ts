/**
 * Le dessin de la pizza, sans rendu (buildPizzaLayers) : three construit ses
 * géométries sans WebGL. On vérifie ce qu'on ne verrait qu'à l'œil : chaque
 * recette se dessine, rien ne sort de la pâte ni ne flotte sous elle, et la
 * même pizza se dessine toujours de la même façon.
 */
import type * as THREE from "three";
import { describe, expect, it } from "vitest";
import { planBurgerLayers } from "./burger-3d";
import { BURGER_RADIUS } from "./burger-3d-shapes";
import { planPizzaLayers } from "./pizza-3d";
import { buildDishLayers, buildPizzaLayers } from "./pizza-3d-scene";
import { CALZONE_FILL, CALZONE_FOLD, DOUGH_RADIUS, DOUGH_TOP, INNER_RADIUS } from "./pizza-3d-shapes";
import { planSaladLayers } from "./salad-3d";
import { BOWL_RADIUS, BOWL_RIM_Y } from "./salad-3d-shapes";

function stats(geo: THREE.BufferGeometry | null) {
  if (!geo) return null;
  const pos = geo.getAttribute("position");
  const col = geo.getAttribute("color");
  let finite = true;
  let colorsOk = !!col && col.count === pos.count;
  let maxR = 0;
  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < pos.count; i++) {
    const [x, y, z] = [pos.getX(i), pos.getY(i), pos.getZ(i)];
    if (![x, y, z].every(Number.isFinite)) finite = false;
    maxR = Math.max(maxR, Math.hypot(x, z));
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
    if (col && ![col.getX(i), col.getY(i), col.getZ(i)].every((c) => c >= 0 && c <= 1)) colorsOk = false;
  }
  return { count: pos.count, finite, colorsOk, maxR, minY, maxY };
}

// Une pizza par famille de formes : chaque recette du dictionnaire passe au moins une fois.
const PIZZAS = [
  "Sauce tomate, fior di latte, basilic frais",
  "Sauce tomate, burrata, pancetta, basilic",
  "Tomate, mozzarella, jambon blanc, champignons de Paris, olives noires",
  "Crème fraîche, mozzarella, lardons, oignons, pommes de terre, reblochon",
  "Tomate, mozzarella, jambon cru, roquette, copeaux de parmesan",
  "Tomate, gorgonzola, chèvre, emmental râpé, ricotta",
  "Tomate, mozzarella, poivrons, courgettes, aubergines, tomates cerises",
  "Crème, mozzarella, miel, noix, figues, poire",
  "Tomate, mozzarella, thon, anchois, câpres, oignons rouges",
  "Tomate, mozzarella, crevettes, calamars, moules, persil",
  "Tomate, mozzarella, œuf, artichauts, ananas, maïs",
  "Pesto, stracciatella, mortadelle, pistaches, crème balsamique",
  "Tomate, feta, poulet, kebab, piments, jalapeños",
  "Crème de truffe, scamorza, speck, truffe, épinards, pignons",
  "Tomate, mozzarella, saumon fumé, asperges, avocat, sésame",
  "Tomate, mozzarella, légumes du soleil, sauce maison",
];

describe("buildPizzaLayers", () => {
  it.each(PIZZAS)("dessine « %s » : géométries saines, dans la pâte, posées dessus", (ingredients) => {
    const layers = planPizzaLayers(ingredients);
    const built = buildPizzaLayers(layers, ingredients);
    expect(built).toHaveLength(layers.length);
    built.forEach((b, i) => {
      const s = stats(b.outlined) ?? stats(b.details);
      expect(s, `couche ${i} « ${layers[i].label} » vide`).not.toBeNull();
      for (const geo of [b.outlined, b.details]) {
        const g = stats(geo);
        if (!g) continue;
        expect(g.finite).toBe(true);
        expect(g.colorsOk).toBe(true);
        expect(g.count).toBeGreaterThan(0);
        // Rien ne dépasse la corniche ; les garnitures restent à l'intérieur (petit débord toléré).
        expect(g.maxR).toBeLessThanOrEqual((i === 0 ? DOUGH_RADIUS * 1.03 : INNER_RADIUS + 0.4) + 1e-6);
        // Posées sur la pâte, jamais dessous ; pas de pièce envolée.
        if (i > 0) expect(g.minY).toBeGreaterThanOrEqual(DOUGH_TOP - 0.03);
        expect(g.maxY).toBeLessThan(2.6);
      }
    });
  });

  it("même pizza, même dessin ; autre graine, autre disposition", () => {
    const layers = planPizzaLayers("Tomate, mozzarella, basilic");
    const first = (seed: string) => {
      const pos = buildPizzaLayers(layers, seed)[3].outlined?.getAttribute("position");
      return pos ? [pos.count, pos.getX(0), pos.getZ(0)] : null;
    };
    expect(first("Margherita")).toEqual(first("Margherita"));
    expect(first("Margherita")).not.toEqual(first("Regina"));
  });

  it("la burrata trône au centre, les garnitures suivantes la contournent", () => {
    const layers = planPizzaLayers("Tomate, burrata, pancetta");
    const [, , burrata, pancetta] = buildPizzaLayers(layers, "Burrata");
    const b = stats(burrata.outlined);
    expect(b?.maxY).toBeGreaterThan(0.9);
    // Aucune lanière ne se perche sur la boule : elles restent au ras de la sauce.
    expect(stats(pancetta.outlined)?.maxY).toBeLessThan(0.6);
  });

  it("un calzone : la garniture reste dans la demi-lune, le dessus est sur sa charnière", () => {
    const layers = planPizzaLayers("Sauce tomate, mozzarella, jambon, champignons, œuf, origan, miel");
    const built = buildPizzaLayers(layers, "Calzone", "calzone");
    const hinge = built[0].hinge;
    expect(hinge?.outlined).toBeTruthy();
    expect(stats(hinge?.outlined ?? null)?.finite).toBe(true);
    // Recentré sur la pliure : le dessus part de l'axe (y ≈ 0) et monte en dôme.
    expect(stats(hinge?.outlined ?? null)?.minY).toBeGreaterThan(-0.05);
    expect(stats(hinge?.outlined ?? null)?.maxY).toBeGreaterThan(0.8);
    let minZ = Infinity;
    let maxR = 0;
    for (const b of built.slice(1)) {
      for (const geo of [b.outlined, b.details]) {
        if (!geo) continue;
        const pos = geo.getAttribute("position");
        for (let i = 0; i < pos.count; i++) {
          minZ = Math.min(minZ, pos.getZ(i));
          maxR = Math.max(maxR, Math.hypot(pos.getX(i), pos.getZ(i)));
        }
      }
    }
    // Côté garni (z > 0), jamais sur la moitié qui se rabat, et dans le rayon de la garniture.
    expect(minZ).toBeGreaterThan(CALZONE_FOLD - 0.45);
    expect(maxR).toBeLessThan(CALZONE_FILL + 0.5);
    // La pizza, elle, n'a pas de charnière.
    expect(buildPizzaLayers(layers, "Calzone")[0].hinge).toBeUndefined();
  });
});

// Un burger par famille de formes : pains, steaks, fromages, crudités, garnitures.
const BURGERS = [
  "Double steak smashé, cheddar affiné, oignons, pickles, sauce club",
  "Pain brioché, steak, bacon fumé croustillant, cheddar, sauce barbecue, salade, tomates",
  "Poulet fermier pané, coleslaw, cheddar, sauce ranch",
  "Galette pois chiches & betterave, chèvre, roquette, sauce herbes, guacamole",
  "Bun au charbon, porc effiloché, oignons rouges, ananas, cream cheese",
  "Filet de cabillaud, sauce tartare, salade iceberg, tomates, cheddar",
  "Deux steaks, double bleu d'Auvergne, onion rings, galette de pommes de terre, œuf, champignons, jalapeños, miel",
];

describe("buildDishLayers — le burger", () => {
  it.each(BURGERS)("monte « %s » : géométries saines, couches empilées, rien d'envolé", (ingredients) => {
    const layers = planBurgerLayers(ingredients);
    const built = buildDishLayers(layers, ingredients, "burger");
    expect(built).toHaveLength(layers.length);
    built.forEach((b, i) => {
      expect(stats(b.outlined) ?? stats(b.details), `couche ${i} « ${layers[i].label} » vide`).not.toBeNull();
      for (const geo of [b.outlined, b.details]) {
        const g = stats(geo);
        if (!g) continue;
        expect(g.finite).toBe(true);
        expect(g.colorsOk).toBe(true);
        // Dans l'encombrement du burger (le bacon et la salade débordent un peu du pain).
        expect(g.maxR).toBeLessThanOrEqual(BURGER_RADIUS * 1.2);
        // Posé sur la table, et pas plus haut qu'une pile raisonnable.
        expect(g.minY).toBeGreaterThanOrEqual(-0.05);
        expect(g.maxY).toBeLessThan(7);
      }
      // Chaque couche se pose sur la précédente.
      if (i > 0) expect(b.plane).toBeGreaterThanOrEqual(built[i - 1].plane);
    });
    // Le chapeau coiffe la pile.
    const top = built[built.length - 1];
    expect(top.plane).toBeGreaterThan(built[built.length - 2].plane);
  });

  it("même burger, même dessin", () => {
    const layers = planBurgerLayers("Steak, cheddar, salade, tomates");
    const first = (seed: string) => {
      const pos = buildDishLayers(layers, seed, "burger")[2].outlined?.getAttribute("position");
      return pos ? [pos.count, pos.getX(0), pos.getY(0), pos.getZ(0)] : null;
    };
    expect(first("Classic")).toEqual(first("Classic"));
  });
});

// Une salade par lit : feuilles, grains, pâtes — et les garnitures propres aux salades.
const SALADS: [string, string][] = [
  ["Salade César", "Sucrine, poulet grillé, parmesan, croûtons, sauce César"],
  ["Salade de chèvre chaud", "Mesclun, chèvre chaud, noix, tomates cerises, miel, vinaigrette balsamique"],
  ["Salade niçoise", "Salade, tomates, œuf dur, thon, anchois, olives noires, poivrons, oignons rouges"],
  ["Poke thon", "Riz vinaigré, thon frais, mangue, concombre, oignon frit, sésame"],
  ["Bowl Racines", "Lentilles vertes, légumes rôtis du moment, œuf mollet, herbes fraîches"],
  ["Salade de pâtes", "Penne, tomates cerises, billes de mozzarella, basilic, pesto"],
  ["Burrata bowl", "Roquette, burrata, tomates cerises, jambon cru, crème balsamique"],
];

describe("buildDishLayers — la salade", () => {
  it.each(SALADS)("dessine « %s » : dans le saladier, posée sur son lit", (name, ingredients) => {
    const layers = planSaladLayers(ingredients, name);
    const built = buildDishLayers(layers, name, "salad");
    expect(built).toHaveLength(layers.length);
    built.forEach((b, i) => {
      expect(stats(b.outlined) ?? stats(b.details), `couche ${i} « ${layers[i].label} » vide`).not.toBeNull();
      for (const geo of [b.outlined, b.details]) {
        const g = stats(geo);
        if (!g) continue;
        expect(g.finite).toBe(true);
        expect(g.colorsOk).toBe(true);
        // Rien ne passe le bord du saladier (une feuille peut y déborder à peine).
        expect(g.maxR).toBeLessThanOrEqual(BOWL_RADIUS + 0.3);
        expect(g.minY).toBeGreaterThanOrEqual(-0.01);
        // Les garnitures sont sur le lit, plus haut que le bord, jamais au fond du saladier.
        if (i > 0) expect(g.minY).toBeGreaterThan(BOWL_RIM_Y * 0.75);
        // Pas de pièce envolée (une burrata trône au sommet du dôme).
        expect(g.maxY).toBeLessThan(4);
      }
    });
    expect(built[0].reach).toBe(BOWL_RADIUS);
  });

  it("même salade, même dessin ; le lit dépasse du bord", () => {
    const layers = planSaladLayers("Mesclun, tomates cerises, parmesan", "Salade");
    const [bed] = buildDishLayers(layers, "Salade", "salad");
    expect(bed.top).toBeGreaterThan(BOWL_RIM_Y + 0.3);
    const first = (seed: string) => {
      const pos = buildDishLayers(layers, seed, "salad")[1].outlined?.getAttribute("position");
      return pos ? [pos.count, pos.getX(0), pos.getZ(0)] : null;
    };
    expect(first("Salade")).toEqual(first("Salade"));
    expect(first("Salade")).not.toEqual(first("Autre"));
  });
});
