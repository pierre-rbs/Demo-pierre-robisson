"use client";
/**
 * Forneria — formulaire d'édition d'un article de blog plateforme. Slug
 * auto-généré depuis le titre (toute édition manuelle fige la synchro),
 * compteurs SEO live, cover uploadée depuis le navigateur, corps en
 * BlogEditor (TipTap), analyse SEO et pièces jointes en colonne latérale,
 * prévisualisation in-place au rendu public (.forn-article).
 */
import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Eye, ImagePlus, Pencil, Plus, X } from "lucide-react";
import { Badge, Button, Card, Input, Select, Textarea } from "../../ui";
import { BlogEditor } from "./BlogEditor";
import { BlogCoverAi } from "./BlogCoverAi";
import { BlogSeoPanel } from "./BlogSeoPanel";
import { BlogAttachmentManager } from "./BlogAttachmentManager";
import { uploadImage } from "@/lib/forneria/upload";
import { slugify } from "@/lib/forneria/slug";
import { BLOG_CATEGORIES, blogCategoryLabel, readingTimeMinutes, splitArticleForDisplay } from "@/lib/forneria/blog-content";
import { BlogChart } from "@/components/forneria/marketing/BlogChart";
import { cancelBlogPostSchedule, createBlogPost, scheduleBlogPost, setBlogPostStatus, updateBlogPost, type BlogPostInput } from "@/lib/forneria/actions/blog";
import type { BlogAttachmentRow, BlogPostRow } from "@/lib/forneria/blog";

const fmtDate = (iso: string) =>
  new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });

