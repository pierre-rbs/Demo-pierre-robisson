/**
 * Forneria — « Sujets similaires » sous un sujet : les fils qui parlent de la
 * même chose, trouvés par le sens (index sémantique) et rendus dans le HTML.
 * Pour le lecteur, la suite logique ; pour Google, du maillage interne.
 */
import Link from "next/link";
import { CheckCircle2, MessagesSquare } from "lucide-react";
import type { TopicLink } from "@/lib/forneria/forum-ai";
import { SectionEyebrow } from "./SectionEyebrow";

export function SimilarTopics({ topics }: { topics: TopicLink[] }) {
  if (topics.length === 0) return null;
  return (
    <section style={{ marginTop: 36 }} aria-labelledby="forum-similar">
      <SectionEyebrow id="forum-similar" style={{ marginBottom: 12 }}>
        Sujets similaires
      </SectionEyebrow>
      <div className="forum-card" style={{ overflow: "hidden" }}>
        {topics.map((t) => (
          <Link key={t.id} href={t.path} className="forum-row" style={{ gridTemplateColumns: "minmax(0, 1fr) auto" }}>
            <span style={{ display: "flex", flexDirection: "column", gap: 6, minWidth: 0 }}>
              <span className="forum-row-title">{t.title}</span>
              <span className="forum-row-meta">
                <span className="forum-chip">{t.category}</span>
                {t.solved && (
                  <span className="forum-flag forum-flag--ok">
                    <CheckCircle2 size={14} aria-hidden />
                    Résolu
                  </span>
                )}
              </span>
            </span>
            <span className="forum-replies" aria-label={`${t.replies} réponses`}>
              <MessagesSquare size={14} aria-hidden />
              {t.replies}
            </span>
          </Link>
        ))}
      </div>
    </section>
  );
}
