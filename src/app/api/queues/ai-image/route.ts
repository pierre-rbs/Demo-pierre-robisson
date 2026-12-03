import { handleCallback } from "@vercel/queue";
import { runAiImageJob, type AiImageJob } from "@/lib/forneria/integrations/ai-image-generate";
import { runPlatformDrinkJob, type PlatformDrinkJob } from "@/lib/forneria/integrations/platform-drink-generate";
import { runPlatformSupplementJob, type PlatformSupplementJob } from "@/lib/forneria/integrations/platform-supplement-generate";

/**
 * Consommateur Vercel Queue — génération d'image IA en arrière-plan.
 *
 * Déclenché en push mode par le topic `forneria-ai-image` (cf. experimentalTriggers
 * dans vercel.json). Le topic transporte deux familles de jobs, discriminées
 * par `kind` : les images d'article (legacy, sans `kind`) et celles des
 * bibliothèques plateforme (boissons, suppléments). Chaque job gère lui-même
 * statut et erreurs (pas de retry automatique).
 */
export const maxDuration = 300;

/** Ancien job de l'atlas 3D (la vue 3D est désormais dessinée, sans IA) : un message resté en file est acquitté sans rien faire. */
type LegacyPizza3dJob = { kind: "menu-item-3d" };

const callback = handleCallback(async (message: AiImageJob | PlatformDrinkJob | PlatformSupplementJob | LegacyPizza3dJob) => {
  if ("kind" in message && message.kind === "platform-drink") await runPlatformDrinkJob(message);
  else if ("kind" in message && message.kind === "platform-supplement") await runPlatformSupplementJob(message);
  else if ("kind" in message && message.kind === "menu-item-3d") console.warn("[queue] job d'atlas 3D obsolète ignoré");
  else await runAiImageJob(message as AiImageJob);
});

// Wrapper pour exposer la signature de route attendue par Next (`Request`).
export function POST(request: Request): Promise<Response> {
  return callback(request);
}
