import { handleCallback } from "@vercel/queue";
import { runMenuPhotosJob, type GooglePhotosJob } from "@/lib/forneria/integrations/menu-photos";

/**
 * Consommateur Vercel Queue — récupération des photos Google Maps (tri manuel).
 *
 * Déclenché en push mode par le topic `forneria-menu-photos` (cf.
 * experimentalTriggers dans vercel.json), chaîné après un import de carte
 * réussi ou lancé depuis le bouton « Photos Google » ; `runMenuPhotosJob`
 * gère lui-même statut et erreurs (pas de retry automatique, relance
 * manuelle depuis le bandeau du dashboard).
 */
export const maxDuration = 300;

const callback = handleCallback(async (message: GooglePhotosJob) => {
  await runMenuPhotosJob(message);
});

// Wrapper pour exposer la signature de route attendue par Next (`Request`).
export function POST(request: Request): Promise<Response> {
  return callback(request);
}
