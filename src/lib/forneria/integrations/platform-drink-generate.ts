import "server-only";
/**
 * Forneria — génération d'image IA pour la bibliothèque plateforme de
 * boissons. Même mécanique que le job article (ai-image-generate.ts) mais en
 * beaucoup plus court : les prompts boisson n'utilisent ni nom ni ingrédients,
 * le job n'a besoin que de la photo produit (bucket privé), du style et du
 * fond de référence. Pas d'auto-apply ni de seen_at : la variante done est
 * directement visible dans la bibliothèque. Partage le topic Vercel Queue
 * `forneria-ai-image` — le consommateur dispatche sur le champ `kind`.
 */
import { after } from "next/server";
import { send } from "@vercel/queue";
import { createServiceClient } from "@/lib/supabase/service";
import { buildAiImagePrompt } from "../ai-image-prompt";
import { styleUsesBackgroundRef, type AiImageStyleId } from "../ai-image-styles";
import { DRINK_BACKGROUND_CUISINE } from "../platform-drinks";
import { gptImageCostEur } from "../api-pricing";
import { recordPlatformCost } from "../platform-cost";
import {
  AI_IMAGE_TOPIC,
  PRIVATE_BUCKET,
  PUBLIC_BUCKET,
  downloadNormalizedImage,
  generateAiPng,
  loadStyleBackground,
} from "./ai-image-generate";

/** Message déposé dans la queue — `kind` le distingue des jobs article. */
export type PlatformDrinkJob = {
  kind: "platform-drink";
  drinkId: string;
  style: AiImageStyleId;
  /** Chemin de la photo produit dans le bucket privé (originals/platform/drinks/…). */
  sourcePath: string;
  /** Jeton de la demande : s'il ne correspond plus à la variante, le job est obsolète. */
  jobToken: string;
};

