/**
 * Forneria — le dessin de chaque ingrédient dans la vue 3D.
 *
 * La vue 3D ne cherche pas la ressemblance avec la photo : elle dessine la
 * pizza d'après sa liste d'ingrédients, dans le style graphique de Forneria
 * (aplats, deux tons, contour encre). Ce module traduit un libellé saisi par le
 * pizzaiolo (« Burrata des Pouilles », « Jambon cru de Parme ») en une recette
 * de dessin : une forme générique (feuille, rondelle, ruban…), ses couleurs, la
 * taille et le nombre de pièces. La géométrie elle-même vit dans
 * pizza-3d-shapes.ts (three) ; ce module reste pur, testable et partagé avec le
 * dashboard (qui montre ce qui est reconnu).
 *
 * Les règles sont testées dans l'ordre : la plus précise d'abord (« jambon
 * cru » avant « jambon », « tomates cerises » avant « tomate »). Un libellé
 * sans règle reçoit une forme générique — la pizza reste lisible, l'étiquette
 * dit ce que c'est.
 */
import { classifyIngredient } from "./pizza-3d";
import type { Pizza3dLayer } from "./types";

/** Familles de formes que sait construire pizza-3d-shapes.ts. */
export type ToppingShape =
  | "sauce" // disque nappé sur la pâte (base)
  | "blob" // flaque de fromage fondu
  | "burrata" // boule nouée, au centre
  | "dollop" // cuillerée (ricotta, stracciatella, nduja)
  | "shaving" // copeau fin et recourbé (parmesan, truffe)
  | "grated" // brins râpés
  | "melt" // tranche fondue à croûte (reblochon, raclette)
  | "round" // rondelle (pepperoni, courgette, pomme de terre)
  | "cube" // dé (lardons, feta, poulet)
  | "crumble" // miettes irrégulières (saucisse, thon, noix)
  | "leaf" // feuille (basilic, roquette, épinard)
  | "ribbon" // ruban drapé (jambon cru, speck, saumon)
  | "fold" // tranche pliée (jambon blanc)
  | "strip" // lanière striée (pancetta, bacon)
  | "ring" // anneau (olive, piment, jalapeño)
  | "arc" // demi-anneau (oignon, poivron)
  | "pearl" // petite bille (maïs, câpres, pignons)
  | "half" // demi-fruit face coupée en l'air (tomate cerise, figue)
  | "mushroom" // lamelle de champignon
  | "wedge" // quartier (ananas, artichaut, poire)
  | "drizzle" // filet (miel, crème balsamique, pesto)
  | "specks" // pluie d'herbes ou d'épices
  | "egg" // œuf au plat, au centre
  | "fish" // filet d'anchois
  | "shrimp" // crevette recourbée
  | "egg-half" // demi-œuf dur, jaune au centre (salades)
  | "toast"; // tartine grillée, garnie ou non (chèvre chaud des salades)

export type ToppingVisual = {
  /** Identifiant stable de la recette (tests, dashboard). */
  id: string;
  shape: ToppingShape;
  /** [principale, secondaire, détail] — le sens dépend de la forme. */
  colors: readonly string[];
  /** Rayon d'encombrement d'une pièce, en unités de scène (la pizza fait ~6 de diamètre). */
  size: number;
  /** Nombre de pièces quand l'ingrédient occupe seul sa couche. */
  count: number;
  /** Aucune règle ne l'a reconnu : forme générique. */
  generic?: boolean;
};

const fold = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/œ/g, "oe")
    .replace(/æ/g, "ae");

const v = (id: string, shape: ToppingShape, colors: readonly string[], size: number, count: number): ToppingVisual => ({ id, shape, colors, size, count });

/**
 * Bases étalées : [règle, identifiant, couleur principale, couleur du tourbillon].
 * Servent aussi aux bases citées après les garnitures (un filet posé dessus).
 */
