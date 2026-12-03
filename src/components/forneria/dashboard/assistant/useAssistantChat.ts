"use client";
/**
 * Forneria — l'état du panneau de l'assistant, tenu par DashShell (donc vivant
 * d'une page à l'autre) : la conversation, les cartes, l'envoi en streaming.
 *
 * La conversation se recharge à l'ouverture du panneau, pas à chaque rendu du
 * layout. Un « oui » tapé quand une seule carte attend vaut « Valider » :
 * c'est le geste naturel, et il ne coûte aucun appel au modèle.
 */
import * as React from "react";
import { cancelAssistantAction, confirmAssistantAction, loadAssistantConversation, rateAssistantTurn } from "@/lib/forneria/actions/assistant";
import { createNdjsonDecoder } from "@/lib/forneria/assistant/ndjson";
import type { AssistantCard, AssistantEvent, DisplayBlock } from "@/lib/forneria/assistant/types";

export type ChatTurn = {
  key: string;
  id: string | null;
  userText: string;
  /** Photos jointes (URL publiques). */
  photos: string[];
  display: DisplayBlock[];
  status: "streaming" | "done" | "error";
  notice: { kind: "budget" | "busy" | "disabled" | "limit"; message: string } | null;
  error: string | null;
  feedback: -1 | 1 | null;
};

