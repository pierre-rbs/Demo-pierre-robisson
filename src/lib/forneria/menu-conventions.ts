/**
 * Forneria — les conventions d'un article de la carte, appliquées à chaque
 * écriture quelle que soit la porte : la fiche du dashboard (actions/menu.ts)
 * comme le serveur MCP (site-store.ts). Une seule implémentation des
 * invariants, deux portes d'entrée.
 *
 * Module PUR : aucune écriture, aucun accès réseau — testable en vitest.
 */
import { MENU_TYPES } from "./defaults";
import { dateKeyDiffDays, parseDateKey } from "./time";
import { allergensPatch, type AllergenKey } from "./allergens";
import { NO_VIEW3D_TYPES } from "./view-3d";
import type { MenuBadge, MenuSize, MenuType, SupplementTargets } from "./types";

export type MenuItemInput = {
  name: string;
  type: MenuType;
  ingredients: string;
  price: number;
  was?: number | null;
  sizes?: MenuSize[];
  badges?: MenuBadge[];
  image_url?: string | null;
  source_image_path?: string | null;
  uploaded_image_url?: string | null;
  dispo: boolean;
  /** Catégorie fiscale : décide du taux de TVA appliqué à l'encaissement. */
  vat_category?: "immediat" | "conditionne" | "alcool" | "autre";
  applies_to?: SupplementTargets | null;
  /** Fenêtre « Pizza du moment » (jours locaux pizzeria, bornes incluses) — les deux ensemble ou aucune. */
  special_from?: string | null;
  special_until?: string | null;
  /** Vue 3D éclatée proposée sur la vitrine (pizzas, burgers, salades ; active par défaut, le logo apparaît dès qu'un ingrédient est renseigné). */
  view3d_enabled?: boolean;
  /** Allergènes retenus (clés du registre allergens.ts). Absent à la création = détection serveur, non confirmée. */
  allergens?: AllergenKey[];
  /** true : le pizzaiolo a relu la liste (allergens_confirmed_at = now) ; false : « à vérifier ». Jamais une colonne. */
  allergens_confirmed?: boolean;
};

/**
 * Convention tailles : quand `sizes` est non vide, `price` = prix le plus bas
 * (affichage « dès X € ») et `was` n'a pas de sens — imposé côté serveur.
 */
export function applySizesConvention<T extends { price?: number; was?: number | null; sizes?: MenuSize[] }>(patch: T): T {
  if (!patch.sizes?.length) return patch;
  return { ...patch, price: Math.min(...patch.sizes.map((s) => s.price)), was: null };
}

/**
 * Convention suppléments : un supplément a un prix fixe (ni tailles, ni prix
 * barré) et porte son ciblage `applies_to` normalisé ; les autres types
 * n'en portent jamais (nettoyé si un supplément est requalifié en produit).
 */
export function applySupplementConvention<T extends Partial<MenuItemInput>>(patch: T): T {
  if (!("type" in patch) || patch.type === undefined) return patch;
  if (patch.type !== "supplement") return { ...patch, applies_to: null };
  const validTypes = new Set(MENU_TYPES.map((t) => t.value));
  const raw = patch.applies_to;
  const applies_to: SupplementTargets = {
    types: [...new Set((raw?.types ?? []).filter((t) => validTypes.has(t)))],
    item_ids: [...new Set((raw?.item_ids ?? []).filter(Boolean))],
  };
  return { ...patch, applies_to, sizes: [], was: null };
}

/**
 * Convention « Pizza du moment » : les deux dates vont ensemble (contrainte
 * SQL menu_item_special_window), from <= until, et un supplément n'est
 * jamais temporaire. Retourne un message d'erreur plutôt qu'un patch si la
 * fenêtre est incohérente.
 */
export function applySpecialConvention<T extends Partial<MenuItemInput>>(patch: T): T | { error: string } {
  const touchesWindow = "special_from" in patch || "special_until" in patch;
  if (!touchesWindow && patch.type !== "supplement") return patch;
  if (patch.type === "supplement") return { ...patch, special_from: null, special_until: null };
  const from = patch.special_from ?? null;
  const until = patch.special_until ?? null;
  if (!from && !until) return { ...patch, special_from: null, special_until: null };
  if (!from || !until) return { error: "Renseigne les deux dates de la pizza du moment (début et fin)." };
  if (!parseDateKey(from) || !parseDateKey(until)) return { error: "Dates de la pizza du moment invalides." };
  if (dateKeyDiffDays(from, until) < 0) return { error: "La date de fin doit être après la date de début." };
  return { ...patch, special_from: from, special_until: until };
}

/**
 * Convention vue 3D : un article qui ne se dessine jamais (boisson, dessert,
 * supplément) ne la propose pas — un plat requalifié en dessert la perd.
 * Pour les autres, l'option dit seulement si le restaurateur l'a coupée :
 * la vitrine reconnaît ensuite le plat (view3dDish — pizza, burger, salade).
 */
export function applyView3dConvention<T extends Partial<MenuItemInput>>(patch: T): T {
  if (!("type" in patch) || patch.type === undefined || !NO_VIEW3D_TYPES.includes(patch.type)) return patch;
  return { ...patch, view3d_enabled: false };
}

/**
 * Convention allergènes : la liste fournie est normalisée (clés connues,
 * dédoublonnées, triées INCO) ; à la création sans liste, la détection est
 * posée NON confirmée — la vitrine ne montre rien tant que le pizzaiolo n'a
 * pas relu. `allergens_confirmed` n'est pas une colonne : il devient
 * `allergens_confirmed_at` et disparaît du patch envoyé à PostgREST.
 */
export function applyAllergensConvention<T extends Partial<MenuItemInput>>(
  patch: T,
  cuisine: string,
  isCreate: boolean,
): Omit<T, "allergens" | "allergens_confirmed"> & { allergens?: AllergenKey[]; allergens_confirmed_at?: string | null } {
  const { allergens: _a, allergens_confirmed: _c, ...rest } = patch;
  void _a;
  void _c;
  return { ...rest, ...allergensPatch(patch, { cuisine, isCreate }) };
}

/** Les quatre conventions de forme, dans l'ordre où la fiche les a toujours appliquées. */
export function applyMenuConventions<T extends Partial<MenuItemInput>>(patch: T): T | { error: string } {
  return applySpecialConvention(applySupplementConvention(applySizesConvention(applyView3dConvention(patch))));
}

/** Vue 3D active par défaut (dessinée, elle ne coûte rien) — la vitrine ne la montre qu'aux pizzas, burgers et salades. */
export function defaultView3d(type: MenuType): boolean {
  return !NO_VIEW3D_TYPES.includes(type);
}
