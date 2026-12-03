/**
 * Forneria — la vue 3D dessinée : quel plat, quelles couches.
 *
 * Trois plats se dessinent d'après leur liste d'ingrédients, dans le même
 * style graphique : la pizza (pizza-3d.ts — un disque à corniche, ou un
 * calzone qui s'ouvre), le burger (burger-3d.ts — une pile entre deux pains)
 * et la salade (salad-3d.ts — un saladier, son lit, ses garnitures ; les
 * bowls aussi). Ce module reconnaît le plat d'un article de la carte et en
 * donne les couches ; la scène (pizza-3d-scene.ts) les dessine. Zéro
 * dépendance à three, exécutable côté client comme côté serveur.
 */
import { subjectForMenuType } from "./ai-image-styles";
import { BURGER_MAX_LAYERS, planBurgerLayers, resolveBurgerIngredient } from "./burger-3d";
import { VIEW3D_MAX_LAYERS, planPizzaLayers, pizzaForm, type PizzaForm } from "./pizza-3d";
import { layerIngredients } from "./pizza-3d-toppings";
import { SALAD_MAX_LAYERS, defaultSaladBed, planSaladLayers, resolveSaladBed, resolveSaladIngredient } from "./salad-3d";
import type { MenuItem, MenuType, Pizza3dLayer } from "./types";

/** Les plats qui se dessinent. */
export type View3dDish = "pizza" | "burger" | "salad";
/** La forme dessinée : le plat, et pour une pizza, pizza ou calzone. */
export type View3dForm = PizzaForm | "burger" | "salad";
export type View3dReady = { layers: Pizza3dLayer[]; form: View3dForm };

/** Types jamais dessinés : boissons, desserts, suppléments. */
export const NO_VIEW3D_TYPES: readonly MenuType[] = ["boisson", "dessert", "supplement"];

/** Couches au-delà desquelles le plan regroupe (pains, lit et pâte compris). */
export const VIEW3D_MAX: Record<View3dDish, number> = { pizza: VIEW3D_MAX_LAYERS, burger: BURGER_MAX_LAYERS, salad: SALAD_MAX_LAYERS };

/** Ce qu'il faut pour que la vue ait quelque chose à montrer : la base et un ingrédient — un burger, ses deux pains autour. */
export const VIEW3D_MIN: Record<View3dDish, number> = { pizza: 2, burger: 3, salad: 2 };

/** Pour les textes : « Décomposer la pizza », « ton burger »… */
export const DISH_WORDS: Record<View3dDish, { noun: string; the: string; your: string }> = {
  pizza: { noun: "pizza", the: "la pizza", your: "ta pizza" },
  burger: { noun: "burger", the: "le burger", your: "ton burger" },
  salad: { noun: "salade", the: "la salade", your: "ta salade" },
};

export const dishOfForm = (form: View3dForm): View3dDish => (form === "burger" || form === "salad" ? form : "pizza");

const fold = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/œ/g, "oe")
    .replace(/æ/g, "ae");

/** Un pain à burger dans la fiche : c'est un burger, où qu'il soit rangé (pas le « bun » d'un bo bun). */
const BUN = /(?<!bo )\bbuns?\b|pains? (a |de |pour )?(burger|hamburger)|pain brioche|brioche burger/;
const BURGER_NAME = /burger|\bsmash/;
const SALAD_NAME = /\bsalade|\bsalad\b|\bbowls?\b|\bpoke\b/;
/** « César revisitée » est une salade… sauf dans une burgerie, où ce peut être un burger. */
const CAESAR_NAME = /\bcesar\b|\bcaesar\b/;
/** Ce qui se mange en main ou se sert autrement : un « wrap César » n'est pas une salade, la salade de fruits non plus (celle de fruits de mer, si). */
const NOT_SALAD = /wrap|sandwich|panini|bagel|croque|tacos?|pizza|de fruits\b(?! de mer)/;
/** Ce qui s'annonce pizza : par son nom, ou par sa base en tête de liste. */
const PIZZA_NAME = /pizz|calzon/;
const PIZZA_BASE = /^(sauce tomate|base tomate|base creme|creme fraiche|creme\b)/;

