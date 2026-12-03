"use client";
import { createClient } from "@/lib/supabase/client";

/** Seules les images raster sont acceptées : le SVG s'affiche mal dans les emails. */
export function isSvgFile(file: File): boolean {
  return file.type === "image/svg+xml" || /\.svg$/i.test(file.name);
}

/**
 * Compresse + upload une image raster dans le bucket `pizzeria-media`, renvoie
 * l'URL publique (null pour un SVG). Sortie WebP pour les photos, mais PNG
 * lossless dès que l'image a de la transparence (logos) : le proxy d'images de
 * Gmail transcode le WebP alpha en aplatissant la transparence sur fond noir.
 */
export async function uploadImage(file: File, folder: string, maxSize = 900): Promise<string | null> {
  if (isSvgFile(file)) return null;
  const canvas = await rasterize(file, maxSize);
  const alpha = hasTransparency(canvas);
  const dataUrl = alpha ? canvas.toDataURL("image/png") : toPhotoDataUrl(canvas);
  const blob = await (await fetch(dataUrl)).blob();
  const supabase = createClient();
  const ext = dataUrl.slice("data:image/".length, dataUrl.indexOf(";"));
  const path = `${folder}/${Date.now()}-${Math.floor(Math.random() * 1e6)}.${ext}`;
  const { error } = await supabase.storage.from("pizzeria-media").upload(path, blob, {
    contentType: `image/${ext}`,
    upsert: true,
  });
  if (error) return null;
  const { data } = supabase.storage.from("pizzeria-media").getPublicUrl(path);
  return data.publicUrl;
}

/**
 * Les vidéos publiables chez Meta. Le MP4 et le MOV sont les deux conteneurs
 * qu'Instagram et Facebook ingèrent — et l'extension compte autant que le type
 * MIME : une fois le fichier dans le bucket, elle est le SEUL indice qu'un
 * média est une vidéo (voir isVideoUrl dans content-publish.ts).
 */
const VIDEO_TYPES: Record<string, string> = {
  "video/mp4": "mp4",
  "video/quicktime": "mov",
};

/** L'attribut `accept` d'un champ de fichier qui prend les vidéos. */
export const VIDEO_ACCEPT = "video/mp4,video/quicktime";

/** 50 Mo : la limite de taille d'un fichier dans le stockage Supabase. */
const VIDEO_MAX_BYTES = 50 * 1024 * 1024;
/** En deçà de 3 s Instagram refuse la vidéo ; au-delà de 60 s elle n'est plus
 * publiable en élément de carrousel. */
const VIDEO_MIN_SECONDS = 3;
const VIDEO_MAX_SECONDS = 60;

export type VideoUpload = { ok: true; url: string } | { ok: false; error: string };

/**
 * Upload d'une vidéo dans `pizzeria-media`, TELLE QUELLE. Contrairement aux
 * images, rien n'est recompressé : un canvas ne sait pas décoder une vidéo, et
 * transcoder dans le navigateur coûterait bien plus que ça ne rapporte.
 *
 * Rend un message plutôt qu'un `null` comme uploadImage : « trop lourde » et
 * « trop longue » ne se corrigent pas de la même façon, et l'auteur qui vient
 * de choisir son fichier doit savoir laquelle des deux le concerne.
 */
export async function uploadVideo(file: File, folder: string): Promise<VideoUpload> {
  const name = `« ${file.name} »`;
  const ext = VIDEO_TYPES[file.type];
  if (!ext) return { ok: false, error: `${name} : seules les vidéos MP4 et MOV sont acceptées.` };
  if (file.size > VIDEO_MAX_BYTES) {
    const mo = Math.round(file.size / (1024 * 1024));
    return { ok: false, error: `${name} pèse ${mo} Mo — la limite est de 50 Mo.` };
  }

  const seconds = await videoDuration(file);
  if (seconds == null) return { ok: false, error: `${name} est illisible — réexporte-la en MP4 (H.264).` };
  if (seconds < VIDEO_MIN_SECONDS) {
    return { ok: false, error: `${name} ne dure que ${seconds.toFixed(1)} s — Instagram en demande au moins 3.` };
  }
  if (seconds > VIDEO_MAX_SECONDS) {
    return { ok: false, error: `${name} dure ${Math.round(seconds)} s — la limite est de 60 s.` };
  }

  const supabase = createClient();
  const path = `${folder}/${Date.now()}-${Math.floor(Math.random() * 1e6)}.${ext}`;
  const { error } = await supabase.storage.from("pizzeria-media").upload(path, file, {
    contentType: file.type,
    upsert: true,
  });
  if (error) return { ok: false, error: `${name} n'a pas pu être envoyée, réessaie.` };
  const { data } = supabase.storage.from("pizzeria-media").getPublicUrl(path);
  return { ok: true, url: data.publicUrl };
}

