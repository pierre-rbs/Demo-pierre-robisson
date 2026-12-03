/**
 * Forneria — vue 3D d'un burger : le plan de la pile et le dessin de chaque
 * ingrédient.
 *
 * Comme la pizza (pizza-3d.ts), le burger est DESSINÉ d'après sa liste
 * d'ingrédients, dans le style graphique de Forneria : ni photo ni IA. Mais
 * une fiche de burger ne suit pas l'ordre du montage (« Steak, bacon,
 * cheddar, sauce barbecue ») : ce module range chaque ingrédient à sa place
 * dans la pile — le pain dessous, la sauce, les crudités, le steak, le
 * fromage fondu dessus, les garnitures chaudes, le pain dessus — et dit
 * comment le dessiner (burger-3d-shapes.ts construit la géométrie). Pur,
 * testable, partagé avec le dashboard.
 */
import { classifyIngredient, mergeLabels, splitIngredients } from "./pizza-3d";
import { resolveIngredient, type ToppingVisual } from "./pizza-3d-toppings";
import type { Pizza3dLayer } from "./types";

/** Au-delà, les couches fusionnent (crudités, puis garnitures du dessus) : la pile reste lisible. Les deux pains comptent. */
export const BURGER_MAX_LAYERS = 8;

/** Libellé du pain quand la fiche ne le nomme pas. */
export const BUN_LABEL = "Pain";

/** Familles de formes que sait construire burger-3d-shapes.ts. */
export type BurgerShape =
  | "bun" // le pain : talon dessous, chapeau bombé dessus
  | "patty" // steak, galette végétale
  | "crispy" // poulet ou poisson pané
  | "pulled" // viande effilochée
  | "slice" // tranche de fromage qui fond sur le steak
  | "lettuce" // feuille de salade frisée qui déborde
  | "tomato" // rondelles de tomate
  | "onion" // rondelles d'oignon cru
  | "pickles" // rondelles de cornichon
  | "slaw" // coleslaw
  | "bacon" // tranches de bacon
  | "spread" // sauce étalée, qui coule sur le bord
  | "rings" // onion rings panés
  | "pineapple" // tranche d'ananas
  | "rosti" // galette de pommes de terre
  | "pieces"; // une garniture de la pizza (champignons, œuf, jalapeños…), à l'échelle du burger

export type BurgerVisual = {
  /** Identifiant stable de la recette (tests, dashboard). */
  id: string;
  shape: BurgerShape;
  /** [principale, secondaire, détail] — le sens dépend de la forme. */
  colors: readonly string[];
  /** Pièces empilées : deux steaks, double cheddar. */
  count: number;
  /** « pieces » : la recette de la pizza, reprise telle quelle. */
  topping?: ToppingVisual;
  /** Aucune règle ne l'a reconnu : forme générique. */
  generic?: boolean;
};

/** Place d'un ingrédient dans la pile, de bas en haut ; « skip » : pas de couche. */
export type BurgerRole = "bread" | "sauce" | "under" | "patty" | "cheese" | "over" | "skip";

const fold = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/œ/g, "oe")
    .replace(/æ/g, "ae");

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

const b = (id: string, shape: BurgerShape, colors: readonly string[], count = 1): BurgerVisual => ({ id, shape, colors, count });

/** Ce qui accompagne le burger sans être dedans (« frites », « servi avec… »). */
const SIDE = /\bfrites?\b|potatoes|servi avec|accompagn|\bmenu\b|boisson/;
const BREAD = /\bpains?\b|\bbuns?\b|brioche|bagel|ciabatta|focaccia|muffin anglais/;
/** Les viandes en tranches ou en dés : sur le steak, jamais à sa place. */
const MEAT_TOPPING = /bacon|\blard\b|lardons?|poitrine|pancetta|guanciale|jambon|coppa|speck|bresaola|chorizo|pepperoni|salami|merguez|foie gras/;
const PATTY =
  /steak|b(oe|o)uf|\bhache|viande|galette|patty|smash|poulet|chicken|dinde|volaille|poisson|\bfish\b|cabillaud|colin|merlu|falafel|veggie|vegetal|vegetarien|vegan|tofu|seitan|pulled|effiloch|\bporc\b|agneau|wagyu|angus|charolais|aubrac|limousin|tenders|nuggets|cordon bleu|kefta/;
