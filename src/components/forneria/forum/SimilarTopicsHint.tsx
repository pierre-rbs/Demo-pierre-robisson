"use client";
/**
 * Forneria — l'anti-doublon : pendant que le membre tape son titre, les
 * sujets qui en parlent déjà. Il trouve sa réponse, ou il complète un fil
 * vivant au lieu d'en ouvrir un vide. Les liens s'ouvrent dans un nouvel
 * onglet : le brouillon en cours ne se perd pas.
 */
import * as React from "react";
import { CheckCircle2, MessagesSquare } from "lucide-react";
import { suggestSimilarTopics } from "@/lib/forneria/actions/forum";
import type { TopicLink } from "@/lib/forneria/forum-ai";

const DEBOUNCE_MS = 700;
const MIN_CHARS = 15;

export function SimilarTopicsHint({ text }: { text: string }) {
  const [items, setItems] = React.useState<TopicLink[]>([]);
  const [asked, setAsked] = React.useState("");
  const query = text.trim();

  React.useEffect(() => {
    if (query.length < MIN_CHARS || query === asked) return;
    const timer = window.setTimeout(() => {
      setAsked(query);
      suggestSimilarTopics(query)
        .then(setItems)
        .catch(() => setItems([]));
    }, DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [query, asked]);

  if (query.length < MIN_CHARS || items.length === 0) return null;
  return (
    <div className="forum-card" style={{ padding: "14px 16px", background: "var(--cream-50)" }} aria-live="polite">
      <p style={{ margin: "0 0 8px", fontFamily: "var(--font-display)", fontWeight: 500, fontSize: 13, textTransform: "uppercase", letterSpacing: "0.12em", color: "var(--stone-600)" }}>
        Ces sujets en parlent déjà
      </p>
      <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 6 }}>
        {items.map((t) => (
          <li key={t.id} style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <a href={t.path} target="_blank" rel="noopener" className="forum-link" style={{ fontWeight: 600 }}>
              {t.title}
            </a>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 13, color: "var(--stone-500)" }}>
              <MessagesSquare size={13} aria-hidden /> {t.replies}
            </span>
            {t.solved && (
              <span className="forum-flag forum-flag--ok" style={{ fontSize: 12.5 }}>
                <CheckCircle2 size={13} aria-hidden /> Résolu
              </span>
            )}
          </li>
        ))}
      </ul>
      <p style={{ margin: "10px 0 0", fontSize: 13, color: "var(--stone-500)" }}>
        Ta question est différente ? Continue : un sujet précis trouve toujours ses réponses.
      </p>
    </div>
  );
}