/** La durée en secondes, lue sur les seules métadonnées — la vidéo n'est
 * jamais décodée. `null` si le navigateur ne sait pas l'ouvrir. */
function videoDuration(file: File): Promise<number | null> {
  return new Promise((resolve) => {
    const el = document.createElement("video");
    const url = URL.createObjectURL(file);
    const done = (value: number | null) => {
      URL.revokeObjectURL(url);
      resolve(value);
    };
    el.preload = "metadata";
    el.onloadedmetadata = () => done(Number.isFinite(el.duration) ? el.duration : null);
    el.onerror = () => done(null);
    el.src = url;
  });
}

/** Réduit + encode une image en data URL compressée (réutilisé pour l'envoi à l'IA). */
export async function fileToCompressedDataUrl(file: File, max: number): Promise<string> {
  return toPhotoDataUrl(await rasterize(file, max));
}

/**
 * Compresse une photo de carte avant l'import (PDF et non-images passent tels
 * quels) : plusieurs photos de téléphone dépasseraient sinon la limite de corps
 * de requête des server actions. 2000 px suffisent à la lecture par l'IA.
 * En cas d'échec de décodage (HEIC…), retourne l'original — la validation
 * MIME/taille tranche ensuite.
 */
export async function compressMenuFile(file: File): Promise<File> {
  if (!file.type.startsWith("image/")) return file;
  try {
    const dataUrl = toPhotoDataUrl(await rasterize(file, 2000));
    const blob = await (await fetch(dataUrl)).blob();
    const ext = dataUrl.startsWith("data:image/webp") ? "webp" : "jpg";
    const name = file.name.replace(/\.[a-z0-9]+$/i, "") + `.${ext}`;
    return new File([blob], name, { type: `image/${ext === "jpg" ? "jpeg" : ext}` });
  } catch {
    return file;
  }
}

/**
 * Encode un canvas photo : WebP quand le navigateur sait l'encoder, sinon
 * JPEG sur fond blanc. Safari (iOS inclus) ne supporte pas l'encodage WebP et
 * retombe silencieusement en PNG — plusieurs Mo pour une photo, ce qui dépasse
 * la limite de corps de requête des server actions en production.
 */
function toPhotoDataUrl(c: HTMLCanvasElement): string {
  const webp = c.toDataURL("image/webp", 0.82);
  if (webp.startsWith("data:image/webp")) return webp;
  const flat = document.createElement("canvas");
  flat.width = c.width;
  flat.height = c.height;
  const ctx = flat.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, flat.width, flat.height);
  ctx.drawImage(c, 0, 0);
  return flat.toDataURL("image/jpeg", 0.85);
}

/** Dessine le fichier sur un canvas, borné à `max` px sur le grand côté. */
async function rasterize(file: File, max: number): Promise<HTMLCanvasElement> {
  const img = new Image();
  const url = URL.createObjectURL(file);
  try {
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = reject;
      img.src = url;
    });
    const w = img.naturalWidth || 300;
    const h = img.naturalHeight || 150;
    const sc = Math.min(1, max / Math.max(w, h));
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(w * sc));
    c.height = Math.max(1, Math.round(h * sc));
    c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
    return c;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function hasTransparency(c: HTMLCanvasElement): boolean {
  const d = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
  for (let i = 3; i < d.length; i += 4) if (d[i] < 255) return true;
  return false;
}
