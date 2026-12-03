/**
 * Forneria — registre des emplacements photo de pages (clés du jsonb
 * pizzeria.photos) et types du catalogue plateforme de photos présélectionnées.
 * Client-safe : importé par l'éditeur Pages comme par les server actions.
 * Le logo (logo_url) et les photos d'équipe (team_member.photo_url) n'en font pas partie.
 */
export const PHOTO_SLOTS = [
  "hero",
  "conceptHeader",
  "conceptPate",
  "conceptMarche",
  "equipeHeader",
  "teamGroup",
  "actualitesHeader",
  "infosHeader",
] as const;

export type PhotoSlot = (typeof PHOTO_SLOTS)[number];

export function isPhotoSlot(v: string): v is PhotoSlot {
  return (PHOTO_SLOTS as readonly string[]).includes(v);
}

/** Dossier neutre du bucket public où vivent les fichiers du catalogue. */
export const PRESET_FOLDER = "platform/presets";

/** Dossier catalogue des NOUVEAUX uploads : par cuisine. Les fichiers
 * historiques (pizzeria) restent directement sous platform/presets/<slot>/ —
 * l'URL stockée en base fait foi, rien n'est déplacé. */
export const presetFolder = (cuisine: string) => `${PRESET_FOLDER}/${cuisine}`;

export type PhotoPreset = { id: string; slot: string; url: string; sortOrder: number };
