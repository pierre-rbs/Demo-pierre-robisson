/**
 * Forneria — la page d'un sujet, partagée par /forum/[categorie]/[sujet] et
 * sa pagination /page/[n]. Rendu serveur (ISR) : fil d'Ariane, titre, méta,
 * message d'ouverture, la réponse acceptée remontée juste sous lui, les
 * réponses, le composeur (îlot), le pont vers le blog. Un sujet caché est un
 * 404, un sujet dont la rubrique a changé redirige pour de bon.
 */
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import { listPublishedPostsByCategory } from "@/lib/forneria/blog";
import { getOpeningPost, getTopicBySlug, listPosts, type PostItem } from "@/lib/forneria/forum";
import {
  FORUM_CATEGORY_TO_BLOG,
  POSTS_PER_PAGE,
  categoryPath,
  forumPath,
  pageCount,
  relativeDateFr,
  topicMetaDescription,
  topicPath,
} from "@/lib/forneria/forum-content";
import { breadcrumbJsonLd, forumTopicJsonLd, jsonLdScript, topicAbsoluteTitle, type ForumLdReply } from "@/lib/forneria/forum-seo";
import { getTopicSummary, similarBlogPosts, similarTopics } from "@/lib/forneria/forum-ai";
import { BlogStrip } from "./BlogStrip";
import { SimilarTopics } from "./SimilarTopics";
import { TopicSummary } from "./TopicSummary";
import { Breadcrumbs } from "./Breadcrumbs";
import { FollowButton } from "./FollowButton";
import { Pagination } from "./Pagination";
import { PostCard, type PostCardTopic } from "./PostCard";
import { ReplyBox } from "./ReplyBox";
import { StickyReplyBar } from "./StickyReplyBar";
import { COMPOSER_ANCHOR, TopicInteractions } from "./TopicInteractions";
import { ViewBeacon } from "./ViewBeacon";
import { fmtInt, plural } from "./format";

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3100";

export async function buildTopicMetadata(sujet: string, page: number): Promise<Metadata> {
  const topic = await getTopicBySlug(sujet);
  if (!topic || topic.status !== "visible" || !topic.category) {
    return { title: "Sujet introuvable", robots: { index: false, follow: false } };
  }
  const opening = await getOpeningPost(topic.id);
  const title = topicAbsoluteTitle(topic, page);
  const description = topicMetaDescription(opening?.body_text ?? topic.title);
  const canonical = topicPath(topic.category.slug, topic.slug, page);
  return {
    title: { absolute: title },
    description,
    alternates: { canonical },
    openGraph: {
      title,
      description,
      url: canonical,
      type: "article",
      publishedTime: topic.created_at,
      modifiedTime: topic.last_post_at || topic.updated_at,
    },
  };
}

const ldAuthor = (m: { username: string; display_name: string } | null) =>
  m ? { username: m.username, display_name: m.display_name } : { username: "membre", display_name: "Membre" };

const ldReply = (p: PostItem): ForumLdReply => ({
  id: p.id,
  body_text: p.body_text,
  created_at: p.created_at,
  likes_count: p.likes_count,
  author: ldAuthor(p.author),
});

