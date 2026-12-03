/**
 * Forneria — information du consommateur sur la carte en ligne : les 14
 * allergènes à déclaration obligatoire (règlement INCO 1169/2011, annexe II),
 * l'origine des viandes et la mention des prix.
 *
 * Module pur, sans "use client" : lu par les server components (page
 * « Allergènes & informations »), les server actions (convention à
 * l'enregistrement d'un article) et les composants client (fiche article,
 * cartes de la vitrine).
 *
 * La détection depuis les ingrédients SUR-DÉCLARE volontairement (une
 * mayonnaise suggère la moutarde, un pané suggère l'œuf, un pesto les fruits
 * à coque) : c'est une proposition que le pizzaiolo relit, décoche, complète
 * puis confirme. Tant qu'il ne l'a pas confirmée, la vitrine n'affiche rien
 * pour l'article — une détection automatique n'est jamais exposée comme une
 * déclaration.
 */
import { splitIngredients } from "./pizza-3d";
import { normalizeCuisine } from "./cuisines";
import type { MenuItem, PizzeriaConfig } from "./types";

/* -------------------------------------------------------------------------- */
/* Registre                                                                   */
/* -------------------------------------------------------------------------- */

export const ALLERGEN_KEYS = [
  "gluten",
  "crustaces",
  "oeufs",
  "poissons",
  "arachides",
  "soja",
  "lait",
  "fruits_a_coque",
  "celeri",
  "moutarde",
  "sesame",
  "sulfites",
  "lupin",
  "mollusques",
] as const;
export type AllergenKey = (typeof ALLERGEN_KEYS)[number];

export type Allergen = {
  key: AllergenKey;
  /** Numéro de l'annexe II du règlement INCO (1..14) — celui des tableaux affichés en salle. */
  no: number;
  /** Libellé long (page, légende) : « Céréales contenant du gluten ». */
  label: string;
  /** Libellé court (cartes, chips) : « gluten ». */
  short: string;
  /** Abrégé de l'en-tête de la matrice : « glu ». */
  abbr: string;
};

export const ALLERGENS: readonly Allergen[] = [
  { key: "gluten", no: 1, label: "Céréales contenant du gluten", short: "gluten", abbr: "glu" },
  { key: "crustaces", no: 2, label: "Crustacés", short: "crustacés", abbr: "cru" },
  { key: "oeufs", no: 3, label: "Œufs", short: "œufs", abbr: "œuf" },
  { key: "poissons", no: 4, label: "Poissons", short: "poissons", abbr: "poi" },
  { key: "arachides", no: 5, label: "Arachides", short: "arachides", abbr: "ara" },
  { key: "soja", no: 6, label: "Soja", short: "soja", abbr: "soj" },
  { key: "lait", no: 7, label: "Lait (y compris lactose)", short: "lait", abbr: "lai" },
  { key: "fruits_a_coque", no: 8, label: "Fruits à coque", short: "fruits à coque", abbr: "coq" },
  { key: "celeri", no: 9, label: "Céleri", short: "céleri", abbr: "cél" },
  { key: "moutarde", no: 10, label: "Moutarde", short: "moutarde", abbr: "mou" },
  { key: "sesame", no: 11, label: "Graines de sésame", short: "sésame", abbr: "sés" },
  { key: "sulfites", no: 12, label: "Anhydride sulfureux et sulfites", short: "sulfites", abbr: "sul" },
  { key: "lupin", no: 13, label: "Lupin", short: "lupin", abbr: "lup" },
  { key: "mollusques", no: 14, label: "Mollusques", short: "mollusques", abbr: "mol" },
];

const BY_KEY = new Map(ALLERGENS.map((a) => [a.key, a]));
const KEY_SET = new Set<string>(ALLERGEN_KEYS);

export function isAllergenKey(v: unknown): v is AllergenKey {
  return typeof v === "string" && KEY_SET.has(v);
}

export function allergenByKey(key: AllergenKey): Allergen {
  return BY_KEY.get(key)!;
}

