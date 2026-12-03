"use server";
/**
 * Forneria — catalogue plateforme de suppléments (platform_supplement).
 * L'admin le remplit d'avance (nom + photo uploadée une seule fois), chaque
 * pizzeria applique ensuite le supplément à son article — nom + image
 * pré-remplis, elle complète prix et ciblage. La table n'a aucune policy
 * d'écriture : tout passe par le service role après gate isPlatformAdminEmail
 * — sauf applyPlatformSupplement, l'action côté pizzaiolo (gate owner).
 * Fichiers sous platform/supplements/ : jamais supprimés (des
 * menu_item.image_url pointent dessus), comme la bibliothèque de boissons.
 */
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { getOwnerContext } from "../owner";
import { getActivePizzeriaRow } from "../active-pizzeria";
import { normalizeCuisine } from "../cuisines";
import { isPlatformAdminEmail } from "../platform-admin";
import { AI_IMAGE_STYLES, isAiImageStyle, styleUsesBackgroundRef } from "../ai-image-styles";
import { PRIVATE_BUCKET, PUBLIC_BUCKET } from "../integrations/ai-image-generate";
import { enqueuePlatformSupplementGeneration } from "../integrations/platform-supplement-generate";

export type SupplementActionResult = { ok: true } | { ok: false; error: string };

const SUPPLEMENT_FOLDER = "platform/supplements";
const SUPPLEMENT_SOURCE_FOLDER = "originals/platform/supplements";

