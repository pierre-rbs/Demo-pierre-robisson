"use client";
/**
 * Dashboard — popup d'import de carte : avertit que l'import REMPLACE toute la
 * carte existante (articles + photos), puis envoie un ou plusieurs fichiers
 * (la carte peut tenir sur plusieurs photos) à `importMenuFromDashboard`.
 * Les photos sont compressées côté client pour tenir dans la limite de corps
 * de requête des server actions ; le serveur reste l'autorité (MIME, tailles).
 */
import * as React from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { FileText, ImagePlus, MapPin, TriangleAlert, X } from "lucide-react";
import { Button } from "../ui";
import { Modal } from "../Modal";
import { compressMenuFile } from "@/lib/forneria/upload";
import { importMenuFromDashboard } from "@/lib/forneria/actions/menu-import";

// Mêmes limites que le serveur (`integrations/menu-import.ts`, module server-only).
const MAX_BYTES = 8 * 1024 * 1024;
const MAX_FILES = 6;
const ACCEPT = "application/pdf,image/jpeg,image/png,image/webp";
const MIMES = ACCEPT.split(",");

const fmtSize = (bytes: number) => (bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} Mo` : `${Math.max(1, Math.round(bytes / 1024))} Ko`);

export function MenuImportModal({ onClose, googleMapsUrl }: { onClose: () => void; googleMapsUrl: string | null }) {
  const router = useRouter();
  const [files, setFiles] = React.useState<File[]>([]);
  const [mapsUrl, setMapsUrl] = React.useState(googleMapsUrl ?? "");
  const [err, setErr] = React.useState<string | null>(null);
  const [adding, setAdding] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const inputRef = React.useRef<HTMLInputElement>(null);
  const inputId = React.useId();
  const mapsId = React.useId();

  const total = files.reduce((s, f) => s + f.size, 0);

  const addFiles = async (list: FileList | null) => {
    if (!list?.length) return;
    setErr(null);
    setAdding(true);
    try {
      const incoming = await Promise.all(Array.from(list).map((f) => compressMenuFile(f)));
      const next = [...files];
      for (const f of incoming) {
        if (!MIMES.includes(f.type)) {
          setErr(`Format non pris en charge (${f.name}) — PDF, JPEG, PNG ou WebP.`);
          continue;
        }
        if (next.some((x) => x.name === f.name && x.size === f.size)) continue;
        next.push(f);
      }
      if (next.length > MAX_FILES) {
        setErr(`${MAX_FILES} fichiers maximum — les suivants ont été ignorés.`);
        next.length = MAX_FILES;
      }
      if (next.some((f) => f.size > MAX_BYTES) || next.reduce((s, f) => s + f.size, 0) > MAX_BYTES) {
        setErr("Fichiers trop lourds (8 Mo max au total) — retire un fichier ou exporte ta carte en PDF.");
      }
      setFiles(next);
    } finally {
      setAdding(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  const removeFile = (i: number) => {
    setErr(null);
    setFiles((prev) => prev.filter((_, j) => j !== i));
  };

  const overweight = files.some((f) => f.size > MAX_BYTES) || total > MAX_BYTES;

  const submit = async () => {
    if (!files.length || overweight) return;
    setBusy(true);
    const fd = new FormData();
    for (const f of files) fd.append("menu_files", f);
    fd.append("google_maps_url", mapsUrl.trim());
    const res = await importMenuFromDashboard(fd);
    setBusy(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success("Lecture de ta carte lancée — on te prévient quand c'est prêt.");
    router.refresh();
    onClose();
  };

  return (
    <Modal
      title="Importer ma carte"
      onClose={busy ? () => {} : onClose}
      width={520}
      align="center"
      fullscreenMobile={false}
      footer={
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
          <Button variant="outline" onClick={onClose} disabled={busy}>
            Annuler
          </Button>
          <Button variant="primary" onClick={submit} disabled={busy || adding || !files.length || overweight}>
            {busy ? "Envoi…" : "Remplacer ma carte"}
          </Button>
        </div>
      }
    >
      <div style={{ padding: "18px 22px", display: "flex", flexDirection: "column", gap: 14, fontFamily: "var(--font-text)" }}>
        <div
          style={{
            display: "flex",
            gap: 10,
            alignItems: "flex-start",
            background: "var(--tomato-50, #fdf0ec)",
            border: "1px solid var(--tomato-500)",
            borderRadius: "var(--radius-sm)",
            padding: "12px 14px",
            fontSize: 13.5,
            lineHeight: 1.5,
            color: "var(--ink-900)",
          }}
        >
          <TriangleAlert size={17} style={{ flex: "none", marginTop: 1, color: "var(--tomato-600)" }} />
          <span>
            L&apos;import <strong>remplace toute ta carte</strong> : tous les articles actuels et leurs photos
            (uploadées ou générées par IA) seront supprimés. Si la lecture échoue, ta carte actuelle est conservée.
          </span>
        </div>

        <label
          htmlFor={inputId}
          style={{
            display: "flex",
            alignItems: "center",
            gap: 10,
            border: "1.5px dashed var(--border-strong)",
            borderRadius: "var(--radius-sm)",
            background: "var(--surface-card)",
            padding: "14px",
            cursor: adding ? "wait" : "pointer",
            fontSize: 14,
            color: "var(--text-muted)",
          }}
        >
          <ImagePlus size={16} style={{ flex: "none", color: "var(--tomato-500)" }} />
          <span style={{ flex: 1 }}>
            {adding ? "Préparation des fichiers…" : files.length ? "Ajouter d'autres fichiers" : "Choisir un ou plusieurs fichiers (PDF, photos…)"}
          </span>
        </label>
        <input
          ref={inputRef}
          id={inputId}
          type="file"
          multiple
          accept={ACCEPT}
          onChange={(e) => addFiles(e.target.files)}
          style={{ display: "none" }}
        />

        {files.length > 0 && (
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {files.map((f, i) => (
              <div
                key={`${f.name}-${f.size}`}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                  border: "1px solid var(--border-hair)",
                  borderRadius: "var(--radius-sm)",
                  padding: "8px 10px",
                  fontSize: 13.5,
                  color: "var(--ink-900)",
                }}
              >
                <FileText size={14} style={{ flex: "none", color: "var(--tomato-500)" }} />
                <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{f.name}</span>
                <span style={{ flex: "none", color: "var(--text-muted)", fontSize: 12.5 }}>{fmtSize(f.size)}</span>
                <button
                  type="button"
                  aria-label={`Retirer ${f.name}`}
                  onClick={() => removeFile(i)}
                  disabled={busy}
                  style={{ display: "flex", background: "none", border: "none", cursor: "pointer", color: "var(--text-muted)", padding: 2 }}
                >
                  <X size={15} />
                </button>
              </div>
            ))}
          </div>
        )}

        <span style={{ fontSize: 12, lineHeight: 1.5, color: err ? "var(--tomato-600)" : "var(--text-muted)" }}>
          {err ??
            "Tu peux ajouter plusieurs photos si ta carte tient sur plusieurs pages — on lit tout d'un coup et on recrée tes articles automatiquement."}
        </span>

        <div style={{ display: "flex", flexDirection: "column", gap: 6, borderTop: "1px solid var(--border-hair)", paddingTop: 14 }}>
          <label htmlFor={mapsId} style={{ fontSize: 13.5, fontWeight: 600, color: "var(--ink-800)" }}>
            Lien de ta fiche Google Maps (optionnel)
          </label>
          <div style={{ display: "flex", alignItems: "center", gap: 8, border: "1px solid var(--border-strong)", borderRadius: "var(--radius-sm)", background: "var(--surface-card)", padding: "10px 12px" }}>
            <MapPin size={15} style={{ flex: "none", color: "var(--tomato-500)" }} />
            <input
              id={mapsId}
              type="url"
              value={mapsUrl}
              onChange={(e) => setMapsUrl(e.target.value)}
              placeholder="https://maps.app.goo.gl/…"
              disabled={busy}
              style={{ flex: 1, minWidth: 0, border: "none", outline: "none", background: "transparent", fontFamily: "var(--font-text)", fontSize: 14, color: "var(--ink-900)" }}
            />
          </div>
          <span style={{ fontSize: 12, lineHeight: 1.5, color: "var(--text-muted)" }}>
            On récupère les photos de tes plats publiées sur Google et on les ajoute automatiquement aux bons
            articles — seulement quand la correspondance est sûre.
          </span>
        </div>
      </div>
    </Modal>
  );
}
