/**
 * Forneria — vue 3D d'une salade (ou d'un bowl) : le plan des couches et le
 * dessin de chaque ingrédient.
 *
 * La salade est dessinée comme la pizza, d'après sa liste d'ingrédients : le
 * saladier et son lit en dôme (feuilles, céréales ou pâtes), puis les
 * garnitures posées dessus dans l'ordre de la fiche, l'assaisonnement en
 * filet pour finir. Les garnitures reprennent le dictionnaire de la pizza
 * (pizza-3d-toppings.ts), avec ce qui change dans une salade : l'œuf est dur,
 * la mozzarella en tranches, le poulet en aiguillettes, le chèvre chaud sur
 * sa tartine, le thon d'un poke en dés. Pur, testable, partagé avec le
 * dashboard ; la géométrie vit dans salad-3d-shapes.ts.
 */
import { classifyIngredient, mergeLabels, splitIngredients } from "./pizza-3d";
import { resolveIngredient, type ToppingVisual } from "./pizza-3d-toppings";
import type { Pizza3dLayer } from "./types";

/** Au-delà, les couches fusionnent (fromages, puis dernières garnitures) : la pile reste lisible. */
export const SALAD_MAX_LAYERS = 6;

/** Libellé du lit quand la fiche ne le nomme pas (« Salade César : poulet, parmesan, croûtons »). */
export const SALAD_BED_LABEL = "Salade";

/** Le lit : des feuilles froissées, un dôme de grains, un tas de pâtes. */
export type SaladBedKind = "leaves" | "grain" | "pasta";
export type SaladBed = { id: string; kind: SaladBedKind; colors: readonly string[] };

const fold = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/œ/g, "oe")
    .replace(/æ/g, "ae");

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

const bed = (id: string, kind: SaladBedKind, colors: readonly string[]): SaladBed => ({ id, kind, colors });
const LETTUCE = bed("lettuce", "leaves", ["#6f9f3f", "#9cc35f"]);
const RICE = bed("rice", "grain", ["#fbf9f3", "#e4ddcd"]);

/** Ce qui peut faire le lit, du plus précis au plus général. */
const BEDS: [RegExp, SaladBed][] = [
  [/roquette|rucola/, bed("rocket", "leaves", ["#4b7a2b", "#76a24a"])],
  [/epinards?|jeunes? pousses?|pousses d.epinard|kale/, bed("spinach", "leaves", ["#35652e", "#5a8a40"])],
  [/mache|cresson/, bed("lamb-lettuce", "leaves", ["#3f6f2e", "#62914a"])],
  [/frisee|endives?/, bed("frisee", "leaves", ["#a9c65c", "#d3e39a"])],
  [/salade|laitue|sucrine|romaine|iceberg|batavia|feuilles? de chene|mesclun|lettuce/, LETTUCE],
  [/quinoa/, bed("quinoa", "grain", ["#e3cf9c", "#c9a86a", "#9a3b2a"])],
  [/riz (complet|rouge|sauvage)/, bed("brown-rice", "grain", ["#dcc699", "#b99c68"])],
  [/riz noir/, bed("black-rice", "grain", ["#4a3a48", "#2e2430"])],
  [/\briz\b/, RICE],
  [/boulgour|boulghour|semoule|couscous|\bble\b|freekeh|epeautre|\borge\b|sarrasin|taboule/, bed("bulgur", "grain", ["#e6c985", "#c9a45a"])],
  [/lentilles?/, bed("lentils", "grain", ["#7c7a45", "#5e5c30"])],
  [/nouilles|vermicelles|soba|udon/, bed("noodles", "pasta", ["#efd9a0", "#d9bd78"])],
  [/pates|penne|fusilli|farfalle|coquillettes|macaroni|torsades|orecchiette/, bed("pasta", "pasta", ["#f2cf6b", "#e3b64e"])],
];

/** Le lit que nomme un ingrédient (« Mesclun », « Riz vinaigré », « Quinoa »), ou null. */
export function resolveSaladBed(label: string): SaladBed | null {
  const f = fold(label);
  return BEDS.find(([re]) => re.test(f))?.[1] ?? null;
}

/** Le lit d'une salade qui n'en nomme pas : du riz pour un poke, de la salade sinon. */
export function defaultSaladBed(name: string): { label: string; bed: SaladBed } {
  return /\bpok[eé]\b/.test(fold(name)) ? { label: "Riz", bed: RICE } : { label: SALAD_BED_LABEL, bed: LETTUCE };
}

