"use client";
/**
 * Forneria — liste des articles du blog plateforme (super admin). Filtres par
 * statut, actions rapides publier/dépublier/supprimer ; l'édition se fait sur
 * /dashboard/blog/[id].
 */
import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ExternalLink, Pencil, Plus, Trash2 } from "lucide-react";
import { Badge, Button, Card } from "../../ui";
import { blogCategoryLabel } from "@/lib/forneria/blog-content";
import { cancelBlogPostSchedule, deleteBlogPost, setBlogPostStatus } from "@/lib/forneria/actions/blog";
import type { BlogPostRow } from "@/lib/forneria/blog";

type Filter = "all" | "published" | "scheduled" | "draft";

const fmtDate = (iso: string) =>
  new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });

const fmtDateTime = (iso: string) =>
  new Date(iso).toLocaleString("fr-FR", { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" });

export function BlogAdminList({ posts }: { posts: BlogPostRow[] }) {
  const router = useRouter();
  const [filter, setFilter] = React.useState<Filter>("all");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const published = posts.filter((p) => p.status === "published");
  const scheduled = posts.filter((p) => p.status === "scheduled");
  const drafts = posts.filter((p) => p.status === "draft");
  const shown = filter === "published" ? published : filter === "scheduled" ? scheduled : filter === "draft" ? drafts : posts;

  const run = async (fn: () => Promise<{ ok: boolean } & { error?: string }>) => {
    setBusy(true);
    setError(null);
    const res = await fn();
    setBusy(false);
    if (!res.ok) setError(res.error || "Une erreur est survenue.");
    else router.refresh();
  };

  const filters: { value: Filter; label: string }[] = [
    { value: "all", label: `Tous (${posts.length})` },
    { value: "published", label: `Publiés (${published.length})` },
    { value: "scheduled", label: `Programmés (${scheduled.length})` },
    { value: "draft", label: `Brouillons (${drafts.length})` },
  ];

  return (
    <div>
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", marginBottom: 18, gap: 16, flexWrap: "wrap" }}>
        <div>
          <h2 style={{ margin: 0, fontFamily: "var(--font-display)", textTransform: "uppercase", fontSize: 24, color: "var(--ink-900)" }}>Blog</h2>
          <p style={{ margin: "4px 0 0", fontFamily: "var(--font-text)", fontSize: 13.5, color: "var(--text-muted)" }}>
            Les articles publiés sur forneria.fr/blog — le canal SEO qui amène des pizzaiolos.
          </p>
        </div>
        <Link href="/dashboard/blog/new" style={{ textDecoration: "none" }}>
          <Button variant="primary" iconLeft={<Plus size={15} />}>Nouvel article</Button>
        </Link>
      </div>

      <div style={{ display: "flex", gap: 8, marginBottom: 14, flexWrap: "wrap" }}>
        {filters.map((f) => (
          <button
            key={f.value}
            type="button"
            onClick={() => setFilter(f.value)}
            style={{
              border: "1px solid var(--border-strong)",
              borderRadius: 999,
              padding: "6px 14px",
              fontFamily: "var(--font-text)",
              fontSize: 13,
              fontWeight: 600,
              cursor: "pointer",
              background: filter === f.value ? "var(--ink-900)" : "var(--surface-card)",
              color: filter === f.value ? "var(--cream-100)" : "var(--ink-700)",
            }}
          >
            {f.label}
          </button>
        ))}
      </div>

      {error && <p style={{ margin: "0 0 14px", fontFamily: "var(--font-text)", fontSize: 13.5, color: "var(--tomato-600)" }}>{error}</p>}

      {shown.length === 0 ? (
        <Card padding="lg">
          <p style={{ margin: 0, fontFamily: "var(--font-text)", fontSize: 14, color: "var(--text-muted)" }}>
            Aucun article pour l&apos;instant. Écris le premier : un conseil concret pour pizzaiolo, 800 mots, un H2 ou deux.
          </p>
        </Card>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {shown.map((post) => (
            <Card key={post.id} padding="sm" style={{ display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
              <div style={{ flex: 1, minWidth: 220 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <span style={{ fontFamily: "var(--font-text)", fontWeight: 700, fontSize: 15, color: "var(--ink-900)" }}>{post.title}</span>
                  <Badge tone={post.status === "published" ? "basil" : post.status === "scheduled" ? "tomato" : "amber"}>
                    {post.status === "published" ? "Publié" : post.status === "scheduled" ? "Programmé" : "Brouillon"}
                  </Badge>
                </div>
                <div style={{ marginTop: 3, fontFamily: "var(--font-text)", fontSize: 12.5, color: "var(--text-muted)" }}>
                  /blog/{post.slug} · {blogCategoryLabel(post.category)} ·{" "}
                  {post.status === "published" && post.published_at
                    ? `publié le ${fmtDate(post.published_at)}`
                    : post.status === "scheduled" && post.scheduled_at
                      ? `publication le ${fmtDateTime(post.scheduled_at)}`
                      : `modifié le ${fmtDate(post.updated_at)}`}
                </div>
              </div>
              <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                {post.status === "published" && (
                  <a href={`/blog/${post.slug}`} target="_blank" rel="noreferrer" style={{ textDecoration: "none" }}>
                    <Button variant="ghost" size="sm" iconLeft={<ExternalLink size={14} />}>Voir</Button>
                  </a>
                )}
                <Link href={`/dashboard/blog/${post.id}`} style={{ textDecoration: "none" }}>
                  <Button variant="outline" size="sm" iconLeft={<Pencil size={14} />}>Modifier</Button>
                </Link>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={busy}
                  onClick={() => run(() => setBlogPostStatus(post.id, post.status === "published" ? "draft" : "published"))}
                >
                  {post.status === "published" ? "Dépublier" : post.status === "scheduled" ? "Publier maintenant" : "Publier"}
                </Button>
                {post.status === "scheduled" && (
                  <Button variant="ghost" size="sm" disabled={busy} onClick={() => run(() => cancelBlogPostSchedule(post.id))}>
                    Annuler
                  </Button>
                )}
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={busy}
                  iconLeft={<Trash2 size={14} />}
                  onClick={() => {
                    if (window.confirm(`Supprimer « ${post.title} » ? Cette action est définitive.`)) {
                      void run(() => deleteBlogPost(post.id));
                    }
                  }}
                >
                  Supprimer
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