const OPEN_KEY = "forneria-assistant-open";
/** « oui », « ok », « vas-y »… seuls dans le message. */
const AFFIRMATIVE = /^(oui|ouais|ok|okay|d'accord|dac|vas[- ]?y|valide|go|c'est bon|parfait|yes|oui vas[- ]?y|oui c'est bon)[\s!.👍]*$/i;

let seq = 0;
const newKey = () => `t${Date.now().toString(36)}${(seq++).toString(36)}`;

function appendText(display: DisplayBlock[], delta: string): DisplayBlock[] {
  const last = display.at(-1);
  if (last?.type === "text") return [...display.slice(0, -1), { type: "text", text: last.text + delta }];
  return [...display, { type: "text", text: delta }];
}

export function useAssistantChat({ enabled }: { enabled: boolean }) {
  const [open, setOpenState] = React.useState(false);
  const [loaded, setLoaded] = React.useState(false);
  const [conversationId, setConversationId] = React.useState<string | null>(null);
  const [turns, setTurns] = React.useState<ChatTurn[]>([]);
  const [cards, setCards] = React.useState<Record<string, AssistantCard>>({});
  const [sending, setSending] = React.useState(false);
  const [statusLabel, setStatusLabel] = React.useState<string | null>(null);
  const newConversation = React.useRef(false);
  const cardsRef = React.useRef(cards);
  cardsRef.current = cards;

  // Le panneau rouvert d'une page à l'autre, et après un rechargement.
  React.useEffect(() => {
    try {
      if (sessionStorage.getItem(OPEN_KEY) === "1") setOpenState(true);
    } catch {
      /* stockage indisponible : panneau fermé */
    }
  }, []);
  const setOpen = React.useCallback((v: boolean) => {
    setOpenState(v);
    try {
      sessionStorage.setItem(OPEN_KEY, v ? "1" : "0");
    } catch {
      /* rien à retenir */
    }
  }, []);

  React.useEffect(() => {
    if (!open || loaded || !enabled) return;
    let cancelled = false;
    loadAssistantConversation()
      .then((view) => {
        if (cancelled) return;
        setConversationId(view.conversationId);
        setTurns(
          view.turns.map((t) => ({
            key: t.id,
            id: t.id,
            userText: t.userText,
            photos: t.photos.map((ph) => ph.url),
            display: t.display,
            status: t.status === "error" ? "error" : "done",
            notice: null,
            error: t.status === "error" ? "Je n'avais pas pu répondre à ce message." : null,
            feedback: t.feedback,
          })),
        );
        setCards(Object.fromEntries(view.cards.map((c) => [c.id, c])));
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, [open, loaded, enabled]);

  const updateTurn = (key: string, fn: (t: ChatTurn) => ChatTurn) => setTurns((ts) => ts.map((t) => (t.key === key ? fn(t) : t)));

  const handle = (key: string, ev: AssistantEvent) => {
    switch (ev.type) {
      case "turn":
        setConversationId(ev.conversationId);
        updateTurn(key, (t) => ({ ...t, id: ev.turnId }));
        break;
      case "text":
        setStatusLabel(null);
        updateTurn(key, (t) => ({ ...t, display: appendText(t.display, ev.delta) }));
        break;
      case "status":
        setStatusLabel(ev.label);
        break;
      case "card":
        setStatusLabel(null);
        setCards((c) => ({ ...c, [ev.card.id]: ev.card }));
        updateTurn(key, (t) => ({ ...t, display: [...t.display, { type: "card", actionId: ev.card.id }] }));
        break;
      case "card_status":
        setCards((c) => (c[ev.id] ? { ...c, [ev.id]: { ...c[ev.id], status: ev.status } } : c));
        break;
      case "nav":
        updateTurn(key, (t) => ({ ...t, display: [...t.display, { type: "nav", href: ev.href, label: ev.label, external: ev.external }] }));
        break;
      case "notice":
        updateTurn(key, (t) => ({ ...t, status: "done", notice: { kind: ev.kind, message: ev.message } }));
        break;
      case "error":
        updateTurn(key, (t) => ({ ...t, status: "error", error: ev.message }));
        break;
      case "done":
        updateTurn(key, (t) => (t.status === "streaming" ? { ...t, status: "done" } : t));
        break;
    }
  };

  const confirm = React.useCallback(async (id: string) => {
    setCards((c) => (c[id] ? { ...c, [id]: { ...c[id], status: "executing" } } : c));
    try {
      const res = await confirmAssistantAction(id);
      setCards((c) => ({ ...c, [id]: res.card ?? { ...c[id], status: res.ok ? "done" : "failed", resultMessage: res.message } }));
      return res;
    } catch {
      const message = "Ça n'a pas marché. Réessaie, ou fais-le depuis la page.";
      setCards((c) => ({ ...c, [id]: { ...c[id], status: "failed", resultMessage: message } }));
      return { ok: false, message, card: null };
    }
  }, []);

  const cancel = React.useCallback(async (id: string) => {
    setCards((c) => (c[id] ? { ...c, [id]: { ...c[id], status: "cancelled" } } : c));
    try {
      const res = await cancelAssistantAction(id);
      if (res.card) setCards((c) => ({ ...c, [id]: res.card! }));
    } catch {
      /* l'annulation locale suffit : la carte expirera d'elle-même */
    }
  }, []);

  const send = React.useCallback(
    async (raw: string, photos: string[] = []) => {
      const text = raw.trim();
      if ((!text && !photos.length) || sending) return;
      const key = newKey();

      // « oui » avec une seule carte en attente : c'est « Valider ».
      const pending = Object.values(cardsRef.current).filter((c) => c.status === "pending");
      if (!photos.length && pending.length === 1 && AFFIRMATIVE.test(text)) {
        setTurns((ts) => [...ts, { key, id: null, userText: text, photos: [], display: [], status: "streaming", notice: null, error: null, feedback: null }]);
        const res = await confirm(pending[0].id);
        updateTurn(key, (t) => ({ ...t, status: "done", display: [{ type: "text", text: res.ok ? res.message : `Ça n'a pas marché : ${res.message}` }] }));
        return;
      }

      setTurns((ts) => [...ts, { key, id: null, userText: text, photos, display: [], status: "streaming", notice: null, error: null, feedback: null }]);
      setSending(true);
      setStatusLabel(null);
      try {
        const res = await fetch("/api/dashboard/assistant", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ message: text, photos, pathname: window.location.pathname, search: window.location.search, conversationId, newConversation: newConversation.current }),
        });
        newConversation.current = false;
        if (!res.ok || !res.body) {
          const error = res.status === 401 ? "Ta session a expiré : recharge la page." : "Je n'ai pas pu répondre, réessaie dans un instant.";
          updateTurn(key, (t) => ({ ...t, status: "error", error }));
          return;
        }
        const reader = res.body.getReader();
        const bytes = new TextDecoder();
        const decoder = createNdjsonDecoder();
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          for (const ev of decoder.push(bytes.decode(value, { stream: true }))) handle(key, ev);
        }
        for (const ev of decoder.flush()) handle(key, ev);
      } catch {
        updateTurn(key, (t) =>
          t.status === "streaming" ? { ...t, status: "error", error: "La connexion a coupé. Ma réponse t'attend peut-être : ferme et rouvre l'assistant dans un instant." } : t,
        );
      } finally {
        setSending(false);
        setStatusLabel(null);
        updateTurn(key, (t) => (t.status === "streaming" ? { ...t, status: "done" } : t));
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- handle/updateTurn ne lisent que des setters stables
    [sending, conversationId, confirm],
  );

  const rate = React.useCallback(async (turn: ChatTurn, value: -1 | 1) => {
    if (!turn.id) return;
    const next = turn.feedback === value ? null : value;
    setTurns((ts) => ts.map((t) => (t.key === turn.key ? { ...t, feedback: next } : t)));
    try {
      await rateAssistantTurn(turn.id, next);
    } catch {
      /* l'avis n'est qu'un signal */
    }
  }, []);

  /** Repartir d'une page blanche : la prochaine question ouvre une nouvelle conversation. */
  const reset = React.useCallback(() => {
    setTurns([]);
    setCards({});
    setConversationId(null);
    newConversation.current = true;
  }, []);

  return { open, setOpen, loaded, turns, cards, sending, statusLabel, send, confirm, cancel, rate, reset };
}

export type AssistantChat = ReturnType<typeof useAssistantChat>;
