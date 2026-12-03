"use server";
/**
 * Forneria — bibliothèque plateforme de boissons de marque (platform_drink),
 * PARTAGÉE entre toutes les cuisines (les marques sont les mêmes partout).
 * Le super admin génère l'image IA UNE fois (une variante par style), chaque
 * pizzeria applique ensuite le produit à son article sans nouvel appel OpenAI.
 * Les tables platform_drink* n'ont aucune policy d'écriture : tout passe par
 * le service role après gate isPlatformAdminEmail — sauf applyPlatformDrink,
 * l'action côté pizzaiolo (gate owner). Fichiers publics sous
 * platform/drinks/ : jamais le fichier d'un tenant (copie storage à la
 * promotion), jamais supprimés (des menu_item.image_url pointent dessus).
 */
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { getOwnerContext } from "../owner";
import { isPlatformAdminEmail } from "../platform-admin";
import { AI_IMAGE_STYLES, isAiImageStyle, styleUsesBackgroundRef } from "../ai-image-styles";
import { DRINK_BACKGROUND_CUISINE } from "../platform-drinks";
import { publicUrlToStoragePath } from "../integrations/menu-import";
import { PRIVATE_BUCKET, PUBLIC_BUCKET } from "../integrations/ai-image-generate";
import { enqueuePlatformDrinkGeneration } from "../integrations/platform-drink-generate";

export type DrinkActionResult = { ok: true } | { ok: false; error: string };

const DRINK_FOLDER = "platform/drinks";
const DRINK_SOURCE_FOLDER = "originals/platform/drinks";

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
 * Crée une boisson : photo produit → bucket privé (source des régénérations),
 * puis lance la génération des deux styles. Un enqueue qui échoue laisse sa
 * variante en `failed` — la bibliothèque propose « Régénérer ».
 */
export async function addPlatformDrink(
  name: string,
  photoDataUrl: string,
): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  if (!(await requireAdmin())) return { ok: false, error: "Non autorisé." };
  const trimmed = name.trim();
  if (!trimmed) return { ok: false, error: "Le nom est obligatoire." };
  const image = parseDataUrl(photoDataUrl);
  if (!image) return { ok: false, error: "Image invalide." };

  const service = createServiceClient();
  const sourcePath = `${DRINK_SOURCE_FOLDER}/${rand()}.${image.ext}`;
  const up = await service.storage.from(PRIVATE_BUCKET).upload(sourcePath, image.buffer, {
    contentType: image.mime,
    upsert: true,
  });
  if (up.error) return { ok: false, error: `Envoi de la photo : ${up.error.message}` };

  const { data: last } = await service
    .from("platform_drink")
    .select("sort_order")
    .order("sort_order", { ascending: false })
    .limit(1)
    .maybeSingle();
  const { data: drink, error: insErr } = await service
    .from("platform_drink")
    .insert({ name: trimmed, sort_order: (last?.sort_order ?? -1) + 1, source_image_path: sourcePath })
    .select("id")
    .single();
  if (insErr || !drink) return { ok: false, error: "L'ajout a échoué, réessaie." };

  for (const style of AI_IMAGE_STYLES) {
    await enqueuePlatformDrinkGeneration(service, { drinkId: drink.id, style: style.id, sourcePath }, "defer");
  }
  revalidatePath("/dashboard/menu");
  return { ok: true, id: drink.id };
}

export async function renamePlatformDrink(id: string, name: string): Promise<DrinkActionResult> {
  if (!(await requireAdmin())) return { ok: false, error: "Non autorisé." };
  const trimmed = name.trim();
  if (!trimmed) return { ok: false, error: "Le nom est obligatoire." };

  const service = createServiceClient();
  const { error } = await service.from("platform_drink").update({ name: trimmed }).eq("id", id);
  if (error) return { ok: false, error: "L'enregistrement a échoué, réessaie." };
  revalidatePath("/dashboard/menu");
  return { ok: true };
}

