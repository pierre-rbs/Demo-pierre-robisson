import "server-only";
/**
 * Forneria — cœur de la génération d'image IA (exécuté en arrière-plan).
 *
 * Appelé par le consommateur Vercel Queue (`/api/queues/ai-image`). C'est ici
 * que vit le traitement long (OpenAI GPT_IMAGE_MODEL, ~30-60 s) qui était autrefois
 * bloquant côté éditeur. Chaque job cible une variante (article × style) de
 * `menu_item_ai_image` et n'écrit que sa propre ligne. Tout passe par le
 * client service (hors RLS) car le job tourne sans session utilisateur.
 */
import OpenAI, { toFile } from "openai";
import { after } from "next/server";
import { send } from "@vercel/queue";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createServiceClient } from "@/lib/supabase/service";
import { buildAiImagePrompt } from "../ai-image-prompt";
import { styleUsesBackgroundRef, subjectForMenuType, type AiImageStyleId } from "../ai-image-styles";
import { normalizeCuisine, type Cuisine } from "../cuisines";
import { GPT_IMAGE_MODEL, gptImageCostEur, type OpenAiImageUsage } from "../api-pricing";
import { recordPlatformCost } from "../platform-cost";
import type { Database } from "@/types/supabase";

export const AI_IMAGE_TOPIC = "forneria-ai-image";

/** Message déposé dans la queue par `requestAiImage`. */
export type AiImageJob = {
  menuItemId: string;
  pizzeriaId: string;
  /** Style du registre (`ai-image-styles.ts`) à générer. */
  style: AiImageStyleId;
  /** Chemin de la photo source dans le bucket privé. */
  sourcePath: string;
  /** Jeton de la demande : s'il ne correspond plus à la variante, le job est obsolète. */
  jobToken: string;
};

export const PUBLIC_BUCKET = "pizzeria-media";
export const PRIVATE_BUCKET = "pizzeria-private";