const SAUCES: [RegExp, string, string, string][] = [
  [/pesto rosso|pesto rouge/, "pesto-rosso", "#b8452a", "#d8643e"],
  [/pesto/, "pesto", "#4f7f33", "#6f9c45"],
  [/barbecue|\bbbq\b/, "bbq", "#6e2a17", "#8f3c22"],
  [/balsami/, "balsamic", "#3b1f1c", "#5a302a"],
  [/curry/, "curry", "#d9982b", "#e8b04a"],
  [/n.?duja/, "nduja", "#c8431f", "#e0602e"],
  [/harissa|piquant|piment|arrabbiata|diable|epice/, "spicy", "#b8341d", "#d44b2c"],
  [/potiron|butternut|courge|potimarron|citrouille/, "pumpkin", "#e3862e", "#efa04c"],
  [/pistache/, "pistachio", "#9bb35a", "#b3c877"],
  [/algerienne|samourai|andalouse|biggy/, "kebab-sauce", "#e0762f", "#ec9350"],
  [/creme|bechamel|blanche|fromage blanc|mascarpone|ricotta|mayo|alfredo/, "cream", "#f6ecd4", "#fffaf0"],
  [/tomate|pomodoro|marinara|coulis|ketchup|pizzaiola|napolitaine/, "tomato", "#c63d26", "#db5238"],
];
const SAUCE_DEFAULT = { id: "sauce", color: "#c63d26", swirl: "#db5238" };

