/**
 * Forneria — « Ce qu'en disent les pizzaiolos » : la synthèse d'un long fil,
 * rendue dans le HTML (ISR). Étiquetée comme automatique, et chaque point
 * renvoie aux messages qui le disent : le lecteur vérifie d'un clic, et
 * l'auteur de la réponse garde le crédit.
 */
import Link from "next/link";
import { Sparkles } from "lucide-react";
import { summaryPostHref, type StoredSummary } from "@/lib/forneria/forum-ai";
import { plural } from "./format";

const fmtDate = (iso: string) => new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "long", timeZone: "Europe/Paris" });

export function TopicSummary({ summary, categorySlug, topicSlug }: { summary: StoredSummary; categorySlug: string; topicSlug: string }) {
  return (
    <section
      aria-labelledby="forum-summary-title"
      className="forum-card"
      style={{ padding: "18px 20px", margin: "0 0 16px", background: "var(--cream-50)", borderLeft: "3px solid var(--amber-400)" }}
    >
      <h2
        id="forum-summary-title"
        style={{ margin: "0 0 4px", display: "flex", alignItems: "center", gap: 8, fontFamily: "var(--font-display)", fontWeight: 500, fontSize: 16, textTransform: "uppercase", letterSpacing: "0.04em", color: "var(--ink-900)" }}
      >
        <Sparkles size={16} aria-hidden style={{ color: "var(--amber-500)" }} />
        Ce qu&apos;en disent les pizzaiolos
      </h2>
      <p style={{ margin: "0 0 12px", fontSize: 13, color: "var(--stone-500)" }}>
        Synthèse automatique de {plural(summary.repliesCount, "réponse")}, mise à jour le {fmtDate(summary.updatedAt)}. Chaque point renvoie aux messages d&apos;origine.
      </p>
      <ul style={{ margin: 0, paddingLeft: 18, display: "flex", flexDirection: "column", gap: 8 }}>
        {summary.points.map((point, i) => (
          <li key={i} style={{ fontSize: 15.5, lineHeight: 1.6, color: "var(--ink-800)" }}>
            {point.text}{" "}
            <span style={{ whiteSpace: "nowrap" }}>
              {point.posts.map((ref, j) => (
                <span key={ref.id}>
                  {j > 0 && " "}
                  <Link href={summaryPostHref(categorySlug, topicSlug, ref)} className="forum-link" style={{ fontSize: 13.5 }}>
                    @{ref.username}
                  </Link>
                </span>
              ))}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
