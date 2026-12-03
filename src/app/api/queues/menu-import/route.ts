import { handleCallback } from "@vercel/queue";
import { runMenuImportJob, type MenuImportJob } from "@/lib/forneria/integrations/menu-import";

/**
 * Consommateur Vercel Queue — import de carte par IA en arrière-plan.
 *
 * Déclenché en push mode par le topic `forneria-menu-import` (cf.
 * experimentalTriggers dans vercel.json). Lit le menu uploadé à l'onboarding et
 * crée les articles ; `runMenuImportJob` gère lui-même statut et erreurs (pas
 * de retry automatique, relance manuelle depuis le dashboard).
 */
export const maxDuration = 300;

const callback = handleCallback(async (message: MenuImportJob) => {
  await runMenuImportJob(message);
});

// Wrapper pour exposer la signature de route attendue par Next (`Request`).
export function POST(request: Request): Promise<Response> {
  return callback(request);
}
