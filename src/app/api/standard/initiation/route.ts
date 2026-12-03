/**
 * Forneria — webhook d'initiation du standard téléphonique (ElevenLabs).
 *
 * À chaque appel entrant sur un numéro de pizzeria, ElevenLabs nous demande
 * la configuration de la conversation : on résout la pizzeria par le numéro
 * appelé, on ouvre l'appel dans phone_call, et on rend le prompt bâti sur la
 * config DU MOMENT (horaires, carte, ruptures, consignes), la première
 * phrase, la voix et les mots-clés de la carte.
 *
 * Sécurité : pas de HMAC sur ce webhook côté fournisseur — un jeton porteur
 * configuré dans ses headers (STANDARD_WEBHOOK_SECRET), comparé en temps
 * constant. Numéro inconnu, standard coupé ou plafond de minutes atteint :
 * on répond quand même 200 avec une phrase « pas en service » (l'appel
 * refusé est journalisé pour l'admin) — un 5xx laisserait le fournisseur
 * sur son prompt de repli, moins clair pour le client.
 *
 * Budget : une requête (pizzeria + carte) et un insert. L'appelant attend.
 */
import { createServiceClient } from "@/lib/supabase/service";
import { openCall } from "@/lib/forneria/standard/calls";
import { loadStandardContextByNumber } from "@/lib/forneria/standard/context";
import { buildInitiationData, parseInitiationRequest, unavailableInitiationData, verifyBearer, type UnavailableReason } from "@/lib/forneria/standard/elevenlabs";
import { isOverCap } from "@/lib/forneria/standard/usage";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

export async function POST(request: Request) {
  const secret = process.env.STANDARD_WEBHOOK_SECRET;
  if (!secret) return new Response("Standard non configuré", { status: 503 });
  if (!verifyBearer(request.headers.get("authorization"), secret)) return new Response("Non autorisé", { status: 401 });

  let json: unknown;
  try {
    json = JSON.parse(await request.text());
  } catch {
    return new Response("JSON invalide", { status: 400 });
  }
  const req = parseInitiationRequest(json);
  const now = new Date();
  const svc = createServiceClient();

  if (!req.calledNumber) return Response.json(unavailableInitiationData("unknown"));
  const ctx = await loadStandardContextByNumber(svc, req.calledNumber);
  if (!ctx) {
    console.warn(`[standard] appel sur un numéro inconnu : ${req.calledNumber}`);
    return Response.json(unavailableInitiationData("unknown"));
  }

  const refuse = async (reason: UnavailableReason) => {
    console.warn(`[standard] appel refusé (${reason}) pour ${ctx.config.slug}`);
    if (req.conversationId) {
      await openCall(svc, { pizzeriaId: ctx.config.id, conversationId: req.conversationId, callSid: req.callSid, callerNumber: req.callerId, calledNumber: req.calledNumber, refused: true });
    }
    return Response.json(unavailableInitiationData(reason, ctx.config.name));
  };
  if (!ctx.config.standardEnabled || ctx.config.published === false) return refuse("disabled");
  if (await isOverCap(svc, ctx.config.id, now, ctx.config.timezone)) return refuse("cap");

  if (req.conversationId) {
    const row = await openCall(svc, { pizzeriaId: ctx.config.id, conversationId: req.conversationId, callSid: req.callSid, callerNumber: req.callerId, calledNumber: req.calledNumber });
    if (!row) return new Response("Ouverture d'appel impossible", { status: 500 });
  }
  return Response.json(buildInitiationData(ctx, now, { callerId: req.callerId }));
}
