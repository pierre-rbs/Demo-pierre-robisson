"use client";
/**
 * Forneria — dépôt d'un classeur d'extraction dans le vivier (onglet « Base »).
 *
 * Le fichier est lu DANS le navigateur : 6 000 lignes ne tiennent pas dans le
 * body d'une server action (plafonné à 1 Mo), donc on parse ici, on montre ce
 * qu'on a compris, puis on envoie par lots avec une progression. L'import étant
 * idempotent, un lot en échec se rattrape en relançant le même fichier.
 */
import * as React from "react";
import { useRouter } from "next/navigation";
import { FileSpreadsheet, Upload, X } from "lucide-react";
import { Button, Select } from "../ui";
import { readCsv, readXlsx, type Sheet } from "@/lib/forneria/spreadsheet";
import { LEAD_SOURCES, looksLikeLeadSheet, parseLeadSheet } from "@/lib/forneria/crm-leads";
import type { ProspectLeadInput, ProspectLeadSource } from "@/lib/forneria/crm-leads";
import { importProspectLeads } from "@/lib/forneria/actions/crm-leads";

/** 400 lignes ≈ 110 Ko : large sous le plafond, et une progression qui bouge. */
const CHUNK = 400;

type ParsedSheet = {
  name: string;
  source: ProspectLeadSource;
  rows: ProspectLeadInput[];
  ignoredHeaders: string[];
  skipped: number;
};

const labelStyle: React.CSSProperties = {
  fontFamily: "var(--font-text)",
  fontSize: 13,
  color: "var(--text-muted)",
};

