/**
 * Forneria — bibliothèque plateforme de boissons : types et helpers
 * client-safe (le picker de la fiche article et le modal admin les
 * consomment). Les lectures/écritures vivent dans queries.ts et
 * actions/platform-drinks.ts.
 */
import type { AiImageStyleId } from "./ai-image-styles";

/**
 * La bibliothèque est PARTAGÉE entre toutes les cuisines (les marques sont les
 * mêmes partout) : les images sont donc générées une seule fois, sur le fond
 * de référence pizzeria — même cuisine à la génération, à l'application et à
 * l'import pour que le point focal corresponde toujours à l'image.
 */
export const DRINK_BACKGROUND_CUISINE = "pizzeria";

export type PlatformDrinkImageStatus = "pending" | "processing" | "done" | "failed";

export type PlatformDrinkImage = {
  style: string;
  status: PlatformDrinkImageStatus;
  url: string | null;
  error: string | null;
};

export type PlatformDrink = {
  id: string;
  name: string;
  sortOrder: number;
  /** false = promue sans sa photo d'origine, « Régénérer » indisponible. */
  hasSource: boolean;
  images: PlatformDrinkImage[];
};

/** Ligne platform_drink (+ jointure images) → PlatformDrink. Partagé entre la
 * lecture RSC (queries.ts) et le job d'import de carte (service role). */
export function mapPlatformDrinkRow(row: {
  id: string;
  name: string;
  sort_order: number;
  source_image_path: string | null;
  platform_drink_image: { style: string; status: string; url: string | null; error: string | null }[] | null;
}): PlatformDrink {
  return {
    id: row.id,
    name: row.name,
    sortOrder: row.sort_order,
    hasSource: !!row.source_image_path,
    images: (row.platform_drink_image ?? []).map((i) => ({
      style: i.style,
      status: i.status as PlatformDrinkImageStatus,
      url: i.url,
      error: i.error,
    })),
  };
}

/**
 * Variante affichable d'une entrée de catalogue (boisson ou supplément) :
 * celle du style préféré si elle est prête, sinon celle de l'autre style
 * (le catalogue peut être partiel — génération en cours ou échouée sur un
 * style), sinon null.
 */
export function pickDrinkVariant(drink: { images: PlatformDrinkImage[] }, preferredStyle: AiImageStyleId): PlatformDrinkImage | null {
  const done = drink.images.filter((i) => i.status === "done" && i.url);
  return done.find((i) => i.style === preferredStyle) ?? done[0] ?? null;
}

/**
 * Normalise un nom de boisson pour le rapprochement : minuscules, accents
 * retirés, volumes écartés (33 cl, 50cl, 1 L, 1,5l, 330 ml…), ponctuation →
 * espaces. « Coca-Cola 33 cl » et « coca cola » donnent la même clé.
 */
export function normalizeDrinkName(name: string): string {
  return name
    .toLowerCase()
    // Ligatures hors d\u00e9composition NFD (\u00ab \u0152uf \u00bb doit matcher \u00ab oeuf \u00bb).
    .replace(/\u0153/g, "oe")
    .replace(/\u00e6/g, "ae")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\d+(?:[.,]\d+)?\s*(?:cl|ml|l|litres?)\b/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

/**
 * Boisson de la bibliothèque correspondant à un nom d'article : égalité des
 * noms normalisés (volumes ignorés), ou null. Volontairement conservateur —
 * « Coca-Cola Zéro » ne matche pas « Coca-Cola » : mieux vaut une boisson
 * sans image qu'une mauvaise étiquette en vitrine.
 */
export function findPlatformDrinkForName(name: string, drinks: PlatformDrink[]): PlatformDrink | null {
  const wanted = normalizeDrinkName(name);
  if (!wanted) return null;
  return drinks.find((d) => normalizeDrinkName(d.name) === wanted) ?? null;
}
