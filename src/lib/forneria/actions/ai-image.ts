"use server";
/**
 * Forneria — photo produit et génération d'image IA par style (asynchrone).
 *
 * `uploadMenuItemPhoto` enregistre la photo dès sa sélection (publique pour
 * affichage immédiat + originale privée). `requestAiImage` ne fait QUE le
 * travail court : passage de la variante (article × style) en `pending`, puis
 * dépose un job dans Vercel Queue et rend la main aussitôt. Le traitement long
 * (OpenAI) tourne dans le consommateur de queue, qui notifie le dashboard via
 * Realtime. Le pizzaiolo peut donc fermer la fenêtre et lancer plusieurs
 * générations en parallèle.
 */
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { isAiImageStyle, styleUsesBackgroundRef, subjectForMenuType } from "../ai-image-styles";
import { getOwnerContext } from "../owner";
import { markTourStep } from "../onboarding-tour-server";
import { PRIVATE_BUCKET, PUBLIC_BUCKET, enqueueAiImageGeneration, ensureSourceImagePath } from "../integrations/ai-image-generate";

type RequestResult = { ok: true } | { ok: false; error: string };

/** Décode une data URL `data:<mime>;base64,<data>` en { buffer, mime, ext }. */
function parseDataUrl(dataUrl: string): { buffer: Buffer; mime: string; ext: string } | null {
  const m = /^data:([^;]+);base64,([\s\S]+)$/.exec(dataUrl);
  if (!m) return null;
  const mime = m[1];
  const buffer = Buffer.from(m[2], "base64");
  const ext = mime.split("/")[1]?.split("+")[0] || "png";
  return { buffer, mime, ext };
}

const rand = () => `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;

/**
 * Enregistre la photo choisie par le pizzaiolo : bucket public (affichage) +
 * originale privée (source des générations IA). Si `menuItemId` est fourni,
 * l'article est mis à jour immédiatement — sinon (nouvel article pas encore
 * créé), l'éditeur garde les valeurs en state et les persiste à la création.
 */
export async function uploadMenuItemPhoto(
  originalDataUrl: string,
  menuItemId?: string,
): Promise<{ ok: true; uploadedUrl: string; sourcePath: string } | { ok: false; error: string }> {
  const ctx = await getOwnerContext("menu");
  if (!ctx) return { ok: false, error: "Non autorisé." };

  const original = parseDataUrl(originalDataUrl);
  if (!original) return { ok: false, error: "Image invalide." };

  const supabase = await createClient();

  // 1. Photo uploadée → bucket public (affichée tout de suite + cible du revert).
  const uploadedPath = `menu/uploads/${rand()}.${original.ext}`;
  const up1 = await supabase.storage.from(PUBLIC_BUCKET).upload(uploadedPath, original.buffer, {
    contentType: original.mime,
    upsert: true,
  });
  if (up1.error) return { ok: false, error: `Envoi de la photo : ${up1.error.message}` };
  const { data: pub } = supabase.storage.from(PUBLIC_BUCKET).getPublicUrl(uploadedPath);

  // 2. Originale → bucket privé (source OpenAI + téléchargement « Originale »).
  const sourcePath = `originals/${ctx.pizzeriaId}/${rand()}.${original.ext}`;
  const up2 = await supabase.storage.from(PRIVATE_BUCKET).upload(sourcePath, original.buffer, {
    contentType: original.mime,
    upsert: true,
  });
  if (up2.error) return { ok: false, error: `Sauvegarde de l'originale : ${up2.error.message}` };

  if (menuItemId) {
    // 3. Sauvegarde immédiate sur l'article : la nouvelle photo devient l'image affichée.
    const { error: updErr } = await supabase
      .from("menu_item")
      .update({
        image_url: pub.publicUrl,
        uploaded_image_url: pub.publicUrl,
        source_image_path: sourcePath,
      })
      .eq("id", menuItemId)
      .eq("pizzeria_id", ctx.pizzeriaId);
    if (updErr) return { ok: false, error: updErr.message };

    // 4. Les générations en vol portaient sur l'ancienne photo : on les invalide
    //    (le job vérifie son job_token et s'abandonnera proprement).
    await supabase
      .from("menu_item_ai_image")
      .update({ job_token: null, status: "failed", error: "Photo remplacée pendant la génération — relance-la." })
      .eq("menu_item_id", menuItemId)
      .eq("pizzeria_id", ctx.pizzeriaId)
      .in("status", ["pending", "processing"]);

    revalidatePath("/dashboard/menu");
    revalidatePath(`/${ctx.slug}`);
  }

  // Avec ou sans article existant : la photo est bien partie, l'étape compte.
  await markTourStep(ctx, "photo_uploaded");

  return { ok: true, uploadedUrl: pub.publicUrl, sourcePath };
}

