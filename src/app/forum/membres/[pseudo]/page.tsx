import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Globe, MapPin } from "lucide-react";
import { getMemberByUsername, listMemberPosts, listMemberTopics } from "@/lib/forneria/forum";
import { forumPath, memberPath, relativeDateFr, topicMetaDescription, topicPath } from "@/lib/forneria/forum-content";
import { breadcrumbJsonLd, jsonLdScript } from "@/lib/forneria/forum-seo";
import { Breadcrumbs } from "@/components/forneria/forum/Breadcrumbs";
import { MemberAvatar } from "@/components/forneria/forum/MemberAvatar";
import { SectionEyebrow } from "@/components/forneria/forum/SectionEyebrow";
import { TopicRow } from "@/components/forneria/forum/TopicRow";
import { fmtInt, memberName, memberSince, memberTagline, plural } from "@/components/forneria/forum/format";

/**
 * Forneria — la page publique d'un membre : qui il est, ses sujets, ses
 * réponses. ISR, mais noindex : c'est le sujet qui vaut d'être indexé, pas
 * le profil ; on laisse suivre les liens (follow) pour que les sujets
 * remontent.
 */
export const revalidate = 3600;
export const dynamicParams = true;

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3100";

type Params = Promise<{ pseudo: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { pseudo } = await params;
  const member = await getMemberByUsername(pseudo);
  if (!member || member.is_banned) return { title: "Membre introuvable", robots: { index: false, follow: false } };
  const name = memberName(member);
  return {
    title: `${name} (@${member.username})`,
    description: member.bio ? topicMetaDescription(member.bio) : `${name} sur le forum des pizzaiolos Forneria : ses sujets et ses réponses.`,
    robots: { index: false, follow: true },
    alternates: { canonical: memberPath(member.username) },
  };
}

function safeWebsite(url: string | null): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : null;
  } catch {
    return null;
  }
}

export default async function ForumMemberPage({ params }: { params: Params }) {
  const { pseudo } = await params;
  const member = await getMemberByUsername(pseudo);
  if (!member || member.is_banned) notFound();
  const [topics, posts] = await Promise.all([listMemberTopics(member.id), listMemberPosts(member.id)]);
  const now = new Date();
  const name = memberName(member);
  const tagline = memberTagline(member);
  const website = safeWebsite(member.website);
  const jsonLd = breadcrumbJsonLd(SITE_URL, [
    { name: "Forum", path: forumPath() },
    { name, path: memberPath(member.username) },
  ]);

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdScript(jsonLd) }} />
      <div className="forum-wrap forum-wrap--narrow" style={{ paddingTop: 28 }}>
        <Breadcrumbs items={[{ name: "Forum", href: forumPath() }, { name }]} />

        <header className="forum-card" style={{ padding: 22, display: "flex", gap: 18, alignItems: "flex-start", flexWrap: "wrap", marginBottom: 32 }}>
          <MemberAvatar member={member} size={64} />
          <div style={{ flex: 1, minWidth: 220, display: "flex", flexDirection: "column", gap: 6 }}>
            <h1 style={{ margin: 0, fontFamily: "var(--font-display)", fontWeight: 500, fontSize: 28, lineHeight: 1.15, color: "var(--ink-900)", display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
              {name}
              <span style={{ fontFamily: "var(--font-text)", fontSize: 15, fontWeight: 600, color: "var(--stone-500)" }}>@{member.username}</span>
              {member.is_staff && (
                <span style={{ display: "inline-flex", alignItems: "center", background: "var(--amber-100)", color: "var(--ink-900)", fontFamily: "var(--font-text)", fontWeight: 700, fontSize: 10.5, lineHeight: 1, letterSpacing: "0.05em", padding: "4px 7px", borderRadius: "var(--radius-pill)", textTransform: "uppercase" }}>
                  Équipe Forneria
                </span>
              )}
            </h1>
            <p style={{ margin: 0, fontSize: 14, color: "var(--stone-500)", display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
              {tagline && (
                <>
                  <MapPin size={14} aria-hidden />
                  {tagline} ·{" "}
                </>
              )}
              {memberSince(member.created_at)}
            </p>
            <p style={{ margin: 0, fontSize: 14, color: "var(--ink-700)" }}>
              <b>{fmtInt(member.topics_count)}</b> {member.topics_count > 1 ? "sujets" : "sujet"} · <b>{fmtInt(member.posts_count)}</b>{" "}
              {member.posts_count > 1 ? "réponses" : "réponse"}
            </p>
            {website && (
              <a
                href={website}
                target="_blank"
                rel="nofollow ugc noopener"
                className="forum-link"
                style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 14, alignSelf: "flex-start" }}
              >
                <Globe size={14} aria-hidden />
                {website.replace(/^https?:\/\//, "").replace(/\/$/, "")}
              </a>
            )}
            {member.bio && (
              <p style={{ margin: "6px 0 0", fontSize: 15, lineHeight: 1.6, color: "var(--ink-700)", whiteSpace: "pre-line", overflowWrap: "anywhere" }}>{member.bio}</p>
            )}
          </div>
        </header>

        <section aria-labelledby="member-topics" style={{ marginBottom: 32 }}>
          <SectionEyebrow id="member-topics">Ses sujets</SectionEyebrow>
          {topics.length === 0 ? (
            <p style={{ margin: 0, fontSize: 14, color: "var(--stone-500)" }}>Aucun sujet ouvert pour l&apos;instant.</p>
          ) : (
            <div className="forum-card" style={{ overflow: "hidden" }}>
              {topics.map((topic) => (
                <TopicRow key={topic.id} topic={topic} now={now} />
              ))}
            </div>
          )}
        </section>

        <section aria-labelledby="member-posts">
          <SectionEyebrow id="member-posts">Ses réponses</SectionEyebrow>
          {posts.length === 0 ? (
            <p style={{ margin: 0, fontSize: 14, color: "var(--stone-500)" }}>Aucune réponse pour l&apos;instant.</p>
          ) : (
            <div className="forum-card" style={{ overflow: "hidden" }}>
              {posts.map((post) => {
                const topic = post.topic;
                if (!topic) return null;
                return (
                  <Link
                    key={post.id}
                    href={topicPath(topic.category?.slug ?? "", topic.slug, undefined, post.id)}
                    className="forum-row"
                    style={{ gridTemplateColumns: "minmax(0, 1fr)" }}
                  >
                    <span style={{ display: "flex", flexDirection: "column", gap: 6, minWidth: 0 }}>
                      <span className="forum-row-title" style={{ fontSize: 15 }}>
                        {topic.title}
                      </span>
                      <span style={{ fontSize: 14, lineHeight: 1.5, color: "var(--ink-700)" }}>{topicMetaDescription(post.body_text, 200)}</span>
                      <span className="forum-row-meta">
                        {topic.category && <span className="forum-chip">{topic.category.name}</span>}
                        <span>{relativeDateFr(post.created_at, now)}</span>
                        {post.likes_count > 0 && <span>· {plural(post.likes_count, "cœur", "cœurs")}</span>}
                      </span>
                    </span>
                  </Link>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </>
  );
}
