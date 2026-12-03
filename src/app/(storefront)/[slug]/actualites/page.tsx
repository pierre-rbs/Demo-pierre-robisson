import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Instagram, Images, Play } from "lucide-react";
import { TopBar } from "@/components/forneria/storefront/TopBar";
import { Footer } from "@/components/forneria/storefront/Footer";
import { PageHeader } from "@/components/forneria/storefront/PageHeader";
import { PhotoBox } from "@/components/forneria/storefront/PhotoBox";
import { getNews, getPizzeriaBySlug } from "@/lib/forneria/queries";
import { getPage } from "@/lib/forneria/format";
import type { NewsPost, PizzeriaConfig } from "@/lib/forneria/types";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const config = await getPizzeriaBySlug(slug);
  if (!config) return { title: "Introuvable" };
  const P = getPage(config, "actualites") as Record<string, unknown>;
  return { title: `Actualités — ${config.name}`, description: (P.intro as string) || config.intro };
}

const fmtDate = (iso: string) =>
  new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });

export default async function ActualitesPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const config = await getPizzeriaBySlug(slug);
  if (!config) notFound();
  const news = await getNews(config.id);
  // Cohérent avec la nav : le lien « Actualités » n'existe que si has_news.
  if (news.length === 0) notFound();
  const P = getPage(config, "actualites") as Record<string, unknown>;

  return (
    <>
      <TopBar config={config} slug={slug} active="Actualités" />
      <PageHeader config={config} eyebrow={P.eyebrow as string} title={P.title as string} intro={P.intro as string} cover={config.photos?.actualitesHeader} />

      <section style={{ maxWidth: 1120, margin: "0 auto", padding: "clamp(48px,7vw,80px) 20px" }}>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(min(100%,300px),1fr))", gap: "clamp(20px,3vw,28px)" }}>
          {news.map((p) => (
            <NewsCard key={p.id} post={p} config={config} />
          ))}
        </div>

        {config.instagramConnected && config.instagramUsername && (
          <div style={{ marginTop: "clamp(32px,5vw,48px)", textAlign: "center" }}>
            <a
              href={`https://instagram.com/${config.instagramUsername}`}
              target="_blank"
              rel="noopener noreferrer"
              style={{ display: "inline-flex", alignItems: "center", gap: 8, fontFamily: "var(--font-display)", textTransform: "uppercase", letterSpacing: "0.04em", fontWeight: 600, fontSize: 14, color: "var(--tomato-600)", textDecoration: "none" }}
            >
              <Instagram size={17} /> Suis-nous sur Instagram — @{config.instagramUsername}
            </a>
          </div>
        )}
      </section>

      <Footer config={config} slug={slug} />
    </>
  );
}

function NewsCard({ post, config }: { post: NewsPost; config: PizzeriaConfig }) {
  const isInsta = post.source === "instagram";
  const body = (
    <div
      style={{
        background: "var(--surface-card)",
        border: "1px solid var(--border-hair)",
        borderRadius: "var(--radius-md)",
        boxShadow: "var(--shadow-sm)",
        overflow: "hidden",
        display: "flex",
        flexDirection: "column",
        height: "100%",
      }}
    >
      <div style={{ position: "relative" }}>
        {post.imageUrl ? (
          // Pas de next/image sur la vitrine (pattern equipe) : ratio fixe, cadrage identique partout.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={post.imageUrl} alt={post.title || "Actualité"} style={{ width: "100%", aspectRatio: "1 / 1", objectFit: "cover", display: "block" }} />
        ) : (
          <PhotoBox config={config} k={`news-${post.id}`} radius={0} initial={(post.title || "A").charAt(0)} style={{ aspectRatio: "1 / 1" }} />
        )}
        {isInsta && (
          <span
            style={{ position: "absolute", top: 12, right: 12, display: "inline-flex", alignItems: "center", gap: 5, background: "rgba(20,14,10,0.62)", color: "#fff", borderRadius: "var(--radius-pill)", padding: "5px 10px", fontFamily: "var(--font-text)", fontSize: 12, fontWeight: 600 }}
          >
            {post.instagramMediaType === "VIDEO" ? <Play size={13} /> : post.instagramMediaType === "CAROUSEL_ALBUM" ? <Images size={13} /> : <Instagram size={13} />}
            Instagram
          </span>
        )}
      </div>
      <div style={{ padding: "18px 18px 20px", display: "flex", flexDirection: "column", gap: 8, flex: 1 }}>
        <div style={{ fontFamily: "var(--font-text)", fontSize: 12.5, color: "var(--text-muted)" }}>{fmtDate(post.postedAt)}</div>
        {post.title && (
          <h3 style={{ margin: 0, fontFamily: "var(--font-display)", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.01em", fontSize: 20, color: "var(--ink-900)" }}>{post.title}</h3>
        )}
        {post.body && (
          <p style={{ margin: 0, fontFamily: "var(--font-text)", fontSize: 14.5, lineHeight: 1.6, color: "var(--text-muted)", overflow: "hidden", display: "-webkit-box", WebkitLineClamp: 4, WebkitBoxOrient: "vertical" }}>
            {post.body}
          </p>
        )}
        {isInsta && post.instagramPermalink && (
          <span style={{ marginTop: "auto", paddingTop: 6, fontFamily: "var(--font-text)", fontSize: 13, fontWeight: 600, color: "var(--tomato-600)" }}>
            Voir sur Instagram →
          </span>
        )}
      </div>
    </div>
  );

  // La card d'un post Instagram est entièrement cliquable vers le post
  // (indispensable pour les vidéos : on n'affiche que la vignette).
  if (isInsta && post.instagramPermalink) {
    return (
      <a href={post.instagramPermalink} target="_blank" rel="noopener noreferrer" style={{ textDecoration: "none", display: "block" }}>
        {body}
      </a>
    );
  }
  return body;
}
