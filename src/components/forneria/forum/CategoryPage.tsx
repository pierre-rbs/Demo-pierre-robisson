/**
 * Forneria — la page d'une rubrique, partagée par /forum/[categorie] et
 * /forum/[categorie]/page/[n] : fil d'Ariane, nom, intro, « Nouveau sujet »,
 * la liste (épinglés d'abord) et la pagination. ISR : aucune lecture de
 * cookie ici, la session vit dans les îlots de l'en-tête.
 */
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getCategoryBySlug, listTopics } from "@/lib/forneria/forum";
import { TOPICS_PER_PAGE, categoryPath, forumPath, pageCount, topicMetaDescription } from "@/lib/forneria/forum-content";
import { breadcrumbJsonLd, categoryTitle, forumCategoryJsonLd, jsonLdScript } from "@/lib/forneria/forum-seo";
import { Breadcrumbs } from "./Breadcrumbs";
import { CategoryIcon } from "./CategoryCard";
import { Pagination } from "./Pagination";
import { TopicRow } from "./TopicRow";
import { plural } from "./format";

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3100";

export async function buildCategoryMetadata(slug: string, page: number): Promise<Metadata> {
  const category = await getCategoryBySlug(slug);
  if (!category) return { title: "Rubrique introuvable", robots: { index: false, follow: false } };
  const title = page >= 2 ? `${categoryTitle(category.name)} — page ${page}` : categoryTitle(category.name);
  const description = topicMetaDescription(category.intro, 160);
  const canonical = categoryPath(category.slug, page);
  return {
    title,
    description,
    alternates: { canonical },
    openGraph: { title, description, url: canonical },
  };
}

export async function CategoryPage({ slug, page }: { slug: string; page: number }) {
  const category = await getCategoryBySlug(slug);
  if (!category) notFound();
  const { topics, total } = await listTopics(category.id, page);
  if (page > 1 && topics.length === 0) notFound();
  const pages = pageCount(total, TOPICS_PER_PAGE);
  const now = new Date();

  const jsonLd = [
    forumCategoryJsonLd(SITE_URL, category),
    breadcrumbJsonLd(SITE_URL, [
      { name: "Forum", path: forumPath() },
      { name: category.name, path: categoryPath(category.slug) },
    ]),
  ];

  return (
    <>
      {jsonLd.map((schema, i) => (
        <script key={i} type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdScript(schema) }} />
      ))}
      <div className="forum-wrap" style={{ paddingTop: 28, paddingBottom: 8 }}>
        <Breadcrumbs items={[{ name: "Forum", href: forumPath() }, { name: category.name }]} />

        <header style={{ display: "flex", alignItems: "flex-start", gap: 16, flexWrap: "wrap", marginBottom: 24 }}>
          <div style={{ flex: 1, minWidth: 260 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <span
                style={{
                  width: 44,
                  height: 44,
                  borderRadius: "50%",
                  background: "var(--cream-200)",
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  color: "var(--ink-800)",
                  flex: "none",
                }}
              >
                <CategoryIcon slug={category.slug} size={22} />
              </span>
              <h1 className="forum-h1" style={{ margin: 0, fontSize: "clamp(28px, 3.4vw, 40px)" }}>
                {category.name}
                {page >= 2 && <span style={{ fontWeight: 400, color: "var(--stone-500)" }}> — page {page}</span>}
              </h1>
            </div>
            <p className="forum-lead" style={{ marginTop: 12 }}>{category.intro}</p>
            <p style={{ margin: "10px 0 0", fontSize: 13, color: "var(--stone-500)" }}>
              {total === 0 ? "Aucun sujet pour l'instant." : plural(total, "sujet")}
            </p>
          </div>
          {category.is_locked ? (
            <p style={{ margin: 0, alignSelf: "center", fontSize: 14, color: "var(--stone-500)", maxWidth: 300 }}>
              Les sujets de cette rubrique sont créés automatiquement à chaque article.
            </p>
          ) : (
            <Link href={`/forum/nouveau?categorie=${encodeURIComponent(category.slug)}`} className="forum-btn forum-btn--primary" style={{ alignSelf: "center" }}>
              Nouveau sujet
            </Link>
          )}
        </header>

        {topics.length === 0 ? (
          <div className="forum-nudge" style={{ justifyContent: "space-between" }}>
            <div style={{ flex: 1, minWidth: 240 }}>
              <h2 style={{ margin: "0 0 6px", fontFamily: "var(--font-display)", fontWeight: 500, fontSize: 20, lineHeight: 1.2, color: "var(--ink-900)" }}>
                Le comptoir ouvre : pose la première question
              </h2>
              <p style={{ margin: 0, fontSize: 15, color: "var(--ink-700)" }}>
                {category.is_locked
                  ? "Le premier fil apparaîtra avec le prochain article du blog."
                  : "Ce que tu cherches, un autre pizzaiolo l'a sûrement déjà réglé. Demande-lui."}
              </p>
            </div>
            {!category.is_locked && (
              <Link href={`/forum/nouveau?categorie=${encodeURIComponent(category.slug)}`} className="forum-btn forum-btn--primary">
                Ouvrir le premier sujet
              </Link>
            )}
          </div>
        ) : (
          <div className="forum-card" style={{ overflow: "hidden" }}>
            {topics.map((topic) => (
              <TopicRow key={topic.id} topic={topic} now={now} showCategory={false} />
            ))}
          </div>
        )}

        <Pagination current={page} total={pages} hrefFor={(p) => categoryPath(category.slug, p)} />
      </div>
    </>
  );
}
