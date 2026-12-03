"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Plus, Trash2, Instagram, ExternalLink, EyeOff } from "lucide-react";
import { Badge, Button, Card, Input, Switch } from "../ui";
import { PhotoUploader } from "./PagesClient";
import { createNewsPost, deleteNewsPost, setNewsPublished, updateNewsPost } from "@/lib/forneria/actions/news";
import type { NewsPost, PizzeriaConfig } from "@/lib/forneria/types";

const areaStyle: React.CSSProperties = {
  width: "100%",
  boxSizing: "border-box",
  fontFamily: "var(--font-text)",
  fontSize: 14.5,
  color: "var(--ink-900)",
  background: "var(--surface-card)",
  border: "1px solid var(--border-strong)",
  borderRadius: "var(--radius-sm)",
  padding: "10px 12px",
  resize: "vertical",
  lineHeight: 1.5,
};

const fmtDate = (iso: string) =>
  new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });

/** ISO → valeur d'un <input type="date"> (yyyy-mm-dd, heure locale). */
const toDateInput = (iso: string) => {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

export function NewsClient({ config, news }: { config: PizzeriaConfig; news: NewsPost[] }) {
  const router = useRouter();
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const run = async (fn: () => Promise<{ ok: boolean } & { error?: string }>) => {
    setBusy(true);
    setError(null);
    const res = await fn();
    setBusy(false);
    if (!res.ok) setError(res.error || "Une erreur est survenue.");
    else router.refresh();
  };

  const addPost = () => run(() => createNewsPost({ title: "Nouvelle actualité", body: "", published: false }));

  return (
    <div>
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", marginBottom: 18, gap: 16, flexWrap: "wrap" }}>
        <div>
          <h2 style={{ margin: 0, fontFamily: "var(--font-display)", textTransform: "uppercase", fontSize: 24, color: "var(--ink-900)" }}>Actualités</h2>
          <p style={{ margin: "4px 0 0", fontFamily: "var(--font-text)", fontSize: 13.5, color: "var(--text-muted)" }}>
            Ce qui s&apos;affiche sur la page « Actualités » de ton site : tes posts Instagram et tes annonces rédigées ici.
          </p>
        </div>
        <Button variant="primary" iconLeft={<Plus size={15} />} onClick={addPost} disabled={busy}>
          Nouvelle actu
        </Button>
      </div>

      {!config.instagramConnected && (
        <Card padding="lg" style={{ marginBottom: 18, display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <Instagram size={18} color="var(--text-muted)" />
          <span style={{ fontFamily: "var(--font-text)", fontSize: 13.5, color: "var(--text-body)", flex: 1, minWidth: 220 }}>
            Relie ton compte Instagram pour que tes publications apparaissent ici automatiquement.
          </span>
          <Link href="/dashboard/reglages" style={{ textDecoration: "none" }}>
            <Button variant="outline" size="sm" iconRight={<ExternalLink size={14} />}>Relier Instagram</Button>
          </Link>
        </Card>
      )}

      {error && <p style={{ margin: "0 0 14px", fontFamily: "var(--font-text)", fontSize: 13.5, color: "var(--tomato-600)" }}>{error}</p>}

      {news.length === 0 ? (
        <Card padding="lg">
          <p style={{ margin: 0, fontFamily: "var(--font-text)", fontSize: 14, color: "var(--text-muted)" }}>
            Aucune actu pour l&apos;instant. Rédige ta première annonce ou relie ton compte Instagram — la page « Actualités » apparaîtra sur ton site dès la première publication.
          </p>
        </Card>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 14, maxWidth: 720 }}>
          {news.map((p) =>
            p.source === "instagram" ? (
              <InstagramRow key={p.id} post={p} busy={busy} onPublish={(v) => run(() => setNewsPublished(p.id, v))} />
            ) : (
              <ManualRow
                key={p.id}
                post={p}
                busy={busy}
                onSave={(patch) => run(() => updateNewsPost(p.id, patch))}
                onPublish={(v) => run(() => setNewsPublished(p.id, v))}
                onRemove={() => {
                  if (confirm("Supprimer cette actualité ?")) run(() => deleteNewsPost(p.id));
                }}
              />
            ),
          )}
        </div>
      )}
    </div>
  );
}

/** Post Instagram synchronisé : lecture seule, seul « Publié » se pilote ici. */
function InstagramRow({ post, busy, onPublish }: { post: NewsPost; busy: boolean; onPublish: (v: boolean) => void }) {
  return (
    <Card padding="none" style={{ display: "flex", gap: 14, overflow: "hidden", opacity: post.published ? 1 : 0.65 }}>
      {post.imageUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={post.imageUrl} alt="" style={{ width: 96, height: 96, objectFit: "cover", flex: "none" }} />
      )}
      <div style={{ flex: 1, minWidth: 0, padding: "12px 14px 12px 0", display: "flex", flexDirection: "column", gap: 6 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <Badge tone="tomato">
            <Instagram size={12} style={{ marginRight: 4, verticalAlign: -2 }} />
            Instagram
          </Badge>
          {!post.published && (
            <Badge tone="neutral">
              <EyeOff size={12} style={{ marginRight: 4, verticalAlign: -2 }} />
              Masqué
            </Badge>
          )}
          <span style={{ fontFamily: "var(--font-text)", fontSize: 12.5, color: "var(--text-muted)" }}>{fmtDate(post.postedAt)}</span>
        </div>
        <p style={{ margin: 0, fontFamily: "var(--font-text)", fontSize: 13.5, lineHeight: 1.5, color: "var(--text-body)", overflow: "hidden", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical" }}>
          {post.body || "(sans légende)"}
        </p>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, marginTop: "auto" }}>
          {post.instagramPermalink && (
            <a href={post.instagramPermalink} target="_blank" rel="noopener noreferrer" style={{ display: "inline-flex", alignItems: "center", gap: 5, fontFamily: "var(--font-text)", fontSize: 12.5, fontWeight: 600, color: "var(--ink-900)" }}>
              Voir sur Instagram <ExternalLink size={13} />
            </a>
          )}
          <label style={{ display: "inline-flex", alignItems: "center", gap: 8, fontFamily: "var(--font-text)", fontSize: 12.5, color: "var(--text-muted)" }}>
            Publié
            <Switch checked={post.published} onChange={onPublish} disabled={busy} />
          </label>
        </div>
      </div>
    </Card>
  );
}

/** Actu rédigée à la main : éditable en place, enregistrement explicite. */
function ManualRow({
  post,
  busy,
  onSave,
  onPublish,
  onRemove,
}: {
  post: NewsPost;
  busy: boolean;
  onSave: (patch: { title: string; body: string; image_url: string | null; posted_at: string }) => void;
  onPublish: (v: boolean) => void;
  onRemove: () => void;
}) {
  const [title, setTitle] = React.useState(post.title);
  const [body, setBody] = React.useState(post.body);
  const [imageUrl, setImageUrl] = React.useState(post.imageUrl);
  const [date, setDate] = React.useState(toDateInput(post.postedAt));
  React.useEffect(() => {
    setTitle(post.title);
    setBody(post.body);
    setImageUrl(post.imageUrl);
    setDate(toDateInput(post.postedAt));
  }, [post]);

  const dirty = title !== post.title || body !== post.body || imageUrl !== post.imageUrl || date !== toDateInput(post.postedAt);
  const save = () => onSave({ title, body, image_url: imageUrl, posted_at: `${date}T12:00:00` });

  return (
    <Card padding="lg" style={{ display: "flex", flexDirection: "column", gap: 12, opacity: post.published ? 1 : 0.8 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <Badge tone="basil">Rédigée</Badge>
        {!post.published && (
          <Badge tone="neutral">
            <EyeOff size={12} style={{ marginRight: 4, verticalAlign: -2 }} />
            Brouillon
          </Badge>
        )}
        <label style={{ marginLeft: "auto", display: "inline-flex", alignItems: "center", gap: 8, fontFamily: "var(--font-text)", fontSize: 12.5, color: "var(--text-muted)" }}>
          Publié
          <Switch checked={post.published} onChange={onPublish} disabled={busy} />
        </label>
      </div>
      <div style={{ display: "flex", gap: 14, flexWrap: "wrap" }}>
        <div style={{ width: 120, flex: "none" }}>
          <PhotoUploader label="Photo" value={imageUrl} folder="news" onChange={setImageUrl} h={120} />
        </div>
        <div style={{ flex: 1, minWidth: 240, display: "flex", flexDirection: "column", gap: 10 }}>
          <Input label="Titre" value={title} onChange={(e) => setTitle(e.target.value)} />
          <div>
            <div style={{ fontFamily: "var(--font-text)", fontSize: 12.5, fontWeight: 600, color: "var(--text-muted)", marginBottom: 5 }}>Date</div>
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} style={{ ...areaStyle, resize: "none", width: "auto" }} />
          </div>
        </div>
      </div>
      <div>
        <div style={{ fontFamily: "var(--font-text)", fontSize: 12.5, fontWeight: 600, color: "var(--text-muted)", marginBottom: 5 }}>Texte</div>
        <textarea style={areaStyle} rows={3} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Nouvelle pizza du mois, fermeture exceptionnelle, soirée spéciale…" />
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <button onClick={onRemove} style={{ background: "none", border: "none", cursor: "pointer", color: "var(--text-muted)", fontFamily: "var(--font-text)", fontSize: 12.5, fontWeight: 600, display: "inline-flex", alignItems: "center", gap: 5 }}>
          <Trash2 size={14} /> Supprimer
        </button>
        {dirty && (
          <Button size="sm" variant="primary" onClick={save} disabled={busy}>
            Enregistrer
          </Button>
        )}
      </div>
    </Card>
  );
}