const ROSTI = /galettes? de pommes? de terre|rosti|hash ?browns?|pommes? de terre/;
/** Un ingrédient qui commence par une sauce en est une : « Sauce cheddar » n'est pas du cheddar. */
const SAUCE_FIRST = /^(sauce|creme|mayo|mayonnaise|ketchup|moutarde)\b/;
const SAUCE =
  /\bsauces?\b|ketchup|mayo|moutarde|mustard|barbecue|\bbbq\b|ranch|aioli|tartare|bearnaise|samoura|algerienne|andalouse|biggy|harissa|sriracha|chipotle|pesto|guacamole|\bguaca\b|tapenade|tzatziki|chutney|houmous|hummus|cream cheese|fromage frais|philadelphia/;
/** Les crudités qu'on glisse sous le steak ; cuits, frits ou confits, ils passent dessus. */
const COOKED = /frit|croustill|crispy|confit|carameli|fondu|poele|grille|roti|compot|pane|rings?\b|sech|cerise/;
const LEAVES = /salade|laitue|iceberg|batavia|sucrine|romaine|frisee|feuilles? de chene/;
const SMALL_LEAVES = /roquette|rucola|mesclun|jeunes? pousses?|epinards?|mache|cresson/;
const TOMATO = /tomates?/;
const ONION = /oignons?|echalotes?/;
const PICKLES = /cornichons?|pickles?/;
const SLAW = /coleslaw|\bchoux?\b/;

/** Ordre des crudités sous le steak : la salade d'abord, puis tomate, oignon, cornichons, coleslaw. */
const UNDER_ORDER = ["lettuce", "leaves", "tomato", "onion", "red-onion", "pickles", "coleslaw"];

const BUNS: [RegExp, BurgerVisual][] = [
  [/charbon|noir|black/, b("bun-black", "bun", ["#3a3532", "#57504a", "#efe6d2"])],
  // Brioché : doré plus sombre, lustré, sans graines.
  [/brioche/, b("brioche", "bun", ["#b9642a", "#f6d99a"])],
  [/complet|cereales|graines|seigle/, b("bun-grain", "bun", ["#a8743f", "#e6cc96", "#7d5a33"])],
];
/** Sésame par défaut : un burger se reconnaît de loin. */
const BUN_DEFAULT = b("bun", "bun", ["#c98035", "#f3dcae", "#f7ecd0"]);

const PATTIES: [RegExp, BurgerVisual][] = [
  [/effiloch|pulled/, b("pulled", "pulled", ["#8e4f2c", "#a86a3e", "#6e3a20"])],
  [
    /(poulet|chicken|dinde|volaille)[^,]*(pane|crispy|croustill|frit)|(pane|crispy|croustill|frit)[^,]*(poulet|chicken|dinde)|tenders|nuggets|cordon bleu/,
    b("chicken-crispy", "crispy", ["#d88a35", "#f0b45a", "#b06a26"]),
  ],
  [/poisson|\bfish\b|cabillaud|colin|merlu/, b("fish", "crispy", ["#e3a54c", "#f4c878", "#b97a2e"])],
  [/poulet|chicken|dinde|volaille/, b("chicken", "patty", ["#e2b574", "#c98e45", "#f1d29b"])],
  [/betterave/, b("veggie-beet", "patty", ["#6e2536", "#4f1824", "#c9687a"])],
  [/falafel|pois chiches?/, b("veggie-chickpea", "patty", ["#b07c3c", "#8e5f2a", "#d9a860"])],
  [/legumes?|veggie|vegetal|vegetarien|vegan|tofu|seitan|quinoa|lentilles?|haricots?|champignons?/, b("veggie", "patty", ["#8b6a36", "#6f5228", "#9fb35a"])],
  [/smash/, b("smash", "patty", ["#6a381f", "#4a2414", "#8a5232"])],
];
const PATTY_DEFAULT = b("beef", "patty", ["#6e3b22", "#4e2816", "#8a5232"]);