const fmtDateTime = (iso: string) =>
  new Date(iso).toLocaleString("fr-FR", { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" });

/** ISO → valeur d'un <input type="datetime-local"> (heure locale). */
const toLocalInput = (iso: string) => {
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};

/** Compteur de caractères avec zone cible SEO (vert dans la cible). */
function Counter({ length, min, max }: { length: number; min: number; max: number }) {
  const ok = length >= min && length <= max;
  return (
    <span style={{ color: ok ? "var(--basil-600)" : "var(--text-muted)" }}>
      {length} caractère{length > 1 ? "s" : ""} — idéalement entre {min} et {max}
    </span>
  );
}

export function BlogPostForm({
  post,
  attachments,
  publishedPosts,
}: {
  post: BlogPostRow | null;
  attachments: BlogAttachmentRow[];
  /** Articles publiés (hors article courant) pour le sélecteur « À lire aussi ». */
  publishedPosts: { slug: string; title: string }[];
}) {
  const router = useRouter();
  const isNew = post === null;

  const [title, setTitle] = React.useState(post?.title ?? "");
  const [slug, setSlug] = React.useState(post?.slug ?? "");
  const [slugManual, setSlugManual] = React.useState(!isNew);
  const [description, setDescription] = React.useState(post?.description ?? "");
  const [contentHtml, setContentHtml] = React.useState(post?.content_html ?? "");
  const [coverImageUrl, setCoverImageUrl] = React.useState<string | null>(post?.cover_image_url ?? null);
  const [coverImageAlt, setCoverImageAlt] = React.useState(post?.cover_image_alt ?? "");
  const [category, setCategory] = React.useState(post?.category ?? "gestion");
  const [tags, setTags] = React.useState<string[]>(post?.tags ?? []);
  const [tagInput, setTagInput] = React.useState("");
  const [authorName, setAuthorName] = React.useState(post?.author_name ?? "L'équipe Forneria");
  const [relatedSlugs, setRelatedSlugs] = React.useState<string[]>(post?.related_slugs ?? []);

  const [scheduleAt, setScheduleAt] = React.useState(post?.scheduled_at ? toLocalInput(post.scheduled_at) : "");
  const [preview, setPreview] = React.useState(false);
  const [coverBusy, setCoverBusy] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const coverRef = React.useRef<HTMLInputElement>(null);

  // Slug synchronisé sur le titre tant qu'il n'a pas été édité à la main.
  React.useEffect(() => {
    if (!slugManual) setSlug(slugify(title));
  }, [title, slugManual]);

  const input: BlogPostInput = { title, slug, description, contentHtml, coverImageUrl, coverImageAlt, category, tags, authorName, relatedSlugs };

  function addTag() {
    const tag = tagInput.trim().toLowerCase();
    if (tag && !tags.includes(tag)) setTags([...tags, tag]);
    setTagInput("");
  }

  async function uploadCover(file: File) {
    setCoverBusy(true);
    setError(null);
    try {
      const url = await uploadImage(file, "platform/blog", 1600);
      if (url) setCoverImageUrl(url);
      else setError("Image de couverture impossible à envoyer (SVG non accepté).");
    } finally {
      setCoverBusy(false);
    }
  }

  /** Crée ou met à jour l'article, renvoie son id (null si erreur affichée). */
  async function persist(): Promise<string | null> {
    if (!title.trim()) {
      setError("Le titre est obligatoire.");
      return null;
    }
    if (!slug.trim()) {
      setError("Le slug est obligatoire.");
      return null;
    }
    if (!description.trim()) {
      setError("La méta-description est obligatoire.");
      return null;
    }
    setError(null);
    const res = isNew ? await createBlogPost(input) : await updateBlogPost(post.id, input);
    if (!res.ok) {
      setError(res.error);
      return null;
    }
    return isNew ? res.id! : post.id;
  }

  async function save(publish: boolean) {
    setBusy(true);
    const id = await persist();
    if (!id) return setBusy(false);
    if (publish) {
      const pub = await setBlogPostStatus(id, "published");
      if (!pub.ok) {
        setBusy(false);
        return setError(pub.error);
      }
    }
    setBusy(false);
    if (isNew) router.replace(`/dashboard/blog/${id}`);
    router.refresh();
  }

  async function schedule() {
    if (!scheduleAt) return setError("Choisis une date et une heure de publication.");
    setBusy(true);
    const id = await persist();
    if (!id) return setBusy(false);
    const res = await scheduleBlogPost(id, new Date(scheduleAt).toISOString());
    setBusy(false);
    if (!res.ok) return setError(res.error);
    if (isNew) router.replace(`/dashboard/blog/${id}`);
    router.refresh();
  }

  const status = post?.status ?? "draft";
  const readingTime = readingTimeMinutes(contentHtml);

  return (
    <div>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 18, gap: 12, flexWrap: "wrap" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <Link href="/dashboard/blog" style={{ textDecoration: "none" }}>
            <Button variant="ghost" size="sm" iconLeft={<ArrowLeft size={14} />}>Retour</Button>
          </Link>
          <h2 style={{ margin: 0, fontFamily: "var(--font-display)", textTransform: "uppercase", fontSize: 20, color: "var(--ink-900)" }}>
            {isNew ? "Nouvel article" : "Modifier l'article"}
          </h2>
          <Badge tone={status === "published" ? "basil" : status === "scheduled" ? "tomato" : "amber"}>
            {status === "published" ? "Publié" : status === "scheduled" ? "Programmé" : "Brouillon"}
          </Badge>
        </div>
        <Button
          variant="outline"
          size="sm"
          iconLeft={preview ? <Pencil size={14} /> : <Eye size={14} />}
          onClick={() => setPreview(!preview)}
        >
          {preview ? "Reprendre l'édition" : "Prévisualiser"}
        </Button>
      </div>

      {error && <p style={{ margin: "0 0 14px", fontFamily: "var(--font-text)", fontSize: 13.5, color: "var(--tomato-600)" }}>{error}</p>}

      {preview ? (
        <Card padding="lg" style={{ maxWidth: 760, margin: "0 auto" }}>
          <Badge tone="tomato">{blogCategoryLabel(category)}</Badge>
          <h1 style={{ margin: "14px 0 8px", fontFamily: "var(--font-display)", fontSize: 32, lineHeight: 1.15, color: "var(--ink-900)" }}>{title || "Sans titre"}</h1>
          <p style={{ margin: "0 0 6px", fontFamily: "var(--font-text)", fontSize: 16, color: "var(--text-muted)", lineHeight: 1.5 }}>{description}</p>
          <p style={{ margin: "0 0 18px", fontFamily: "var(--font-text)", fontSize: 13, color: "var(--text-muted)" }}>
            {authorName} · {readingTime} min de lecture
          </p>
          {coverImageUrl && (
            <img src={coverImageUrl} alt="" style={{ width: "100%", aspectRatio: "2 / 1", objectFit: "cover", borderRadius: "var(--radius-md)", marginBottom: 20 }} />
          )}
          {/* Le même découpage que la page publique : sinon l'aperçu montre une
              image là où le lecteur aura un graphique vivant. */}
          <div className="forn-article">
            {splitArticleForDisplay(contentHtml).map((segment, i) =>
              segment.kind === "chart" ? (
                <BlogChart key={i} input={segment.input} legende={segment.legende} />
              ) : (
                <div key={i} className="forn-article-part" dangerouslySetInnerHTML={{ __html: segment.html }} />
              ),
            )}
          </div>
        </Card>
      ) : (
        <div style={{ display: "flex", gap: 18, alignItems: "flex-start", flexWrap: "wrap" }}>
          {/* Colonne principale : titre, cover, corps. */}
          <div style={{ flex: "2 1 480px", minWidth: 0, display: "flex", flexDirection: "column", gap: 16 }}>
            <Card padding="md" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              <Input
                label="Titre"
                value={title}
                maxLength={100}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ex. : Commande en ligne : combien rapporte-t-elle vraiment à une pizzeria ?"
                hint=" "
              />
              <p style={{ margin: "-16px 0 0", fontFamily: "var(--font-text)", fontSize: 12.5 }}>
                <Counter length={title.length} min={50} max={60} />
              </p>
              <div>
                <Input
                  label="Slug (URL)"
                  value={slug}
                  onChange={(e) => {
                    setSlugManual(true);
                    setSlug(slugify(e.target.value) || e.target.value.toLowerCase());
                  }}
                  hint={`forneria.fr/blog/${slug || "…"}`}
                />
                {!isNew && status === "published" && slug !== post.slug && (
                  <p style={{ margin: "6px 0 0", fontFamily: "var(--font-text)", fontSize: 12.5, color: "var(--tomato-600)" }}>
                    Attention : changer le slug d&apos;un article publié casse son URL actuelle (et son référencement).
                  </p>
                )}
              </div>
              <div>
                <Textarea
                  label="Méta-description"
                  value={description}
                  maxLength={200}
                  rows={3}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Le résumé affiché par Google sous le titre — donne envie de cliquer."
                />
                <p style={{ margin: "6px 0 0", fontFamily: "var(--font-text)", fontSize: 12.5 }}>
                  <Counter length={description.length} min={140} max={160} />
                </p>
              </div>
            </Card>

            <Card padding="md">
              <span style={{ fontFamily: "var(--font-text)", fontWeight: 600, fontSize: 13.5, color: "var(--ink-800)" }}>Image de couverture</span>
              <div
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  const file = e.dataTransfer.files?.[0];
                  if (file) void uploadCover(file);
                }}
                style={{ marginTop: 8 }}
              >
                {coverImageUrl ? (
                  <div style={{ position: "relative" }}>
                    <img src={coverImageUrl} alt="" style={{ width: "100%", aspectRatio: "2 / 1", objectFit: "cover", borderRadius: "var(--radius-sm)", display: "block" }} />
                    <button
                      type="button"
                      aria-label="Retirer la couverture"
                      onClick={() => setCoverImageUrl(null)}
                      style={{ position: "absolute", top: 8, right: 8, width: 28, height: 28, borderRadius: "50%", border: "none", background: "rgba(0,0,0,0.55)", color: "#fff", cursor: "pointer", display: "inline-flex", alignItems: "center", justifyContent: "center" }}
                    >
                      <X size={14} />
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={coverBusy}
                    onClick={() => coverRef.current?.click()}
                    style={{
                      width: "100%",
                      aspectRatio: "3 / 1",
                      border: "1.5px dashed var(--border-strong)",
                      borderRadius: "var(--radius-sm)",
                      background: "var(--cream-100)",
                      color: "var(--text-muted)",
                      fontFamily: "var(--font-text)",
                      fontSize: 13.5,
                      cursor: "pointer",
                      display: "flex",
                      flexDirection: "column",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: 6,
                    }}
                  >
                    <ImagePlus size={20} />
                    {coverBusy ? "Envoi en cours…" : "Glisse une image ici ou clique pour choisir (idéal 1200×600)"}
                  </button>
                )}
                <input
                  ref={coverRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/avif"
                  style={{ display: "none" }}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = "";
                    if (file) void uploadCover(file);
                  }}
                />
              </div>
              <BlogCoverAi
                title={title}
                description={description}
                category={category}
                contentHtml={contentHtml}
                onGenerated={setCoverImageUrl}
              />
              {coverImageUrl && (
                <div style={{ marginTop: 12 }}>
                  <Input
                    label="Texte alternatif"
                    value={coverImageAlt}
                    onChange={(e) => setCoverImageAlt(e.target.value)}
                    placeholder="Ce que l'illustration montre, en une phrase."
                    hint="Lu par Google Images et par les lecteurs d'écran. Laisse vide si l'image est purement décorative."
                  />
                </div>
              )}
            </Card>

            <div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 6 }}>
                <span style={{ fontFamily: "var(--font-text)", fontWeight: 600, fontSize: 13.5, color: "var(--ink-800)" }}>Contenu</span>
                <span style={{ fontFamily: "var(--font-text)", fontSize: 12.5, color: "var(--text-muted)" }}>{readingTime} min de lecture</span>
              </div>
              <BlogEditor defaultHtml={post?.content_html ?? ""} onChange={setContentHtml} minHeight={400} articleTitle={title} />
            </div>
          </div>

          {/* Colonne latérale : SEO, classement, maillage, PJ, actions. */}
          <div style={{ flex: "1 1 300px", minWidth: 280, display: "flex", flexDirection: "column", gap: 16 }}>
            <BlogSeoPanel input={input} />

            <Card padding="sm" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <Select label="Catégorie" value={category} onChange={(e) => setCategory(e.target.value)}>
                {BLOG_CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>{c.label}</option>
                ))}
              </Select>
              <div>
                <div style={{ display: "flex", gap: 6, alignItems: "flex-end" }}>
                  <Input
                    label="Tags"
                    value={tagInput}
                    onChange={(e) => setTagInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        addTag();
                      }
                    }}
                    placeholder="Ex. : click and collect"
                    containerStyle={{ flex: 1 }}
                  />
                  <Button variant="outline" size="sm" iconLeft={<Plus size={14} />} onClick={addTag} style={{ marginBottom: 2 }}>
                    Ajouter
                  </Button>
                </div>
                {tags.length > 0 && (
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 8 }}>
                    {tags.map((tag) => (
                      <Badge key={tag} tone="tomato" style={{ textTransform: "none", letterSpacing: 0 }}>
                        {tag}
                        <button
                          type="button"
                          aria-label={`Retirer ${tag}`}
                          onClick={() => setTags(tags.filter((t) => t !== tag))}
                          style={{ border: "none", background: "none", color: "inherit", cursor: "pointer", padding: 0, display: "inline-flex" }}
                        >
                          <X size={11} />
                        </button>
                      </Badge>
                    ))}
                  </div>
                )}
              </div>
              <Input label="Auteur" value={authorName} onChange={(e) => setAuthorName(e.target.value)} />
            </Card>

            <Card padding="sm">
              <span style={{ fontFamily: "var(--font-display)", textTransform: "uppercase", fontSize: 13.5, fontWeight: 700, color: "var(--ink-900)" }}>
                À lire aussi
              </span>
              <p style={{ margin: "6px 0 10px", fontFamily: "var(--font-text)", fontSize: 12.5, color: "var(--text-muted)", lineHeight: 1.45 }}>
                Articles affichés en fin de page (maillage interne — vise au moins 2).
              </p>
              {publishedPosts.length === 0 ? (
                <p style={{ margin: 0, fontFamily: "var(--font-text)", fontSize: 12.5, color: "var(--text-muted)" }}>Aucun autre article publié.</p>
              ) : (
                <div style={{ maxHeight: 190, overflowY: "auto", display: "flex", flexDirection: "column", gap: 6 }}>
                  {publishedPosts.map((p) => (
                    <label key={p.slug} style={{ display: "flex", alignItems: "flex-start", gap: 8, fontFamily: "var(--font-text)", fontSize: 13, color: "var(--ink-800)", cursor: "pointer" }}>
                      <input
                        type="checkbox"
                        checked={relatedSlugs.includes(p.slug)}
                        onChange={(e) =>
                          setRelatedSlugs(e.target.checked ? [...relatedSlugs, p.slug] : relatedSlugs.filter((s) => s !== p.slug))
                        }
                        style={{ marginTop: 2, accentColor: "var(--tomato-500)" }}
                      />
                      {p.title}
                    </label>
                  ))}
                </div>
              )}
            </Card>

            {!isNew ? (
              <BlogAttachmentManager postId={post.id} attachments={attachments} />
            ) : (
              <Card padding="sm">
                <p style={{ margin: 0, fontFamily: "var(--font-text)", fontSize: 12.5, color: "var(--text-muted)", lineHeight: 1.45 }}>
                  Les pièces jointes se gèrent après la première sauvegarde.
                </p>
              </Card>
            )}

            <Card padding="sm" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {!isNew && post.published_at && (
                <p style={{ margin: 0, fontFamily: "var(--font-text)", fontSize: 12.5, color: "var(--text-muted)" }}>
                  Première publication le {fmtDate(post.published_at)}.
                </p>
              )}
              {status === "scheduled" && post?.scheduled_at && (
                <p style={{ margin: 0, fontFamily: "var(--font-text)", fontSize: 12.5, color: "var(--tomato-600)", fontWeight: 600 }}>
                  Publication programmée le {fmtDateTime(post.scheduled_at)}.
                </p>
              )}
              <Button variant="outline" fullWidth disabled={busy} loading={busy} onClick={() => save(false)}>
                {isNew ? "Créer en brouillon" : "Sauvegarder"}
              </Button>
              {status !== "published" && (
                <Button variant="olive" fullWidth disabled={busy} loading={busy} onClick={() => save(true)}>
                  {isNew ? "Créer et publier" : "Sauvegarder et publier"}
                </Button>
              )}
              {!isNew && status === "published" && (
                <Button
                  variant="ghost"
                  fullWidth
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    const res = await setBlogPostStatus(post.id, "draft");
                    setBusy(false);
                    if (!res.ok) setError(res.error);
                    else router.refresh();
                  }}
                >
                  Dépublier
                </Button>
              )}

              {status !== "published" && (
                <div style={{ borderTop: "1px solid var(--border-hair)", paddingTop: 12, marginTop: 4, display: "flex", flexDirection: "column", gap: 8 }}>
                  <span style={{ fontFamily: "var(--font-text)", fontWeight: 600, fontSize: 13, color: "var(--ink-800)" }}>
                    {status === "scheduled" ? "Reprogrammer" : "Programmer la publication"}
                  </span>
                  <input
                    type="datetime-local"
                    value={scheduleAt}
                    min={toLocalInput(new Date().toISOString())}
                    onChange={(e) => setScheduleAt(e.target.value)}
                    style={{
                      border: "1.5px solid var(--border-strong)",
                      borderRadius: "var(--radius-sm)",
                      background: "var(--surface-card)",
                      fontFamily: "var(--font-text)",
                      fontSize: 14,
                      color: "var(--ink-900)",
                      padding: "10px 12px",
                      outline: "none",
                    }}
                  />
                  <Button variant="secondary" fullWidth disabled={busy || !scheduleAt} loading={busy} onClick={schedule}>
                    {status === "scheduled" ? "Reprogrammer" : "Programmer"}
                  </Button>
                  {status === "scheduled" && (
                    <Button
                      variant="ghost"
                      fullWidth
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        const res = await cancelBlogPostSchedule(post!.id);
                        setBusy(false);
                        if (!res.ok) setError(res.error);
                        else router.refresh();
                      }}
                    >
                      Annuler la programmation
                    </Button>
                  )}
                </div>
              )}
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}
