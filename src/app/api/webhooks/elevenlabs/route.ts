/**
 * Forneria — webhook post-appel ElevenLabs (compte rendu de conversation).
 *
 * POST signé HMAC (ELEVENLABS_WEBHOOK_SECRET, header `elevenlabs-signature`,
 * corps brut avant tout parse). Il ferme l'appel dans phone_call :
 * transcription, résumé, durée, coût (crédits ElevenLabs + minutes Twilio),
 * issue déduite de ce que l'appel a produit. Idempotent : un compte rendu
 * rejoué sur un appel déjà terminé rend 200 { duplicate } sans rien
 * réécrire ; une erreur d'écriture rend 500 et le fournisseur rejoue.
 *
 * Après la persistance, tout est best-effort en 200 : journal des coûts,
 * email au pizzaiolo si un message ou un rappel a été laissé, PostHog,
 * revalidation de la page du standard.
 */
import { revalidatePath } from "next/cache";
import { createServiceClient } from "@/lib/supabase/service";
import { getPostHogClient } from "@/lib/posthog-server";
import { elevenLabsCreditsCostEur, twilioInboundCostEur } from "@/lib/forneria/api-pricing";
import { recordPlatformCost } from "@/lib/forneria/platform-cost";
import { closeCallFromReport } from "@/lib/forneria/standard/calls";
import { parsePostCallEvent, verifyElevenLabsSignature } from "@/lib/forneria/standard/elevenlabs";
import { notifyOwnerOfMessage } from "@/lib/forneria/standard/notify";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(request: Request) {
  const secret = process.env.ELEVENLABS_WEBHOOK_SECRET;
  if (!secret) return new Response("Webhook non configuré", { status: 503 });

  // Corps BRUT avant tout parse : la signature porte sur les octets exacts.
  const payload = await request.text();
  if (!verifyElevenLabsSignature({ secret, header: request.headers.get("elevenlabs-signature"), payload })) {
    return new Response("Signature invalide", { status: 401 });
  }
  let json: unknown;
  try {
    json = JSON.parse(payload);
  } catch {
    return new Response("JSON invalide", { status: 400 });
  }

  const event = parsePostCallEvent(json);
  if (event.kind === "ignored") return Response.json({ ignored: true, type: event.type });
  const svc = createServiceClient();

  if (event.kind === "initiation_failure") {
    if (event.conversationId) {
      await svc
        .from("phone_call")
        .update({ status: "echec", outcome: "echec", ended_at: new Date().toISOString(), ended_reason: event.reason })
        .eq("provider", "elevenlabs")
        .eq("provider_call_id", event.conversationId)
        .eq("status", "en_cours");
    }
    return Response.json({ received: true });
  }

  const { report } = event;
  if (!report.conversationId) return Response.json({ ignored: true, reason: "conversation_id absent" });
  const providerCost = elevenLabsCreditsCostEur(report.costCredits);
  const telephonyCost = twilioInboundCostEur(report.durationS);
  const costEur = providerCost != null || telephonyCost != null ? Math.round(((providerCost ?? 0) + (telephonyCost ?? 0)) * 10000) / 10000 : null;

  let closed: Awaited<ReturnType<typeof closeCallFromReport>>;
  try {
    closed = await closeCallFromReport(svc, report, costEur);
  } catch (e) {
    console.error("[standard] fermeture d'appel en échec", e);
    return new Response("Écriture impossible", { status: 500 });
  }
  if (closed.result === "duplicate") return Response.json({ duplicate: true });
  if (closed.result === "ignored" || !closed.row) return Response.json({ ignored: true });
  const row = closed.row;

  try {
    await recordPlatformCost(svc, {
      provider: "elevenlabs",
      kind: "phone-call",
      amountEur: providerCost,
      pizzeriaId: row.pizzeria_id,
      detail: { conversation_id: report.conversationId, credits: report.costCredits, duration_s: report.durationS },
    });
    await recordPlatformCost(svc, {
      provider: "twilio",
      kind: "phone-call",
      amountEur: telephonyCost,
      pizzeriaId: row.pizzeria_id,
      detail: { conversation_id: report.conversationId, duration_s: report.durationS },
    });
    if (row.callback_requested || row.outcome === "message") await notifyOwnerOfMessage(svc, row);
    const posthog = getPostHogClient();
    posthog.capture({
      distinctId: `pizzeria:${row.pizzeria_id}`,
      event: "standard_call_ended",
      properties: { outcome: row.outcome, direction: row.direction, duration_s: row.duration_s, cost_eur: row.cost_eur, ended_reason: row.ended_reason, has_order: !!row.order_id, has_reservation: !!row.reservation_id },
    });
    await posthog.flush();
    revalidatePath("/dashboard/standard");
    revalidatePath("/dashboard", "layout");
  } catch (e) {
    console.error("[standard] effets post-appel en échec", e);
  }
  return Response.json({ received: true, result: closed.result, outcome: row.outcome });
}
