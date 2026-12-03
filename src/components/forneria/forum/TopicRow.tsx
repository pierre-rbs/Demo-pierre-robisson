/**
 * Forneria — une ligne de la liste des sujets : avatar de l'auteur, titre,
 * méta (rubrique, auteur, fraîcheur, Épinglé / Résolu) et la pastille des
 * réponses. Toute la ligne est le lien vers le sujet.
 */
import Link from "next/link";
import { CheckCircle2, MessagesSquare, Pin } from "lucide-react";
import type { TopicListItem } from "@/lib/forneria/forum";
import { relativeDateFr, topicPath } from "@/lib/forneria/forum-content";
import { MemberAvatar } from "./MemberAvatar";
import { fmtInt } from "./format";

export function TopicRow({
  topic,
  now,
  showCategory = true,
}: {
  topic: TopicListItem;
  now: Date;
  /** Sur la page d'une rubrique, la puce serait répétée vingt-cinq fois. */
  showCategory?: boolean;
}) {
  const href = topicPath(topic.category?.slug ?? "", topic.slug);
  const author = topic.author;
  return (
    <Link href={href} className="forum-row">
      {author ? (
        <MemberAvatar member={author} size={32} />
      ) : (
        <span style={{ width: 32, height: 32, borderRadius: "50%", background: "var(--cream-200)" }} aria-hidden />
      )}
      <span style={{ display: "flex", flexDirection: "column", gap: 6, minWidth: 0 }}>
        <span className="forum-row-title">{topic.title}</span>
        <span className="forum-row-meta">
          {showCategory && topic.category && <span className="forum-chip">{topic.category.name}</span>}
          <span>
            par <b>{author?.username ?? "un membre"}</b> · {relativeDateFr(topic.last_post_at, now)}
          </span>
          {topic.is_pinned && (
            <span className="forum-flag forum-flag--pin">
              <Pin size={14} aria-hidden />
              Épinglé
            </span>
          )}
          {topic.accepted_post_id && (
            <span className="forum-flag forum-flag--ok">
              <CheckCircle2 size={14} aria-hidden />
              Résolu
            </span>
          )}
        </span>
      </span>
      <span className="forum-replies" aria-label={`${fmtInt(topic.replies_count)} réponses`}>
        <MessagesSquare size={14} aria-hidden />
        {fmtInt(topic.replies_count)}
      </span>
    </Link>
  );
}
