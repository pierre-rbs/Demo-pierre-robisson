/**
 * Forneria — la page d'une catégorie du blog.
 *
 * POURQUOI ELLE EXISTE : la catégorie était portée par chaque article (badge,
 * articleSection du JSON-LD) sans qu'aucune page ne la rassemble. Un lecteur
 * venu d'une recherche sur la rentabilité n'avait aucun moyen de voir les
 * autres articles sur la rentabilité, et Google aucune page à classer sur le
 * thème lui-même. Six pages de plus, chacune avec son texte propre.
 *
 * Segment statique « categorie » : Next le sert avant /blog/[slug], donc aucun
 * article ne peut porter ce slug.
 */
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { listPublishedPostsByCategory } from "@/lib/forneria/blog";
import { BLOG_CATEGORIES, blogCategory } from "@/lib/forneria/blog-content";
import { BlogShell } from "@/components/forneria/marketing/BlogShell";
import { BlogCard } from "@/components/forneria/marketing/BlogCard";
import { BlogCategoryNav } from "@/components/forneria/marketing/BlogCategoryNav";

export const revalidate = 3600;

/** Les six catégories sont connues à la compilation : autant les rendre au
 *  build plutôt qu'à la première visite. */
export function generateStaticParams() {
  return BLOG_CATEGORIES.map((c) => ({ categorie: c.value }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ categorie: string }>;
}): Promise<Metadata> {
  const { categorie } = await params;
  const category = blogCategory(categorie);
  if (!category) return { title: "Catégorie introuvable", robots: { index: false, follow: false } };
  const title = `${category.label} — le blog des pizzaiolos`;
  return {
    title,
    description: category.intro,
    alternates: { canonical: `/blog/categorie/${category.value}` },
    openGraph: { title, description: category.intro, url: `/blog/categorie/${category.value}` },
  };
}

export default async function BlogCategoryPage({ params }: { params: Promise<{ categorie: string }> }) {
  const { categorie } = await params;
  const category = blogCategory(categorie);
  if (!category) notFound();

  const posts = await listPublishedPostsByCategory(category.value);
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3100";
  const url = `${siteUrl}/blog/categorie/${category.value}`;

  const jsonLd = [
    {
      "@context": "https://schema.org",
      "@type": "CollectionPage",
      name: `${category.label} — le blog des pizzaiolos`,
      description: category.intro,
      url,
      publisher: { "@type": "Organization", name: "Forneria", url: siteUrl },
    },
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "Accueil", item: siteUrl },
        { "@type": "ListItem", position: 2, name: "Blog", item: `${siteUrl}/blog` },
        { "@type": "ListItem", position: 3, name: category.label, item: url },
      ],
    },
  ];

  return (
    <BlogShell>
      {jsonLd.map((schema, i) => (
        <script key={i} type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(schema) }} />
      ))}
      <div style={{ maxWidth: 1080, margin: "0 auto", padding: "36px 20px 0" }}>
        <nav aria-label="Fil d'Ariane" style={{ fontFamily: "var(--font-text)", fontSize: 13, color: "var(--text-muted)" }}>
          <Link href="/" style={{ color: "inherit", textDecoration: "none" }}>Accueil</Link>
          {" › "}
          <Link href="/blog" style={{ color: "inherit", textDecoration: "none" }}>Blog</Link>
          {" › "}
          <span style={{ color: "var(--ink-800)" }}>{category.label}</span>
        </nav>

        <h1 style={{ margin: "22px 0 0", fontFamily: "var(--font-display)", textTransform: "uppercase", fontSize: 32, lineHeight: 1.15, color: "var(--ink-900)" }}>
          {category.label}
        </h1>
        <p style={{ margin: "12px 0 0", fontFamily: "var(--font-text)", fontSize: 16, lineHeight: 1.6, color: "var(--text-body)", maxWidth: 640 }}>
          {category.intro}
        </p>

        <BlogCategoryNav current={category.value} />

        {posts.length === 0 ? (
          <p style={{ margin: "36px 0 0", fontFamily: "var(--font-text)", fontSize: 15, color: "var(--text-muted)" }}>
            Pas encore d&apos;article dans cette rubrique.{" "}
            <Link href="/blog" style={{ color: "var(--tomato-600)" }}>Voir tous les articles</Link>.
          </p>
        ) : (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(300px, 1fr))", gap: 22, marginTop: 32 }}>
            {posts.map((post) => (
              <BlogCard key={post.id} post={post} />
            ))}
          </div>
        )}
      </div>
    </BlogShell>
  );
}
