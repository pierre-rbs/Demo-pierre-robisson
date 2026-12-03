"use client";
/**
 * Onboarding — champ d'upload du menu (PDF ou photos, optionnel). La carte
 * peut tenir sur plusieurs photos : les fichiers partent tels quels dans le
 * FormData de la server action `createPizzeria`, qui les stocke et lance la
 * lecture par IA en arrière-plan. Les photos sont compressées côté client
 * (limite de corps de requête des server actions) et réinjectées dans l'input
 * via DataTransfer, le formulaire postant le FormData natif. Validation côté
 * client pour un retour immédiat ; le serveur reste l'autorité.
 */
import * as React from "react";
import { FileText, X } from "lucide-react";
import { compressMenuFile } from "@/lib/forneria/upload";

// Mêmes limites que le serveur (`integrations/menu-import.ts`, module server-only).
const MAX_BYTES = 8 * 1024 * 1024;
const MAX_FILES = 6;
const ACCEPT = "application/pdf,image/jpeg,image/png,image/webp";
const MIMES = ACCEPT.split(",");

export function MenuFileField() {
  const [files, setFiles] = React.useState<File[]>([]);
  const [err, setErr] = React.useState<string | null>(null);
  const [adding, setAdding] = React.useState(false);
  const inputRef = React.useRef<HTMLInputElement>(null);
  const inputId = React.useId();

  /** Pousse `next` dans l'input (c'est lui que le formulaire poste). */
  const syncInput = (next: File[]) => {
    const dt = new DataTransfer();
    for (const f of next) dt.items.add(f);
    if (inputRef.current) inputRef.current.files = dt.files;
    setFiles(next);
  };

  const onChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const list = e.target.files;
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
      syncInput(next);
    } finally {
      setAdding(false);
    }
  };

  const removeFile = (i: number) => {
    setErr(null);
    syncInput(files.filter((_, j) => j !== i));
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 7 }}>
      <span style={{ fontFamily: "var(--font-text)", fontSize: 13.5, fontWeight: 600, color: "var(--ink-800)" }}>
        Ta carte actuelle (PDF ou photos, optionnel)
      </span>
      <label
        htmlFor={inputId}
        style={{
          display: "flex",
          alignItems: "center",
          gap: 10,
          border: "1.5px dashed var(--border-strong)",
          borderRadius: "var(--radius-sm)",
          background: "var(--surface-card)",
          padding: "12px 14px",
          cursor: adding ? "wait" : "pointer",
          fontFamily: "var(--font-text)",
          fontSize: 14,
          color: "var(--text-muted)",
        }}
      >
        <FileText size={16} style={{ flex: "none", color: "var(--tomato-500)" }} />
        <span style={{ flex: 1, minWidth: 0 }}>
          {adding ? "Préparation des fichiers…" : files.length ? "Ajouter d'autres fichiers" : "Choisir un ou plusieurs fichiers (PDF, JPEG, PNG…)"}
        </span>
      </label>
      {files.length > 0 && (
        <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
          {files.map((f, i) => (
            <div
              key={`${f.name}-${f.size}`}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                border: "1px solid var(--border-hair)",
                borderRadius: "var(--radius-sm)",
                padding: "7px 10px",
                fontFamily: "var(--font-text)",
                fontSize: 13.5,
                color: "var(--ink-900)",
              }}
            >
              <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{f.name}</span>
              <button
                type="button"
                aria-label={`Retirer ${f.name}`}
                onClick={() => removeFile(i)}
                style={{ display: "flex", background: "none", border: "none", cursor: "pointer", color: "var(--text-muted)", padding: 2 }}
              >
                <X size={15} />
              </button>
            </div>
          ))}
        </div>
      )}
      <input ref={inputRef} id={inputId} name="menu_file" type="file" multiple accept={ACCEPT} onChange={onChange} style={{ display: "none" }} />
      <span style={{ fontFamily: "var(--font-text)", fontSize: 12, lineHeight: 1.5, color: err ? "var(--tomato-600)" : "var(--text-muted)" }}>
        {err ??
          "Tu peux ajouter plusieurs photos si ta carte tient sur plusieurs pages. On lit tout et on crée tes pizzas, plats et boissons automatiquement. Sans fichier, tu démarres avec une carte d'exemple."}
      </span>
    </div>
  );
}