/** Garnitures et fromages, du plus précis au plus général. */
const TOPPINGS: [RegExp, ToppingVisual][] = [
  // Avant les fromages : « carottes râpées » n'est pas de l'emmental râpé.
  [/carottes?|carrot/, v("carrot", "grated", ["#ef8a2c"], 0.34, 12)],

  // — Fromages —
  [/bur+at+a/, v("burrata", "burrata", ["#fbf7ee", "#f3e6c6"], 0.9, 1)],
  [/stracciatella/, v("stracciatella", "dollop", ["#fdf8ec"], 0.3, 11)],
  [/gorgonzola|\bbleu\b|roquefort|fourme|stilton|dolcelatte/, v("gorgonzola", "blob", ["#f4ecd6", "#5c7d88"], 0.4, 9)],
  [/scamorza|provola|provolone/, v("scamorza", "blob", ["#f1cf8c", "#b9803c"], 0.46, 8)],
  [/mozza|fior di latte|fiordilatte|bufala|bufflonne|fromage fondu/, v("mozzarella", "blob", ["#fdfaf2", "#f3dca2"], 0.52, 9)],
  // « parmigiano », « parmegiano », « parmaggiano » : toutes les graphies, mais jamais le « parme » du jambon.
  [/parmesan|parm[a-z]*ano|grana|pecorino|reggiano|padano/, v("parmesan", "shaving", ["#f1dd9f"], 0.25, 14)],
  [/chevre|buche|crottin|sainte[- ]maure|picodon|rocamadour/, v("chevre", "round", ["#d9d3c5", "#fbf8f1"], 0.3, 9)],
  [/ricotta|mascarpone|brousse|fromage frais|cream cheese|philadelphia|brocciu/, v("ricotta", "dollop", ["#fffdf6"], 0.3, 9)],
  [/feta/, v("feta", "cube", ["#fbfaf4"], 0.13, 16)],
  [/halloumi/, v("halloumi", "cube", ["#f6ecd0", "#c99a52"], 0.16, 12)],
  [/cheddar|mimolette|gouda|maasdam/, v("cheddar", "grated", ["#f0a42f"], 0.34, 12)],
  [/raclette|reblochon|tomme|morbier|abondance|fontina|tall?egg?io|brie|camembert|munster|saint[- ]?marcellin|vacherin|mont d.or|epoisses|maroilles/, v("raclette", "melt", ["#f6df99", "#d6a24c"], 0.42, 7)],
  [/emmental|gruyere|comte|beaufort|cantal|rape|salers|laguiole/, v("emmental", "grated", ["#f5d77e"], 0.34, 12)],
  [/fromage/, v("cheese", "blob", ["#f7e9bd", "#e7c985"], 0.45, 9)],

  // — Charcuteries et viandes —
  [/pepperoni|spianata|diavola|ventricina/, v("pepperoni", "round", ["#b8321c", "#e98a6c"], 0.27, 14)],
  [/chorizo|sobrasada/, v("chorizo", "round", ["#c2421e", "#f0b07a"], 0.25, 14)],
  [/mortadel/, v("mortadella", "round", ["#efb0b2", "#fbe7e3", "#7aa05a"], 0.44, 6)],
  [/coppa|capocollo|lonzo|lonzu/, v("coppa", "round", ["#a93a45", "#e7a7aa"], 0.33, 8)],
  [/bresaola|grisons/, v("bresaola", "round", ["#7e2330", "#a8404c"], 0.33, 8)],
  [/salami|saucisson|salame|soppressata|finocchiona|fuet|figatell/, v("salami", "round", ["#9e2b27", "#f2d7cf"], 0.3, 11)],
  [/prosciutto cotto|jambon blanc|jambon cuit|jambon de paris|jambon a l.os|\bcotto\b/, v("ham", "fold", ["#f2a3a0", "#f9d2cc"], 0.36, 9)],
  [/speck/, v("speck", "ribbon", ["#a83b39", "#f0d8cf"], 0.5, 6)],
  [/jambon (cru|de pays|sec|fume|de montagne|de savoie)|prosciutto crudo|parme|serrano|bayonne|pata negra|iberique|culatello|jamon|prisuttu/, v("prosciutto", "ribbon", ["#e27f89", "#fbeee8"], 0.55, 6)],
  [/prosciutto/, v("prosciutto", "ribbon", ["#e27f89", "#fbeee8"], 0.55, 6)],
  [/jambon|\bham\b/, v("ham", "fold", ["#f2a3a0", "#f9d2cc"], 0.36, 9)],
  [/pancetta|bacon|poitrine|guanciale|lardo?\b/, v("pancetta", "strip", ["#e0857f", "#f8e8df"], 0.5, 8)],
  [/lardon/, v("lardons", "cube", ["#e0918c", "#f7e6de"], 0.12, 22)],
  [/n.?duja/, v("nduja", "dollop", ["#c8431f"], 0.22, 10)],
  [/merguez/, v("merguez", "round", ["#a8412b", "#c85a3a"], 0.19, 13)],
  [/saucisse|salsiccia|chair a saucisse|toulouse|chipolata|luganega/, v("sausage", "crumble", ["#9a5634"], 0.14, 22)],
  [/kebab|gyros|chawarma|shawarma|doner/, v("kebab", "strip", ["#9a5b33", "#b9784a"], 0.36, 10)],
  [/porc|effiloch|pulled|porchetta|carnitas/, v("pork", "crumble", ["#b0764a"], 0.15, 18)],
  [/boeuf|hache|viande|bolognaise|bolognese|kefta|carne|steak/, v("beef", "crumble", ["#7a4128"], 0.14, 22)],
  [/poulet|chicken|dinde|volaille/, v("chicken", "cube", ["#e7bf7c", "#c98e45"], 0.15, 14)],
  [/foie gras/, v("foie-gras", "cube", ["#ecc9a6", "#d9a26f"], 0.17, 9)],
  [/canard|magret/, v("duck", "round", ["#f0d8c5", "#8a2b2b"], 0.3, 8)],
  [/anchois|acciughe|alici|anchovy/, v("anchovy", "fish", ["#7d6a5d", "#c9c3b8"], 0.4, 7)],
  [/saumon|salmon/, v("salmon", "ribbon", ["#f08a5d", "#fbd3bd"], 0.46, 6)],
  [/thon|tonno|tuna/, v("tuna", "crumble", ["#d9a58a"], 0.14, 16)],
  [/crevette|gambas|scampi|langoustine/, v("shrimp", "shrimp", ["#f08c6a", "#fbd0bc"], 0.26, 9)],
  [/calamar|encornet|seiche|poulpe|fruits de mer/, v("calamari", "ring", ["#f5ead6"], 0.2, 12)],
  [/moule|palourde|coque|vongole/, v("mussel", "half", ["#2f2a33", "#f2a35c"], 0.2, 10)],
  [/oeuf|\buovo\b|\begg\b/, v("egg", "egg", ["#fdfbf5", "#f4b02a"], 0.7, 1)],

  // — Légumes, herbes, fruits —
  [/basilic|basilico|basil/, v("basil", "leaf", ["#3f7a35", "#7db35f"], 0.4, 7)],
  [/roquette|rucola|arugula/, v("rocket", "leaf", ["#4b7a2b", "#76a24a"], 0.24, 26)],
  [/epinard|pousse|blette|bettes|kale/, v("spinach", "leaf", ["#2f5d2a", "#4f7d3a"], 0.27, 12)],
  [/mache|salade|mesclun|laitue|cresson|sucrine|romaine|iceberg|batavia|frisee|feuilles? de chene/, v("salad", "leaf", ["#5c8f3a", "#86b45a"], 0.26, 14)],
  [/origan|oregano|herbes|thym|romarin|persil|coriandre|ciboule|aneth|marjolaine|sauge|menthe|estragon|provence/, v("herbs", "specks", ["#5f7d3a", "#86a04e"], 0.03, 80)],
  [/champignon|cepe|girolle|pleurote|shiitake|morille|funghi|porcini|chanterelle/, v("mushroom", "mushroom", ["#e8d2b5", "#9c7652"], 0.25, 11)],
  [/olives? vertes?|green olive/, v("olive-green", "ring", ["#8a9a3c"], 0.13, 12)],
  // Noires, mais pas encre pure : elles doivent se détacher du fond sombre de la visionneuse.
  [/olive|kalamata/, v("olive", "ring", ["#4a3b44"], 0.13, 12)],
  // Frits, croustillants : des éclats dorés, plus des anneaux.
  [/oignons? (frits?|croustillants?|crispy)|crispy onions?/, v("fried-onion", "crumble", ["#d99a45"], 0.09, 26)],
  [/oignons? rouges?|red onion|tropea/, v("red-onion", "arc", ["#9c3f78", "#c56aa0"], 0.3, 10)],
  [/oignon|echalote|cebette|onion/, v("onion", "arc", ["#f1e6c8", "#fbf5e4"], 0.3, 10)],
  [/poivrons? rouges?/, v("pepper-red", "arc", ["#d23a26"], 0.32, 9)],
  [/poivrons? verts?/, v("pepper-green", "arc", ["#4f8a2e"], 0.32, 9)],
  [/poivrons? jaunes?/, v("pepper-yellow", "arc", ["#f3c233"], 0.32, 9)],
  [/poivron|peperoni|peperonata/, v("peppers", "arc", ["#d23a26", "#f3c233", "#4f8a2e"], 0.32, 10)],
  [/tomates? cerises?|cerise|datterini|pachino|cherry/, v("cherry-tomato", "half", ["#d8352a", "#ef6a4c", "#f6c04a"], 0.17, 12)],
  [/tomates? (sechees?|semi.?sechees?|confites?)|sun.?dried/, v("dried-tomato", "leaf", ["#8e2a1c", "#a83a26"], 0.2, 12)],
  [/tomate/, v("tomato-slice", "round", ["#d8352a", "#ef6a4c", "#f6c04a"], 0.32, 8)],
  [/artichaut|carciofi/, v("artichoke", "wedge", ["#a9b56b", "#e6dfab"], 0.28, 9)],
  [/aubergine|melanzane/, v("eggplant", "round", ["#4a2340", "#e5dcb0"], 0.32, 8)],
  [/courgette|zucchin/, v("zucchini", "round", ["#3f6e2c", "#e8e6b0"], 0.25, 12)],
  [/concombre|cucumber/, v("cucumber", "round", ["#3f6e2c", "#dfe8b8"], 0.26, 10)],
  [/patates? douces?|sweet potato/, v("sweet-potato", "cube", ["#e8843a"], 0.15, 12)],
  [/pommes? de terre|patate|potato/, v("potato", "round", ["#d9b25c", "#f3d98f"], 0.3, 10)],
  [/\bmais\b|\bcorn\b/, v("corn", "pearl", ["#f3c531"], 0.075, 44)],
  [/ananas|pineapple/, v("pineapple", "wedge", ["#f6d24a", "#e8b22e"], 0.22, 12)],
  [/capre|caper/, v("capers", "pearl", ["#6e7d35"], 0.07, 22)],
  [/jalapeno/, v("jalapeno", "ring", ["#4d8a2b"], 0.12, 11)],
  [/piment|pepperoncin|chili|espelette/, v("chili", "ring", ["#c9301f"], 0.08, 14)],
  [/\bail\b|aglio|garlic/, v("garlic", "pearl", ["#f6efdc"], 0.07, 16)],
  [/truffe|tartufo|truffle/, v("truffle", "shaving", ["#3a2e2a", "#8a7a6a"], 0.2, 12)],
  [/miel|honey/, v("honey", "drizzle", ["#e9a520"], 0.04, 3)],
  [/balsami/, v("balsamic", "drizzle", ["#3b1f1c"], 0.04, 3)],
  [/salsa verde|chimichurri/, v("salsa-verde", "drizzle", ["#5f8f3a"], 0.045, 3)],
  [/figue|\bfig\b/, v("fig", "half", ["#5a2748", "#d8697a", "#f2d6a8"], 0.24, 8)],
  [/poire|pear/, v("pear", "wedge", ["#ede4b0", "#c9b86a"], 0.26, 8)],
  [/pomme|apple/, v("apple", "wedge", ["#f3e9b5", "#b8342a"], 0.25, 8)],
  [/saint[- ]jacques|petoncle/, v("scallop", "round", ["#f4ead8", "#e9c9a0"], 0.22, 8)],
  [/noix|noisette|amande|walnut/, v("walnut", "crumble", ["#8b5b35"], 0.12, 14)],
  [/pistache/, v("pistachio", "crumble", ["#86a54a"], 0.07, 30)],
  [/pignon/, v("pine-nut", "pearl", ["#f1e2b8"], 0.065, 26)],
  [/brocoli|broccoli|friarielli|cime di rapa/, v("broccoli", "crumble", ["#4f7d2e"], 0.17, 12)],
  // Des morceaux de toutes les couleurs.
  [/legumes? (rotis|grilles|du moment|de saison|du soleil|poeles|confits)|ratatouille|poelee de legumes/, v("roasted-veg", "crumble", ["#d9823a", "#8a9a3a", "#b8452a", "#e0b04a"], 0.16, 14)],
  [/asperge/, v("asparagus", "strip", ["#6f9a3c", "#9dbf5e"], 0.38, 8)],
  [/falafel/, v("falafel", "pearl", ["#9c6b35"], 0.24, 7)],
  [/pois chiches?|chickpea/, v("chickpeas", "pearl", ["#dcb77a"], 0.1, 24)],
  [/petits? pois|\bpois\b/, v("peas", "pearl", ["#7cab3f"], 0.08, 30)],
  [/edamame|\bfeves?\b/, v("edamame", "pearl", ["#86b94a"], 0.1, 24)],
  [/lentilles?|lentil/, v("lentils", "pearl", ["#7a7a3a"], 0.06, 36)],
  [/quinoa/, v("quinoa", "specks", ["#e5d3a4", "#c9ad6e"], 0.03, 90)],
  [/avocat/, v("avocado", "wedge", ["#9cbc4a", "#3f5a23"], 0.26, 8)],
  [/cornichon|pickle/, v("pickle", "round", ["#6d8a38", "#a9bf6a"], 0.18, 12)],
  // — Ce qu'on trouve surtout dans les salades et les bowls —
  [/crouton/, v("crouton", "cube", ["#e0a24e"], 0.13, 14)],
  [/betterave|beetroot/, v("beet", "cube", ["#8a1f4a"], 0.16, 12)],
  [/mangue|mango/, v("mango", "cube", ["#f4b233"], 0.18, 10)],
  [/grenade|pomegranate/, v("pomegranate", "pearl", ["#c2263a"], 0.07, 30)],
  [/tofu/, v("tofu", "cube", ["#f1e8cf"], 0.15, 12)],
  [/houmous|hoummous|hummus/, v("hummus", "dollop", ["#e2c79a"], 0.34, 5)],
  [/coleslaw|chou (blanc|rouge|chinois)|choux? rouges?/, v("coleslaw", "grated", ["#eef0d8"], 0.34, 12)],
  [/radis/, v("radish", "round", ["#e05a7a", "#fbf2f0"], 0.18, 12)],
  [/raisin/, v("grape", "pearl", ["#6a2d5a"], 0.1, 16)],
  [/citron|zeste|lemon/, v("lemon", "specks", ["#f3d23a", "#e8b920"], 0.03, 60)],
  [/sesame|graine/, v("seeds", "specks", ["#f3e6c4", "#d9c18e"], 0.025, 70)],
  [/poivre|pepper|epice/, v("pepper", "specks", ["#2e2622", "#4a3e36"], 0.022, 70)],
];

