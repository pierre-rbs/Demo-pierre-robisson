/**
 * Forneria — la barre des rubriques du blog, partagée par l'index et les pages
 * de catégorie. Server component : six liens en dur, aucun état.
 *
 * C'est le maillage qui manquait le plus : sans elle, chaque page de catégorie
 * serait une impasse que seul le sitemap connaît.
 */
import Link from "next/link";
import { BLOG_CATEGORIES } from "@/lib/forneria/blog-content";

const pill = (active: boolean) => ({
  fontFamily: "var(--font-text)",
  fontSize: 13.5,
  fontWeight: 600,
  textDecoration: "none",
  padding: "6px 12px",
  borderRadius: "var(--radius-pill)",
  border: "1px solid var(--border-hair)",
  color: active ? "var(--cream-50)" : "var(--text-body)",
  background: active ? "var(--ink-900)" : "var(--surface-card)",
});

export function BlogCategoryNav({ current }: { current?: string }) {
  return (
    <nav aria-label="Rubriques du blog" style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 26 }}>
      <Link href="/blog" aria-current={current ? undefined : "page"} style={pill(!current)}>
        Tous
      </Link>
      {BLOG_CATEGORIES.map((c) => (
        <Link
          key={c.value}
          href={`/blog/categorie/${c.value}`}
          aria-current={c.value === current ? "page" : undefined}
          style={pill(c.value === current)}
        >
          {c.label}
        </Link>
      ))}
    </nav>
  );
}