const CHEESES: [RegExp, BurgerVisual][] = [
  [/gorgonzola|\bbleu\b|roquefort|fourme|stilton/, b("blue", "slice", ["#f1ead4", "#5c7d88"])],
  [/mozza|fior di latte|bufala/, b("mozzarella", "slice", ["#fbf6ea"])],
  [/cheddar|mimolette|gouda|maasdam|american/, b("cheddar", "slice", ["#f0a42f"])],
  [/raclette|reblochon|tomme|morbier|munster|brie|camembert|fontina|tall?egg?io|vacherin|mont d.or|maroilles|epoisses|saint[- ]?marcellin/, b("raclette", "slice", ["#f5dc96"])],
  [/emmental|gruyere|comte|beaufort|cantal|abondance|salers|laguiole/, b("emmental", "slice", ["#f3d26f"])],
];
const CHEESE_DEFAULT = b("cheese", "slice", ["#f4d88a"]);

/** Sauces étalées : [règle, identifiant, couleur]. */
const SPREADS: [RegExp, string, string][] = [
  [/guaca|avocat/, "guacamole", "#8fae45"],
  [/cream cheese|fromage frais|philadelphia|ricotta/, "cream-cheese", "#fbf7ee"],
  [/cheddar|fromag|nacho/, "cheese-sauce", "#f0a42f"],
  [/ketchup|tomate/, "ketchup", "#c8321f"],
  [/moutarde|mustard/, "mustard", "#dcaa1e"],
  [/barbecue|\bbbq\b|fumee|smoky/, "bbq", "#6e2a17"],
  [/piquante|piment|harissa|sriracha|samoura|chipotle|diable|\bhot\b|epice/, "hot", "#cf4a26"],
  [/algerienne/, "algerienne", "#e0762f"],
  [/andalouse/, "andalouse", "#e8913f"],
  [/curry/, "curry", "#e0a02e"],
  [/pesto|herbes|verte|chimichurri|basilic/, "herbs", "#b3cc7e"],
  [/tartare|ranch|blanche|yaourt|tzatziki|fromage blanc|cesar|caesar/, "white", "#f2efe4"],
  [/bearnaise/, "bearnaise", "#f0cf6a"],
  [/poivre/, "pepper", "#a7804f"],
  [/truffe|mayo|aioli/, "mayo", "#f6ecc9"],
  [/houmous|hummus/, "hummus", "#e2c79a"],
  [/tapenade/, "tapenade", "#3a3036"],
  [/chutney|confiture/, "chutney", "#8a4a2a"],
];
/** « Sauce maison », « sauce club », « sauce burger » : le rose-orangé des sauces à burger. */
const SPREAD_DEFAULT = { id: "burger-sauce", color: "#e98f64" };

function spread(f: string): BurgerVisual {
  const hit = SPREADS.find(([re]) => re.test(f));
  return b(hit ? hit[1] : SPREAD_DEFAULT.id, "spread", [hit ? hit[2] : SPREAD_DEFAULT.color]);
}

/** Deux steaks, double cheddar : combien de pièces empiler (trois au plus). */
function countOf(f: string): number {
  if (/\b(triple|trois|3)\b|\bx ?3\b/.test(f)) return 3;
  if (/\b(double|deux|2)\b|\bx ?2\b/.test(f)) return 2;
  return 1;
}

/** Une garniture de la pizza, reprise telle quelle (burger-3d-shapes.ts l'agrandit). */
function pieces(label: string): BurgerVisual {
  const topping = resolveIngredient(label, "topping");
  return { id: topping.id, shape: "pieces", colors: topping.colors, count: 1, topping, ...(topping.generic ? { generic: true } : {}) };
}