/** Garniture sans règle : une forme générique, couleur tirée du libellé. */
const GENERIC_COLORS = ["#e0a23a", "#6f8f3a", "#b24a2e", "#8a6a4a", "#d8b86a", "#5f7f86"];

function hashLabel(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function genericTopping(label: string): ToppingVisual {
  const color = GENERIC_COLORS[hashLabel(fold(label)) % GENERIC_COLORS.length];
  return { ...v("generic", "crumble", [color], 0.16, 14), generic: true };
}

function sauceVisual(label: string, asDrizzle: boolean): ToppingVisual {
  const f = fold(label);
  const hit = SAUCES.find(([re]) => re.test(f));
  const [id, color, swirl] = hit ? [hit[1], hit[2], hit[3]] : [SAUCE_DEFAULT.id, SAUCE_DEFAULT.color, SAUCE_DEFAULT.swirl];
  const visual = asDrizzle
    ? id === "nduja" || id === "tomato"
      ? v(id, "dollop", [color], 0.22, 10)
      : v(id, "drizzle", [color], 0.04, 3)
    : v(id, "sauce", [color, swirl], 2.36, 1);
  return hit ? visual : { ...visual, generic: true };
}

/** Les mots par lesquels commence une sauce : « crème de truffe » est une crème, « poulet curry » du poulet. */
const SAUCE_FIRST = /^(sauce|creme|coulis|pesto|base|mayo|mayonnaise|ketchup|vinaigre|reduction)\b/;

/** Recette d'un ingrédient seul, selon la nature de sa couche. */
export function resolveIngredient(label: string, kind: Pizza3dLayer["kind"]): ToppingVisual {
  // « Sauce tomate ou crème » : la première proposition fait foi.
  const main = label.split(/\s+ou\s+/i)[0];
  if (kind === "sauce") return sauceVisual(main, false);
  const f = fold(main);
  const hit = TOPPINGS.find(([re]) => re.test(f));
  // Une base citée après les garnitures : un filet posé dessus (crème
  // balsamique, pesto…) — sauf si le libellé nomme d'abord une garniture.
  if (classifyIngredient(main) === "sauce" && (SAUCE_FIRST.test(f) || !hit)) return sauceVisual(main, true);
  if (hit) return hit[1];
  return kind === "cheese" ? { ...v("cheese", "blob", ["#f7e9bd", "#e7c985"], 0.45, 9), generic: true } : genericTopping(main);
}

/**
 * Les ingrédients d'une couche et leur recette. Une couche fusionnée
 * (« Olives, câpres & origan », cf. planPizzaLayers) en porte plusieurs :
 * chacun garde son dessin. La pâte n'a pas de recette (pizza-3d-shapes.ts la
 * dessine elle-même).
 */
export function layerIngredients(layer: Pizza3dLayer): { label: string; visual: ToppingVisual }[] {
  if (layer.kind === "dough") return [];
  const parts = layer.label
    .split(/\s*(?:,|&)\s*/)
    .map((s) => s.trim())
    .filter(Boolean);
  return (parts.length ? parts : [layer.label]).map((label) => ({ label, visual: resolveIngredient(label, layer.kind) }));
}

/** Recettes d'une couche, dans l'ordre de ses ingrédients. */
export function resolveLayer(layer: Pizza3dLayer): ToppingVisual[] {
  return layerIngredients(layer).map((x) => x.visual);
}

/** Couleur de la pâte (croûte) — pastille de la couche 0. */
export const DOUGH_COLOR = "#e3a444";

/** Pastille d'une couche dans les listes : celle que le plan a posée (burger, salade), sinon la couleur de son premier ingrédient. */
export function layerSwatch(layer: Pizza3dLayer): string {
  if (layer.color) return layer.color;
  if (layer.kind === "dough") return DOUGH_COLOR;
  return resolveLayer(layer)[0]?.colors[0] ?? DOUGH_COLOR;
}
