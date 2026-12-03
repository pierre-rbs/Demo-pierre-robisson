"use client";
/**
 * Forneria — pièces jointes téléchargeables d'un article de blog (PDF,
 * modèles…). Affiché uniquement en édition : l'upload a besoin du post_id.
 * Le fichier part en data-URL vers la server action (service role) ; le
 * bouton « Copier l'URL » sert à insérer le lien dans le corps de l'article.
 */
import * as React from "react";
import { useRouter } from "next/navigation";
import { Copy, FileText, Loader2, Trash2, Upload } from "lucide-react";
import { Button, Card, Input } from "../../ui";
import { addBlogAttachment, deleteBlogAttachment } from "@/lib/forneria/actions/blog";
import type { BlogAttachmentRow } from "@/lib/forneria/blog";

const MAX_BYTES = 5 * 1024 * 1024;

function fmtSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} Mo`;
  return `${Math.max(1, Math.round(bytes / 1024))} Ko`;
}

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

export function BlogAttachmentManager({ postId, attachments }: { postId: string; attachments: BlogAttachmentRow[] }) {
  const router = useRouter();
  const fileRef = React.useRef<HTMLInputElement>(null);
  const [displayName, setDisplayName] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [copiedId, setCopiedId] = React.useState<string | null>(null);

  async function upload(file: File) {
    if (file.size > MAX_BYTES) {
      setError("Fichier trop lourd (5 Mo max).");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const dataUrl = await fileToDataUrl(file);
      const res = await addBlogAttachment(postId, { fileName: file.name, displayName, dataUrl });
      if (!res.ok) setError(res.error);
      else {
        setDisplayName("");
        router.refresh();
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card padding="sm">
      <span style={{ fontFamily: "var(--font-display)", textTransform: "uppercase", fontSize: 13.5, fontWeight: 700, color: "var(--ink-900)" }}>
        Pièces jointes
      </span>
      <p style={{ margin: "6px 0 12px", fontFamily: "var(--font-text)", fontSize: 12.5, color: "var(--text-muted)", lineHeight: 1.45 }}>
        Fichiers téléchargeables affichés en fin d&apos;article (PDF, zip, image — 5 Mo max). Copie l&apos;URL pour faire un lien dans le texte.
      </p>

      <div style={{ display: "flex", gap: 8, alignItems: "flex-end", flexWrap: "wrap" }}>
        <Input
          label="Nom affiché (optionnel)"
          value={displayName}
          onChange={(e) => setDisplayName(e.target.value)}
          placeholder="Ex. : Check-list photos de carte"
          containerStyle={{ flex: 1, minWidth: 180 }}
        />
        <Button
          variant="outline"
          size="sm"
          disabled={busy}
          iconLeft={busy ? <Loader2 size={14} className="forn-spin" /> : <Upload size={14} />}
          onClick={() => fileRef.current?.click()}
          style={{ marginBottom: 2 }}
        >
          {busy ? "Envoi…" : "Ajouter un fichier"}
        </Button>
        <input
          ref={fileRef}
          type="file"
          accept=".pdf,.zip,.jpg,.jpeg,.png,.webp"
          style={{ display: "none" }}
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file) void upload(file);
          }}
        />
      </div>

      {error && <p style={{ margin: "10px 0 0", fontFamily: "var(--font-text)", fontSize: 12.5, color: "var(--tomato-600)" }}>{error}</p>}

      {attachments.length > 0 && (
        <ul style={{ listStyle: "none", margin: "12px 0 0", padding: 0, display: "flex", flexDirection: "column", gap: 8 }}>
          {attachments.map((a) => (
            <li key={a.id} style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 10px", border: "1px solid var(--border-hair)", borderRadius: "var(--radius-sm)" }}>
              <FileText size={15} color="var(--text-muted)" style={{ flexShrink: 0 }} />
              <a
                href={a.file_url}
                target="_blank"
                rel="noreferrer"
                style={{ flex: 1, minWidth: 0, fontFamily: "var(--font-text)", fontSize: 13, color: "var(--ink-800)", textDecoration: "none", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}
              >
                {a.display_name}
                <span style={{ color: "var(--text-muted)" }}> · {fmtSize(a.file_size)}</span>
              </a>
              <Button
                variant="ghost"
                size="sm"
                iconLeft={<Copy size={13} />}
                onClick={() => {
                  void navigator.clipboard.writeText(a.file_url);
                  setCopiedId(a.id);
                  setTimeout(() => setCopiedId(null), 1500);
                }}
              >
                {copiedId === a.id ? "Copiée !" : "Copier l'URL"}
              </Button>
              <Button
                variant="ghost"
                size="sm"
                disabled={busy}
                iconLeft={<Trash2 size={13} />}
                onClick={async () => {
                  if (!window.confirm(`Supprimer « ${a.display_name} » ?`)) return;
                  setBusy(true);
                  const res = await deleteBlogAttachment(a.id);
                  setBusy(false);
                  if (!res.ok) setError(res.error);
                  else router.refresh();
                }}
              />
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