function over(f: string, label: string): BurgerVisual {
  if (/onion rings?|oignons? rings?|rondelles? d.oignons? panees?|oignons? panes?/.test(f)) return b("onion-rings", "rings", ["#d9963a", "#f0b85e"]);
  if (/lardons/.test(f)) return pieces(label);
  if (/bacon|\blard\b|poitrine|pancetta|guanciale/.test(f))
    return /croustill|crispy|grille|fume/.test(f) ? b("bacon", "bacon", ["#9c3a2c", "#e9b99f"]) : b("bacon", "bacon", ["#b5483a", "#f2c9b4"]);
  if (/ananas|pineapple/.test(f)) return b("pineapple", "pineapple", ["#f6d24a", "#e8b22e"]);
  if (ROSTI.test(f)) return b("rosti", "rosti", ["#d9a441", "#b8862f"]);
  // Oignons cuits : confits, caramélisés, fondus — un enchevêtrement brun, plus des anneaux crus.
  if (ONION.test(f) && /confit|carameli|fondu|poele|grille|compot/.test(f)) {
    const topping: ToppingVisual = { id: "caramelized-onion", shape: "arc", colors: ["#a8652e", "#c9874a"], size: 0.3, count: 12 };
    return { id: topping.id, shape: "pieces", colors: topping.colors, count: 1, topping };
  }
  return pieces(label);
}

function under(f: string, label: string): BurgerVisual {
  if (LEAVES.test(f)) return /iceberg/.test(f) ? b("lettuce", "lettuce", ["#a4cc72", "#cfe6a0"]) : b("lettuce", "lettuce", ["#72a843", "#a9cf6e"]);
  if (SMALL_LEAVES.test(f)) return { ...pieces(label), id: "leaves" };
  if (TOMATO.test(f)) return b("tomato", "tomato", ["#d8352a", "#ef6a4c", "#f6c04a"]);
  if (ONION.test(f)) return /rouges?/.test(f) ? b("red-onion", "onion", ["#9c3f78", "#c56aa0"]) : b("onion", "onion", ["#f3ead0", "#fbf6e8"]);
  if (PICKLES.test(f)) return b("pickles", "pickles", ["#6d8a38", "#a9bf6a"]);
  return b("coleslaw", "slaw", ["#eef0d8", "#c9dca0", "#8a3f6e", "#ef8a2c"]);
}

/**
 * La place et le dessin d'un ingrédient du burger. « Steak ou poulet au
 * choix » : la première proposition fait foi (le libellé affiché reste
 * celui de la fiche).
 */
export function resolveBurgerIngredient(label: string): { role: BurgerRole; visual: BurgerVisual } {
  const main = label.split(/\s+ou\s+/i)[0];
  const f = fold(main);
  if (classifyIngredient(main) === "skip" || SIDE.test(f)) return { role: "skip", visual: { ...CHEESE_DEFAULT, generic: true } };
  if (SAUCE_FIRST.test(f)) return { role: "sauce", visual: spread(f) };
  if (BREAD.test(f)) return { role: "bread", visual: BUNS.find(([re]) => re.test(f))?.[1] ?? BUN_DEFAULT };
  if (MEAT_TOPPING.test(f)) return { role: "over", visual: over(f, main) };
  if (ROSTI.test(f)) return { role: "over", visual: over(f, main) };
  if (PATTY.test(f)) return { role: "patty", visual: { ...(PATTIES.find(([re]) => re.test(f))?.[1] ?? PATTY_DEFAULT), count: countOf(f) } };
  if (classifyIngredient(main) === "cheese") {
    // Fromages frais : ils s'étalent. Chèvre, burrata, parmesan, feta : les pièces de la pizza.
    if (/cream cheese|fromage frais|philadelphia|ricotta|mascarpone/.test(f)) return { role: "sauce", visual: spread(f) };
    if (/chevre|buche|crottin|sainte[- ]maure|bur+at+a|parmesan|parm[a-z]*ano|grana|pecorino|feta/.test(f)) return { role: "cheese", visual: pieces(main) };
    return { role: "cheese", visual: { ...(CHEESES.find(([re]) => re.test(f))?.[1] ?? CHEESE_DEFAULT), count: countOf(f) } };
  }
  if (SAUCE.test(f)) return { role: "sauce", visual: spread(f) };
  if (!COOKED.test(f) && (LEAVES.test(f) || SMALL_LEAVES.test(f) || TOMATO.test(f) || ONION.test(f) || PICKLES.test(f) || SLAW.test(f))) return { role: "under", visual: under(f, main) };
  return { role: "over", visual: over(f, main) };
}

