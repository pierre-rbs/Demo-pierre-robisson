/**
 * Forneria — catalogue plateforme de suppléments : types et helpers
 * client-safe (le picker de la fiche article et le modal admin les
 * consomment). Plus simple que les boissons : une seule image uploadée par
 * l'admin, pas de génération IA ni de styles. Les lectures/écritures vivent
 * dans queries.ts et actions/platform-supplements.ts.
 */
import { normalizeDrinkName, pickDrinkVariant, type PlatformDrinkImage, type PlatformDrinkImageStatus } from "./platform-drinks";
import type { AiImageStyleId } from "./ai-image-styles";

export type PlatformSupplement = {
  id: string;
  name: string;
  sortOrder: number;
  /** Photo brute uploadée par l'admin — repli tant que les variantes IA ne sont pas prêtes. */
  imageUrl: string;
  focusX: number;
  focusY: number;
  /** false = pas de photo source privée, régénération indisponible. */
  hasSource: boolean;
  /** Variantes IA par style (Fond clair / Fond cuisine), comme les boissons. */
  images: PlatformDrinkImage[];
};

/** Ligne platform_supplement (+ jointure images) → PlatformSupplement. Partagé
 * entre la lecture RSC (queries.ts) et le job d'import de carte (service role). */
export function mapPlatformSupplementRow(row: {
  id: string;
  name: string;
  sort_order: number;
  image_url: string;
  focus_x: number;
  focus_y: number;
  source_image_path: string | null;
  platform_supplement_image: { style: string; status: string; url: string | null; error: string | null }[] | null;
}): PlatformSupplement {
  return {
    id: row.id,
    name: row.name,
    sortOrder: row.sort_order,
    imageUrl: row.image_url,
    focusX: row.focus_x,
    focusY: row.focus_y,
    hasSource: !!row.source_image_path,
    images: (row.platform_supplement_image ?? []).map((i) => ({
      style: i.style,
      status: i.status as PlatformDrinkImageStatus,
      url: i.url,
      error: i.error,
    })),
  };
}

/**
 * Visuel affichable d'un supplément : la variante IA du style préféré si elle
 * est prête (sinon l'autre style), sinon la photo brute uploadée. style null
 * = photo brute (le cadrage vient alors du catalogue, pas du fond de
 * référence).
 */
export function pickSupplementVisual(
  sup: PlatformSupplement,
  preferredStyle: AiImageStyleId,
): { url: string; style: string | null } | null {
  const v = pickDrinkVariant(sup, preferredStyle);
  if (v?.url) return { url: v.url, style: v.style };
  return sup.imageUrl ? { url: sup.imageUrl, style: null } : null;
}

/**
 * Normalise un nom de supplément pour le rapprochement : la base commune aux
 * boissons (minuscules, accents, ponctuation, volumes) + les prix recopiés de
 * la carte (« +1,50 € ») et les mots « supplément »/« extra » — « Supplément
 * burrata +2€ » et « Burrata » donnent la même clé.
 */
export function normalizeSupplementName(name: string): string {
  return normalizeDrinkName(
    name
      .toLowerCase()
      .replace(/[+]?\s*\d+(?:[.,]\d+)?\s*€/g, " ")
      .replace(/\b(?:supplements?|suppléments?|suppl|extras?)\b/g, " "),
  );
}

/**
 * Supplément du catalogue correspondant à un nom d'article : égalité des noms
 * normalisés, ou null. Volontairement conservateur (comme les boissons) —
 * « burrata fumée » ne matche pas « burrata » : mieux vaut un supplément sans
 * image qu'une mauvaise photo dans le sélecteur du panier.
 */
export function findPlatformSupplementForName(name: string, supplements: PlatformSupplement[]): PlatformSupplement | null {
  const wanted = normalizeSupplementName(name);
  if (!wanted) return null;
  return supplements.find((s) => normalizeSupplementName(s.name) === wanted) ?? null;
}
