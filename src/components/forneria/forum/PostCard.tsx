/**
 * Forneria — un message du fil : en-tête (avatar, nom, badge Équipe
 * Forneria, pizzeria, ancienneté, date), « en réponse à » et la citation
 * courte s'il répond à quelqu'un, le corps (HTML sanitizé côté serveur,
 * rendu dans .forn-post), puis les actions (îlot client).
 *
 * `promoted` : la copie de la réponse acceptée qu'on remonte sous le message
 * d'ouverture. Elle n'a pas l'ancre post-<id> — celle-ci reste au message à
 * sa place dans le fil, c'est là que mènent les liens de notification.
 */
import Link from "next/link";
import { CheckCircle2, Reply } from "lucide-react";
import type { PostItem } from "@/lib/forneria/forum";
import { relativeDateFr, topicPath } from "@/lib/forneria/forum-content";
import { MemberAvatar } from "./MemberAvatar";
import { PostActions } from "./PostActions";
import { memberName, memberSince, memberTagline } from "./format";

const EDIT_DATE = new Intl.DateTimeFormat("fr-FR", {
  day: "numeric",
  month: "long",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Europe/Paris",
});

export type PostCardTopic = {
  id: string;
  slug: string;
  categorySlug: string;
  author_id: string;
  authorUsername: string;
  is_locked: boolean;
};

export function PostCard({
  post,
  topic,
  page,
  isOpening,
  isAccepted,
  promoted = false,
  now,
}: {
  post: PostItem;
  topic: PostCardTopic;
  page: number;
  isOpening: boolean;
  isAccepted: boolean;
  promoted?: boolean;
  now: Date;
}) {
  const author = post.author;
  const permalink = topicPath(topic.categorySlug, topic.slug, page, post.id);
  const tagline = author ? memberTagline(author) : null;
  return (
    <article
      id={promoted ? "reponse-acceptee" : `post-${post.id}`}
      className={`forum-card forum-post${isAccepted ? " forum-post--accepted" : ""}`}
      aria-label={isOpening ? "Message d'ouverture" : undefined}
    >
      {isAccepted && (
        <div
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
            fontFamily: "var(--font-display)",
            fontWeight: 500,
            fontSize: 13,
            lineHeight: 1,
            textTransform: "uppercase",
            letterSpacing: "0.18em",
            color: "var(--basil-600)",
            marginBottom: 14,
          }}
        >
          <CheckCircle2 size={16} strokeWidth={2.25} aria-hidden />
          Réponse acceptée
        </div>
      )}
      <header style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 14 }}>
        {author ? (
          <Link href={`/forum/membres/${author.username}`} style={{ display: "inline-flex", flex: "none" }} aria-label={`Profil de ${memberName(author)}`}>
            <MemberAvatar member={author} size={44} />
          </Link>
        ) : (
          <span style={{ width: 44, height: 44, borderRadius: "50%", background: "var(--cream-200)", flex: "none" }} aria-hidden />
        )}
        <div style={{ display: "flex", flexDirection: "column", gap: 2, minWidth: 0 }}>
          <b style={{ fontSize: 15, fontWeight: 700, color: "var(--ink-900)", display: "inline-flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            {author ? (
              <Link href={`/forum/membres/${author.username}`} style={{ color: "inherit", textDecoration: "none" }}>
                {memberName(author)}
              </Link>
            ) : (
              "Membre parti"
            )}
            {author?.is_staff && (
              <span
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  background: "var(--amber-100)",
                  color: "var(--ink-900)",
                  fontFamily: "var(--font-text)",
                  fontWeight: 700,
                  fontSize: 10.5,
                  lineHeight: 1,
                  letterSpacing: "0.05em",
                  padding: "4px 7px",
                  borderRadius: "var(--radius-pill)",
                  textTransform: "uppercase",
                }}
              >
                Équipe Forneria
              </span>
            )}
          </b>
          {author && (
            <small style={{ fontSize: 13, color: "var(--stone-500)" }}>
              {tagline ? `${tagline} · ` : ""}
              {memberSince(author.created_at)}
            </small>
          )}
        </div>
        <span style={{ marginLeft: "auto", fontSize: 13, color: "var(--stone-500)", whiteSpace: "nowrap", display: "inline-flex", alignItems: "center", gap: 6 }}>
          <Link href={permalink} style={{ color: "inherit", textDecoration: "none" }} title="Lien vers ce message">
            <time dateTime={post.created_at}>{relativeDateFr(post.created_at, now)}</time>
          </Link>
          {post.edited_at && (
            <span title={`Modifié le ${EDIT_DATE.format(new Date(post.edited_at))}`} style={{ color: "var(--stone-400)" }}>
              · modifié
            </span>
          )}
        </span>
      </header>

      {!isOpening && post.reply_to && (
        <>
          <div style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 13, color: "var(--stone-500)", marginBottom: 8 }}>
            <Reply size={14} aria-hidden />
            en réponse à{" "}
            <b style={{ color: "var(--ink-700)", fontWeight: 600 }}>
              @{post.reply_to.author?.username ?? "un membre"}
            </b>
          </div>
          <blockquote className="forum-quote">{post.reply_to.body_text}</blockquote>
        </>
      )}

      <PostActions
        post={{
          id: post.id,
          authorId: author?.id ?? null,
          authorUsername: author?.username ?? "membre",
          likesCount: post.likes_count,
          position: post.position,
          createdAt: post.created_at,
          bodyText: post.body_text,
          bodyHtml: post.body_html,
          permalink,
        }}
        topicId={topic.id}
        topicAuthorId={topic.author_id}
        topicAuthorUsername={topic.authorUsername}
        isAccepted={isAccepted}
        isLocked={topic.is_locked}
      >
        {/* HTML sanitizé en amont (forum-html.ts) : seul un vocabulaire fermé
            arrive ici, c'est ce qui autorise le rendu brut. */}
        <div className="forn-post" dangerouslySetInnerHTML={{ __html: post.body_html }} />
      </PostActions>
    </article>
  );
}
