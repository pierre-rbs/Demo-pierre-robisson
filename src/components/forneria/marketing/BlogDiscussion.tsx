/**
 * Forneria — le pont d'un article vers son fil sur le forum (« Réagir sur le
 * forum »). Server component pur, comme le reste de la page article : les
 * dernières réponses sont dans le HTML initial, et les liens sont internes
 * (pas de nofollow — le forum est du contenu à faire indexer).
 */
import Link from "next/link";
import { MessagesSquare } from "lucide-react";
import type { BlogDiscussion as BlogDiscussionData } from "@/lib/forneria/forum";
import { relativeDateFr, topicPath } from "@/lib/forneria/forum-content";

const BLOG_CATEGORY_PATH = "/forum/le-blog-en-discussion";

const sectionStyle: React.CSSProperties = {
  marginTop: 40,
  padding: "20px 22px",
  background: "var(--surface-card)",
  border: "1px solid var(--border-hair)",
  borderRadius: "var(--radius-md)",
};

const headingStyle: React.CSSProperties = {
  margin: "0 0 6px",
  display: "flex",
  alignItems: "center",
  gap: 8,
  fontFamily: "var(--font-display)",
  textTransform: "uppercase",
  fontSize: 16,
  color: "var(--ink-900)",
};

const textStyle: React.CSSProperties = {
  margin: 0,
  fontFamily: "var(--font-text)",
  fontSize: 14.5,
  lineHeight: 1.55,
  color: "var(--text-body)",
};

const mutedStyle: React.CSSProperties = { fontFamily: "var(--font-text)", fontSize: 13, color: "var(--text-muted)" };

const buttonStyle: React.CSSProperties = {
  display: "inline-block",
  marginTop: 16,
  fontFamily: "var(--font-text)",
  fontSize: 14.5,
  fontWeight: 700,
  color: "var(--cream-50)",
  background: "var(--tomato-500)",
  border: "1px solid var(--tomato-500)",
  borderRadius: "var(--radius-sm)",
  padding: "10px 18px",
  textDecoration: "none",
};

const linkStyle: React.CSSProperties = {
  color: "var(--tomato-600)",
  textDecoration: "underline",
  textUnderlineOffset: 2,
};

function excerpt(text: string, max = 200): string {
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length > max ? `${clean.slice(0, max).trimEnd()}…` : clean;
}

export function BlogDiscussion({ discussion, postTitle }: { discussion: BlogDiscussionData | null; postTitle: string }) {
  if (!discussion) {
    return (
      <section style={sectionStyle} aria-labelledby="blog-discussion-title">
        <h2 id="blog-discussion-title" style={headingStyle}>
          <MessagesSquare size={17} aria-hidden="true" /> Réagir sur le forum
        </h2>
        <p style={textStyle}>
          Cet article n&apos;a pas encore son fil de discussion. Les pizzaiolos parlent métier sur{" "}
          <Link href={BLOG_CATEGORY_PATH} style={linkStyle}>
            le forum, rubrique « Le blog en discussion »
          </Link>
          .
        </p>
      </section>
    );
  }

  const { topic, categorySlug, latest } = discussion;
  const now = new Date();
  const threadPath = topicPath(categorySlug, topic.slug);
  const n = topic.replies_count;

  return (
    <section style={sectionStyle} aria-labelledby="blog-discussion-title">
      <h2 id="blog-discussion-title" style={headingStyle}>
        <MessagesSquare size={17} aria-hidden="true" /> Réagir sur le forum
      </h2>
      <p style={textStyle}>
        {n === 0
          ? `Personne n'a encore réagi à « ${postTitle} » — une expérience différente, une question que l'article n'a pas traitée ? Le fil est ouvert.`
          : `${n} réponse${n > 1 ? "s" : ""} sur le forum à propos de « ${postTitle} ».`}
      </p>
      {latest.length > 0 && (
        <ul style={{ listStyle: "none", margin: "16px 0 0", padding: 0, display: "flex", flexDirection: "column", gap: 12 }}>
          {latest.map((post) => (
            <li key={post.id} style={{ paddingLeft: 12, borderLeft: "3px solid var(--border-strong)" }}>
              <div style={mutedStyle}>
                <strong style={{ color: "var(--ink-800)" }}>@{post.author?.username ?? "membre"}</strong>
                {" · "}
                <time dateTime={post.created_at}>{relativeDateFr(post.created_at, now)}</time>
              </div>
              <p style={{ ...textStyle, margin: "4px 0 0" }}>
                {excerpt(post.body_text)}{" "}
                <Link href={topicPath(categorySlug, topic.slug, undefined, post.id)} style={linkStyle}>
                  Lire sur le forum
                </Link>
              </p>
            </li>
          ))}
        </ul>
      )}
      <Link href={threadPath} style={buttonStyle}>
        Répondre sur le forum
      </Link>
    </section>
  );
}
