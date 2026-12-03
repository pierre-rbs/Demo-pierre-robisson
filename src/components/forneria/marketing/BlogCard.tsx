/**
 * Forneria — card d'un article sur l'index /blog et dans « À lire aussi ».
 * Server component : lien plein-carte, cover next/image ou aplat dégradé.
 */
import Image from "next/image";
import Link from "next/link";
import type { BlogPostRow } from "@/lib/forneria/blog";
import { blogCategoryLabel } from "@/lib/forneria/blog-content";

const fmtDate = (iso: string) =>
  new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });

export function BlogCard({ post }: { post: BlogPostRow }) {
  return (
    <article
      style={{
        position: "relative",
        background: "var(--surface-card)",
        border: "1px solid var(--border-hair)",
        borderRadius: "var(--radius-md)",
        boxShadow: "var(--shadow-sm)",
        overflow: "hidden",
        display: "flex",
        flexDirection: "column",
      }}
    >
      <div style={{ position: "relative", aspectRatio: "2 / 1", background: "linear-gradient(135deg, var(--tomato-500), var(--amber-400))" }}>
        {/* alt vide de propos délibéré : le titre de l'article est juste
            dessous et porte déjà l'information. Le texte alternatif de la
            couverture (cover_image_alt) sert la page de l'article, où
            l'illustration est en grand et sans titre à côté d'elle. */}
        {post.cover_image_url && (
          <Image
            src={post.cover_image_url}
            alt=""
            fill
            sizes="(max-width: 720px) 100vw, 340px"
            style={{ objectFit: "cover" }}
          />
        )}
        <span
          style={{
            position: "absolute",
            top: 10,
            left: 10,
            fontFamily: "var(--font-display)",
            textTransform: "uppercase",
            letterSpacing: "0.07em",
            fontSize: 11,
            fontWeight: 600,
            color: "var(--ink-900)",
            background: "var(--cream-50)",
            borderRadius: "var(--radius-xs)",
            padding: "4px 9px",
          }}
        >
          {blogCategoryLabel(post.category)}
        </span>
      </div>
      <div style={{ padding: "16px 18px 18px", display: "flex", flexDirection: "column", gap: 8, flex: 1 }}>
        <span style={{ fontFamily: "var(--font-text)", fontSize: 12.5, color: "var(--text-muted)" }}>
          {post.published_at ? fmtDate(post.published_at) : ""} · {post.reading_time_minutes} min de lecture
        </span>
        <h3 style={{ margin: 0, fontFamily: "var(--font-display)", fontSize: 19, lineHeight: 1.25, color: "var(--ink-900)" }}>
          <Link href={`/blog/${post.slug}`} style={{ color: "inherit", textDecoration: "none" }}>
            {/* Lien plein-carte. */}
            <span style={{ position: "absolute", inset: 0 }} aria-hidden />
            {post.title}
          </Link>
        </h3>
        <p
          style={{
            margin: 0,
            fontFamily: "var(--font-text)",
            fontSize: 14,
            lineHeight: 1.55,
            color: "var(--text-body)",
            display: "-webkit-box",
            WebkitLineClamp: 3,
            WebkitBoxOrient: "vertical",
            overflow: "hidden",
          }}
        >
          {post.description}
        </p>
      </div>
    </article>
  );
}
