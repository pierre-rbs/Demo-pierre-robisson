import "server-only";
/**
 * Forneria — la mémoire de l'assistant : conversations, tours et cartes
 * (tables assistant_*, migration 20260924120000). Toutes les écritures passent
 * par le service role, APRÈS les contrôles de la route ou de la server action :
 * le pizzaiolo ne fait que lire ses propres lignes (RLS).
 */
import type { createServiceClient } from "@/lib/supabase/service";
import type { Database, Json } from "@/types/supabase";
import type { ActionStatus, AssistantCard, CardPreview } from "./types";

type Svc = ReturnType<typeof createServiceClient>;
type Tables = Database["public"]["Tables"];
export type ConversationRow = Tables["assistant_conversation"]["Row"];
export type TurnRow = Tables["assistant_turn"]["Row"];
export type ActionRow = Tables["assistant_action"]["Row"];

/** Un tour « streaming » plus vieux que ça a été coupé (onglet fermé, fonction tuée). */
const STALE_TURN_MS = 3 * 60 * 1000;

/* ------------------------------------------------------------ conversations */

export async function latestConversation(svc: Svc, userId: string, pizzeriaId: string): Promise<ConversationRow | null> {
  const { data } = await svc
    .from("assistant_conversation")
    .select("*")
    .eq("user_id", userId)
    .eq("pizzeria_id", pizzeriaId)
    .order("last_turn_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return data ?? null;
}

export async function getConversation(svc: Svc, id: string): Promise<ConversationRow | null> {
  const { data } = await svc.from("assistant_conversation").select("*").eq("id", id).maybeSingle();
  return data ?? null;
}

export async function createConversation(svc: Svc, input: { pizzeriaId: string; userId: string; model: string; tenantBlock: string }): Promise<ConversationRow> {
  const { data, error } = await svc
    .from("assistant_conversation")
    .insert({ pizzeria_id: input.pizzeriaId, user_id: input.userId, model: input.model, tenant_block: input.tenantBlock })
    .select("*")
    .single();
  if (error || !data) throw new Error(`assistant_conversation : ${error?.message ?? "insertion impossible"}`);
  return data;
}

export async function conversationTurns(svc: Svc, conversationId: string): Promise<TurnRow[]> {
  const { data } = await svc.from("assistant_turn").select("*").eq("conversation_id", conversationId).order("seq", { ascending: true });
  return data ?? [];
}

/* -------------------------------------------------------------------- tours */

/**
 * Ouvre un tour. Le numéro unique par conversation est le verrou : un seul tour
 * à la fois, même depuis deux onglets. Un tour resté « streaming » trop
 * longtemps est tenu pour interrompu et ne bloque plus.
 */
export async function startTurn(
  svc: Svc,
  input: { conversationId: string; pizzeriaId: string; userId: string; userText: string; page: string; photos: Json; byAdmin: boolean },
): Promise<{ ok: true; turn: TurnRow } | { ok: false; busy: true }> {
  const turns = await conversationTurns(svc, input.conversationId);
  const now = Date.now();
  for (const t of turns) {
    if (t.status !== "streaming") continue;
    if (now - new Date(t.created_at).getTime() < STALE_TURN_MS) return { ok: false, busy: true };
    await svc.from("assistant_turn").update({ status: "interrupted", finished_at: new Date().toISOString() }).eq("id", t.id).eq("status", "streaming");
  }
  const seq = (turns.at(-1)?.seq ?? 0) + 1;
  const { data, error } = await svc
    .from("assistant_turn")
    .insert({
      conversation_id: input.conversationId,
      pizzeria_id: input.pizzeriaId,
      user_id: input.userId,
      seq,
      user_text: input.userText,
      page: input.page,
      photos: input.photos,
      by_admin: input.byAdmin,
    })
    .select("*")
    .single();
  if (error?.code === "23505") return { ok: false, busy: true };
  if (error || !data) throw new Error(`assistant_turn : ${error?.message ?? "insertion impossible"}`);
  await svc.from("assistant_conversation").update({ last_turn_at: data.created_at }).eq("id", input.conversationId);
  return { ok: true, turn: data };
}

export async function finishTurn(
  svc: Svc,
  turnId: string,
  fields: { status: TurnRow["status"]; messages: Json; display: Json; usage: Json | null; costEur: number | null; error?: string | null },
): Promise<void> {
  const { error } = await svc
    .from("assistant_turn")
    .update({
      status: fields.status,
      messages: fields.messages,
      display: fields.display,
      usage: fields.usage,
      cost_eur: fields.costEur,
      error: fields.error ?? null,
      finished_at: new Date().toISOString(),
    })
    .eq("id", turnId);
  if (error) console.error("[assistant] enregistrement du tour échoué", error);
}

export async function rateTurn(svc: Svc, turnId: string, userId: string, value: -1 | 1 | null): Promise<boolean> {
  const { data } = await svc.from("assistant_turn").update({ feedback: value }).eq("id", turnId).eq("user_id", userId).select("id");
  return !!data?.length;
}

/** Dépense du mois pour la pizzeria (tours d'admin exclus), en euros. */
export async function spendSince(svc: Svc, pizzeriaId: string, since: Date): Promise<number> {
  const { data } = await svc.from("assistant_turn").select("cost_eur").eq("pizzeria_id", pizzeriaId).eq("by_admin", false).gte("created_at", since.toISOString());
  return (data ?? []).reduce((t, r) => t + Number(r.cost_eur ?? 0), 0);
}

export async function turnsSince(svc: Svc, pizzeriaId: string, since: Date): Promise<number> {
  const { count } = await svc.from("assistant_turn").select("id", { count: "exact", head: true }).eq("pizzeria_id", pizzeriaId).gte("created_at", since.toISOString());
  return count ?? 0;
}

/* ------------------------------------------------------------------- cartes */

export async function insertAction(
  svc: Svc,
  input: {
    conversationId: string;
    turnId: string;
    pizzeriaId: string;
    userId: string;
    toolUseId: string;
    kind: string;
    targetKey: string;
    payload: Json;
    before: Json | null;
    preview: CardPreview & { href: string | null };
  },
): Promise<{ row: ActionRow; superseded: string[] }> {
  // Une carte encore en attente sur la même cible est remplacée par la nouvelle.
  const { data: old } = await svc
    .from("assistant_action")
    .update({ status: "superseded", decided_at: new Date().toISOString() })
    .eq("conversation_id", input.conversationId)
    .eq("target_key", input.targetKey)
    .eq("status", "pending")
    .select("id");
  const { data, error } = await svc
    .from("assistant_action")
    .insert({
      conversation_id: input.conversationId,
      turn_id: input.turnId,
      pizzeria_id: input.pizzeriaId,
      user_id: input.userId,
      tool_use_id: input.toolUseId,
      kind: input.kind,
      target_key: input.targetKey,
      payload: input.payload,
      before: input.before,
      preview: input.preview as unknown as Json,
    })
    .select("*")
    .single();
  if (error || !data) throw new Error(`assistant_action : ${error?.message ?? "insertion impossible"}`);
  return { row: data, superseded: (old ?? []).map((o) => o.id) };
}

/**
 * Prise atomique au clic : seule une carte encore en attente, pas expirée et
 * proposée à ce compte passe à « executing ». Un double clic ou un second
 * onglet trouvent la carte déjà prise et ne rejouent rien.
 */
export async function claimAction(svc: Svc, id: string, userId: string): Promise<ActionRow | null> {
  const { data } = await svc
    .from("assistant_action")
    .update({ status: "executing" })
    .eq("id", id)
    .eq("user_id", userId)
    .eq("status", "pending")
    .gt("expires_at", new Date().toISOString())
    .select("*")
    .maybeSingle();
  return data ?? null;
}

export async function getAction(svc: Svc, id: string): Promise<ActionRow | null> {
  const { data } = await svc.from("assistant_action").select("*").eq("id", id).maybeSingle();
  return data ?? null;
}

export async function settleAction(svc: Svc, id: string, status: ActionStatus, result: Json | null): Promise<ActionRow | null> {
  const { data } = await svc.from("assistant_action").update({ status, result, decided_at: new Date().toISOString() }).eq("id", id).select("*").maybeSingle();
  return data ?? null;
}

export async function cancelAction(svc: Svc, id: string, userId: string): Promise<ActionRow | null> {
  const { data } = await svc
    .from("assistant_action")
    .update({ status: "cancelled", decided_at: new Date().toISOString() })
    .eq("id", id)
    .eq("user_id", userId)
    .eq("status", "pending")
    .select("*")
    .maybeSingle();
  return data ?? null;
}

/** Cartes restées en attente au-delà de leur délai : expirées. */
export async function expireStale(svc: Svc, conversationId: string): Promise<void> {
  const now = new Date().toISOString();
  await svc.from("assistant_action").update({ status: "expired", decided_at: now }).eq("conversation_id", conversationId).eq("status", "pending").lt("expires_at", now);
}

export async function conversationActions(svc: Svc, conversationId: string): Promise<ActionRow[]> {
  const { data } = await svc.from("assistant_action").select("*").eq("conversation_id", conversationId).order("created_at", { ascending: true });
  return data ?? [];
}

/** Les cartes tranchées depuis `since` (pour le <contexte> du message suivant). */
export async function resolvedSince(svc: Svc, conversationId: string, since: string): Promise<ActionRow[]> {
  const { data } = await svc
    .from("assistant_action")
    .select("*")
    .eq("conversation_id", conversationId)
    .in("status", ["done", "failed", "cancelled", "expired"])
    .gt("decided_at", since)
    .order("decided_at", { ascending: true });
  return data ?? [];
}

export async function pierreMessages(svc: Svc, conversationId: string): Promise<number> {
  const { count } = await svc
    .from("assistant_action")
    .select("id", { count: "exact", head: true })
    .eq("conversation_id", conversationId)
    .eq("kind", "prevenir_pierre")
    .in("status", ["pending", "executing", "done"]);
  return count ?? 0;
}

/** La carte telle que le panneau l'affiche. */
export function toCard(row: ActionRow): AssistantCard {
  const preview = (row.preview ?? {}) as unknown as CardPreview & { href?: string | null };
  const result = (row.result ?? null) as { message?: string } | null;
  const expired = row.status === "pending" && new Date(row.expires_at).getTime() < Date.now();
  return {
    id: row.id,
    kind: row.kind,
    title: preview.title ?? "",
    lines: preview.lines ?? [],
    note: preview.note ?? null,
    danger: !!preview.danger,
    image: preview.image ?? null,
    confirmLabel: preview.confirmLabel ?? null,
    href: preview.href ?? null,
    status: expired ? "expired" : (row.status as ActionStatus),
    resultMessage: result?.message ?? null,
    expiresAt: row.expires_at,
  };
}