const rand = () => `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;

/**
 * Télécharge une image d'un bucket et la ré-encode proprement (orientation
 * EXIF corrigée) : certains JPEG (notamment ceux servis par Google Maps,
 * en-tête JFIF « aspect ratio » + EXIF Picasa) sont refusés par OpenAI
 * (« Invalid image file or mode ») bien que valides. Best-effort : l'original
 * part tel quel si sharp ne sait pas le lire. Partagé entre le job article et
 * le job bibliothèque de boissons.
 */
export async function downloadNormalizedImage(
  svc: SupabaseClient<Database>,
  bucket: string,
  path: string,
): Promise<{ buffer: Buffer; type: string; ext: string } | { error: string }> {
  const dl = await svc.storage.from(bucket).download(path);
  if (dl.error || !dl.data) return { error: dl.error?.message ?? "inconnue" };
  let buffer = Buffer.from(await dl.data.arrayBuffer());
  let type = dl.data.type || "image/png";
  try {
    const sharp = (await import("sharp")).default;
    buffer = Buffer.from(await sharp(buffer).rotate().jpeg({ quality: 90 }).toBuffer());
    type = "image/jpeg";
  } catch (e) {
    console.warn(`[ai-image] normalisation de ${path} impossible, envoi telle quelle`, e);
  }
  const ext = type.split("/")[1]?.split("+")[0] || "png";
  return { buffer, type, ext };
}

/**
 * Chemin de la photo source (bucket privé) d'un article, pour une génération
 * IA. Un article dont l'image a été posée avant le flux d'upload actuel n'a
 * pas d'originale privée : on récupère son image publique et on la copie
 * comme source (backfill), sans re-uploader la photo.
 */
export async function ensureSourceImagePath(
  client: SupabaseClient<Database>,
  pizzeriaId: string,
  menuItemId: string,
  item: { source_image_path: string | null; image_url: string | null; uploaded_image_url: string | null },
): Promise<{ ok: true; sourcePath: string } | { ok: false; error: string }> {
  if (item.source_image_path) return { ok: true, sourcePath: item.source_image_path };
  const publicUrl = item.uploaded_image_url || item.image_url;
  if (!publicUrl) return { ok: false, error: "Ajoute d'abord une photo de l'article." };
  try {
    const resp = await fetch(publicUrl);
    if (!resp.ok) throw new Error(`téléchargement impossible (HTTP ${resp.status})`);
    const mime = resp.headers.get("content-type")?.split(";")[0] || "image/jpeg";
    const ext = mime.split("/")[1]?.split("+")[0] || "jpg";
    const buffer = Buffer.from(await resp.arrayBuffer());
    const sourcePath = `originals/${pizzeriaId}/${rand()}.${ext}`;
    const up = await client.storage.from(PRIVATE_BUCKET).upload(sourcePath, buffer, {
      contentType: mime,
      upsert: true,
    });
    if (up.error) throw new Error(up.error.message);
    await client
      .from("menu_item")
      .update({
        source_image_path: sourcePath,
        uploaded_image_url: item.uploaded_image_url || publicUrl,
      })
      .eq("id", menuItemId)
      .eq("pizzeria_id", pizzeriaId);
    return { ok: true, sourcePath };
  } catch (e) {
    const msg = e instanceof Error ? e.message : "erreur inconnue";
    return { ok: false, error: `Impossible de récupérer la photo actuelle : ${msg}` };
  }
}

/**
 * Fond de référence global du style (lié par le super admin) : fichier prêt à
 * passer comme deuxième image d'entrée + point focal par défaut (cadrage
 * vitrine). Best-effort — un fond configuré mais illisible ne fait jamais
 * échouer un job, on retombe sur le décor décrit en texte (null).
 */
export async function loadStyleBackground(
  svc: SupabaseClient<Database>,
  style: AiImageStyleId,
  cuisine: Cuisine,
): Promise<{ file: Awaited<ReturnType<typeof toFile>>; focus: { x: number; y: number } } | null> {
  const { data: bgRow } = await svc
    .from("platform_ai_background")
    .select("path, focus_x, focus_y")
    .eq("cuisine", cuisine)
    .eq("style", style)
    .maybeSingle();
  if (!bgRow?.path) return null;
  const bg = await downloadNormalizedImage(svc, PUBLIC_BUCKET, bgRow.path);
  if ("error" in bg) {
    console.warn(`[ai-image] fond de référence ${bgRow.path} introuvable (${bg.error}), génération sans fond`);
    return null;
  }
  const file = await toFile(bg.buffer, `background.${bg.ext}`, { type: bg.type });
  return { file, focus: { x: bgRow.focus_x, y: bgRow.focus_y } };
}

/**
 * L'appel OpenAI facturé (GPT_IMAGE_MODEL, images.edit) : photo source
 * (+ fond de référence éventuel) + prompt → PNG 1024×1024, quality high.
 * Depuis gpt-image-2, le modèle lit toujours les images d'entrée en haute
 * fidélité, ce qui colle au vrai produit fourni (sinon rendu générique/« faux ») :
 * gpt-image-2 REFUSAIT le paramètre input_fidelity (400) que demandait
 * gpt-image-1, on ne l'envoie donc plus.
 */
export async function generateAiPng(
  source: { buffer: Buffer; type: string; ext: string },
  backgroundFile: Awaited<ReturnType<typeof toFile>> | null,
  prompt: string,
): Promise<{ png: Buffer; usage: OpenAiImageUsage | null }> {
  if (!process.env.OPENAI_QWORO_API_KEY) {
    throw new Error("Clé OpenAI manquante (OPENAI_QWORO_API_KEY).");
  }
  const openai = new OpenAI({ apiKey: process.env.OPENAI_QWORO_API_KEY, timeout: 120_000 });
  const image = await toFile(source.buffer, `source.${source.ext}`, { type: source.type });
  const result = await openai.images.edit({
    model: GPT_IMAGE_MODEL,
    image: backgroundFile ? [image, backgroundFile] : image,
    prompt,
    size: "1024x1024",
    quality: "high",
  });
  const b64 = result.data?.[0]?.b64_json;
  if (!b64) throw new Error("La génération n'a renvoyé aucune image.");
  // L'usage tokens part au journal des coûts (platform_cost) chez l'appelant —
  // c'est lui qui connaît le contexte (pizzeria, bibliothèque plateforme…).
  return { png: Buffer.from(b64, "base64"), usage: result.usage ?? null };
}

export type EnqueueAiImageParams = {
  menuItemId: string;
  pizzeriaId: string;
  style: AiImageStyleId;
  /** Chemin de la photo source dans le bucket privé. */
  sourcePath: string;
  /** true : la variante générée remplace menu_item.image_url dès le done (fiche et tri Google). */
  autoApply: boolean;
};

/**
 * Passe la variante (article × style) en `pending` avec un job_token frais
 * puis dépose le job. Utilisable avec le client RLS (server action owner)
 * comme avec le client service. `dispatch` ne joue qu'en dev local (pas de
 * Vercel Queue) : "defer" pose un after() (appel depuis une server action),
 * "inline" exécute runAiImageJob directement (appel depuis un after()
 * existant — jamais d'after imbriqué). Échec de mise en file → variante
 * repassée en `failed` (conditionnée au job_token).
 */
export async function enqueueAiImageGeneration(
  client: SupabaseClient<Database>,
  params: EnqueueAiImageParams,
  dispatch: "defer" | "inline",
): Promise<{ ok: true } | { ok: false; error: string }> {
  // La variante du style passe en attente ; `url` n'est pas touchée pour que
  // l'ancienne image du style reste visible pendant la régénération.
  const jobToken = crypto.randomUUID();
  const { error: upsertErr } = await client
    .from("menu_item_ai_image")
    .upsert(
      {
        menu_item_id: params.menuItemId,
        pizzeria_id: params.pizzeriaId,
        style: params.style,
        status: "pending",
        error: null,
        source_image_path: params.sourcePath,
        job_token: jobToken,
        seen_at: null,
        auto_apply: params.autoApply,
      },
      { onConflict: "menu_item_id,style" },
    );
  if (upsertErr) return { ok: false, error: upsertErr.message };

  // Dépose le job. En cas d'échec, la variante repasse hors file pour ne pas
  // rester bloquée sur « pending » indéfiniment.
  try {
    const job: AiImageJob = {
      menuItemId: params.menuItemId,
      pizzeriaId: params.pizzeriaId,
      style: params.style,
      sourcePath: params.sourcePath,
      jobToken,
    };
    if (process.env.VERCEL) {
      await send(AI_IMAGE_TOPIC, job);
    } else if (dispatch === "defer") {
      // Dev local : Vercel Queue exige un token OIDC absent hors plateforme.
      // On exécute le job une fois la réponse rendue — le Realtime notifie la
      // fin exactement comme en prod.
      after(() => runAiImageJob(job));
    } else {
      await runAiImageJob(job);
    }
  } catch (e) {
    const msg = e instanceof Error ? e.message : "File d'attente indisponible";
    await client
      .from("menu_item_ai_image")
      .update({ status: "failed", error: `Mise en file impossible : ${msg}` })
      .eq("menu_item_id", params.menuItemId)
      .eq("style", params.style)
      .eq("job_token", jobToken);
    return { ok: false, error: `Impossible de lancer la génération : ${msg}` };
  }
  return { ok: true };
}

/**
 * Exécute le job de génération de bout en bout : OpenAI → upload public →
 * mise à jour de la variante. Pilote lui-même le statut (`processing` → `done`
 * ou `failed`) et n'émet jamais d'exception : un échec OpenAI laisse l'article
 * sur son image actuelle, le pizzaiolo pourra relancer manuellement (pas de
 * retry automatique pour ne pas multiplier les appels OpenAI facturés).
 * Activation : avec `auto_apply` (fiche produit comme tri des photos Google —
 * lancer une génération vaut décision), l'image générée devient l'image
 * affichée (`menu_item.image_url`) dès le `done` ; sans le flag, la variante
 * attend d'être choisie dans la fiche.
 */
export async function runAiImageJob(job: AiImageJob): Promise<void> {
  console.log(`[ai-image] job reçu pour menu_item ${job.menuItemId} (style ${job.style})`);
  const svc = createServiceClient();

  // Garde-fou : ne traite que si la variante attend toujours CE job (elle peut
  // avoir été relancée, invalidée par un changement de photo, ou supprimée avec
  // l'article entre-temps). Les messages legacy sans jobToken échouent ici.
  if (!job.jobToken || !job.style) {
    console.warn(`[ai-image] job sans style/jobToken (message legacy ?), abandonné`);
    return;
  }
  const { data: variant, error: readErr } = await svc
    .from("menu_item_ai_image")
    .select("id, job_token, auto_apply, menu_item(type, name, ingredients)")
    .eq("menu_item_id", job.menuItemId)
    .eq("style", job.style)
    .maybeSingle();
  if (readErr) {
    console.error(`[ai-image] lecture variante ${job.menuItemId}/${job.style} impossible : ${readErr.message}`);
    return;
  }
  if (!variant) {
    console.warn(`[ai-image] variante ${job.menuItemId}/${job.style} introuvable, job abandonné`);
    return;
  }
  if (variant.job_token !== job.jobToken) {
    console.warn(`[ai-image] variante ${job.menuItemId}/${job.style} relancée depuis, job obsolète ignoré`);
    return;
  }

  await svc
    .from("menu_item_ai_image")
    .update({ status: "processing", error: null })
    .eq("id", variant.id)
    .eq("job_token", job.jobToken);

  try {
    // 1. Récupère la photo source dans le bucket privé (normalisée).
    const source = await downloadNormalizedImage(svc, PRIVATE_BUCKET, job.sourcePath);
    if ("error" in source) throw new Error(`Source introuvable : ${source.error}`);

    // Cuisine de la pizzeria : route le produit principal vers le prompt de
    // son concept (burger, tacos, bowl…) et choisit le fond de référence du
    // bon catalogue. Toujours relue en base — jamais dans le payload du job
    // (les messages en file restent valides après un changement de cuisine).
    const { data: pzRow } = await svc.from("pizzeria").select("cuisine").eq("id", job.pizzeriaId).maybeSingle();
    const cuisine = normalizeCuisine(pzRow?.cuisine);

    // Sujet du prompt : les prompts « pizza » sont réservés aux pizzerias, les
    // boissons (souvent des produits de marque dont l'étiquette doit rester
    // intacte) ont leur déclinaison dédiée, et tout autre article servi
    // (plat, entrée, dessert) passe par la déclinaison générique.
    const subject = subjectForMenuType(variant.menu_item?.type, cuisine);

    // 1 bis. Fond de référence global du style : passé comme deuxième image
    // pour que toutes les générations du style partagent le même décor et le
    // même cadrage. Son point focal est copié sur l'article à
    // l'auto-application — le fond étant identique pour tout le style, un seul
    // réglage admin cadre toutes les cartes. Le flag du prompt reflète le
    // fichier réellement téléchargé, pas la ligne en base. Le « Fond clair »
    // des boissons ignore le fond (styleUsesBackgroundRef) : toujours le fond
    // uni nu du prompt, pour un rendu identique local/prod.
    const background = styleUsesBackgroundRef(job.style, subject) ? await loadStyleBackground(svc, job.style, cuisine) : null;

    // 2. Génération OpenAI (le traitement long). Nom + ingrédients de la
    // fiche sont injectés dans le prompt pour que le modèle identifie
    // correctement les garnitures (jambon blanc vs jambon cru) au lieu de
    // les deviner.
    const item = variant.menu_item
      ? { name: variant.menu_item.name, ingredients: variant.menu_item.ingredients }
      : undefined;
    const { png: pngBuffer, usage } = await generateAiPng(
      source,
      background?.file ?? null,
      buildAiImagePrompt(job.style, subject, item, { hasBackgroundRef: !!background }),
    );
    // Coût journalisé dès le retour d'OpenAI : l'appel est facturé même si
    // l'upload ou l'update qui suivent échouent.
    await recordPlatformCost(svc, {
      provider: "openai-image",
      kind: "menu-item-image",
      amountEur: gptImageCostEur(usage),
      pizzeriaId: job.pizzeriaId,
      detail: { usage, menuItemId: job.menuItemId, style: job.style },
    });

    // 3. Image générée → bucket public.
    const generatedPath = `menu/ai/${job.style}/${rand()}.png`;
    const up = await svc.storage.from(PUBLIC_BUCKET).upload(generatedPath, pngBuffer, {
      contentType: "image/png",
      upsert: true,
    });
    if (up.error) throw new Error(`Upload de l'image générée : ${up.error.message}`);
    const { data: pub } = svc.storage.from(PUBLIC_BUCKET).getPublicUrl(generatedPath);

    // 4. La variante est prête ; le `job_token` en garde-fou évite d'écraser
    //    une relance plus récente. En mode auto_apply, `seen_at` est posé tout
    //    de suite (décision déjà actée au lancement, pas de badge « à choisir »).
    const { data: doneRows, error: doneErr } = await svc
      .from("menu_item_ai_image")
      .update({
        url: pub.publicUrl,
        status: "done",
        error: null,
        ...(variant.auto_apply ? { seen_at: new Date().toISOString() } : {}),
      })
      .eq("id", variant.id)
      .eq("job_token", job.jobToken)
      .select("id");
    console.log(`[ai-image] image générée pour menu_item ${job.menuItemId} (style ${job.style})`);

    // 5. Auto-application : la variante devient
    //    l'image affichée — uniquement si le done a bien matché le job_token
    //    (sinon la variante a été relancée/invalidée entre-temps et une autre
    //    décision prime). uploaded_image_url reste la photo d'origine :
    //    « Ma photo » dans la fiche permet toujours de revenir en arrière.
    if (!doneErr && doneRows?.length && variant.auto_apply) {
      // Le cadrage vitrine suit l'image appliquée : point focal par défaut du
      // fond de référence, ou recentrage (les prompts imposent un sujet
      // centré) — l'éditeur de recadrage est masqué aux pizzaiolos pour les
      // images IA, le focal ne doit donc jamais rester celui de leur photo.
      const focus = background?.focus ?? { x: 50, y: 50 };
      const { error: applyErr } = await svc
        .from("menu_item")
        .update({ image_url: pub.publicUrl, image_focus_x: focus.x, image_focus_y: focus.y })
        .eq("id", job.menuItemId)
        .eq("pizzeria_id", job.pizzeriaId);
      if (applyErr) {
        console.error(`[ai-image] auto-application impossible pour ${job.menuItemId} : ${applyErr.message}`);
      }
    }
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Erreur inconnue";
    console.error(`[ai-image] génération échouée pour menu_item ${job.menuItemId} (style ${job.style}) : ${msg}`);
    const { error: failErr } = await svc
      .from("menu_item_ai_image")
      .update({ status: "failed", error: msg })
      .eq("id", variant.id)
      .eq("job_token", job.jobToken);
    if (failErr) console.error(`[ai-image] impossible d'enregistrer l'échec : ${failErr.message}`);
  }
}
