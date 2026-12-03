/**
 * Forneria — « À lire sur le blog » : le pont du forum vers les articles.
 * Deux formes : `rows`, des lignes compactes pour la colonne du hub ; `cards`,
 * deux cartes avec icône sous un sujet (l'article qui répond mieux que le
 * fil). Compact volontairement — BlogCard, avec sa couverture, pèserait trop.
 */
import Link from "next/link";
import { BookOpen } from "lucide-react";
import type { BlogPostRow } from "@/lib/forneria/blog";
import { SectionEyebrow } from "./SectionEyebrow";

export function BlogStrip({ posts, layout }: { posts: BlogPostRow[]; layout: "rows" | "cards" }) {
  if (posts.length === 0) return null;
  if (layout === "rows") {
    return (
      <>
        {posts.map((post) => (
          <Link key={post.id} href={`/blog/${post.slug}`} className="forum-mini">
            <b>{post.title}</b>
            <span>{post.reading_time_minutes} min de lecture</span>
          </Link>
        ))}
      </>
    );
  }
  return (
    <section style={{ marginTop: 36 }} aria-labelledby="forum-blogstrip">
      <SectionEyebrow id="forum-blogstrip" style={{ marginBottom: 12 }}>
        À lire sur le blog
      </SectionEyebrow>
      <div className="forum-grid2">
        {posts.map((post) => (
          <Link key={post.id} href={`/blog/${post.slug}`} className="forum-card forum-card-link forum-art">
            <span
              style={{
                width: 36,
                height: 36,
                borderRadius: "50%",
                background: "var(--cream-200)",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                color: "var(--ink-800)",
                flex: "none",
              }}
            >
              <BookOpen size={18} aria-hidden />
            </span>
            <span style={{ minWidth: 0 }}>
              <b>{post.title}</b>
              <span style={{ display: "block", fontSize: 13, color: "var(--stone-500)", marginTop: 4 }}>
                {post.reading_time_minutes} min de lecture
              </span>
            </span>
          </Link>
        ))}
      </div>
    </section>
  );
}
