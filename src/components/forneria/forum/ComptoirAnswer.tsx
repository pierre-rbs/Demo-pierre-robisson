"use client";
/**
 * Forneria — « Demande au comptoir » : en tête des résultats de recherche,
 * une réponse courte construite UNIQUEMENT à partir des fils et des articles,
 * chaque phrase renvoyant à sa source. Elle finit toujours par « pose la
 * question aux pizzaiolos » : le comptoir oriente, il ne remplace pas.
 *
 * Calculée à la demande (la page de recherche est dynamique et non indexée),
 * jamais rendue dans une page publique.
 */
import * as React from "react";
import Link from "next/link";
import { BookOpen, MessagesSquare, Sparkles } from "lucide-react";
import { askComptoirAction } from "@/lib/forneria/actions/forum";
import { looksLikeQuestion, splitCitations } from "@/lib/forneria/forum-ai-content";
import type { ComptoirResult } from "@/lib/forneria/forum-ai";

export function ComptoirAnswer({ question, hasResults }: { question: string; hasResults: boolean }) {
  const [result, setResult] = React.useState<ComptoirResult | null>(null);
  const eligible = looksLikeQuestion(question);

  React.useEffect(() => {
    if (!eligible) return;
    let alive = true;
    setResult(null);
    askComptoirAction(question)
      .then((r) => alive && setResult(r))
      .catch(() => alive && setResult({ status: "error", message: "Le comptoir n'a pas pu répondre." }));
    return () => {
      alive = false;
    };
  }, [question, eligible]);

  if (!eligible) return null;
  const askHref = `/forum/nouveau?titre=${encodeURIComponent(question)}`;

  if (!result) {
    return (
      <section className="forum-card" aria-busy style={{ padding: "18px 20px", marginBottom: 20, background: "var(--cream-50)" }}>
        <Header />
        <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 10 }} aria-hidden>
          {[92, 84, 60].map((w) => (
            <span key={w} style={{ display: "block", height: 12, width: `${w}%`, borderRadius: 6, background: "var(--cream-200)" }} />
          ))}
        </div>
        <p style={{ margin: "12px 0 0", fontSize: 13, color: "var(--stone-500)" }}>Le comptoir cherche dans les fils et les articles…</p>
      </section>
    );
  }

  // Indisponible, quota, erreur : on se tait, les résultats font le travail.
  if (result.status !== "ok" && result.status !== "no_sources" && result.status !== "rate_limited" && result.status !== "busy") return null;

  // Sans source ET sans résultat, la page dit déjà « pose la question » :
  // pas de second encadré pour le répéter.
  if (result.status === "no_sources" && !hasResults) return null;

  if (result.status !== "ok") {
    return (
      <section className="forum-card" style={{ padding: "18px 20px", marginBottom: 20, background: "var(--cream-50)" }}>
        <Header />
        <p style={{ margin: "8px 0 14px", fontSize: 15, lineHeight: 1.6, color: "var(--ink-700)" }}>
          {result.status === "no_sources" ? "Personne n'en a encore parlé au comptoir. Pose la question : quelqu'un a sûrement vécu ça, et le prochain trouvera ta réponse." : result.message}
        </p>
        {result.status === "no_sources" && (
          <Link href={askHref} className="forum-btn forum-btn--primary">
            Poser la question aux pizzaiolos
          </Link>
        )}
      </section>
    );
  }

  const byN = new Map(result.sources.map((s) => [s.n, s]));
  return (
    <section className="forum-card" style={{ padding: "18px 20px", marginBottom: 20, background: "var(--cream-50)", borderLeft: "3px solid var(--amber-400)" }}>
      <Header />
      <p style={{ margin: "8px 0 14px", fontSize: 16, lineHeight: 1.7, color: "var(--ink-800)" }}>
        {splitCitations(result.answer).map((seg, i) => {
          if (seg.type === "text") return <React.Fragment key={i}>{seg.text}</React.Fragment>;
          const src = byN.get(seg.n);
          return src ? (
            <Link key={i} href={src.path} className="forum-link" title={src.title} style={{ fontSize: 13, verticalAlign: "super", marginLeft: 2 }}>
              [{seg.n}]
            </Link>
          ) : null;
        })}
      </p>
      {result.sources.length > 0 && (
        <ol style={{ margin: "0 0 14px", paddingLeft: 0, listStyle: "none", display: "flex", flexDirection: "column", gap: 6 }}>
          {result.sources.map((s) => (
            <li key={s.n} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 14 }}>
              <span style={{ minWidth: 22, fontWeight: 700, color: "var(--stone-500)" }}>[{s.n}]</span>
              {s.kind === "topic" ? <MessagesSquare size={14} aria-hidden style={{ color: "var(--stone-400)" }} /> : <BookOpen size={14} aria-hidden style={{ color: "var(--stone-400)" }} />}
              <Link href={s.path} className="forum-link">
                {s.title}
              </Link>
            </li>
          ))}
        </ol>
      )}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
        <span style={{ fontSize: 12.5, color: "var(--stone-500)" }}>Réponse générée à partir du forum et du blog. Vérifie dans les fils.</span>
        <Link href={askHref} className="forum-btn forum-btn--ghost">
          {result.sufficient ? "Ta situation est différente ? Pose la question" : "Poser la question aux pizzaiolos"}
        </Link>
      </div>
    </section>
  );
}

function Header() {
  return (
    <h2 style={{ margin: 0, display: "flex", alignItems: "center", gap: 8, fontFamily: "var(--font-display)", fontWeight: 500, fontSize: 16, textTransform: "uppercase", letterSpacing: "0.04em", color: "var(--ink-900)" }}>
      <Sparkles size={16} aria-hidden style={{ color: "var(--amber-500)" }} />
      Ce que dit le comptoir
    </h2>
  );
}
