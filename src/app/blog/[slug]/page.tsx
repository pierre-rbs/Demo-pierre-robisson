import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FileText } from "lucide-react";
import { getPublishedPostBySlug } from "@/lib/forneria/blog";
import { getBlogDiscussion } from "@/lib/forneria/forum";
import {
  BLOG_INDEX_TITLE,
  blogCategoryLabel,
  blogWordCount,
  splitArticleForDisplay,
  wrapTablesForDisplay,
} from "@/lib/forneria/blog-content";
import { BlogChart } from "@/components/forneria/marketing/BlogChart";
import { BlogShell } from "@/components/forneria/marketing/BlogShell";
import { BlogCard } from "@/components/forneria/marketing/BlogCard";
import { BlogDiscussion } from "@/components/forneria/marketing/BlogDiscussion";

// Lecture en service role : statique + ISR, invalidée par les actions du blog.
export const revalidate = 3600;

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3100";

const fmtDate = (iso: string) =>
  new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });

function fmtSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} Mo`;
  return `${Math.max(1, Math.round(bytes / 1024))} Ko`;
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const data = await getPublishedPostBySlug(slug);
  if (!data) return { title: "Article introuvable", robots: { index: false, follow: false } };
  const { post } = data;
  return {
    title: post.title,
    description: post.description,
    alternates: {
      canonical: `/blog/${post.slug}`,
      types: { "application/rss+xml": [{ url: "/blog/feed.xml", title: BLOG_INDEX_TITLE }] },
    },
    openGraph: {
      title: post.title,
      description: post.description,
      url: `/blog/${post.slug}`,
      type: "article",
      publishedTime: post.published_at ?? undefined,
      modifiedTime: post.updated_at,
      tags: post.tags,
      ...(post.cover_image_url ? { images: [{ url: post.cover_image_url }] } : {}),
    },
  };
}

export default async function BlogPostPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const data = await getPublishedPostBySlug(slug);
  if (!data) notFound();
  const { post, attachments, related } = data;
  // Pont forum : le fil « Le blog en discussion » de l'article (null tant
  // qu'il n'existe pas — la section propose alors la rubrique).
  const discussion = await getBlogDiscussion(post.id);

  const jsonLd = [
    {
      "@context": "https://schema.org",
      "@type": "Article",
      headline: post.title,
      description: post.description,
      url: `${SITE_URL}/blog/${post.slug}`,
      mainEntityOfPage: `${SITE_URL}/blog/${post.slug}`,
      ...(post.cover_image_url ? { image: post.cover_image_url } : {}),
      datePublished: post.published_at ?? undefined,
      dateModified: post.updated_at,
      wordCount: blogWordCount(post.content_html),
      articleSection: blogCategoryLabel(post.category),
      keywords: post.tags.join(", "),
      author: { "@type": "Organization", name: post.author_name },
      publisher: { "@type": "Organization", name: "Forneria", url: SITE_URL, logo: `${SITE_URL}/Forneria_logo.svg` },
    },
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "Accueil", item: SITE_URL },
        { "@type": "ListItem", position: 2, name: "Blog", item: `${SITE_URL}/blog` },
        {
          "@type": "ListItem",
          position: 3,
          name: blogCategoryLabel(post.category),
          item: `${SITE_URL}/blog/categorie/${post.category}`,
        },
        { "@type": "ListItem", position: 4, name: post.title, item: `${SITE_URL}/blog/${post.slug}` },
      ],
    },
  ];

  return (
    <BlogShell>
      {jsonLd.map((schema, i) => (
        <script key={i} type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(schema) }} />
      ))}
      <div style={{ maxWidth: 760, margin: "0 auto", padding: "36px 20px 0" }}>
        <nav aria-label="Fil d'Ariane" style={{ fontFamily: "var(--font-text)", fontSize: 13, color: "var(--text-muted)" }}>
          <Link href="/" style={{ color: "inherit", textDecoration: "none" }}>Accueil</Link>
          {" › "}
          <Link href="/blog" style={{ color: "inherit", textDecoration: "none" }}>Blog</Link>
          {" › "}
          <Link href={`/blog/categorie/${post.category}`} style={{ color: "inherit", textDecoration: "none" }}>
            {blogCategoryLabel(post.category)}
          </Link>
          {" › "}
          <span style={{ color: "var(--ink-800)" }}>{post.title}</span>
        </nav>

        <header style={{ margin: "22px 0 26px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            {/* La catégorie mène à sa page : le lecteur venu d'une recherche a
                une porte vers le reste du thème, sans redescendre en pied. */}
            <Link
              href={`/blog/categorie/${post.category}`}
              style={{
                fontFamily: "var(--font-display)",
                textTransform: "uppercase",
                letterSpacing: "0.07em",
                fontSize: 11.5,
                fontWeight: 600,
                color: "var(--tomato-700)",
                background: "var(--tomato-50)",
                borderRadius: "var(--radius-xs)",
                padding: "4px 9px",
                textDecoration: "none",
              }}
            >
              {blogCategoryLabel(post.category)}
            </Link>
            <span style={{ fontFamily: "var(--font-text)", fontSize: 13, color: "var(--text-muted)" }}>
              {post.reading_time_minutes} min de lecture
            </span>
          </div>
          <h1 style={{ margin: "14px 0 10px", fontFamily: "var(--font-display)", fontSize: 36, lineHeight: 1.12, color: "var(--ink-900)" }}>
            {post.title}
          </h1>
          <p style={{ margin: "0 0 10px", fontFamily: "var(--font-text)", fontSize: 17, lineHeight: 1.55, color: "var(--text-body)" }}>
            {post.description}
          </p>
          <p style={{ margin: 0, fontFamily: "var(--font-text)", fontSize: 13.5, color: "var(--text-muted)" }}>
            {post.author_name}
            {post.published_at && (
              <>
                {" · "}
                <time dateTime={post.published_at}>publié le {fmtDate(post.published_at)}</time>
              </>
            )}
            {post.updated_at.slice(0, 10) !== (post.published_at ?? "").slice(0, 10) && (
              <> · mis à jour le {fmtDate(post.updated_at)}</>
            )}
          </p>
        </header>

        {post.cover_image_url && (
          <div style={{ position: "relative", aspectRatio: "2 / 1", borderRadius: "var(--radius-md)", overflow: "hidden", marginBottom: 30 }}>
            {/* alt vide = image décorative, ce qu'elle reste tant que personne
                n'a écrit ce qu'elle montre. */}
            <Image
              src={post.cover_image_url}
              alt={post.cover_image_alt}
              fill
              priority
              sizes="(max-width: 800px) 100vw, 720px"
              style={{ objectFit: "cover" }}
            />
          </div>
        )}

        {/* Corps rendu serveur : le texte est dans le HTML initial (SEO). Les
            graphiques sortent du flux HTML pour être redessinés vivants — leurs
            valeurs restent rendues serveur, seul le survol arrive à l'hydratation. */}
        <div className="forn-article">
          {splitArticleForDisplay(post.content_html).map((segment, i) =>
            segment.kind === "chart" ? (
              <BlogChart key={i} input={segment.input} legende={segment.legende} />
            ) : (
              <div
                key={i}
                className="forn-article-part"
                dangerouslySetInnerHTML={{ __html: wrapTablesForDisplay(segment.html) }}
              />
            ),
          )}
        </div>

        <BlogDiscussion discussion={discussion} postTitle={post.title} />

        {attachments.length > 0 && (
          <section style={{ marginTop: 40, padding: "20px 22px", background: "var(--surface-card)", border: "1px solid var(--border-hair)", borderRadius: "var(--radius-md)" }}>
            <h2 style={{ margin: "0 0 12px", fontFamily: "var(--font-display)", textTransform: "uppercase", fontSize: 16, color: "var(--ink-900)" }}>
              Ressources à télécharger
            </h2>
            <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 8 }}>
              {attachments.map((a) => (
                <li key={a.id}>
                  <a
                    href={a.file_url}
                    target="_blank"
                    rel="noreferrer"
                    style={{ display: "inline-flex", alignItems: "center", gap: 8, fontFamily: "var(--font-text)", fontSize: 14.5, color: "var(--tomato-600)", textDecoration: "underline", textUnderlineOffset: 2 }}
                  >
                    <FileText size={15} />
                    {a.display_name}
                    <span style={{ color: "var(--text-muted)", textDecoration: "none" }}>({fmtSize(a.file_size)})</span>
                  </a>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>

      {related.length > 0 && (
        <div style={{ maxWidth: 1080, margin: "0 auto", padding: "56px 20px 0" }}>
          <h2 style={{ margin: "0 0 20px", fontFamily: "var(--font-display)", textTransform: "uppercase", fontSize: 22, color: "var(--ink-900)" }}>
            À lire aussi
          </h2>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(300px, 1fr))", gap: 22 }}>
            {related.map((p) => (
              <BlogCard key={p.id} post={p} />
            ))}
          </div>
        </div>
      )}
    </BlogShell>
  );
}