/**
 * Lance la génération IA d'un style pour un article existant (photo déjà
 * enregistrée via `uploadMenuItemPhoto`). Une variante par (article × style) :
 * régénérer un style remplace sa variante, l'ancienne image reste visible
 * jusqu'à la fin du nouveau job.
 */
export async function requestAiImage(menuItemId: string, style: string): Promise<RequestResult> {
  const ctx = await getOwnerContext("menu");
  if (!ctx) return { ok: false, error: "Non autorisé." };
  if (!isAiImageStyle(style)) return { ok: false, error: "Style de visuel inconnu." };
  if (!process.env.OPENAI_QWORO_API_KEY) return { ok: false, error: "Génération IA indisponible (clé OpenAI manquante)." };

  const supabase = await createClient();
  const { data: item, error: readErr } = await supabase
    .from("menu_item")
    .select("type, source_image_path, image_url, uploaded_image_url")
    .eq("id", menuItemId)
    .eq("pizzeria_id", ctx.pizzeriaId)
    .maybeSingle();
  if (readErr || !item) return { ok: false, error: readErr?.message || "Article introuvable." };
  // L'image d'un supplément n'est jamais montrée au client : pas de génération IA.
  if (item.type === "supplement") return { ok: false, error: "Pas de visuel IA pour les suppléments — leur image n'apparaît pas côté client." };

  // Article dont l'image a été posée avant le flux d'upload actuel : pas
  // d'originale privée — elle est reconstituée depuis l'image publique.
  const src = await ensureSourceImagePath(supabase, ctx.pizzeriaId, menuItemId, item);
  if (!src.ok) return src;
  const sourcePath = src.sourcePath;

  // autoApply : la version générée part en ligne toute seule dès le done —
  // lancer une génération vaut décision, le pizzaiolo n'a pas à revenir sur la
  // fiche pour valider. « Ma photo » et les vignettes permettent toujours de
  // revenir en arrière ou de changer de style après coup.
  const enq = await enqueueAiImageGeneration(
    supabase,
    { menuItemId, pizzeriaId: ctx.pizzeriaId, style, sourcePath, autoApply: true },
    "defer",
  );
  if (!enq.ok) return enq;

  // Le guide coche l'étape IA au lancement : l'application étant automatique,
  // il n'y a plus de geste « choisir » à attendre.
  await markTourStep(ctx, "ai_selected");
  revalidatePath("/dashboard/menu");
  return { ok: true };
}

/**
 * Marque comme consultées les variantes IA générées d'un article (ouverture de
 * la fiche) : fait disparaître le badge « Visuel IA prêt » de la page Menu.
 */
export async function markAiImagesSeen(menuItemId: string): Promise<void> {
  const ctx = await getOwnerContext("menu");
  if (!ctx) return;
  const supabase = await createClient();
  const { error } = await supabase
    .from("menu_item_ai_image")
    .update({ seen_at: new Date().toISOString() })
    .eq("menu_item_id", menuItemId)
    .eq("pizzeria_id", ctx.pizzeriaId)
    .eq("status", "done")
    .is("seen_at", null);
  if (!error) revalidatePath("/dashboard/menu");
}