export function ProspectLeadImport({ onClose, onImported }: { onClose: () => void; onImported: () => void }) {
  const router = useRouter();
  const [fileName, setFileName] = React.useState<string | null>(null);
  const [sheets, setSheets] = React.useState<ParsedSheet[]>([]);
  const [csvSource, setCsvSource] = React.useState<ProspectLeadSource>("prospects");
  const [isCsv, setIsCsv] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [progress, setProgress] = React.useState<{ done: number; total: number } | null>(null);
  const [report, setReport] = React.useState<{ received: number; created: number; updated: number } | null>(null);

  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !progress) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, progress]);

  const total = sheets.reduce((sum, s) => sum + s.rows.length, 0);

  const pick = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setReport(null);
    setFileName(file.name);
    try {
      const csv = /\.csv$/i.test(file.name);
      setIsCsv(csv);
      const raw: Sheet[] = csv
        ? [{ name: file.name.replace(/\.csv$/i, ""), rows: readCsv(await file.text()) }]
        : await readXlsx(await file.arrayBuffer());
      // La feuille « Méthode » du classeur n'est pas une liste de leads : on la
      // laisse de côté sans rien dire, elle n'a rien à faire ici.
      const usable = raw.filter(looksLikeLeadSheet);
      if (!usable.length) {
        setSheets([]);
        setError("Aucune feuille reconnue : il faut au moins des colonnes « Nom » et « Ville » ou « CP ».");
        return;
      }
      setSheets(usable.map((sheet) => ({ name: sheet.name, ...parseLeadSheet(sheet, csv ? csvSource : "prospects") })));
    } catch (e) {
      console.warn("[prospection] lecture du classeur", e);
      setSheets([]);
      setError("Ce fichier n'a pas pu être lu. Attendu : un .xlsx ou un .csv.");
    }
  };

  const run = async () => {
    setError(null);
    setProgress({ done: 0, total });
    let received = 0;
    let created = 0;
    let updated = 0;
    let done = 0;
    for (const sheet of sheets) {
      // La source d'un CSV n'est pas dans le fichier : c'est le Select qui tranche.
      const source = isCsv ? csvSource : sheet.source;
      for (let i = 0; i < sheet.rows.length; i += CHUNK) {
        const res = await importProspectLeads(sheet.rows.slice(i, i + CHUNK), source);
        if (!res.ok) {
          setProgress(null);
          setError(`${res.error} (${done} lignes déjà enregistrées — relancer le même fichier reprendra sans doublon.)`);
          return;
        }
        received += res.received;
        created += res.created;
        updated += res.updated;
        done += res.received;
        setProgress({ done, total });
      }
    }
    setProgress(null);
    setReport({ received, created, updated });
    router.refresh();
    onImported();
  };

  return (
    <div
      onClick={() => !progress && onClose()}
      style={{ position: "fixed", inset: 0, zIndex: 80, background: "rgba(20,18,16,0.5)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{ width: "min(560px, 100%)", background: "var(--surface-card)", borderRadius: "var(--radius-lg)", boxShadow: "var(--shadow-lg)", padding: 24, display: "flex", flexDirection: "column", gap: 16, maxHeight: "90dvh", overflowY: "auto" }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <h3 style={{ margin: 0, fontFamily: "var(--font-display)", textTransform: "uppercase", fontSize: 18, color: "var(--ink-900)" }}>Importer un fichier</h3>
          <button type="button" onClick={onClose} disabled={!!progress} aria-label="Fermer" style={{ border: "none", background: "none", cursor: progress ? "not-allowed" : "pointer", color: "var(--text-muted)", padding: 4 }}>
            <X size={18} />
          </button>
        </div>

        <p style={{ ...labelStyle, margin: 0 }}>
          Un classeur d&apos;extraction (.xlsx) ou un export .csv. Les fiches déjà connues sont mises à jour, pas dupliquées — et ce que tu as
          déjà trié reste en place.
        </p>

        <label
          style={{ display: "flex", alignItems: "center", gap: 12, padding: "14px 16px", border: "1px dashed var(--border-strong)", borderRadius: "var(--radius-md)", cursor: progress ? "not-allowed" : "pointer" }}
        >
          <FileSpreadsheet size={20} color="var(--tomato-500)" />
          <span style={{ fontFamily: "var(--font-text)", fontSize: 14, color: "var(--ink-800)" }}>
            {fileName ?? "Choisir un fichier…"}
          </span>
          <input
            type="file"
            accept=".xlsx,.csv"
            disabled={!!progress}
            onChange={(e) => void pick(e.target.files?.[0])}
            style={{ position: "absolute", width: 1, height: 1, opacity: 0, pointerEvents: "none" }}
          />
        </label>

        {isCsv && sheets.length > 0 && (
          <Select
            label="Origine des fiches"
            value={csvSource}
            onChange={(e) => setCsvSource(e.target.value as ProspectLeadSource)}
            hint="Un CSV ne dit pas d'où il vient — un classeur, si."
          >
            {LEAD_SOURCES.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </Select>
        )}

        {sheets.length > 0 && (
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {sheets.map((sheet) => (
              <div key={sheet.name} style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 12, padding: "8px 12px", background: "var(--cream-100)", borderRadius: "var(--radius-sm)" }}>
                <span style={{ fontFamily: "var(--font-text)", fontSize: 14, color: "var(--ink-900)" }}>{sheet.name}</span>
                <span style={labelStyle}>
                  {sheet.rows.length.toLocaleString("fr-FR")} ligne{sheet.rows.length > 1 ? "s" : ""}
                  {sheet.skipped > 0 ? ` · ${sheet.skipped} sans nom, ignorée${sheet.skipped > 1 ? "s" : ""}` : ""}
                </span>
              </div>
            ))}
            {sheets.some((s) => s.ignoredHeaders.length > 0) && (
              <p style={{ ...labelStyle, margin: 0 }}>
                Colonnes non reprises : {[...new Set(sheets.flatMap((s) => s.ignoredHeaders))].join(", ")}.
              </p>
            )}
          </div>
        )}

        {progress && (
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <div style={{ height: 6, borderRadius: 999, background: "var(--cream-200)", overflow: "hidden" }}>
              <div style={{ height: "100%", width: `${Math.round((progress.done / Math.max(progress.total, 1)) * 100)}%`, background: "var(--tomato-500)", transition: "width var(--dur-fast) var(--ease-out)" }} />
            </div>
            <span style={labelStyle} aria-live="polite">
              {progress.done.toLocaleString("fr-FR")} / {progress.total.toLocaleString("fr-FR")} lignes
            </span>
          </div>
        )}

        {report && (
          <div style={{ padding: "10px 14px", borderRadius: "var(--radius-sm)", background: "var(--basil-50)", color: "var(--basil-700)", fontFamily: "var(--font-text)", fontSize: 13.5 }}>
            {report.received.toLocaleString("fr-FR")} lignes reçues · {report.created.toLocaleString("fr-FR")} nouvelle
            {report.created > 1 ? "s" : ""} · {report.updated.toLocaleString("fr-FR")} mise{report.updated > 1 ? "s" : ""} à jour.
          </div>
        )}

        {error && (
          <div style={{ padding: "10px 14px", borderRadius: "var(--radius-sm)", background: "#fdeeea", color: "var(--tomato-600)", fontFamily: "var(--font-text)", fontSize: 13.5 }}>{error}</div>
        )}

        <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
          <Button variant="ghost" onClick={onClose} disabled={!!progress}>
            {report ? "Fermer" : "Annuler"}
          </Button>
          <Button variant="primary" iconLeft={<Upload size={16} />} onClick={() => void run()} disabled={!total || !!progress}>
            {progress ? "Import en cours…" : `Importer ${total ? total.toLocaleString("fr-FR") + " lignes" : ""}`}
          </Button>
        </div>
      </div>
    </div>
  );
}