/** Réordonne la bibliothèque (ordre d'affichage du picker). */
export async function reorderPlatformDrinks(orderedIds: string[]): Promise<DrinkActionResult> {
  if (!(await requireAdmin())) return { ok: false, error: "Non autorisé." };

  const service = createServiceClient();
  for (let i = 0; i < orderedIds.length; i++) {
    const { error } = await service.from("platform_drink").update({ sort_order: i }).eq("id", orderedIds[i]);
    if (error) return { ok: false, error: "Le réordonnancement a échoué, réessaie." };
  }
  revalidatePath("/dashboard/menu");
  return { ok: true };
}

/**
 * Retire une boisson de la bibliothèque. La ligne seulement — jamais les
 * fichiers platform/ : des menu_item.image_url de tenants pointent dessus
 * (orphelin acceptable, cohérent avec removePhotoPreset).
 */
export async function removePlatformDrink(id: string): Promise<DrinkActionResult> {
  if (!(await requireAdmin())) return { ok: false, error: "Non autorisé." };

  const service = createServiceClient();
  const { error } = await service.from("platform_drink").delete().eq("id", id);
  if (error) return { ok: false, error: "La suppression a échoué, réessaie." };
  revalidatePath("/dashboard/menu");
  return { ok: true };
}

/** Relance la génération d'un style (nouvel appel OpenAI facturé). */
export async function regeneratePlatformDrinkStyle(id: string, style: string): Promise<DrinkActionResult> {
  if (!(await requireAdmin())) return { ok: false, error: "Non autorisé." };
  if (!isAiImageStyle(style)) return { ok: false, error: "Style inconnu." };

  const service = createServiceClient();
  const { data: drink } = await service.from("platform_drink").select("id, source_image_path").eq("id", id).maybeSingle();
  if (!drink) return { ok: false, error: "Boisson introuvable." };
  if (!drink.source_image_path) {
    return { ok: false, error: "Pas de photo produit d'origine — cette entrée a été promue sans sa source, recrée-la depuis l'ajout." };
  }

  const res = await enqueuePlatformDrinkGeneration(service, { drinkId: drink.id, style, sourcePath: drink.source_image_path }, "defer");
  if (!res.ok) return res;
  revalidatePath("/dashboard/menu");
  return { ok: true };
}

/**
 * Promeut les variantes IA `done` d'un article boisson d'un tenant vers la
 * bibliothèque : copie storage vers platform/drinks/ (jamais de référence au
 * fichier du tenant — sa suppression casserait la bibliothèque), source privée
 * copiée aussi si présente pour pouvoir régénérer. 0 appel OpenAI.
 */
export async function promoteMenuItemDrinkToLibrary(
  menuItemId: string,
): Promise<{ ok: true; drinkId: string } | { ok: false; error: string }> {
  if (!(await requireAdmin())) return { ok: false, error: "Non autorisé." };

  const service = createServiceClient();
  const { data: item } = await service
    .from("menu_item")
    .select("id, name, type, source_image_path")
    .eq("id", menuItemId)
    .maybeSingle();
  if (!item) return { ok: false, error: "Article introuvable." };
  if (item.type !== "boisson") return { ok: false, error: "Seuls les articles « Boissons » peuvent rejoindre la bibliothèque." };

  const { data: variants } = await service
    .from("menu_item_ai_image")
    .select("style, url")
    .eq("menu_item_id", menuItemId)
    .eq("status", "done")
    .not("url", "is", null);
  if (!variants?.length) return { ok: false, error: "Aucune image IA générée pour cet article." };

  const { data: last } = await service
    .from("platform_drink")
    .select("sort_order")
    .order("sort_order", { ascending: false })
    .limit(1)
    .maybeSingle();
  const { data: drink, error: insErr } = await service
    .from("platform_drink")
    .insert({ name: item.name, sort_order: (last?.sort_order ?? -1) + 1 })
    .select("id")
    .single();
  if (insErr || !drink) return { ok: false, error: "L'ajout à la bibliothèque a échoué, réessaie." };

  for (const v of variants) {
    const sourcePath = publicUrlToStoragePath(v.url);
    if (!sourcePath) continue;
    const targetPath = `${DRINK_FOLDER}/${drink.id}/${v.style}-${rand()}.png`;
    const { error: copyErr } = await service.storage.from(PUBLIC_BUCKET).copy(sourcePath, targetPath);
    if (copyErr) return { ok: false, error: `Copie de l'image impossible : ${copyErr.message}` };
    const url = service.storage.from(PUBLIC_BUCKET).getPublicUrl(targetPath).data.publicUrl;
    const { error: varErr } = await service
      .from("platform_drink_image")
      .upsert({ drink_id: drink.id, style: v.style, status: "done", url, error: null }, { onConflict: "drink_id,style" });
    if (varErr) return { ok: false, error: "L'enregistrement des images a échoué, réessaie." };
  }

  // Source privée : best-effort — sans elle l'entrée existe mais « Régénérer »
  // est désactivé (la copie survit à la suppression du tenant).
  if (item.source_image_path) {
    const ext = item.source_image_path.split(".").pop() || "jpg";
    const sourceTarget = `${DRINK_SOURCE_FOLDER}/${drink.id}-${rand()}.${ext}`;
    const { error: srcErr } = await service.storage.from(PRIVATE_BUCKET).copy(item.source_image_path, sourceTarget);
    if (!srcErr) {
      await service.from("platform_drink").update({ source_image_path: sourceTarget }).eq("id", drink.id);
    }
  }

  revalidatePath("/dashboard/menu");
  return { ok: true, drinkId: drink.id };
}