/**
 * Le plat que dessine la vitrine pour cet article, ou null :
 * - jamais pour une boisson, un dessert, un supplément ;
 * - un pain à burger dans la fiche : un burger, où qu'il soit rangé ;
 * - le produit principal d'une pizzeria est une pizza — même la « Burger »
 *   (tomate, mozzarella, viande hachée) ;
 * - ailleurs, le nom décide : « Burger… », « Smash… », puis « Salade… »,
 *   « … bowl », « Poke… », « César… » ;
 * - le produit principal d'une burgerie est un burger ;
 * - mais ce qui s'annonce pizza (nom, ou base tomate/crème en tête de liste)
 *   n'est jamais dessiné en burger : une burgerie qui vend des pizzas (cuisine
 *   mal choisie à l'inscription) n'a pas de burger « 4 fromages ».
 * Sans cuisine (appels historiques), on suppose une pizzeria.
 */
export function view3dDish(item: { name?: string | null; ingredients?: string | null; type?: string | null }, cuisine?: string | null): View3dDish | null {
  const type = item.type ?? "pizza";
  if ((NO_VIEW3D_TYPES as readonly string[]).includes(type)) return null;
  const name = fold(item.name ?? "");
  const ingredients = fold(item.ingredients ?? "").trim();
  if (BUN.test(ingredients)) return "burger";
  const subject = subjectForMenuType(type, cuisine);
  if (subject === "pizza") return "pizza";
  const pizzaLike = PIZZA_NAME.test(name) || PIZZA_BASE.test(ingredients);
  if (BURGER_NAME.test(name)) return pizzaLike ? null : "burger";
  if ((SALAD_NAME.test(name) || (subject !== "burger" && CAESAR_NAME.test(name))) && !NOT_SALAD.test(name)) return "salad";
  if (subject === "burger") return pizzaLike ? null : "burger";
  return null;
}

/** Les couches du plat, d'après la fiche (et la forme : un calzone s'ouvre). */
export function planView3d(dish: View3dDish, item: { name?: string | null; ingredients?: string | null }): View3dReady {
  const ingredients = item.ingredients ?? "";
  if (dish === "burger") return { layers: planBurgerLayers(ingredients), form: "burger" };
  if (dish === "salad") return { layers: planSaladLayers(ingredients, item.name ?? ""), form: "salad" };
  return { layers: planPizzaLayers(ingredients), form: pizzaForm(item) };
}

/**
 * Ce que la vitrine propose : les couches d'un plat dessinable dont la vue
 * 3D est active (le défaut) et qui a de quoi s'empiler — null sinon.
 */
export function view3dReady(
  item: Pick<MenuItem, "view3d_enabled" | "ingredients"> & { name?: string | null; type?: string | null },
  cuisine?: string | null,
): View3dReady | null {
  if (!item.view3d_enabled) return null;
  const dish = view3dDish(item, cuisine);
  if (!dish) return null;
  const ready = planView3d(dish, item);
  return ready.layers.length >= VIEW3D_MIN[dish] ? ready : null;
}

/**
 * Les ingrédients d'une couche et leur dessin — sa pastille, et s'il a un
 * dessin à lui ou une forme générique : la fiche du dashboard et le labo le
 * signalent.
 */
export function view3dLayerIngredients(layer: Pizza3dLayer, form: View3dForm): { label: string; color: string; generic: boolean }[] {
  const parts = layer.parts ?? [layer.label];
  if (form === "burger") {
    return parts.map((label) => {
      const { visual } = resolveBurgerIngredient(label);
      return { label, color: visual.colors[0], generic: !!visual.generic };
    });
  }
  if (form === "salad") {
    if (layer.kind === "bed") return parts.map((label) => ({ label, color: (resolveSaladBed(label) ?? defaultSaladBed("").bed).colors[0], generic: false }));
    return parts.map((label) => {
      const visual = resolveSaladIngredient(label, layer.kind);
      return { label, color: visual.colors[0], generic: !!visual.generic };
    });
  }
  return layerIngredients(layer).map(({ label, visual }) => ({ label, color: visual.colors[0], generic: !!visual.generic }));
}
