import "server-only";
/**
 * Forneria — le suivi de l'assistant par l'admin plateforme : ce que les
 * pizzaiolos demandent, ce qu'ils valident ou annulent, ce que ça coûte, et
 * les réponses notées 👎. C'est la boucle d'apprentissage du produit : une
 * question qui revient dit qu'un écran n'est pas clair.
 *
 * Lu par le service role, derrière le garde admin de la page.
 */
import { createServiceClient } from "@/lib/supabase/service";
import { monthStart } from "./quota";
import { toCard } from "./store";
import type { AssistantCard, AssistantPhoto, DisplayBlock } from "./types";

const DAY = 86_400_000;

export type AdminConversation = {
  id: string;
  pizzeriaName: string;
  lastAt: string;
  turns: number;
  firstMessage: string;
  costEur: number;
  cardsDone: number;
  cardsCancelled: number;
  cardsFailed: number;
  negative: number;
};

export type AdminPizzeriaSpend = { pizzeriaId: string; name: string; turns: number; costEur: number; negative: number };

export type AssistantOverview = {
  month: { costEur: number; turns: number; cardsDone: number; negative: number };
  byPizzeria: AdminPizzeriaSpend[];
  conversations: AdminConversation[];
};

type TurnLite = {
  id: string;
  conversation_id: string;
  pizzeria_id: string;
  cost_eur: number | null;
  feedback: number | null;
  created_at: string;
  user_text: string;
  pizzeria: { name: string } | null;
};

/** Les trente derniers jours, et la dépense du mois en cours. */
export async function assistantOverview(now = new Date()): Promise<AssistantOverview> {
  const svc = createServiceClient();
  const since = new Date(now.getTime() - 30 * DAY).toISOString();
  const [{ data: turnRows }, { data: actionRows }] = await Promise.all([
    svc
      .from("assistant_turn")
      .select("id, conversation_id, pizzeria_id, cost_eur, feedback, created_at, user_text, pizzeria(name)")
      .gte("created_at", since)
      .order("created_at", { ascending: false })
      .limit(2000),
    svc.from("assistant_action").select("conversation_id, status, created_at").gte("created_at", since).limit(4000),
  ]);
  const turns = (turnRows ?? []) as unknown as TurnLite[];
  const actions = actionRows ?? [];
  const monthFrom = monthStart(now).getTime();

  const month = { costEur: 0, turns: 0, cardsDone: 0, negative: 0 };
  const byPizzeria = new Map<string, AdminPizzeriaSpend>();
  const conversations = new Map<string, AdminConversation>();
  for (const t of turns) {
    const cost = Number(t.cost_eur ?? 0);
    const inMonth = new Date(t.created_at).getTime() >= monthFrom;
    if (inMonth) {
      month.costEur += cost;
      month.turns += 1;
      if (t.feedback === -1) month.negative += 1;
      const p = byPizzeria.get(t.pizzeria_id) ?? { pizzeriaId: t.pizzeria_id, name: t.pizzeria?.name ?? "?", turns: 0, costEur: 0, negative: 0 };
      p.turns += 1;
      p.costEur += cost;
      if (t.feedback === -1) p.negative += 1;
      byPizzeria.set(t.pizzeria_id, p);
    }
    // Tours rangés du plus récent au plus ancien : le dernier vu est le premier message.
    const c = conversations.get(t.conversation_id) ?? {
      id: t.conversation_id,
      pizzeriaName: t.pizzeria?.name ?? "?",
      lastAt: t.created_at,
      turns: 0,
      firstMessage: "",
      costEur: 0,
      cardsDone: 0,
      cardsCancelled: 0,
      cardsFailed: 0,
      negative: 0,
    };
    c.turns += 1;
    c.costEur += cost;
    c.firstMessage = t.user_text;
    if (t.feedback === -1) c.negative += 1;
    conversations.set(t.conversation_id, c);
  }
  for (const a of actions) {
    const c = conversations.get(a.conversation_id);
    if (a.status === "done" && new Date(a.created_at).getTime() >= monthFrom) month.cardsDone += 1;
    if (!c) continue;
    if (a.status === "done") c.cardsDone += 1;
    else if (a.status === "cancelled") c.cardsCancelled += 1;
    else if (a.status === "failed") c.cardsFailed += 1;
  }
  return {
    month,
    byPizzeria: [...byPizzeria.values()].sort((a, b) => b.costEur - a.costEur),
    conversations: [...conversations.values()].slice(0, 100),
  };
}

export type AdminTranscript = {
  pizzeriaName: string;
  createdAt: string;
  turns: { id: string; userText: string; photos: AssistantPhoto[]; display: DisplayBlock[]; costEur: number | null; feedback: number | null; status: string; error: string | null; createdAt: string }[];
  cards: Record<string, AssistantCard>;
};

export async function assistantTranscript(conversationId: string): Promise<AdminTranscript | null> {
  const svc = createServiceClient();
  const { data: conv } = await svc.from("assistant_conversation").select("id, created_at, pizzeria(name)").eq("id", conversationId).maybeSingle();
  if (!conv) return null;
  const [{ data: turns }, { data: actions }] = await Promise.all([
    svc.from("assistant_turn").select("id, user_text, photos, display, cost_eur, feedback, status, error, created_at").eq("conversation_id", conversationId).order("seq", { ascending: true }),
    svc.from("assistant_action").select("*").eq("conversation_id", conversationId),
  ]);
  return {
    pizzeriaName: (conv.pizzeria as unknown as { name: string } | null)?.name ?? "?",
    createdAt: conv.created_at,
    turns: (turns ?? []).map((t) => ({
      id: t.id,
      userText: t.user_text,
      photos: (t.photos ?? []) as unknown as AssistantPhoto[],
      display: (t.display ?? []) as unknown as DisplayBlock[],
      costEur: t.cost_eur == null ? null : Number(t.cost_eur),
      feedback: t.feedback,
      status: t.status,
      error: t.error,
      createdAt: t.created_at,
    })),
    cards: Object.fromEntries((actions ?? []).map((a) => [a.id, toCard(a)])),
  };
}