/**
 * Découpe la fiche en ingrédients : virgules, points médians, « et », tirets
 * d'incise (« avocat — steak ou poulet au choix »), et « & » sauf dans un
 * steak ou un pain (« Galette pois chiches & betterave » est une galette).
 */
export function burgerUnits(text: string): string[] {
  return splitIngredients(text)
    .flatMap((s) => s.split(/\s+[—–-]\s+/))
    .flatMap((s) => {
      const f = fold(s);
      return PATTY.test(f) || BREAD.test(f) ? [s] : s.split(/\s*&\s*|\s+\+\s+/);
    })
    .map((s) => s.trim())
    .filter(Boolean);
}

type Unit = { label: string; role: BurgerRole; visual: BurgerVisual };

function layerOf(units: Unit[], kind: Pizza3dLayer["kind"]): Pizza3dLayer {
  return { label: mergeLabels(units.map((u) => u.label)), kind, parts: units.map((u) => u.label), color: units[0].visual.colors[0] };
}

/**
 * Plan de la pile, de bas en haut :
 * 1. le pain (le talon) — celui de la fiche, ou « Pain » ;
 * 2. la sauce (toutes les sauces en une couche) ;
 * 3. les crudités : salade, tomate, oignon, cornichons, coleslaw ;
 * 4. le ou les steaks, puis les fromages, fondus dessus ;
 * 5. les garnitures du dessus (bacon, œuf, oignons frits…), dans l'ordre de la fiche ;
 * 6. le pain (le chapeau).
 * Au-delà de BURGER_MAX_LAYERS, on regroupe les crudités, puis les
 * garnitures du dessus, puis les fromages, puis les steaks.
 */
export function planBurgerLayers(ingredients: string): Pizza3dLayer[] {
  const units: Unit[] = burgerUnits(ingredients)
    .map((label) => ({ label: capitalize(label), ...resolveBurgerIngredient(label) }))
    .filter((u) => u.role !== "skip");
  const bread = units.find((u) => u.role === "bread") ?? { label: BUN_LABEL, role: "bread" as const, visual: BUN_DEFAULT };
  const of = (role: BurgerRole) => units.filter((u) => u.role === role);
  const sauces = of("sauce");
  const veg = of("under").sort((x, y) => UNDER_ORDER.indexOf(x.visual.id) - UNDER_ORDER.indexOf(y.visual.id));
  const patties = of("patty");
  const cheeses = of("cheese");
  const tops = of("over");

  let vegLayers = veg.map((u) => layerOf([u], "topping"));
  let pattyLayers = patties.map((u) => layerOf([u], "patty"));
  let cheeseLayers = cheeses.map((u) => layerOf([u], "cheese"));
  let topLayers = tops.map((u) => layerOf([u], "topping"));
  const fillings = () => (sauces.length ? 1 : 0) + vegLayers.length + pattyLayers.length + cheeseLayers.length + topLayers.length;
  const room = BURGER_MAX_LAYERS - 2;
  if (fillings() > room && vegLayers.length > 1) vegLayers = [layerOf(veg, "topping")];
  if (fillings() > room && topLayers.length > 1) topLayers = [layerOf(tops, "topping")];
  if (fillings() > room && cheeseLayers.length > 1) cheeseLayers = [layerOf(cheeses, "cheese")];
  if (fillings() > room && pattyLayers.length > 1) pattyLayers = [layerOf(patties, "patty")];

  const bun = layerOf([bread], "bun");
  return [bun, ...(sauces.length ? [layerOf(sauces, "sauce")] : []), ...vegLayers, ...pattyLayers, ...cheeseLayers, ...topLayers, { ...bun }];
}
