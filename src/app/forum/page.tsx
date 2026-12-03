import type { Metadata } from "next";
import Link from "next/link";
import { listLatestPublishedPosts } from "@/lib/forneria/blog";
import {
  forumStats,
  listCategories,
  listCategoryRecentMembers,
  listLatestTopics,
  listRecentMembers,
  listUnansweredTopics,
} from "@/lib/forneria/forum";
import { FORUM_DESCRIPTION, FORUM_H1, FORUM_SECTIONS, FORUM_TITLE, forumPath, memberPath } from "@/lib/forneria/forum-content";
import { breadcrumbJsonLd, forumHubJsonLd, jsonLdScript } from "@/lib/forneria/forum-seo";
import { BlogStrip } from "@/components/forneria/forum/BlogStrip";
import { CategoryCard } from "@/components/forneria/forum/CategoryCard";
import { JobsTile } from "@/components/forneria/forum/JobsTile";
import { MemberAvatar } from "@/components/forneria/forum/MemberAvatar";
import { SearchForm } from "@/components/forneria/forum/SearchForm";
import { SectionEyebrow } from "@/components/forneria/forum/SectionEyebrow";
import { TopicRow } from "@/components/forneria/forum/TopicRow";
import { fmtInt } from "@/components/forneria/forum/format";

export const metadata: Metadata = {
  title: FORUM_TITLE,
  description: FORUM_DESCRIPTION,
  alternates: {
    canonical: "/forum",
    types: { "application/rss+xml": [{ url: "/forum/feed.xml", title: FORUM_TITLE }] },
  },
  openGraph: { title: FORUM_TITLE, description: FORUM_DESCRIPTION, url: "/forum" },
};

// Lecture en service role (pas de cookies) : le hub reste statique, revalidé
// toutes les heures et invalidé à la demande par les actions du forum.
export const revalidate = 3600;

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3100";

function SideCard({ title, children, tint }: { title: string; children: React.ReactNode; tint?: React.ReactNode }) {
  return (
    <div className="forum-card" style={{ overflow: "hidden" }}>
      <div style={{ padding: "14px 18px", borderBottom: "1px solid var(--stone-100)", display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 8 }}>
        <h3 style={{ margin: 0, fontFamily: "var(--font-display)", fontWeight: 500, fontSize: 16, lineHeight: 1.2, textTransform: "uppercase", letterSpacing: "0.04em", color: "var(--ink-900)" }}>
          {title}
        </h3>
        {tint}
      </div>
      <div style={{ padding: "6px 18px 14px" }}>{children}</div>
    </div>
  );
}