const rand = () => `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;

/**
 * Passe la variante (boisson × style) en `pending` avec un job_token frais
 * puis dépose le job — décalque de enqueueAiImageGeneration. Toujours en
 * service role (les tables platform_* n'ont aucune policy d'écriture).
 * `dispatch` ne joue qu'en dev local : "defer" pose un after() (appel depuis
 * une server action), "inline" exécute le job directement.
 */
export async function enqueuePlatformDrinkGeneration(
  service: ReturnType<typeof createServiceClient>,
  params: { drinkId: string; style: AiImageStyleId; sourcePath: string },
  dispatch: "defer" | "inline",
): Promise<{ ok: true } | { ok: false; error: string }> {
  // `url` n'est pas touchée : l'ancienne image du style reste visible dans la
  // bibliothèque (et chez les tenants) pendant la régénération.
  const jobToken = crypto.randomUUID();
  const { error: upsertErr } = await service
    .from("platform_drink_image")
    .upsert(
      {
        drink_id: params.drinkId,
        style: params.style,
        status: "pending",
        error: null,
        job_token: jobToken,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "drink_id,style" },
    );
  if (upsertErr) return { ok: false, error: upsertErr.message };

  try {
    const job: PlatformDrinkJob = {
      kind: "platform-drink",
      drinkId: params.drinkId,
      style: params.style,
      sourcePath: params.sourcePath,
      jobToken,
    };
    if (process.env.VERCEL) {
      await send(AI_IMAGE_TOPIC, job);
    } else if (dispatch === "defer") {
      after(() => runPlatformDrinkJob(job));
    } else {
      await runPlatformDrinkJob(job);
    }
  } catch (e) {
    const msg = e instanceof Error ? e.message : "File d'attente indisponible";
    await service
      .from("platform_drink_image")
      .update({ status: "failed", error: `Mise en file impossible : ${msg}` })
      .eq("drink_id", params.drinkId)
      .eq("style", params.style)
      .eq("job_token", jobToken);
    return { ok: false, error: `Impossible de lancer la génération : ${msg}` };
  }
  return { ok: true };
}

/**
 * Job de bout en bout : photo produit privée → GPT_IMAGE_MODEL (prompt boisson) →
 * platform/drinks/<drinkId>/ dans le bucket public → variante done. Pilote
 * lui-même le statut et n'émet jamais d'exception ; pas de retry automatique
 * (appels OpenAI facturés), l'admin relance depuis la bibliothèque.
 */
export async function runPlatformDrinkJob(job: PlatformDrinkJob): Promise<void> {
  console.log(`[ai-image] job bibliothèque reçu pour boisson ${job.drinkId} (style ${job.style})`);
  const svc = createServiceClient();

  // Garde-fou : ne traite que si la variante attend toujours CE job (elle
  // peut avoir été relancée ou supprimée avec la boisson entre-temps).
  const { data: variant } = await svc
    .from("platform_drink_image")
    .select("id, job_token")
    .eq("drink_id", job.drinkId)
    .eq("style", job.style)
    .maybeSingle();
  if (!variant) {
    console.warn(`[ai-image] variante boisson ${job.drinkId}/${job.style} introuvable, job abandonné`);
    return;
  }
  if (variant.job_token !== job.jobToken) {
    console.warn(`[ai-image] variante boisson ${job.drinkId}/${job.style} relancée depuis, job obsolète ignoré`);
    return;
  }

  await svc
    .from("platform_drink_image")
    .update({ status: "processing", error: null, updated_at: new Date().toISOString() })
    .eq("id", variant.id)
    .eq("job_token", job.jobToken);

  try {
    const source = await downloadNormalizedImage(svc, PRIVATE_BUCKET, job.sourcePath);
    if ("error" in source) throw new Error(`Source introuvable : ${source.error}`);

    // « Fond clair » = toujours le fond uni nu du prompt, jamais le décor de
    // référence (styleUsesBackgroundRef) — rendu identique local/prod. Le fond
    // « Fond cuisine » est toujours le fond pizzeria : la bibliothèque est
    // partagée entre toutes les cuisines, une seule image par (boisson, style).
    const background = styleUsesBackgroundRef(job.style, "boisson") ? await loadStyleBackground(svc, job.style, DRINK_BACKGROUND_CUISINE) : null;
    const { png: pngBuffer, usage } = await generateAiPng(
      source,
      background?.file ?? null,
      buildAiImagePrompt(job.style, "boisson", undefined, { hasBackgroundRef: !!background }),
    );
    // Frais plateforme mutualisés (bibliothèque partagée) : ni pizzeria ni
    // prospect. Journalisé dès le retour d'OpenAI (facturé même si la suite échoue).
    await recordPlatformCost(svc, {
      provider: "openai-image",
      kind: "platform-drink",
      amountEur: gptImageCostEur(usage),
      detail: { usage, drinkId: job.drinkId, style: job.style },
    });

    const generatedPath = `platform/drinks/${job.drinkId}/${job.style}-${rand()}.png`;
    const up = await svc.storage.from(PUBLIC_BUCKET).upload(generatedPath, pngBuffer, {
      contentType: "image/png",
      upsert: true,
    });
    if (up.error) throw new Error(`Upload de l'image générée : ${up.error.message}`);
    const { data: pub } = svc.storage.from(PUBLIC_BUCKET).getPublicUrl(generatedPath);

    await svc
      .from("platform_drink_image")
      .update({ url: pub.publicUrl, status: "done", error: null, updated_at: new Date().toISOString() })
      .eq("id", variant.id)
      .eq("job_token", job.jobToken);
    console.log(`[ai-image] image bibliothèque générée pour boisson ${job.drinkId} (style ${job.style})`);
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Erreur inconnue";
    console.error(`[ai-image] génération bibliothèque échouée pour boisson ${job.drinkId} (style ${job.style}) : ${msg}`);
    await svc
      .from("platform_drink_image")
      .update({ status: "failed", error: msg, updated_at: new Date().toISOString() })
      .eq("id", variant.id)
      .eq("job_token", job.jobToken);
  }
}