function sortKeys(keys: Iterable<AllergenKey>): AllergenKey[] {
  return [...new Set(keys)].sort((a, b) => BY_KEY.get(a)!.no - BY_KEY.get(b)!.no);
}

/** Valide, dédoublonne et trie par numéro INCO. Tolère n'importe quoi (jsonb brut). */
export function normalizeAllergens(list: unknown): AllergenKey[] {
  if (!Array.isArray(list)) return [];
  return sortKeys(list.filter(isAllergenKey));
}

/** « gluten, lait, œufs » — ou les libellés longs joints par « · ». */
export function formatAllergens(keys: readonly AllergenKey[], style: "short" | "long" = "short"): string {
  const sorted = sortKeys(keys);
  return style === "long" ? sorted.map((k) => allergenByKey(k).label).join(" · ") : sorted.map((k) => allergenByKey(k).short).join(", ");
}

/* -------------------------------------------------------------------------- */
/* Détection depuis un texte libre                                            */
/* -------------------------------------------------------------------------- */

/**
 * Repli d'un texte pour le matching : sans accents ni ligatures, en
 * minuscules, apostrophes et tirets devenus des espaces (« d'amande » →
 * « d amande », « saint-jacques » → « saint jacques »).
 */
export function foldText(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[œŒ]/g, "oe")
    .replace(/[æÆ]/g, "ae")
    .toLowerCase()
    .replace(/['’\-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Exclusions appliquées AVANT le matching, sur le texte replié : ce qui
 * ressemble à un allergène sans en être un (« lait de coco », « noix de
 * muscade », « nouilles de riz »), ou ce qui en cache un autre (« lait
 * d'amande » → amande, « beurre de cacahuète » → cacahuète). C'est ce qui
 * autorise un dictionnaire généreux sans faux positifs grossiers.
 */
const EXCLUSIONS: [RegExp, string][] = [
  [/\b(lait|creme|boisson|yaourt|glace) (de|d) coco\b/g, " "],
  [/\bnoix de (coco|muscade)\b/g, " "],
  [/\bnoix de (saint|st) jacques\b/g, "saint jacques"],
  [/\bnoix de petoncles?\b/g, "petoncle"],
  [/\bfruits a coques?\b/g, "fruitsacoque"],
  [/\b(lait|creme|boisson|yaourt|glace) (de|d) (amande|noisette|cajou|riz|avoine|soja|epeautre|chataigne)s?\b/g, "$3"],
  [/\bbeurre (de|d) (cacahuete|cacahouete|arachide|amande|noisette|cajou)s?\b/g, "$2"],
  [/\b(nouilles?|vermicelles?|pates?|farine|galettes?|feuilles?|papier|gateaux?|crackers?) de riz\b/g, " "],
  [/\b(farine|semoule|tortillas?|galettes?|chips|pates?|nouilles?) de (mais|pois chiches?|sarrasin|chataignes?|lentilles?|manioc|quinoa)\b/g, " "],
  [/\bcreme de (balsamique|vinaigre)\b/g, "balsamique"],
  [/\bcreme (de|d) marrons?\b/g, " "],
  [/\b(fromage|cheddar|mozzarella|mozza|parmesan|feta|creme|beurre|yaourt|glace|mayonnaise|mayo|lait)s? (vegan|vegane|vegetal|vegetale)\b/g, " "],
  [/\bpate (de|d) (curry|piment|tamarin|sesame|cacahuete|cacahouete|arachide|amande|pistache|olive|tomate|truffe|miso|crevette)s?\b/g, "$2"],
  [/\bpate a tartiner\b/g, "nutella"],
  [/\bglace (de|d) (viande|volaille|poisson)\b/g, " "],
  [/\boeufs? de (poisson|lump|saumon|truite|cabillaud|hareng)s?\b/g, "$1"],
];

function applyExclusions(folded: string): string {
  let out = folded;
  for (const [re, repl] of EXCLUSIONS) out = out.replace(re, repl);
  return out.replace(/\s+/g, " ").trim();
}

/**
 * Dictionnaire : fragments de regex sur le texte replié, `s?` pour les
 * pluriels. Généreux à dessein — le pizzaiolo relit. Quelques choix :
 *  - les pignons ne sont PAS un fruit à coque au sens INCO (graines) : jamais
 *    mappés ; « pesto » suggère lait (parmesan) + fruits à coque, la cajou
 *    étant fréquente dans le pesto industriel ;
 *  - « surimi » → poissons (les crustacés éventuels restent au jugement du
 *    pizzaiolo) ;
 *  - les sulfites ne sont suggérés que sur mention explicite (vin, balsamique,
 *    cidre…), jamais sur un simple « vinaigre ».
 */
const DICTIONARY: Record<AllergenKey, string[]> = {
  gluten: [
    "gluten", "bles?", "froment", "farine", "pates?", "pains?", "pita", "naan", "chapati", "buns?", "brioches?",
    "focaccia", "ciabatta", "baguette", "toasts?", "croutons?", "chapelure", "panko", "panee?s?", "panure",
    "semoule", "couscous", "boulgour", "bulgur", "epeautre", "seigle", "orge", "avoine", "kamut", "seitan",
    "tortillas?", "wraps?", "galettes? de ble", "nouilles?", "ramen", "udon", "somen", "lasagnes?", "raviolis?",
    "ravioles?", "gnocchis?", "tagliatelles?", "penne", "spaghettis?", "linguine", "fusilli", "macaronis?",
    "cannellonis?", "tortellinis?", "croque", "bieres?", "biscuits?", "speculoos", "genoise", "crepes?",
    "gaufres?", "feuillete?e?s?", "brick", "gyozas?", "dumplings?", "bao", "tempura", "sauce soja", "shoyu",
    "teriyaki", "hoisin", "bechamel", "malt", "muesli", "granola", "cheesecake", "tiramisu", "crumble",
    "tartes?", "tartelettes?", "pizzas?", "calzone", "panzerotti", "arancini", "croquettes?", "hot dog",
    "sandwichs?", "bagels?", "bretzels?", "nutella", "fraisier", "millefeuille", "profiteroles?",
  ],
  crustaces: [
    "crustaces?", "crevettes?", "gambas", "langoustines?", "langouste", "homard", "crabe", "tourteau",
    "ecrevisses?", "scampis?", "krill", "fruits de mer", "frutti di mare", "bisque", "shrimps?", "prawns?",
  ],
  oeufs: [
    "oeufs?", "eggs?", "omelette", "mayonnaise", "mayo", "aioli", "rouille", "bearnaise", "hollandaise",
    "carbonara", "meringue", "creme anglaise", "creme patissiere", "tiramisu", "brioches?", "pates fraiches",
    "quiche", "flan", "sabayon", "ile flottante", "crepes?", "gaufres?", "pain perdu", "panee?s?", "sauce cesar",
    "caesar", "ranch", "sauce tartare", "remoulade", "sauce cocktail", "sauce burger", "sauce club", "samourai",
    "algerienne", "biggy", "andalouse", "cheesecake", "fraisier", "millefeuille", "profiteroles?", "genoise",
  ],
  poissons: [
    "poissons?", "anchois", "thon", "saumon", "cabillaud", "morue", "colin", "merlu", "bar", "loup",
    "daurade", "dorade", "sardines?", "maquereau", "hareng", "truite", "sole", "lotte", "espadon", "tilapia",
    "panga", "rouget", "lieu noir", "lieu jaune", "nuoc mam", "nuoc cham", "sauce poisson", "fish sauce",
    "worcestershire", "surimi", "tarama", "caviar", "brandade", "poutargue", "bottarga", "sauce cesar", "caesar",
    "tapenade", "bagna cauda", "sashimi", "sushis?",
  ],
  arachides: ["arachides?", "cacahuetes?", "cacahouetes?", "peanuts?", "satay", "sate", "sauce cacahuete"],
  soja: [
    "soja", "soya", "soy", "tofu", "tempeh", "edamame", "miso", "sauce soja", "shoyu", "tamari", "teriyaki",
    "yakitori", "hoisin", "natto", "ponzu", "nutella",
  ],
  lait: [
    "lait", "fromages?", "mozza", "mozzarella", "fior di latte", "burrata", "stracciatella", "gorgonzola",
    "parmesan", "parmigiano", "grana", "pecorino", "ricotta", "chevre", "feta", "emmental", "comte", "raclette",
    "reblochon", "scamorza", "provola", "provolone", "taleggio", "fontina", "cheddar", "gruyere", "bleu",
    "roquefort", "brie", "camembert", "munster", "mascarpone", "tomme", "beaufort", "cantal", "morbier",
    "saint marcellin", "saint nectaire", "saint felicien", "halloumi", "paneer", "mimolette", "maroilles",
    "boursin", "philadelphia", "cream cheese", "cremes?", "creme fraiche", "beurre", "yaourts?", "yogourt",
    "yoghourt", "tzatziki", "raita", "lassi", "chantilly", "glaces?", "creme glacee", "panna cotta", "tiramisu",
    "cheesecake", "bechamel", "carbonara", "alfredo", "ranch", "sauce blanche", "sauce fromagere", "cheese",
    "sauce cheddar", "ghee", "kefir", "milk", "butter", "nutella", "chocolat au lait", "chocolat blanc",
    "gratine?e?s?", "croque", "sauce cesar", "caesar", "pesto", "fraisier", "millefeuille", "profiteroles?",
  ],
  fruits_a_coque: [
    "fruitsacoque", "noix", "noisettes?", "amandes?", "pistaches?", "cajou", "pecan", "macadamia",
    "noix du bresil", "praline?e?s?", "nougat", "frangipane", "nutella", "gianduja", "massepain", "pesto",
    "financiers?", "dacquoise", "baklava",
  ],
  celeri: ["celeri", "celery", "sel de celeri"],
  moutarde: [
    "moutarde", "mustard", "dijon", "vinaigrette", "remoulade", "ravigote", "gribiche", "miel moutarde",
    "honey mustard", "mayonnaise", "mayo",
  ],
  sesame: ["sesame", "tahini?e?", "tahin", "houmous", "hummus", "houmos", "halva", "halwa", "gomasio", "zaatar", "dukkah"],
  sulfites: [
    "sulfites?", "vins?", "balsamique", "vinaigre de vin", "champagne", "prosecco", "cidre", "marsala", "porto",
  ],
  lupin: ["lupin", "farine de lupin"],
  mollusques: [
    "mollusques?", "moules?", "calamars?", "calmars?", "calamari", "encornets?", "seiche", "poulpe", "pieuvre",
    "huitres?", "sauce huitre", "oyster sauce", "palourdes?", "coques?", "bulots?", "escargots?", "saint jacques",
    "st jacques", "petoncles?", "ormeaux?", "fruits de mer", "frutti di mare", "vongole", "chipirons?", "supions?",
    "octopus", "squid", "clams", "oysters", "mussels", "scallops",
  ],
};

const MATCHERS: { key: AllergenKey; re: RegExp }[] = ALLERGENS.map((a) => ({
  key: a.key,
  re: new RegExp(`\\b(?:${DICTIONARY[a.key].join("|")})\\b`),
}));

/** Ce que « sans … » sait annuler en plus du dictionnaire lui-même. */
const NEGATION_ALIASES: { key: AllergenKey; re: RegExp }[] = [
  { key: "lait", re: /\b(lactose|laitiers?|laitieres?|produits? laitiers?)\b/ },
  { key: "fruits_a_coque", re: /\bfruits? a coques?\b/ },
];

const NEGATION_SPLIT = /\bsans\b|\bzero\b|\b0 ?%/;
const VEGAN_RE = /\b(vegan|vegane|vegans|veganes|vegetalien|vegetalienne|vegetaliens|vegetaliennes|100 ?% vegetale?)\b/;
const VEGETARIAN_RE = /\b(vegetarien|vegetarienne|vegetariens|vegetariennes|vege|veggie)\b/;
const VEGAN_NEGATES: AllergenKey[] = ["lait", "oeufs", "poissons", "crustaces", "mollusques"];
const VEGETARIAN_NEGATES: AllergenKey[] = ["poissons", "crustaces", "mollusques"];

function matchKeys(folded: string, withAliases = false): Set<AllergenKey> {
  const out = new Set<AllergenKey>();
  if (!folded.trim()) return out;
  for (const m of MATCHERS) if (m.re.test(folded)) out.add(m.key);
  if (withAliases) for (const a of NEGATION_ALIASES) if (a.re.test(folded)) out.add(a.key);
  return out;
}

export type DetectOptions = { type?: string | null; cuisine?: string | null };

/**
 * Ce que le produit principal de la cuisine porte d'office, avant même la
 * liste d'ingrédients : la pâte d'une pizza, le bun d'un burger, la tortilla
 * d'un tacos. Le type technique « pizza » désigne ce produit principal quelle
 * que soit la cuisine (cuisines.ts).
 */
export function impliedAllergens(type?: string | null, cuisine?: string | null): AllergenKey[] {
  if (type !== "pizza") return [];
  switch (normalizeCuisine(cuisine)) {
    case "pizzeria":
    case "burger":
    case "tacos":
      return ["gluten"];
    default:
      return [];
  }
}

/**
 * Détecte les allergènes d'un texte libre (ingrédients, ou nom + ingrédients).
 * Chaque segment (virgule, « et »…) est la portée de sa négation : « pâte
 * sans gluten, pain à l'ail » garde le gluten du pain, « mozzarella sans
 * lactose » n'a pas de lait. Un plat « vegan » annule lait, œufs, poissons,
 * crustacés et mollusques partout ; « végétarien », poissons et coquillages.
 * Une négation, où qu'elle soit, lève aussi l'allergène implicite du type.
 */
export function detectAllergens(text: string, opts: DetectOptions = {}): AllergenKey[] {
  const folded = applyExclusions(foldText(text || ""));
  const found = new Set<AllergenKey>();
  // Négations qui portent sur tout le plat : « vegan » / « végétarien », et
  // un « sans lactose » posé seul dans son segment (sans ingrédient devant).
  const globalNeg = new Set<AllergenKey>();
  if (VEGAN_RE.test(folded)) VEGAN_NEGATES.forEach((k) => globalNeg.add(k));
  else if (VEGETARIAN_RE.test(folded)) VEGETARIAN_NEGATES.forEach((k) => globalNeg.add(k));
  const negatedAnywhere = new Set<AllergenKey>(globalNeg);
  for (const seg of splitIngredients(folded)) {
    const [pos, ...negs] = seg.split(NEGATION_SPLIT);
    const segNeg = matchKeys(negs.join(" "), true);
    if (!pos.trim()) segNeg.forEach((k) => globalNeg.add(k));
    segNeg.forEach((k) => negatedAnywhere.add(k));
    for (const k of matchKeys(pos)) if (!segNeg.has(k) && !globalNeg.has(k)) found.add(k);
  }
  for (const k of globalNeg) found.delete(k);
  for (const k of impliedAllergens(opts.type, opts.cuisine)) if (!negatedAnywhere.has(k)) found.add(k);
  return sortKeys(found);
}

/** Détection sur un article : le nom compte (« Tiramisu », « Bière blonde », « Vin rouge »). */
export function detectItemAllergens(item: Pick<MenuItem, "name" | "ingredients" | "type">, cuisine?: string | null): AllergenKey[] {
  return detectAllergens(`${item.name || ""}, ${item.ingredients || ""}`, { type: item.type, cuisine });
}

/* -------------------------------------------------------------------------- */
/* Affichage et convention serveur                                            */
/* -------------------------------------------------------------------------- */

/**
 * La liste à montrer au client : null tant que le pizzaiolo n'a pas relu
 * (rien sur la carte, « sur demande » sur la page), sinon la liste confirmée —
 * éventuellement vide, ce qui est une information en soi.
 */
export function itemAllergensForDisplay(item: Pick<MenuItem, "allergens" | "allergens_confirmed_at">): AllergenKey[] | null {
  if (!item.allergens_confirmed_at) return null;
  return normalizeAllergens(item.allergens ?? []);
}

/** La ligne « gluten, lait » d'une carte : null tant que non relu, ou si aucun allergène. */
export function allergensLine(item: Pick<MenuItem, "allergens" | "allergens_confirmed_at">): string | null {
  const keys = itemAllergensForDisplay(item);
  return keys?.length ? formatAllergens(keys) : null;
}

export type AllergensPatchInput = {
  name?: string;
  ingredients?: string;
  type?: string | null;
  allergens?: unknown;
  /** true : relu par le pizzaiolo ; false : « à vérifier ». Jamais une colonne. */
  allergens_confirmed?: boolean;
};

/**
 * Convention serveur, pure : ce qu'un patch d'article écrit dans les colonnes
 * `allergens` / `allergens_confirmed_at`. Une liste fournie est normalisée ;
 * à la création sans liste, la détection est posée non confirmée ; un patch
 * qui ne parle pas d'allergènes ne touche pas aux colonnes. La sortie ne
 * contient jamais `allergens_confirmed` (PostgREST refuserait la colonne).
 */
export function allergensPatch(
  patch: AllergensPatchInput,
  ctx: { cuisine?: string | null; isCreate: boolean; now?: Date },
): { allergens?: AllergenKey[]; allergens_confirmed_at?: string | null } {
  const out: { allergens?: AllergenKey[]; allergens_confirmed_at?: string | null } = {};
  if (patch.allergens !== undefined) out.allergens = normalizeAllergens(patch.allergens);
  else if (ctx.isCreate) out.allergens = detectAllergens(`${patch.name ?? ""}, ${patch.ingredients ?? ""}`, { type: patch.type, cuisine: ctx.cuisine });
  if (typeof patch.allergens_confirmed === "boolean") out.allergens_confirmed_at = patch.allergens_confirmed ? (ctx.now ?? new Date()).toISOString() : null;
  else if (ctx.isCreate) out.allergens_confirmed_at = null;
  return out;
}

/** Articles jamais relus — le backlog du dashboard. */
export function pendingAllergenItems<T extends Pick<MenuItem, "allergens_confirmed_at">>(menu: readonly T[]): T[] {
  return menu.filter((m) => !m.allergens_confirmed_at);
}

/* -------------------------------------------------------------------------- */
/* Prix, origine des viandes, traces                                          */
/* -------------------------------------------------------------------------- */

/**
 * La mention qui accompagne les prix : « service compris » n'a de sens qu'avec
 * du service en salle ; à emporter et en livraison, les prix sont simplement
 * TTC (arrêté du 27 mars 1987 pour les restaurants, code de la consommation
 * pour la vente à distance).
 */
export function priceNotice(config: Pick<PizzeriaConfig, "modes">): string {
  return config.modes?.place ? "Prix nets TTC, service compris" : "Prix TTC";
}

export type MeatFamilyKey = "bovine" | "porcine" | "volaille" | "ovine" | "autre";
export type MeatOrigins = Partial<Record<MeatFamilyKey, string>>;

export const MEAT_FAMILIES: readonly { key: MeatFamilyKey; label: string; hint: string }[] = [
  { key: "bovine", label: "Bœuf", hint: "Steak haché, bolognaise, bresaola…" },
  { key: "porcine", label: "Porc", hint: "Jambon, lardons, chorizo, bacon…" },
  { key: "volaille", label: "Volaille", hint: "Poulet, dinde, canard…" },
  { key: "ovine", label: "Agneau / mouton", hint: "Merguez, kefta…" },
  { key: "autre", label: "Autres viandes", hint: "Veau, cheval, gibier…" },
];

const MEAT_KEYS = new Set<string>(MEAT_FAMILIES.map((f) => f.key));
const MEAT_ORIGIN_MAX = 120;

/** Origines lisibles depuis le jsonb : clés connues, valeurs trimées, vides écartées. */
export function parseMeatOrigins(raw: unknown): MeatOrigins {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out: MeatOrigins = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!MEAT_KEYS.has(k) || typeof v !== "string") continue;
    const s = v.trim().slice(0, MEAT_ORIGIN_MAX);
    if (s) out[k as MeatFamilyKey] = s;
  }
  return out;
}

/** Les origines renseignées, dans l'ordre des familles, prêtes à afficher. */
export function meatOriginLines(origins: MeatOrigins | null | undefined): { key: MeatFamilyKey; label: string; origin: string }[] {
  const o = parseMeatOrigins(origins);
  return MEAT_FAMILIES.filter((f) => o[f.key]).map((f) => ({ key: f.key, label: f.label, origin: o[f.key]! }));
}

const MEAT_MATCHERS: { key: MeatFamilyKey; re: RegExp }[] = [
  { key: "bovine", re: /\b(boeuf|steaks?|smash|bavette|entrecote|rumsteck|onglet|carpaccio|bresaola|viande hachee|bolognaise|ragu|beef|burgers? de boeuf)\b/ },
  { key: "porcine", re: /\b(porc|jambon|lardons?|pancetta|guanciale|speck|coppa|chorizo|saucisson|salami|ventricina|nduja|soppressata|spianata|mortadelle|bacon|saucisses?|lard|rillettes|andouille|cochon|travers|ribs|pulled pork|char siu|prosciutto|pepperoni)\b/ },
  { key: "volaille", re: /\b(poulet|dinde|canard|volaille|chicken|nuggets|tenders|wings|magret|foie gras|pintade|cailles?|tandoori|yakitori|cordon bleu)\b/ },
  { key: "ovine", re: /\b(agneau|mouton|merguez|gigot|kofta|kefta)\b/ },
];

/** Familles de viande que la carte semble servir (heuristique par mots-clés sur nom + ingrédients). */
export function meatFamiliesOnMenu(menu: readonly Pick<MenuItem, "name" | "ingredients" | "type" | "dispo">[]): MeatFamilyKey[] {
  const found = new Set<MeatFamilyKey>();
  for (const m of menu) {
    if (m.dispo === false) continue;
    const folded = foldText(`${m.name || ""}, ${m.ingredients || ""}`);
    for (const mm of MEAT_MATCHERS) if (mm.re.test(folded)) found.add(mm.key);
  }
  return MEAT_FAMILIES.map((f) => f.key).filter((k) => found.has(k));
}

export const DEFAULT_ALLERGEN_NOTICE =
  "Nos plats sont préparés dans une cuisine qui manipule l'ensemble des 14 allergènes : des traces sont possibles. Pour toute allergie, dis-le nous au moment de la commande.";

/** La mention traces affichée : celle du pizzaiolo, ou la phrase proposée. */
export function allergenNoticeText(config: Pick<PizzeriaConfig, "allergenNotice">): string {
  return (config.allergenNotice || "").trim() || DEFAULT_ALLERGEN_NOTICE;
}

/**
 * Ce qui manque à une vitrine pour informer complètement le client — même
 * contrat que `storefrontLegalGaps` : des libellés prêts à lister, vide =
 * complet. Les allergènes des articles indisponibles ne comptent pas ; les
 * viandes ne sont réclamées que si la carte semble en servir.
 */
export function consumerInfoGaps(
  config: Pick<PizzeriaConfig, "meatOrigins">,
  menu: readonly Pick<MenuItem, "name" | "ingredients" | "type" | "dispo" | "allergens_confirmed_at">[],
): string[] {
  const gaps: string[] = [];
  const pending = pendingAllergenItems(menu.filter((m) => m.dispo !== false)).length;
  if (pending === 1) gaps.push("1 article sans allergènes confirmés");
  else if (pending > 1) gaps.push(`${pending} articles sans allergènes confirmés`);
  const origins = parseMeatOrigins(config.meatOrigins);
  const missing = meatFamiliesOnMenu(menu).filter((k) => !origins[k]);
  if (missing.length) {
    const labels = missing.map((k) => MEAT_FAMILIES.find((f) => f.key === k)!.label.toLowerCase());
    gaps.push(`origine des viandes (${labels.join(", ")})`);
  }
  return gaps;
}
