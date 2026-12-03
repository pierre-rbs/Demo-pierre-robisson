import "server-only";
/**
 * Forneria — génération d'image IA pour le catalogue plateforme de
 * suppléments. Décalque du job boissons (platform-drink-generate.ts) : photo
 * produit privée → GPT_IMAGE_MODEL (prompts « supplement ») → variante done sous
 * platform/supplements/. Le « Fond clair » ignore le fond de référence
 * (styleUsesBackgroundRef) — fond uni nu, rendu identique partout. Partage le
 * topic Vercel Queue `forneria-ai-image`, discriminé par `kind`.
 */
import { after } from "next/server";
import { send } from "@vercel/queue";
import { createServiceClient } from "@/lib/supabase/service";
import { buildAiImagePrompt } from "../ai-image-prompt";
import { styleUsesBackgroundRef, type AiImageStyleId } from "../ai-image-styles";
import { normalizeCuisine } from "../cuisines";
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

/** Message déposé dans la queue — `kind` le distingue des autres jobs du topic. */
export type PlatformSupplementJob = {
  kind: "platform-supplement";
  supplementId: string;
  style: AiImageStyleId;
  /** Chemin de la photo produit dans le bucket privé (originals/platform/supplements/…). */
  sourcePath: string;
  jobToken: string;
};

const rand = () => `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;

/** Variante (supplément × style) en `pending` + dépôt du job — décalque boissons. */
export async function enqueuePlatformSupplementGeneration(
  service: ReturnType<typeof createServiceClient>,
  params: { supplementId: string; style: AiImageStyleId; sourcePath: string },
  dispatch: "defer" | "inline",
): Promise<{ ok: true } | { ok: false; error: string }> {
  const jobToken = crypto.randomUUID();
  const { error: upsertErr } = await service
    .from("platform_supplement_image")
    .upsert(
      {
        supplement_id: params.supplementId,
        style: params.style,
        status: "pending",
        error: null,
        job_token: jobToken,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "supplement_id,style" },
    );
  if (upsertErr) return { ok: false, error: upsertErr.message };

  try {
    const job: PlatformSupplementJob = {
      kind: "platform-supplement",
      supplementId: params.supplementId,
      style: params.style,
      sourcePath: params.sourcePath,
      jobToken,
    };
    if (process.env.VERCEL) {
      await send(AI_IMAGE_TOPIC, job);
    } else if (dispatch === "defer") {
      after(() => runPlatformSupplementJob(job));
    } else {
      await runPlatformSupplementJob(job);
    }
  } catch (e) {
    const msg = e instanceof Error ? e.message : "File d'attente indisponible";
    await service
      .from("platform_supplement_image")
      .update({ status: "failed", error: `Mise en file impossible : ${msg}` })
      .eq("supplement_id", params.supplementId)
      .eq("style", params.style)
      .eq("job_token", jobToken);
    return { ok: false, error: `Impossible de lancer la génération : ${msg}` };
  }
  return { ok: true };
}

/** Job de bout en bout — statuts pilotés ici, jamais d'exception, pas de retry auto. */
export async function runPlatformSupplementJob(job: PlatformSupplementJob): Promise<void> {
  console.log(`[ai-image] job catalogue reçu pour supplément ${job.supplementId} (style ${job.style})`);
  const svc = createServiceClient();

  const { data: variant } = await svc
    .from("platform_supplement_image")
    .select("id, job_token, platform_supplement (cuisine)")
    .eq("supplement_id", job.supplementId)
    .eq("style", job.style)
    .maybeSingle();
  if (!variant) {
    console.warn(`[ai-image] variante supplément ${job.supplementId}/${job.style} introuvable, job abandonné`);
    return;
  }
  if (variant.job_token !== job.jobToken) {
    console.warn(`[ai-image] variante supplément ${job.supplementId}/${job.style} relancée depuis, job obsolète ignoré`);
    return;
  }

  await svc
    .from("platform_supplement_image")
    .update({ status: "processing", error: null, updated_at: new Date().toISOString() })
    .eq("id", variant.id)
    .eq("job_token", job.jobToken);

  try {
    const source = await downloadNormalizedImage(svc, PRIVATE_BUCKET, job.sourcePath);
    if ("error" in source) throw new Error(`Source introuvable : ${source.error}`);

    const cuisine = normalizeCuisine((variant.platform_supplement as unknown as { cuisine?: string } | null)?.cuisine);
    const background = styleUsesBackgroundRef(job.style, "supplement") ? await loadStyleBackground(svc, job.style, cuisine) : null;
    const { png: pngBuffer, usage } = await generateAiPng(
      source,
      background?.file ?? null,
      buildAiImagePrompt(job.style, "supplement", undefined, { hasBackgroundRef: !!background }),
    );
    // Frais plateforme mutualisés (catalogue partagé) : ni pizzeria ni
    // prospect. Journalisé dès le retour d'OpenAI (facturé même si la suite échoue).
    await recordPlatformCost(svc, {
      provider: "openai-image",
      kind: "platform-supplement",
      amountEur: gptImageCostEur(usage),
      detail: { usage, supplementId: job.supplementId, style: job.style },
    });

    const generatedPath = `platform/supplements/${job.supplementId}/${job.style}-${rand()}.png`;
    const up = await svc.storage.from(PUBLIC_BUCKET).upload(generatedPath, pngBuffer, {
      contentType: "image/png",
      upsert: true,
    });
    if (up.error) throw new Error(`Upload de l'image générée : ${up.error.message}`);
    const { data: pub } = svc.storage.from(PUBLIC_BUCKET).getPublicUrl(generatedPath);

    await svc
      .from("platform_supplement_image")
      .update({ url: pub.publicUrl, status: "done", error: null, updated_at: new Date().toISOString() })
      .eq("id", variant.id)
      .eq("job_token", job.jobToken);
    console.log(`[ai-image] image catalogue générée pour supplément ${job.supplementId} (style ${job.style})`);
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Erreur inconnue";
    console.error(`[ai-image] génération catalogue échouée pour supplément ${job.supplementId} (style ${job.style}) : ${msg}`);
    await svc
      .from("platform_supplement_image")
      .update({ status: "failed", error: msg, updated_at: new Date().toISOString() })
      .eq("id", variant.id)
      .eq("job_token", job.jobToken);
  }
}
