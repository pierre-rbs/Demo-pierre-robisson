/**
 * Forneria — entretien quotidien du standard téléphonique (cron, CRON_SECRET).
 *
 * Trois passes, toutes bornées :
 *  1. Rétention : au-delà de STANDARD_RETENTION_DAYS (90), la transcription,
 *     le numéro appelant et le numéro dicté sont effacés — le résumé, l'issue
 *     et la durée restent (statistiques, coût). RGPD : on ne garde pas une
 *     conversation plus longtemps qu'il ne faut pour la relire.
 *  2. Réconciliation : un appel « en cours » depuis plus de deux heures n'a
 *     jamais reçu son compte rendu (webhook perdu) — on le passe en échec
 *     pour qu'il ne reste pas « En cours… » à l'écran.
 *  3. Numéros : une pizzeria désactivée depuis plus de trente jours rend son
 *     numéro (ElevenLabs + Twilio) — avant, il reste réservé au cas où le
 *     pizzaiolo revient, son renvoi d'appel pointant encore dessus.
 *  4. Assistant du tableau de bord : une conversation sans nouveau message
 *     depuis ASSISTANT_RETENTION_DAYS (90) est supprimée, ses tours et ses
 *     cartes avec elle (cascade) — elle peut contenir des noms et numéros de
 *     clients (réservations, avis).
 */
import { createServiceClient } from "@/lib/supabase/service";
import { releaseNumber } from "@/lib/forneria/standard/provisioning";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const DAY = 86_400_000;
const BATCH = 200;

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  const auth = request.headers.get("authorization");
  if (!secret || auth !== `Bearer ${secret}`) {
    return Response.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }
  const svc = createServiceClient();
  const now = Date.now();
  const retentionDays = Number(process.env.STANDARD_RETENTION_DAYS) > 0 ? Number(process.env.STANDARD_RETENTION_DAYS) : 90;

  // 1. Rétention.
  const { data: old } = await svc
    .from("phone_call")
    .select("id")
    .lt("started_at", new Date(now - retentionDays * DAY).toISOString())
    .not("transcript", "is", null)
    .limit(BATCH);
  let purged = 0;
  if (old?.length) {
    const { error } = await svc
      .from("phone_call")
      .update({ transcript: null, caller_number: null, customer_phone: "" })
      .in(
        "id",
        old.map((r) => r.id),
      );
    if (!error) purged = old.length;
  }

  // 2. Réconciliation des appels sans compte rendu.
  const { data: stuck } = await svc
    .from("phone_call")
    .select("id")
    .eq("status", "en_cours")
    .lt("started_at", new Date(now - 2 * 3_600_000).toISOString())
    .limit(BATCH);
  let reconciled = 0;
  if (stuck?.length) {
    const { error } = await svc
      .from("phone_call")
      .update({ status: "echec", outcome: "echec", ended_at: new Date().toISOString(), ended_reason: "sans compte rendu" })
      .in(
        "id",
        stuck.map((r) => r.id),
      );
    if (!error) reconciled = stuck.length;
  }

  // 3. Numéros des pizzerias désactivées depuis plus de trente jours.
  const { data: dormant } = await svc
    .from("pizzeria")
    .select("id, slug")
    .eq("standard_enabled", false)
    .not("standard_number", "is", null)
    .lt("standard_disabled_at", new Date(now - 30 * DAY).toISOString())
    .limit(10);
  const released: string[] = [];
  const failed: string[] = [];
  for (const pz of dormant || []) {
    const r = await releaseNumber(svc, pz.id);
    (r.ok ? released : failed).push(pz.slug);
  }

  // 4. Conversations de l'assistant au-delà de la rétention.
  const assistantDays = Number(process.env.ASSISTANT_RETENTION_DAYS) > 0 ? Number(process.env.ASSISTANT_RETENTION_DAYS) : 90;
  const { data: stale } = await svc
    .from("assistant_conversation")
    .select("id")
    .lt("last_turn_at", new Date(now - assistantDays * DAY).toISOString())
    .limit(BATCH);
  let assistantPurged = 0;
  if (stale?.length) {
    const { error } = await svc
      .from("assistant_conversation")
      .delete()
      .in(
        "id",
        stale.map((r) => r.id),
      );
    if (!error) assistantPurged = stale.length;
  }

  return Response.json({ ok: true, purged, reconciled, released, failed, assistantPurged });
}
