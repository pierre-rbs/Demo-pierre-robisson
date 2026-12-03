import type { Metadata } from "next";
import Link from "next/link";
import { CheckCircle2, MessagesSquare } from "lucide-react";
import { searchForum } from "@/lib/forneria/forum";
import { SEARCH_PER_PAGE, pageCount, relativeDateFr, searchPath, topicMetaDescription, topicPath } from "@/lib/forneria/forum-content";
import { Breadcrumbs } from "@/components/forneria/forum/Breadcrumbs";
import { Pagination } from "@/components/forneria/forum/Pagination";
import { SearchForm } from "@/components/forneria/forum/SearchForm";
import { ComptoirAnswer } from "@/components/forneria/forum/ComptoirAnswer";
import { fmtInt, plural } from "@/components/forneria/forum/format";

/**
 * Forneria — la recherche du forum. Page dynamique (query string), jamais
 * indexée : les résultats vivent ici, les sujets ont leur propre page.
 */
export const metadata: Metadata = {
  title: "Recherche",
  robots: { index: false, follow: true },
};

export default async function ForumSearchPage({ searchParams }: { searchParams: Promise<{ q?: string; page?: string }> }) {
  const sp = await searchParams;
  const q = (sp.q ?? "").trim().slice(0, 120);
  const page = Math.max(1, Math.min(100, Number.parseInt(sp.page ?? "1", 10) || 1));
  const { hits, total } = q.length >= 2 ? await searchForum(q, page) : { hits: [], total: 0 };
  const pages = pageCount(total, SEARCH_PER_PAGE);
  const now = new Date();
  const hrefFor = (p: number) => (p > 1 ? `${searchPath(q)}&page=${p}` : searchPath(q));

  return (
    <div className="forum-wrap forum-wrap--narrow" style={{ paddingTop: 28 }}>
      <Breadcrumbs items={[{ name: "Forum", href: "/forum" }, { name: "Recherche" }]} />
      <h1 className="forum-topic-title" style={{ marginBottom: 16 }}>
        {q ? (
          <>
            Résultats pour « {q} »
          </>
        ) : (
          "Chercher dans le forum"
        )}
      </h1>
      <SearchForm defaultValue={q} style={{ marginBottom: 24 }} />
      {page === 1 && q.length >= 2 && <ComptoirAnswer key={q} question={q} hasResults={hits.length > 0} />}

      {q.length < 2 ? (
        <p style={{ margin: 0, fontSize: 15, color: "var(--stone-500)" }}>Deux caractères au moins. Un mot du métier suffit souvent : « levain », « Uber », « PMS ».</p>
      ) : hits.length === 0 ? (
        <div className="forum-nudge" style={{ justifyContent: "space-between" }}>
          <div style={{ flex: 1, minWidth: 240 }}>
            <h2 style={{ margin: "0 0 6px", fontFamily: "var(--font-display)", fontWeight: 500, fontSize: 20, lineHeight: 1.2, color: "var(--ink-900)" }}>
              Aucun résultat
            </h2>
            <p style={{ margin: 0, fontSize: 15, color: "var(--ink-700)" }}>
              Personne n&apos;a encore parlé de ça au comptoir. Pose la question : tu auras sûrement une réponse, et le prochain la trouvera.
            </p>
          </div>
          <Link href="/forum/nouveau" className="forum-btn forum-btn--primary">
            Poser la question
          </Link>
        </div>
      ) : (
        <>
          <p style={{ margin: "0 0 12px", fontSize: 13, color: "var(--stone-500)" }}>
            {plural(total, "sujet")}
            {pages > 1 ? ` · page ${page} sur ${pages}` : ""}
          </p>
          <div className="forum-card" style={{ overflow: "hidden" }}>
            {hits.map((hit) => {
              const href = topicPath(hit.topic.category?.slug ?? "", hit.topic.slug, undefined, hit.postId ?? undefined);
              return (
                <Link key={hit.topic.id} href={href} className="forum-row" style={{ gridTemplateColumns: "minmax(0, 1fr) auto" }}>
                  <span style={{ display: "flex", flexDirection: "column", gap: 6, minWidth: 0 }}>
                    <span className="forum-row-title">{hit.topic.title}</span>
                    {hit.excerpt && (
                      <span style={{ fontSize: 14, lineHeight: 1.5, color: "var(--ink-700)" }}>{topicMetaDescription(hit.excerpt, 180)}</span>
                    )}
                    <span className="forum-row-meta">
                      {hit.topic.category && <span className="forum-chip">{hit.topic.category.name}</span>}
                      <span>dernier message {relativeDateFr(hit.topic.last_post_at, now)}</span>
                      {hit.postId && <span>· dans une réponse</span>}
                      {hit.topic.accepted_post_id && (
                        <span className="forum-flag forum-flag--ok">
                          <CheckCircle2 size={14} aria-hidden />
                          Résolu
                        </span>
                      )}
                    </span>
                  </span>
                  <span className="forum-replies" aria-label={`${fmtInt(hit.topic.replies_count)} réponses`}>
                    <MessagesSquare size={14} aria-hidden />
                    {fmtInt(hit.topic.replies_count)}
                  </span>
                </Link>
              );
            })}
          </div>
          <Pagination current={page} total={pages} hrefFor={hrefFor} />
        </>
      )}
    </div>
  );
}
