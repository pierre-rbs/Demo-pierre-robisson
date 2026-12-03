"use server";
/**
 * Forneria — les gestes du panneau de l'assistant : valider ou annuler une
 * carte, recharger la conversation, noter une réponse.
 *
 * Le chat lui-même passe par une route qui streame (api/dashboard/assistant) :
 * Next exécute les server actions à la queue, une action qui streamerait
 * bloquerait l'autosave et les boutons pendant toute la réponse.
 */
import { getSessionUser } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { getPostHogClient } from "@/lib/posthog-server";
import { getActivePizzeriaRow } from "../active-pizzeria";
import { mapPizzeria } from "../mappers";
import { getSubscriptionAccessFor } from "../subscription-store";
import { executeAction } from "../assistant/execute";
import { assistantModel } from "../assistant/model";
import { shouldRotate } from "../assistant/replay";
import { cancelAction, claimAction, conversationActions, conversationTurns, expireStale, getAction, latestConversation, rateTurn, settleAction, toCard } from "../assistant/store";
import type { AssistantCard, AssistantConversationView, AssistantPhoto, DisplayBlock } from "../assistant/types";

async function track(distinctId: string, event: string, properties: Record<string, unknown>) {
  try {
    const posthog = getPostHogClient();
    posthog.capture({ distinctId, event, properties });
    await posthog.flush();
  } catch (e) {
    console.error(`[assistant] PostHog ${event}`, e);
  }
}

const EMPTY: AssistantConversationView = { conversationId: null, turns: [], cards: [] };

/** La conversation en cours de ce compte sur la pizzeria active (vide si elle a expiré). */
export async function loadAssistantConversation(): Promise<AssistantConversationView> {
  const active = await getActivePizzeriaRow();
  if (!active) return EMPTY;
  const svc = createServiceClient();
  const conv = await latestConversation(svc, active.userId, active.row.id);
  if (!conv) return EMPTY;
  const turns = await conversationTurns(svc, conv.id);
  const rotate = shouldRotate({
    now: new Date(),
    lastTurnAt: conv.last_turn_at,
    turnCount: turns.length,
    conversationPizzeriaId: conv.pizzeria_id,
    activePizzeriaId: active.row.id,
    conversationModel: conv.model,
    model: assistantModel(),
  });
  if (rotate) return EMPTY;
  await expireStale(svc, conv.id);
  const actions = await conversationActions(svc, conv.id);
  return {
    conversationId: conv.id,
    turns: turns.map((t) => ({
      id: t.id,
      seq: t.seq,
      userText: t.user_text,
      photos: (t.photos ?? []) as unknown as AssistantPhoto[],
      display: (t.display ?? []) as unknown as DisplayBlock[],
      status: t.status as AssistantConversationView["turns"][number]["status"],
      feedback: (t.feedback ?? null) as -1 | 1 | null,
    })),
    cards: actions.map(toCard),
  };
}

type Outcome = { ok: boolean; message: string; card: AssistantCard | null };

/** « Valider » : la carte s'applique par les actions existantes, une seule fois. */
export async function confirmAssistantAction(actionId: string): Promise<Outcome> {
  const active = await getActivePizzeriaRow();
  if (!active) return { ok: false, message: "Non autorisé.", card: null };
  const svc = createServiceClient();
  const row = await claimAction(svc, actionId, active.userId);
  if (!row) {
    const existing = await getAction(svc, actionId);
    if (!existing || existing.user_id !== active.userId) return { ok: false, message: "Cette carte est introuvable.", card: null };
    if (existing.status === "pending") {
      const expired = await settleAction(svc, existing.id, "expired", { message: "Cette carte a expiré." });
      return { ok: false, message: "Cette carte a expiré : redemande-moi, je la refais.", card: expired ? toCard(expired) : null };
    }
    const message =
      existing.status === "done" ? "C'est déjà fait." : existing.status === "executing" ? "C'est en cours." : "Cette carte n'est plus valable : redemande-moi si besoin.";
    return { ok: existing.status === "done", message, card: toCard(existing) };
  }

  const fail = async (message: string): Promise<Outcome> => {
    const settled = await settleAction(svc, row.id, "failed", { message });
    return { ok: false, message, card: settled ? toCard(settled) : null };
  };
  if (row.pizzeria_id !== active.row.id) return fail("Tu as changé d'établissement depuis cette proposition : reviens dessus pour la valider.");
  const { access } = await getSubscriptionAccessFor(active.row.id, !!active.row.is_demo);
  if (access.locked) return fail("Ton accès est en pause : règle ton abonnement pour continuer.");

  const user = await getSessionUser();
  let result: { ok: boolean; message: string };
  try {
    result = await executeAction(row, {
      pizzeriaId: active.row.id,
      pizzeriaName: active.row.name,
      config: mapPizzeria(active.row),
      userName: active.membership.displayName,
      userEmail: user?.email ?? null,
      conversationId: row.conversation_id,
    });
  } catch (e) {
    console.error("[assistant] validation en échec", e);
    result = { ok: false, message: "Ça n'a pas marché, pour une raison technique. Réessaie, ou fais-le depuis la page." };
  }
  const settled = await settleAction(svc, row.id, result.ok ? "done" : "failed", { message: result.message });
  await track(active.userId, "assistant_action_confirmed", { kind: row.kind, ok: result.ok, pizzeria_id: active.row.id });
  return { ok: result.ok, message: result.message, card: settled ? toCard(settled) : null };
}

/** « Annuler » : la carte ne s'appliquera pas. */
export async function cancelAssistantAction(actionId: string): Promise<{ ok: boolean; card: AssistantCard | null }> {
  const active = await getActivePizzeriaRow();
  if (!active) return { ok: false, card: null };
  const svc = createServiceClient();
  const row = await cancelAction(svc, actionId, active.userId);
  if (!row) {
    const existing = await getAction(svc, actionId);
    return { ok: false, card: existing && existing.user_id === active.userId ? toCard(existing) : null };
  }
  await track(active.userId, "assistant_action_cancelled", { kind: row.kind, pizzeria_id: active.row.id });
  return { ok: true, card: toCard(row) };
}

/** 👍 / 👎 sur une réponse (null pour retirer son avis). */
export async function rateAssistantTurn(turnId: string, value: 1 | -1 | null): Promise<{ ok: boolean }> {
  const active = await getActivePizzeriaRow();
  if (!active) return { ok: false };
  const ok = await rateTurn(createServiceClient(), turnId, active.userId, value);
  if (ok && value !== null) await track(active.userId, "assistant_feedback_given", { value, pizzeria_id: active.row.id });
  return { ok };
}