export async function TopicPage({ categorie, sujet, page }: { categorie: string; sujet: string; page: number }) {
  const topic = await getTopicBySlug(sujet);
  if (!topic || topic.status !== "visible" || !topic.category) notFound();
  if (topic.category.slug !== categorie) permanentRedirect(topicPath(topic.category.slug, sujet, page));

  const { posts, total } = await listPosts(topic.id, page);
  if (page > 1 && posts.length === 0) notFound();
  const opening = page === 1 && posts[0]?.position === 0 ? posts[0] : await getOpeningPost(topic.id);
  if (!opening) notFound();

  const replies = posts.filter((p) => p.position > 0);
  const pages = pageCount(total, POSTS_PER_PAGE);
  const accepted = topic.accepted_post_id ? (replies.find((p) => p.id === topic.accepted_post_id) ?? null) : null;
  // La réponse acceptée remonte sous l'ouverture — sauf si elle est déjà la
  // première réponse affichée, où elle serait lue deux fois de suite.
  const promoteAccepted = !!accepted && replies[0]?.id !== accepted.id;
  const now = new Date();
  const category = topic.category;
  const thisPath = topicPath(category.slug, topic.slug, page);
  // L'IA : sujets et articles proches par le sens, synthèse des longs fils —
  // tout est lu ici, au rendu ISR, et finit dans le HTML. Sans index, le blog
  // retombe sur la catégorie correspondante.
  const [similar, nearbyBlog, summary] = await Promise.all([
    similarTopics(topic.id, 4),
    similarBlogPosts(topic.id, 2),
    page === 1 ? getTopicSummary(topic.id) : Promise.resolve(null),
  ]);
  const blogPosts = nearbyBlog.length
    ? nearbyBlog
    : (await listPublishedPostsByCategory(FORUM_CATEGORY_TO_BLOG[category.slug] ?? "metier")).slice(0, 2);

  const cardTopic: PostCardTopic = {
    id: topic.id,
    slug: topic.slug,
    categorySlug: category.slug,
    author_id: topic.author_id,
    authorUsername: topic.author?.username ?? "membre",
    is_locked: topic.is_locked,
  };

  const jsonLd = [
    forumTopicJsonLd({
      siteUrl: SITE_URL,
      category: { slug: category.slug, name: category.name },
      topic: {
        slug: topic.slug,
        title: topic.title,
        created_at: topic.created_at,
        updated_at: topic.updated_at,
        last_post_at: topic.last_post_at,
        replies_count: topic.replies_count,
        views_count: topic.views_count,
        accepted_post_id: topic.accepted_post_id,
      },
      author: ldAuthor(topic.author),
      opening: {
        body_text: opening.body_text,
        body_html: opening.body_html,
        likes_count: opening.likes_count,
        created_at: opening.created_at,
      },
      replies: replies.map(ldReply),
      acceptedReply: accepted ? ldReply(accepted) : null,
    }),
    breadcrumbJsonLd(SITE_URL, [
      { name: "Forum", path: forumPath() },
      { name: category.name, path: categoryPath(category.slug) },
      { name: topic.title, path: topicPath(category.slug, topic.slug) },
    ]),
  ];

  return (
    <>
      {jsonLd.map((schema, i) => (
        <script key={i} type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdScript(schema) }} />
      ))}
      <ViewBeacon topicId={topic.id} />
      <div className="forum-wrap forum-wrap--narrow" style={{ paddingTop: 28, paddingBottom: 8 }}>
        <Breadcrumbs
          items={[
            { name: "Forum", href: forumPath() },
            { name: category.name, href: categoryPath(category.slug) },
            { name: topic.title },
          ]}
        />
        <h1 className="forum-topic-title">
          {topic.title}
          {page >= 2 && <span style={{ color: "var(--stone-500)" }}> — page {page}</span>}
        </h1>
        <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", margin: "14px 0 24px" }}>
          <Link href={categoryPath(category.slug)} className="forum-chip">
            {category.name}
          </Link>
          <span style={{ fontSize: 14, color: "var(--stone-500)" }}>
            ouvert par{" "}
            {topic.author ? (
              <Link href={`/forum/membres/${topic.author.username}`} style={{ color: "var(--ink-800)", fontWeight: 600, textDecoration: "none" }}>
                @{topic.author.username}
              </Link>
            ) : (
              <b style={{ color: "var(--ink-800)" }}>un membre</b>
            )}{" "}
            <time dateTime={topic.created_at}>{relativeDateFr(topic.created_at, now)}</time> · {plural(topic.replies_count, "réponse")} ·{" "}
            {fmtInt(topic.views_count)} {topic.views_count > 1 ? "vues" : "vue"}
            {topic.is_locked && <> · fermé</>}
          </span>
          <span style={{ marginLeft: "auto", display: "flex", gap: 8 }}>
            <FollowButton topicId={topic.id} topicPath={thisPath} />
            {!topic.is_locked && (
              <a href={`#${COMPOSER_ANCHOR}`} className="forum-btn forum-btn--primary forum-hide-mobile">
                Répondre
              </a>
            )}
          </span>
        </div>

        <TopicInteractions postIds={posts.map((p) => p.id)}>
          {page === 1 ? (
            <PostCard post={opening} topic={cardTopic} page={page} isOpening isAccepted={false} now={now} />
          ) : (
            <div className="forum-card" style={{ padding: "14px 18px", marginBottom: 12, display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", fontSize: 14, color: "var(--stone-500)" }}>
              <span>
                Sujet ouvert par <b style={{ color: "var(--ink-800)" }}>@{cardTopic.authorUsername}</b> {relativeDateFr(opening.created_at, now)}.
              </span>
              <Link href={topicPath(category.slug, topic.slug)} className="forum-link" style={{ marginLeft: "auto" }}>
                Lire le message d&apos;ouverture →
              </Link>
            </div>
          )}

          {summary && <TopicSummary summary={summary} categorySlug={category.slug} topicSlug={topic.slug} />}

          {promoteAccepted && accepted && (
            <PostCard post={accepted} topic={cardTopic} page={page} isOpening={false} isAccepted promoted now={now} />
          )}

          {replies.length > 0 && (
            <h2 style={{ margin: "28px 0 12px", fontFamily: "var(--font-display)", fontWeight: 500, fontSize: 16, textTransform: "uppercase", letterSpacing: "0.04em", color: "var(--ink-900)" }}>
              {page === 1 ? plural(topic.replies_count, "réponse") : `Réponses — page ${page}`}
            </h2>
          )}
          {replies.map((post) => (
            <PostCard key={post.id} post={post} topic={cardTopic} page={page} isOpening={false} isAccepted={post.id === topic.accepted_post_id} now={now} />
          ))}

          {page === 1 && replies.length === 0 && !topic.is_locked && (
            <p style={{ margin: "20px 0 0", fontSize: 15, color: "var(--stone-500)", textAlign: "center" }}>
              Personne n&apos;a encore répondu. Si tu as vécu ça, c&apos;est le moment.
            </p>
          )}

          <Pagination current={page} total={pages} hrefFor={(p) => topicPath(category.slug, topic.slug, p)} />

          <ReplyBox topicId={topic.id} topicPath={thisPath} locked={topic.is_locked} />
        </TopicInteractions>

        <SimilarTopics topics={similar} />
        <BlogStrip posts={blogPosts} layout="cards" />
      </div>
      {!topic.is_locked && <StickyReplyBar />}
    </>
  );
}
