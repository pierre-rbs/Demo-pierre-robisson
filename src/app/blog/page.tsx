import type { Metadata } from "next";
import { listPublishedPosts } from "@/lib/forneria/blog";
import {
  BLOG_INDEX_DESCRIPTION as DESCRIPTION,
  BLOG_INDEX_TITLE as TITLE,
} from "@/lib/forneria/blog-content";
import { BlogShell } from "@/components/forneria/marketing/BlogShell";
import { BlogCard } from "@/components/forneria/marketing/BlogCard";
import { BlogCategoryNav } from "@/components/forneria/marketing/BlogCategoryNav";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: {
    canonical: "/blog",
    types: { "application/rss+xml": [{ url: "/blog/feed.xml", title: TITLE }] },
  },
  openGraph: { title: TITLE, description: DESCRIPTION, url: "/blog" },
};

// Lecture en service role (pas de cookies) : la page reste statique, revalidée
// toutes les heures et invalidée à la demande par les actions du blog.
export const revalidate = 3600;

function jsonLd(siteUrl: string) {
  return [
    {
      "@context": "https://schema.org",
      "@type": "CollectionPage",
      name: TITLE,
      description: DESCRIPTION,
      url: `${siteUrl}/blog`,
      publisher: { "@type": "Organization", name: "Forneria", url: siteUrl },
    },
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "Accueil", item: siteUrl },
        { "@type": "ListItem", position: 2, name: "Blog", item: `${siteUrl}/blog` },
      ],
    },
  ];
}

export default async function BlogIndexPage() {
  const posts = await listPublishedPosts();
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3100";
  return (
    <BlogShell>
      {jsonLd(siteUrl).map((schema, i) => (
        <script key={i} type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(schema) }} />
      ))}
      <div style={{ maxWidth: 1080, margin: "0 auto", padding: "44px 20px 0" }}>
        <h1 style={{ margin: 0, fontFamily: "var(--font-display)", textTransform: "uppercase", fontSize: 34, lineHeight: 1.15, color: "var(--ink-900)" }}>
          Le blog des pizzaiolos qui veulent vendre plus
        </h1>
        <p style={{ margin: "12px 0 0", fontFamily: "var(--font-text)", fontSize: 16, lineHeight: 1.6, color: "var(--text-body)", maxWidth: 640 }}>
          Commande en ligne, marketing local, rentabilité : des conseils concrets, sans jargon, écrits pour les indépendants.
        </p>

        <BlogCategoryNav />

        {posts.length === 0 ? (
          <p style={{ margin: "44px 0 0", fontFamily: "var(--font-text)", fontSize: 15, color: "var(--text-muted)" }}>
            Les premiers articles arrivent bientôt.
          </p>
        ) : (
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fill, minmax(300px, 1fr))",
              gap: 22,
              marginTop: 36,
            }}
          >
            {posts.map((post) => (
              <BlogCard key={post.id} post={post} />
            ))}
          </div>
        )}
      </div>
    </BlogShell>
  );
}
