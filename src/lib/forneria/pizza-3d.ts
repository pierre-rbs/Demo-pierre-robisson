/**
 * Forneria — vue 3D éclatée d'une pizza : plan des couches.
 *
 * La vue 3D DESSINE la pizza d'après sa liste d'ingrédients : la pâte, puis
 * une couche par base, fromage ou garniture, chacune avec son dessin
 * (pizza-3d-toppings.ts) — rendu graphique dans la charte, pas de photo ni
 * d'IA. Ce module découpe la liste saisie en couches ; la scène
 * (pizza-3d-scene.ts) les empile. Rien n'est stocké : la 3D suit la fiche au
 * moment où on la regarde. Zéro dépendance, exécutable côté client comme côté
 * serveur. Burgers et salades ont leur plan (burger-3d.ts, salad-3d.ts) ;
 * view-3d.ts reconnaît le plat d'un article.
 */
import type { Pizza3dLayer, Pizza3dLayerKind } from "./types";

/** Au-delà, les couches fusionnent (fromages, puis dernières garnitures) : la pile reste lisible. */
export const VIEW3D_MAX_LAYERS = 6;

/** Libellé de la couche de pâte (toujours la première). */
export const DOUGH_LABEL = "Pâte";

/** Découpe la liste d'ingrédients saisie (« Tomate, mozzarella, jambon ») en libellés. */
export function splitIngredients(text: string): string[] {
  return text
    .split(/[,;·•/]|\bet\b/i)
    .map((s) => s.replace(/\s+/g, " ").trim())
    .filter(Boolean);
}

const fold = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

/** Assaisonnements sans matière à empiler : pas de couche pour eux. */
const SKIP = /^(un filet d'?|filet d'?)?(huile|sel|poivre|fleur de sel|pate|pâte)\b/;

/**
 * Mentions qui ne sont pas des ingrédients, relevées sur de vraies cartes :
 * « et à la sortie du four », « en forme d'étoile », « chausson farci », une
 * taille ou une consigne de commande. Pas de couche pour elles non plus.
 */
const NOTE =
  /^(a la sortie du four|en sortie de four|a la sortie|au sortir du four|apres cuisson)\s*:?$|^en forme\b|^chausson( farci)?$|^vous pouvez\b|^coupee?s? en\b|^(a|sur) command(e|er)\b|\b\d+\s?(cm|morceaux|parts)\b/;

const CHEESE =
  /mozza|fior di latte|burrata|gorgonzola|parmesan|parmigiano|grana|pecorino|ricotta|chevre|feta|emmental|comte|raclette|reblochon|scamorza|provol|taleggio|fontina|cheddar|gruyere|\bbleu\b|roquefort|brie|camembert|munster|mascarpone|stracciatella|fromag|tomme|beaufort|cantal|morbier|saint[- ]?marcellin|halloumi/;

/** Bases étalées sur la pâte : sauces, crèmes, coulis, pesto, ou « tomate » nue. */
const SAUCE = /\bsauce\b|\bbase\b|\bcreme\b|coulis|pesto|barbecue|\bbbq\b|ketchup|mayo|curry|n.?duja|harissa|\bbechamel\b/;
/** La tomate nue ou seulement qualifiée (« Tomates San Marzano DOP ») : la base, pas des rondelles. */
const PLAIN_TOMATO = /^(tomates?|pulpe de tomates?)( (san marzano|pelees|concassees|italiennes|entieres|bio|fraiches|dop|aop|igp))*\.?$/;

export function classifyIngredient(label: string): Pizza3dLayerKind | "skip" {
  const f = fold(label);
  if (SKIP.test(f) || NOTE.test(f)) return "skip";
  if (CHEESE.test(f)) return "cheese";
  if (SAUCE.test(f) || PLAIN_TOMATO.test(f)) return "sauce";
  return "topping";
}

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Réunit plusieurs libellés en un seul (« Mozzarella & gorgonzola »). */
export function mergeLabels(labels: string[]): string {
  const lower = labels.map((l, i) => (i === 0 ? l : l.charAt(0).toLowerCase() + l.slice(1)));
  return lower.length <= 2 ? lower.join(" & ") : `${lower.slice(0, -1).join(", ")} & ${lower[lower.length - 1]}`;
}

/**
 * Plan des couches d'une pizza depuis sa liste d'ingrédients :
 * 1. la pâte, toujours en premier ;
 * 2. les bases (sauce, crème…) qui précèdent tout fromage ou garniture — une
 *    sauce citée après les garnitures est un filet posé dessus, donc une
 *    garniture ;
 * 3. fromages et garnitures dans l'ordre de la fiche.
 * Au-delà de VIEW3D_MAX_LAYERS couches, on regroupe : d'abord les fromages en
 * une couche, puis les dernières garnitures en une seule — chaque couche garde
 * un libellé lisible (« Roquette & parmesan », « Olives, câpres & origan »).
 */
export function planPizzaLayers(ingredients: string): Pizza3dLayer[] {
  const items = splitIngredients(ingredients)
    .map((label) => ({ label: capitalize(label), kind: classifyIngredient(label) }))
    .filter((x): x is Pizza3dLayer => x.kind !== "skip");

  // Une base n'en est une que si rien de solide n'a encore été posé.
  let solidSeen = false;
  const sauces: Pizza3dLayer[] = [];
  const rest: Pizza3dLayer[] = [];
  for (const it of items) {
    if (it.kind === "sauce" && !solidSeen) sauces.push(it);
    else {
      solidSeen = true;
      rest.push(it.kind === "sauce" ? { ...it, kind: "topping" } : it);
    }
  }
  let layers: Pizza3dLayer[] = [{ label: DOUGH_LABEL, kind: "dough" }, ...sauces, ...rest];

  if (layers.length > VIEW3D_MAX_LAYERS) {
    const cheeses = layers.filter((l) => l.kind === "cheese");
    if (cheeses.length > 1) {
      const merged: Pizza3dLayer = { label: mergeLabels(cheeses.map((c) => c.label)), kind: "cheese" };
      let placed = false;
      layers = layers.flatMap((l) => {
        if (l.kind !== "cheese") return [l];
        if (placed) return [];
        placed = true;
        return [merged];
      });
    }
  }
  if (layers.length > VIEW3D_MAX_LAYERS) {
    // Les dernières couches fusionnent en une seule (« C, d, e & f ») — la
    // plus basse d'entre elles donne sa nature, une base devenant garniture.
    const head = layers.slice(0, VIEW3D_MAX_LAYERS - 1);
    const tail = layers.slice(VIEW3D_MAX_LAYERS - 1);
    layers = [...head, { label: mergeLabels(tail.map((l) => l.label)), kind: tail[0].kind === "sauce" ? "topping" : tail[0].kind }];
  }
  return layers;
}

/**
 * La forme de la pâte : une pizza (disque ouvert) ou un calzone (pâte
 * refermée sur elle-même — la 3D l'ouvre pour montrer la garniture). Reconnu
 * au nom ou aux ingrédients (« Calzone », « chausson », « pâte repliée »).
 */
export type PizzaForm = "pizza" | "calzone";

const CALZONE = /\bcalzon|\bchausson|panzerott|\b(pate|pizza) (repliee|refermee|pliee)\b/;

export function pizzaForm(item: { name?: string | null; ingredients?: string | null }): PizzaForm {
  return CALZONE.test(fold(`${item.name ?? ""} ${item.ingredients ?? ""}`)) ? "calzone" : "pizza";
}
