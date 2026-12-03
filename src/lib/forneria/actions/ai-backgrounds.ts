"use server";
/**
 * Forneria — fonds de référence GLOBAUX des visuels IA (un par style).
 * Réservé au super admin plateforme ; la table platform_ai_background n'a
 * aucune policy d'écriture, tout passe par le service role. Le fichier vit
 * sous platform/ai-backgrounds/<style>/ dans le bucket public, avec un nom
 * unique à chaque changement (jamais réécrit en place — cache CDN). Il est
 * passé comme deuxième image d'entrée au modèle d'image (GPT_IMAGE_MODEL) par runAiImageJob pour
 * que toutes les générations d'un style partagent le même décor.
 */
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { isPlatformAdminEmail } from "../platform-admin";
import { isAiImageStyle } from "../ai-image-styles";
import { getActivePizzeriaRow } from "../active-pizzeria";
import { normalizeCuisine } from "../cuisines";
import { PUBLIC_BUCKET } from "../integrations/ai-image-generate";

async function requireAdmin(): Promise<boolean> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return !!user && isPlatformAdminEmail(user.email);
}

/** Décode une data URL `data:<mime>;base64,<data>` en { buffer, mime, ext }. */
function parseDataUrl(dataUrl: string): { buffer: Buffer; mime: string; ext: string } | null {
  const m = /^data:([^;]+);base64,([\s\S]+)$/.exec(dataUrl);
  if (!m) return null;
  const mime = m[1];
  const buffer = Buffer.from(m[2], "base64");
  const ext = mime.split("/")[1]?.split("+")[0] || "png";
  return { buffer, mime, ext };
}

/**
 * Définit (ou remplace) le fond de référence d'un style. L'ancien fichier
 * reste orphelin dans le bucket : des jobs en vol peuvent encore le lire,
 * cohérent avec la purge best-effort des presets. Le point focal repart au
 * centre (50/50) : le cadrage de l'ancien fond n'a aucun sens sur le nouveau.
 */
export async function setAiBackground(
  style: string,
  dataUrl: string,
): Promise<{ ok: true; url: string } | { ok: false; error: string }> {
  if (!(await requireAdmin())) return { ok: false, error: "Non autorisé." };
  if (!isAiImageStyle(style)) return { ok: false, error: "Style inconnu." };

  const image = parseDataUrl(dataUrl);
  if (!image) return { ok: false, error: "Image invalide." };

  // Fond de la cuisine de la pizzeria ACTIVE de l'admin.
  const active = await getActivePizzeriaRow();
  if (!active) return { ok: false, error: "Aucune pizzeria active." };
  const cuisine = normalizeCuisine(active.row.cuisine);

  const service = createServiceClient();
  const path = `platform/ai-backgrounds/${cuisine}/${style}/${Date.now()}-${Math.floor(Math.random() * 1e6)}.${image.ext}`;
  const up = await service.storage.from(PUBLIC_BUCKET).upload(path, image.buffer, {
    contentType: image.mime,
    upsert: true,
  });
  if (up.error) return { ok: false, error: `Envoi du fond : ${up.error.message}` };

  const { error } = await service
    .from("platform_ai_background")
    .upsert({ cuisine, style, path, focus_x: 50, focus_y: 50, updated_at: new Date().toISOString() }, { onConflict: "cuisine,style" });
  if (error) return { ok: false, error: "L'enregistrement du fond a échoué, réessaie." };

  revalidatePath("/dashboard/menu");
  return { ok: true, url: service.storage.from(PUBLIC_BUCKET).getPublicUrl(path).data.publicUrl };
}

/**
 * Point focal par défaut du fond (cadrage vitrine) : copié sur chaque article
 * au moment où une image IA de ce style est appliquée. Ne retouche pas les
 * articles déjà en ligne — relancer/re-choisir une image les met à jour.
 */
export async function setAiBackgroundFocus(
  style: string,
  x: number,
  y: number,
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!(await requireAdmin())) return { ok: false, error: "Non autorisé." };
  if (!isAiImageStyle(style)) return { ok: false, error: "Style inconnu." };

  const active = await getActivePizzeriaRow();
  if (!active) return { ok: false, error: "Aucune pizzeria active." };
  const cuisine = normalizeCuisine(active.row.cuisine);

  const clamp = (v: number) => Math.min(100, Math.max(0, Math.round(v)));
  const service = createServiceClient();
  const { data, error } = await service
    .from("platform_ai_background")
    .update({ focus_x: clamp(x), focus_y: clamp(y), updated_at: new Date().toISOString() })
    .eq("cuisine", cuisine)
    .eq("style", style)
    .select("style");
  if (error) return { ok: false, error: "L'enregistrement du cadrage a échoué, réessaie." };
  if (!data?.length) return { ok: false, error: "Définis d'abord un fond pour ce style." };

  revalidatePath("/dashboard/menu");
  return { ok: true };
}

/** Retire le fond d'un style : la génération retombe sur le décor décrit en texte. */
export async function removeAiBackground(style: string): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!(await requireAdmin())) return { ok: false, error: "Non autorisé." };
  if (!isAiImageStyle(style)) return { ok: false, error: "Style inconnu." };

  const active = await getActivePizzeriaRow();
  if (!active) return { ok: false, error: "Aucune pizzeria active." };
  const cuisine = normalizeCuisine(active.row.cuisine);

  const service = createServiceClient();
  const { error } = await service.from("platform_ai_background").delete().eq("cuisine", cuisine).eq("style", style);
  if (error) return { ok: false, error: "La suppression a échoué, réessaie." };

  revalidatePath("/dashboard/menu");
  return { ok: true };
}