/** Assaisonnements, en filet : [règle, identifiant, couleur]. */
const DRESSINGS: [RegExp, string, string][] = [
  [/balsami/, "balsamic", "#3b1f1c"],
  [/soja|soy|teriyaki|ponzu/, "soy", "#4a2616"],
  [/sesame|tahin|cacahuete|arachide|peanut|satay/, "sesame", "#c99a5a"],
  [/cesar|caesar|yaourt|fromage blanc|ranch|blanche|creme|tzatziki|legere|mayo/, "creamy", "#f2ecd8"],
  [/moutarde|miel/, "honey-mustard", "#d9a826"],
  [/yuzu|citron|agrumes|passion|mangue|orange/, "citrus", "#e8c547"],
  [/pesto|herbes|basilic|chimichurri|verte|menthe/, "herbs", "#6f9a3c"],
  [/sweet chili|chili|piquante|sriracha|harissa|pimen/, "chili", "#d4502c"],
  [/framboise|fruits rouges|grenade/, "raspberry", "#b8324a"],
  [/tomate/, "tomato", "#c63d26"],
];
/** La vinaigrette : un filet doré. */
const DRESSING_DEFAULT = { id: "vinaigrette", color: "#c9a13b" };

/** Ce qui assaisonne : sauces, vinaigrettes, crèmes, réductions. */
const DRESSING = /\bsauces?\b|vinaigrette|dressing|balsami|coulis|reduction|\bpesto\b|tahin|\bsoja\b|teriyaki|ponzu|mayo|yaourt|tzatziki|\bcreme\b/;

function dressing(f: string): ToppingVisual {
  const hit = DRESSINGS.find(([re]) => re.test(f));
  return { id: hit ? hit[1] : DRESSING_DEFAULT.id, shape: "drizzle", colors: [hit ? hit[2] : DRESSING_DEFAULT.color], size: 0.045, count: 3 };
}

const t = (id: string, shape: ToppingVisual["shape"], colors: readonly string[], size: number, count: number): ToppingVisual => ({ id, shape, colors, size, count });

/** Ce qui se dessine autrement dans une salade que sur une pizza — le reste vient du dictionnaire de la pizza. */
const SALAD_TOPPINGS: [RegExp, ToppingVisual][] = [
  [/chevre chaud|toasts? (de |au )?chevre|crottins? chauds?/, t("warm-goat", "toast", ["#d9953f", "#f0cf8e", "#f7f1e3"], 0.42, 3)],
  [/pains? (grille|toaste)s?|\btoasts?\b|tartines?|pain de campagne/, t("toast", "toast", ["#d9953f", "#f0cf8e"], 0.4, 3)],
  // L'œuf d'une salade est dur (ou mollet, poché) : coupé en deux ; « au plat », il reste celui de la pizza.
  [/\boeufs?\b(?!.*\bplat\b)|\begg\b/, t("egg-half", "egg-half", ["#fbf8ef", "#f4b02a"], 0.3, 4)],
  [/(billes?|perles?) de mozza|mozzarellin|bocconcin|ciliegin/, t("mozzarella-pearls", "pearl", ["#fbf8ef"], 0.17, 10)],
  [/mozza|fior di latte|fiordilatte|bufala|bufflonne/, t("mozzarella-slice", "round", ["#fbf8ef", "#f3ead2"], 0.36, 7)],
  [/thon (frais|cru|rouge|marine|mi.cuit|tataki)|tataki de thon/, t("tuna-cubes", "cube", ["#b8323f"], 0.2, 10)],
  [/saumon (frais|cru|crue|marine|gravlax|tataki)|tataki de saumon/, t("salmon-cubes", "cube", ["#f08a5d"], 0.2, 10)],
  [/poulet|chicken|dinde|volaille/, t("chicken-strip", "strip", ["#e7bf7c", "#c98e45"], 0.42, 7)],
  [/emmental|gruyere|comte|beaufort|cantal|mimolette|gouda|tomme|abondance/, t("cheese-cubes", "cube", ["#f5d77e"], 0.13, 14)],
  // Émietté, pas fondu : des éclats crème.
  [/gorgonzola|\bbleu\b|roquefort|fourme|stilton/, t("blue-crumbs", "crumble", ["#ece6d2"], 0.15, 14)],
  [/\briz\b/, t("rice", "specks", ["#f4efe2", "#e2d7bd"], 0.035, 90)],
];

/**
 * Le dessin d'un ingrédient de salade. Un assaisonnement (couche « sauce »,
 * ou libellé de sauce) est un filet ; une base de pizza n'a rien à faire
 * dans une salade : un filet aussi.
 */
