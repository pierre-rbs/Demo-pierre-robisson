import "server-only";
/**
 * Forneria — la préparation des visuels avant publication chez Meta.
 *
 * Instagram n'accepte QUE du JPEG, et Facebook refuse le WebP. Or nos planches
 * sortent de Claude Design en PNG et l'upload du dashboard stocke du PNG ou du
 * WebP : la conversion est donc obligatoire des deux côtés, et elle vit ici
 * plutôt qu'en double dans les deux clients de publication.
 *
 * Le chemin est déterministe (post + rang) : republier écrase la conversion au
 * lieu d'empiler des fichiers, et le second réseau réutilise ce que le premier
 * a déjà converti. L'original n'est jamais touché.
 */
import sharp from "sharp";
import { createServiceClient } from "@/lib/supabase/service";

const MEDIA_BUCKET = "pizzeria-media";

export type JpegResult = { ok: true; url: string } | { ok: false; error: string };

export async function toJpegUrl(postId: string, index: number, url: string): Promise<JpegResult> {
  try {
    const res = await fetch(url);
    if (!res.ok) return { ok: false, error: `Visuel illisible (${res.status}).` };
    const jpeg = await sharp(Buffer.from(await res.arrayBuffer()))
      .flatten({ background: "#FFFFFF" })
      .jpeg({ quality: 92 })
      .toBuffer();

    const svc = createServiceClient();
    const path = `platform/contenu/ig/${postId}-${index}.jpg`;
    const up = await svc.storage.from(MEDIA_BUCKET).upload(path, jpeg, {
      contentType: "image/jpeg",
      upsert: true,
    });
    if (up.error) return { ok: false, error: "Réhébergement du visuel impossible." };
    const { data } = svc.storage.from(MEDIA_BUCKET).getPublicUrl(path);
    // Meta met le média en cache : sans cache-buster, une planche corrigée puis
    // republiée reviendrait dans sa version précédente.
    return { ok: true, url: `${data.publicUrl}?v=${Date.now()}` };
  } catch {
    return { ok: false, error: "Conversion du visuel impossible." };
  }
}