export default async function ForumHubPage() {
  const [stats, categories, recentByCategory, latest, unanswered, members, blogPosts] = await Promise.all([
    forumStats(),
    listCategories(),
    listCategoryRecentMembers(),
    listLatestTopics(10),
    listUnansweredTopics(5),
    listRecentMembers(8),
    listLatestPublishedPosts(3),
  ]);
  const now = new Date();
  const sections = FORUM_SECTIONS.map((s) => ({ ...s, categories: categories.filter((c) => c.section === s.value) })).filter(
    (s) => s.categories.length > 0,
  );
  const jsonLd = [forumHubJsonLd(SITE_URL), breadcrumbJsonLd(SITE_URL, [{ name: "Forum", path: forumPath() }])];

  return (
    <>
      {jsonLd.map((schema, i) => (
        <script key={i} type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdScript(schema) }} />
      ))}

      <section className="forum-band">
        <div className="forum-wrap">
          <p className="forum-eyebrow forum-eyebrow--accent">Entraide entre pizzaiolos</p>
          <h1 className="forum-h1">{FORUM_H1}</h1>
          <p className="forum-lead">
            Pose ta question, partage ton expérience, trouve un four d&apos;occasion ou un pizzaiolo à embaucher. Gratuit, sans pub, tenu par Forneria.
          </p>
          <SearchForm style={{ marginTop: 28 }} />
          <div className="forum-counters">
            <div>
              <b>{fmtInt(stats.topics)}</b>
              <span>{stats.topics > 1 ? "sujets" : "sujet"}</span>
            </div>
            <div>
              <b>{fmtInt(stats.posts)}</b>
              <span>{stats.posts > 1 ? "réponses" : "réponse"}</span>
            </div>
            <div>
              <b>{fmtInt(stats.members)}</b>
              <span>{stats.members > 1 ? "membres" : "membre"}</span>
            </div>
          </div>
        </div>
      </section>

      <div className="forum-wrap" style={{ paddingTop: 44, paddingBottom: 8 }}>
        {sections.map((section) => (
          <section key={section.value} style={{ marginBottom: 32 }} aria-labelledby={`forum-section-${section.value}`}>
            <SectionEyebrow id={`forum-section-${section.value}`}>{section.label}</SectionEyebrow>
            <div className="forum-grid3">
              {section.categories.map((category) => (
                <CategoryCard key={category.id} category={category} members={recentByCategory[category.id] ?? []} now={now} />
              ))}
            </div>
          </section>
        ))}
      </div>

      <div className="forum-wrap forum-cols">
        <div>
          <div style={{ display: "flex", alignItems: "baseline", gap: 16, marginBottom: 14, flexWrap: "wrap" }}>
            <h2 className="forum-sec-title">Dernières discussions</h2>
          </div>
          {latest.length === 0 ? (
            <div className="forum-nudge" style={{ justifyContent: "space-between" }}>
              <div style={{ flex: 1, minWidth: 240 }}>
                <h3 style={{ margin: "0 0 6px", fontFamily: "var(--font-display)", fontWeight: 500, fontSize: 20, lineHeight: 1.2, color: "var(--ink-900)" }}>
                  Le comptoir ouvre : pose la première question
                </h3>
                <p style={{ margin: 0, fontSize: 15, color: "var(--ink-700)" }}>Four, farine, prix de revient, plateformes : ce qui te bloque aujourd&apos;hui, quelqu&apos;un l&apos;a réglé hier.</p>
              </div>
              <Link href="/forum/nouveau" className="forum-btn forum-btn--primary">
                Poser une question
              </Link>
            </div>
          ) : (
            <div className="forum-card" style={{ overflow: "hidden" }}>
              {latest.map((topic) => (
                <TopicRow key={topic.id} topic={topic} now={now} />
              ))}
            </div>
          )}

          {unanswered.length > 0 && (
            <div style={{ marginTop: 32 }}>
              <div style={{ display: "flex", alignItems: "baseline", gap: 12, marginBottom: 14, flexWrap: "wrap" }}>
                <h2 className="forum-sec-title">Questions sans réponse</h2>
                <span style={{ fontSize: 13, color: "var(--stone-500)" }}>Tu as la réponse ? C&apos;est ici qu&apos;on a besoin de toi.</span>
              </div>
              <div className="forum-card" style={{ overflow: "hidden" }}>
                {unanswered.map((topic) => (
                  <TopicRow key={topic.id} topic={topic} now={now} />
                ))}
              </div>
            </div>
          )}
        </div>

        <aside style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <JobsTile />

          {blogPosts.length > 0 && (
            <SideCard title="À lire sur le blog">
              <BlogStrip posts={blogPosts} layout="rows" />
            </SideCard>
          )}

          <SideCard title="Nouveaux membres">
            {members.length === 0 ? (
              <p style={{ margin: "12px 0 4px", fontSize: 14, color: "var(--stone-500)" }}>Les premiers arrivent. Sois du nombre.</p>
            ) : (
              <div className="forum-members">
                {members.map((m) => (
                  <Link key={m.id} href={memberPath(m.username)} className="forum-member">
                    <MemberAvatar member={m} size={24} />
                    <span>{m.username}</span>
                  </Link>
                ))}
              </div>
            )}
          </SideCard>

          <SideCard title="La charte en trois lignes">
            <ul className="forum-charte">
              <li>On parle métier, on se respecte.</li>
              <li>Pas de pub déguisée : un fournisseur se présente comme tel.</li>
              <li>Ce qui se dit au comptoir reste public : pas d&apos;infos perso.</li>
            </ul>
            <div style={{ display: "flex", paddingTop: 10, borderTop: "1px solid var(--stone-100)", fontSize: 14 }}>
              <Link href="/forum/charte" className="forum-link">
                Lire la charte →
              </Link>
            </div>
          </SideCard>
        </aside>
      </div>
    </>
  );
}