/**
 * Côté pizzaiolo : applique une boisson de la bibliothèque à son article —
 * URL plateforme copiée telle quelle dans image_url (pas de copie de fichier,
 * pattern presets) + point focal du fond de référence du style, comme
 * setMenuItemImageSource. Ne touche ni uploaded_image_url ni
 * source_image_path : « Ma photo » et les variantes IA de l'article restent
 * disponibles pour revenir en arrière. Gratuit : aucun appel OpenAI.
 */
export async function applyPlatformDrink(
  menuItemId: string,
  drinkId: string,
  style: string,
): Promise<DrinkActionResult> {
  const ctx = await getOwnerContext("menu");
  if (!ctx) return { ok: false, error: "Non autorisé." };
  if (!isAiImageStyle(style)) return { ok: false, error: "Style inconnu." };

  const service = createServiceClient();
  const { data: item } = await service
    .from("menu_item")
    .select("id")
    .eq("id", menuItemId)
    .eq("pizzeria_id", ctx.pizzeriaId)
    .maybeSingle();
  if (!item) return { ok: false, error: "Article introuvable." };

  const { data: variant } = await service
    .from("platform_drink_image")
    .select("url")
    .eq("drink_id", drinkId)
    .eq("style", style)
    .eq("status", "done")
    .maybeSingle();
  if (!variant?.url) return { ok: false, error: "Cette boisson n'a pas d'image pour ce style." };

  // Le « Fond clair » n'utilise pas le fond de référence
  // (styleUsesBackgroundRef) : sujet centré par le prompt, cadrage au centre.
  // Sinon, le point focal est celui du fond sur lequel l'image a été GÉNÉRÉE
  // (bibliothèque partagée → toujours le fond pizzeria), pas celui de la
  // cuisine du tenant.
  let focus = { x: 50, y: 50 };
  if (styleUsesBackgroundRef(style, "boisson")) {
    const { data: bg } = await service.from("platform_ai_background").select("focus_x, focus_y").eq("cuisine", DRINK_BACKGROUND_CUISINE).eq("style", style).maybeSingle();
    if (bg) focus = { x: bg.focus_x, y: bg.focus_y };
  }

  const { error } = await service
    .from("menu_item")
    .update({ image_url: variant.url, image_focus_x: focus.x, image_focus_y: focus.y })
    .eq("id", menuItemId)
    .eq("pizzeria_id", ctx.pizzeriaId);
  if (error) return { ok: false, error: "L'application a échoué, réessaie." };

  revalidatePath("/dashboard/menu");
  revalidatePath(`/${ctx.slug}`);
  return { ok: true };
}
