"use client";
import * as React from "react";
import { FileText, RefreshCw } from "lucide-react";
import { Button } from "../ui";
import type { MenuImport } from "@/lib/forneria/types";

/**
 * Bandeau de suivi de l'import de carte par IA sur la page Menu : lecture en
 * cours du menu uploadé (onboarding ou dashboard), ou échec avec
 * relance/abandon. Alimenté par les données du serveur et rafraîchi par
 * l'abonnement Realtime de MenuClient (la ligne `done` n'est jamais affichée :
 * un toast la signale ; le suivi des photos Google vit dans GooglePhotosBanner).
 */
export function MenuImportBanner({
  menuImport,
  onRetry,
  onDismiss,
  busy,
}: {
  menuImport: MenuImport | null;
  onRetry: () => void;
  onDismiss: () => void;
  busy: boolean;
}) {
  if (!menuImport || menuImport.status === "done") return null;
  const inFlight = menuImport.status === "pending" || menuImport.status === "processing";
  const fileCount = menuImport.source_files?.length ?? 0;
  const fileLabel =
    fileCount > 1 ? ` (${fileCount} fichiers)` : menuImport.source_filename ? ` (${menuImport.source_filename})` : "";

  return (
    <div style={{ background: "var(--surface-card)", border: "1px solid var(--border-hair)", borderRadius: "var(--radius-sm)", padding: "12px 16px", marginBottom: 18, display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
      <FileText size={15} className={inFlight ? "forn-spin" : undefined} style={{ flex: "none", color: "var(--tomato-600)" }} />
      <span style={{ flex: 1, minWidth: 200, fontFamily: "var(--font-text)", fontSize: 13.5, color: inFlight ? "var(--ink-800)" : "var(--tomato-600)" }}>
        {inFlight ? (
          <>
            <strong>Lecture de ton menu en cours…</strong>
            {fileLabel} Tes articles apparaîtront ici automatiquement, tu peux continuer à naviguer.
          </>
        ) : (
          <>
            <strong>L&apos;import de ton menu a échoué</strong>
            {fileLabel}
            {menuImport.error ? ` : ${menuImport.error}` : "."}
          </>
        )}
      </span>
      {menuImport.status === "failed" && (
        <span style={{ display: "flex", gap: 8, flex: "none" }}>
          <Button variant="outline" iconLeft={<RefreshCw size={13} />} onClick={onRetry} disabled={busy}>
            {busy ? "Relance…" : "Relancer"}
          </Button>
          <Button variant="ghost" onClick={onDismiss} disabled={busy}>
            Ignorer
          </Button>
        </span>
      )}
    </div>
  );
}