export function resolveSaladIngredient(label: string, kind: Pizza3dLayer["kind"]): ToppingVisual {
  const main = label.split(/\s+ou\s+/i)[0];
  const f = fold(main);
  if (kind === "sauce" || DRESSING.test(f)) return dressing(f);
  const hit = SALAD_TOPPINGS.find(([re]) => re.test(f));
  if (hit) return hit[1];
  const visual = resolveIngredient(main, kind === "cheese" ? "cheese" : "topping");
  return visual.shape === "sauce" ? dressing(f) : visual;
}

/** Recettes d'une couche (le lit est dessiné à part, avec le saladier). */
export function resolveSaladLayer(layer: Pizza3dLayer): ToppingVisual[] {
  if (layer.kind === "bed") return [];
  return (layer.parts ?? layer.label.split(/\s*(?:,|&)\s*/).filter(Boolean)).map((label) => resolveSaladIngredient(label, layer.kind));
}

/** Découpe la fiche : virgules, points médians, « et », tirets d'incise, « & ». */
function saladUnits(text: string): string[] {
  return splitIngredients(text)
    .flatMap((s) => s.split(/\s+[—–-]\s+|\s*&\s*|\s+\+\s+/))
    .map((s) => s.trim())
    .filter(Boolean);
}

type Unit = { label: string; kind: Pizza3dLayer["kind"]; color: string };

function merged(units: Unit[], kind: Pizza3dLayer["kind"]): Pizza3dLayer {
  return { label: mergeLabels(units.map((u) => u.label)), kind, parts: units.map((u) => u.label), color: units[0].color };
}

/**
 * Plan des couches d'une salade :
 * 1. le lit, dans son saladier : les feuilles (ou céréales, pâtes) de la
 *    fiche — d'autres feuilles s'y ajoutent ; sans lit nommé, « Salade » (du
 *    riz pour un poke) ;
 * 2. les garnitures, dans l'ordre de la fiche ;
 * 3. l'assaisonnement, en dernier (toutes les sauces en une couche).
 * Au-delà de SALAD_MAX_LAYERS : les fromages fusionnent, puis les
 * dernières garnitures.
 */
export function planSaladLayers(ingredients: string, name = ""): Pizza3dLayer[] {
  const bedUnits: Unit[] = [];
  let bedKind: SaladBedKind | null = null;
  const toppings: Unit[] = [];
  const dressings: Unit[] = [];
  for (const raw of saladUnits(ingredients)) {
    const label = capitalize(raw);
    const f = fold(raw);
    if (classifyIngredient(raw) === "skip") continue;
    const asBed = resolveSaladBed(raw);
    // Le premier lit décide ; des feuilles s'ajoutent à des feuilles, le reste devient garniture.
    if (asBed && (!bedKind || (bedKind === "leaves" && asBed.kind === "leaves"))) {
      bedKind ??= asBed.kind;
      bedUnits.push({ label, kind: "bed", color: asBed.colors[0] });
    } else if (DRESSING.test(f)) {
      dressings.push({ label, kind: "sauce", color: dressing(f).colors[0] });
    } else {
      const kind = classifyIngredient(raw) === "cheese" ? "cheese" : "topping";
      toppings.push({ label, kind, color: resolveSaladIngredient(raw, kind).colors[0] });
    }
  }
  const fallback = defaultSaladBed(name);
  const bedLayer = bedUnits.length ? merged(bedUnits, "bed") : { label: fallback.label, kind: "bed" as const, parts: [fallback.label], color: fallback.bed.colors[0] };

  let middle: Pizza3dLayer[] = toppings.map((u) => ({ label: u.label, kind: u.kind, parts: [u.label], color: u.color }));
  const total = () => 1 + middle.length + (dressings.length ? 1 : 0);
  if (total() > SALAD_MAX_LAYERS) {
    const cheeses = toppings.filter((u) => u.kind === "cheese");
    if (cheeses.length > 1) {
      let placed = false;
      middle = middle.flatMap((l) => {
        if (l.kind !== "cheese") return [l];
        if (placed) return [];
        placed = true;
        return [merged(cheeses, "cheese")];
      });
    }
  }
  if (total() > SALAD_MAX_LAYERS) {
    // Les dernières garnitures fusionnent en une seule — l'assaisonnement reste à part, dessus.
    const keep = SALAD_MAX_LAYERS - 2 - (dressings.length ? 1 : 0);
    const tail = middle.slice(keep);
    const parts = tail.flatMap((l) => l.parts ?? [l.label]);
    middle = [...middle.slice(0, keep), { label: mergeLabels(tail.map((l) => l.label)), kind: "topping", parts, color: tail[0].color }];
  }
  return [bedLayer, ...middle, ...(dressings.length ? [merged(dressings, "sauce")] : [])];
}