/**
 * Choisit l'image affichée sur la vitrine : la photo uploadée ou la variante
 * IA d'un style donné.
 */
export async function setMenuItemImageSource(
  menuItemId: string,
  source: { kind: "uploaded" } | { kind: "ai"; style: string },
): Promise<RequestResult> {
  const ctx = await getOwnerContext("menu");
  if (!ctx) return { ok: false, error: "Non autorisé." };

  const supabase = await createClient();
  let target: string | null = null;
  // Le cadrage vitrine suit l'image choisie : point focal par défaut du fond
  // de référence du style pour une image IA (recentrage sinon — les prompts
  // imposent un sujet centré et l'éditeur de recadrage est masqué aux
  // pizzaiolos pour les images IA), recentrage neutre au retour à « Ma
  // photo » (l'ancien focal a été écrasé par l'application IA).
  let focus = { x: 50, y: 50 };

  if (source.kind === "uploaded") {
    const { data: item, error } = await supabase
      .from("menu_item")
      .select("uploaded_image_url")
      .eq("id", menuItemId)
      .eq("pizzeria_id", ctx.pizzeriaId)
      .maybeSingle();
    if (error || !item) return { ok: false, error: error?.message || "Article introuvable." };
    target = item.uploaded_image_url;
    if (!target) return { ok: false, error: "Aucune photo uploadée disponible." };
  } else {
    const { data: variant, error } = await supabase
      .from("menu_item_ai_image")
      .select("url, status, menu_item(type)")
      .eq("menu_item_id", menuItemId)
      .eq("pizzeria_id", ctx.pizzeriaId)
      .eq("style", source.style)
      .maybeSingle();
    if (error) return { ok: false, error: error.message };
    target = variant?.status === "done" ? variant.url : null;
    if (!target) return { ok: false, error: "Aucune version IA disponible pour ce style." };

    // Le « Fond clair » des boissons/suppléments n'utilise pas le fond de
    // référence (styleUsesBackgroundRef) : sujet centré par le prompt,
    // cadrage au centre. Sinon, le focal vient du fond de la CUISINE.
    const subject = subjectForMenuType(variant?.menu_item?.type, ctx.cuisine);
    if (isAiImageStyle(source.style) && styleUsesBackgroundRef(source.style, subject)) {
      const { data: bg } = await supabase
        .from("platform_ai_background")
        .select("focus_x, focus_y")
        .eq("cuisine", ctx.cuisine)
        .eq("style", source.style)
        .maybeSingle();
      if (bg) focus = { x: bg.focus_x, y: bg.focus_y };
    }
  }

  const { error: updErr } = await supabase
    .from("menu_item")
    .update({ image_url: target, image_focus_x: focus.x, image_focus_y: focus.y })
    .eq("id", menuItemId)
    .eq("pizzeria_id", ctx.pizzeriaId);
  if (updErr) return { ok: false, error: updErr.message };

  // Revenir à « Ma photo » ne valide pas l'étape : il faut avoir choisi une version IA.
  if (source.kind === "ai") await markTourStep(ctx, "ai_selected");

  revalidatePath("/dashboard/menu");
  revalidatePath(`/${ctx.slug}`);
  return { ok: true };
}

/** URL signée temporaire pour consulter/télécharger la photo originale (propriétaire only). */
export async function getOriginalImageUrl(
  path: string,
): Promise<{ ok: true; url: string } | { ok: false; error: string }> {
  const ctx = await getOwnerContext("menu");
  if (!ctx) return { ok: false, error: "Non autorisé." };
  // Cloisonnement : le chemin doit appartenir à la pizzeria du propriétaire.
  if (!path.startsWith(`originals/${ctx.pizzeriaId}/`)) return { ok: false, error: "Accès refusé." };

  const supabase = await createClient();
  const { data, error } = await supabase.storage.from(PRIVATE_BUCKET).createSignedUrl(path, 600);
  if (error || !data) return { ok: false, error: error?.message || "Lien indisponible." };
  return { ok: true, url: data.signedUrl };
}
