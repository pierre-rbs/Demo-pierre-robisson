/**
 * Forneria — les outils du standard téléphonique, appelés par l'agent vocal
 * pendant la conversation (ElevenLabs « webhook tools »).
 *
 * Le corps mêle deux paramètres de contexte que NOUS avons posés à
 * l'initiation (conversation_id, pizzeria_id — le modèle ne les invente pas)
 * et les arguments remplis par le modèle. Garde : l'appel doit exister, être
 * en cours et appartenir à cette pizzeria, sinon 403.
 *
 * Toujours 200 avec un ToolResult dès que la requête est authentifiée : un
 * refus métier est une phrase que l'agent relaie ; un 5xx exposerait une
 * erreur brute au modèle, qui la lirait au client.
 */
import { createServiceClient } from "@/lib/supabase/service";
import { findOpenCall, openCall } from "@/lib/forneria/standard/calls";
import { loadStandardContext } from "@/lib/forneria/standard/context";
import { verifyBearer } from "@/lib/forneria/standard/elevenlabs";
import { runStandardTool } from "@/lib/forneria/standard/handlers";
import { isStandardToolName, parseToolArgs } from "@/lib/forneria/standard/tools";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const UNAVAILABLE = { ok: false, code: "forbidden", message: "Le service de commande est momentanément indisponible. Proposez de prendre un message." };

export async function POST(request: Request, { params }: { params: Promise<{ tool: string }> }) {
  const { tool } = await params;
  const secret = process.env.STANDARD_WEBHOOK_SECRET;
  if (!secret) return new Response("Standard non configuré", { status: 503 });
  if (!verifyBearer(request.headers.get("authorization"), secret)) return new Response("Non autorisé", { status: 401 });
  if (!isStandardToolName(tool)) return Response.json({ ok: false, code: "unknown_tool", message: "Outil inconnu." }, { status: 404 });

  let json: unknown;
  try {
    json = JSON.parse(await request.text());
  } catch {
    return Response.json({ ok: false, code: "bad_json", message: "Je n'ai pas compris la demande, pouvez-vous répéter ?" }, { status: 400 });
  }
  const body = (json && typeof json === "object" ? json : {}) as Record<string, unknown>;
  const conversationId = typeof body.conversation_id === "string" ? body.conversation_id : "";
  const pizzeriaId = typeof body.pizzeria_id === "string" ? body.pizzeria_id : "";

  const svc = createServiceClient();
  if (!conversationId || !pizzeriaId) return Response.json(UNAVAILABLE, { status: 403 });
  // L'appel et le contexte se lisent ensemble : l'appelant attend au bout du fil.
  const [found, ctx] = await Promise.all([findOpenCall(svc, conversationId), loadStandardContext(svc, pizzeriaId)]);
  let call = found;
  if (call && call.pizzeria_id !== pizzeriaId) return Response.json(UNAVAILABLE, { status: 403 });
  if (!ctx || !ctx.config.standardEnabled) return Response.json(UNAVAILABLE, { status: 403 });

  // Conversation inconnue mais pizzeria valide et standard actif : le webhook
  // d'initiation n'a pas joué (test au micro depuis le tableau de bord
  // ElevenLabs, ou raté) — on ouvre l'appel ici plutôt que de le refuser.
  if (!call) {
    call = await openCall(svc, { pizzeriaId, conversationId });
    if (!call) return Response.json(UNAVAILABLE, { status: 403 });
  }

  const parsed = parseToolArgs(tool, body);
  if (!parsed.ok) return Response.json({ ok: false, code: "missing_argument", message: parsed.message });

  const result = await runStandardTool(svc, call, ctx, tool, parsed.args, new Date());
  return Response.json(result);
}