const rand = () => `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;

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
 * Upload la photo produit en double : copie publique (photo brute affichée en
 * repli) + originale privée (source des générations IA). Partagé entre l'ajout
 * et le changement de photo.
 */
async function uploadSupplementPhoto(
  service: ReturnType<typeof createServiceClient>,
  image: { buffer: Buffer; mime: string; ext: string },
): Promise<{ url: string; sourcePath: string } | { error: string }> {
  const publicPath = `${SUPPLEMENT_FOLDER}/${rand()}.${image.ext}`;
  const up = await service.storage.from(PUBLIC_BUCKET).upload(publicPath, image.buffer, {
    contentType: image.mime,
    upsert: true,
  });
  if (up.error) return { error: `Envoi de la photo : ${up.error.message}` };
  const sourcePath = `${SUPPLEMENT_SOURCE_FOLDER}/${rand()}.${image.ext}`;
  const priv = await service.storage.from(PRIVATE_BUCKET).upload(sourcePath, image.buffer, {
    contentType: image.mime,
    upsert: true,
  });
  if (priv.error) return { error: `Envoi de la photo : ${priv.error.message}` };
  return { url: service.storage.from(PUBLIC_BUCKET).getPublicUrl(publicPath).data.publicUrl, sourcePath };
}

/**
 * Crée un supplément : photo brute + source privée, puis lance la génération
 * IA des deux styles (2 appels facturés, une fois pour toute la plateforme).
 * Un enqueue qui échoue laisse sa variante en `failed` — « Régénérer » dans
 * le catalogue.
 */
export async function addPlatformSupplement(
  name: string,
  photoDataUrl: string,
): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  if (!(await requireAdmin())) return { ok: false, error: "Non autorisé." };
  const trimmed = name.trim();
  if (!trimmed) return { ok: false, error: "Le nom est obligatoire." };
  const image = parseDataUrl(photoDataUrl);
  if (!image) return { ok: false, error: "Image invalide." };

  // Catalogue de la cuisine de la pizzeria ACTIVE de l'admin.
  const active = await getActivePizzeriaRow();
  if (!active) return { ok: false, error: "Aucune pizzeria active." };
  const cuisine = normalizeCuisine(active.row.cuisine);

  const service = createServiceClient();
  const uploaded = await uploadSupplementPhoto(service, image);
  if ("error" in uploaded) return { ok: false, error: uploaded.error };

  const { data: last } = await service
    .from("platform_supplement")
    .select("sort_order")
    .eq("cuisine", cuisine)
    .order("sort_order", { ascending: false })
    .limit(1)
    .maybeSingle();
  const { data: created, error: insErr } = await service
    .from("platform_supplement")
    .insert({ name: trimmed, cuisine, image_url: uploaded.url, source_image_path: uploaded.sourcePath, sort_order: (last?.sort_order ?? -1) + 1 })
    .select("id")
    .single();
  if (insErr || !created) return { ok: false, error: "L'ajout a échoué, réessaie." };

  for (const style of AI_IMAGE_STYLES) {
    await enqueuePlatformSupplementGeneration(service, { supplementId: created.id, style: style.id, sourcePath: uploaded.sourcePath }, "defer");
  }
  revalidatePath("/dashboard/menu");
  return { ok: true, id: created.id };
}

export async function renamePlatformSupplement(id: string, name: string): Promise<SupplementActionResult> {
  if (!(await requireAdmin())) return { ok: false, error: "Non autorisé." };
  const trimmed = name.trim();
  if (!trimmed) return { ok: false, error: "Le nom est obligatoire." };

  const service = createServiceClient();
  const { error } = await service.from("platform_supplement").update({ name: trimmed }).eq("id", id);
  if (error) return { ok: false, error: "L'enregistrement a échoué, réessaie." };
  revalidatePath("/dashboard/menu");
  return { ok: true };
}

/**
 * Remplace la photo d'un supplément (nouveaux fichiers, jamais réécrits en
 * place — cache CDN, et les articles qui pointent l'ancienne URL la gardent)
 * et relance la génération IA des deux styles sur la nouvelle source.
 * Le cadrage repart au centre : celui de l'ancienne photo n'a aucun sens.
 */
export async function setPlatformSupplementPhoto(
  id: string,
  photoDataUrl: string,
): Promise<{ ok: true; url: string } | { ok: false; error: string }> {
  if (!(await requireAdmin())) return { ok: false, error: "Non autorisé." };
  const image = parseDataUrl(photoDataUrl);
  if (!image) return { ok: false, error: "Image invalide." };

  const service = createServiceClient();
  const uploaded = await uploadSupplementPhoto(service, image);
  if ("error" in uploaded) return { ok: false, error: uploaded.error };

  const { error } = await service
    .from("platform_supplement")
    .update({ image_url: uploaded.url, source_image_path: uploaded.sourcePath, focus_x: 50, focus_y: 50 })
    .eq("id", id);
  if (error) return { ok: false, error: "L'enregistrement a échoué, réessaie." };

  for (const style of AI_IMAGE_STYLES) {
    await enqueuePlatformSupplementGeneration(service, { supplementId: id, style: style.id, sourcePath: uploaded.sourcePath }, "defer");
  }
  revalidatePath("/dashboard/menu");
  return { ok: true, url: uploaded.url };
}

/** Relance la génération d'un style (nouvel appel OpenAI facturé). */
export async function regeneratePlatformSupplementStyle(id: string, style: string): Promise<SupplementActionResult> {
  if (!(await requireAdmin())) return { ok: false, error: "Non autorisé." };
  if (!isAiImageStyle(style)) return { ok: false, error: "Style inconnu." };

  const service = createServiceClient();
  const { data: sup } = await service.from("platform_supplement").select("id, source_image_path").eq("id", id).maybeSingle();
  if (!sup) return { ok: false, error: "Supplément introuvable." };
  if (!sup.source_image_path) {
    return { ok: false, error: "Pas de photo source — change la photo pour (re)lancer la génération." };
  }

  const res = await enqueuePlatformSupplementGeneration(service, { supplementId: sup.id, style, sourcePath: sup.source_image_path }, "defer");
  if (!res.ok) return res;
  revalidatePath("/dashboard/menu");
  return { ok: true };
}

/** Cadrage de la photo (point focal copié sur l'article à l'application). */
export async function setPlatformSupplementFocus(id: string, x: number, y: number): Promise<SupplementActionResult> {
  if (!(await requireAdmin())) return { ok: false, error: "Non autorisé." };

  const clamp = (v: number) => Math.min(100, Math.max(0, Math.round(v)));
  const service = createServiceClient();
  const { error } = await service.from("platform_supplement").update({ focus_x: clamp(x), focus_y: clamp(y) }).eq("id", id);
  if (error) return { ok: false, error: "L'enregistrement du cadrage a échoué, réessaie." };
  revalidatePath("/dashboard/menu");
  return { ok: true };
}

/** Réordonne le catalogue (ordre d'affichage du picker). */
export async function reorderPlatformSupplements(orderedIds: string[]): Promise<SupplementActionResult> {
  if (!(await requireAdmin())) return { ok: false, error: "Non autorisé." };

  const service = createServiceClient();
  for (let i = 0; i < orderedIds.length; i++) {
    const { error } = await service.from("platform_supplement").update({ sort_order: i }).eq("id", orderedIds[i]);
    if (error) return { ok: false, error: "Le réordonnancement a échoué, réessaie." };
  }
  revalidatePath("/dashboard/menu");
  return { ok: true };
}

/**
 * Retire un supplément du catalogue. La ligne seulement — jamais le fichier
 * platform/ : des menu_item.image_url de tenants pointent dessus (orphelin
 * acceptable, cohérent avec removePlatformDrink).
 */
export async function removePlatformSupplement(id: string): Promise<SupplementActionResult> {
  if (!(await requireAdmin())) return { ok: false, error: "Non autorisé." };

  const service = createServiceClient();
  const { error } = await service.from("platform_supplement").delete().eq("id", id);
  if (error) return { ok: false, error: "La suppression a échoué, réessaie." };
  revalidatePath("/dashboard/menu");
  return { ok: true };
}

/**
 * Côté pizzaiolo : applique un supplément du catalogue à son article — URL
 * plateforme copiée telle quelle dans image_url (pas de copie de fichier).
 * style = variante IA à appliquer ; null = photo brute uploadée (repli tant
 * que les variantes ne sont pas prêtes), avec le cadrage du catalogue. Ne
 * touche ni uploaded_image_url ni source_image_path.
 */
export async function applyPlatformSupplement(
  menuItemId: string,
  supplementId: string,
  style: string | null,
): Promise<SupplementActionResult> {
  const ctx = await getOwnerContext("menu");
  if (!ctx) return { ok: false, error: "Non autorisé." };

  const service = createServiceClient();
  const { data: item } = await service
    .from("menu_item")
    .select("id")
    .eq("id", menuItemId)
    .eq("pizzeria_id", ctx.pizzeriaId)
    .maybeSingle();
  if (!item) return { ok: false, error: "Article introuvable." };

  const { data: sup } = await service
    .from("platform_supplement")
    .select("image_url, focus_x, focus_y")
    .eq("id", supplementId)
    .maybeSingle();
  if (!sup) return { ok: false, error: "Supplément introuvable." };

  let target = sup.image_url;
  let focus = { x: sup.focus_x, y: sup.focus_y };
  if (style !== null) {
    if (!isAiImageStyle(style)) return { ok: false, error: "Style inconnu." };
    const { data: variant } = await service
      .from("platform_supplement_image")
      .select("url")
      .eq("supplement_id", supplementId)
      .eq("style", style)
      .eq("status", "done")
      .maybeSingle();
    if (!variant?.url) return { ok: false, error: "Ce supplément n'a pas d'image pour ce style." };
    target = variant.url;
    // Variante IA : cadrage du fond de référence si le style l'utilise, sinon
    // centre (sujet centré par le prompt) — même logique que les boissons.
    focus = { x: 50, y: 50 };
    if (styleUsesBackgroundRef(style, "supplement")) {
      const { data: bg } = await service.from("platform_ai_background").select("focus_x, focus_y").eq("cuisine", ctx.cuisine).eq("style", style).maybeSingle();
      if (bg) focus = { x: bg.focus_x, y: bg.focus_y };
    }
  }

  const { error } = await service
    .from("menu_item")
    .update({ image_url: target, image_focus_x: focus.x, image_focus_y: focus.y })
    .eq("id", menuItemId)
    .eq("pizzeria_id", ctx.pizzeriaId);
  if (error) return { ok: false, error: "L'application a échoué, réessaie." };

  revalidatePath("/dashboard/menu");
  revalidatePath(`/${ctx.slug}`);
  return { ok: true };
}
