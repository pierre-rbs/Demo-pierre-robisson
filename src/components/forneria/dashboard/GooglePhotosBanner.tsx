"use client";
import * as React from "react";
import { Camera, RefreshCw } from "lucide-react";
import { Button } from "../ui";
import type { GooglePhotoFetch } from "@/lib/forneria/types";

/**
 * Bandeau des photos Google Maps sur la page Menu : récupération en cours,
 * échec (relance/abandon), ou photos en attente de tri manuel. Rafraîchi par
 * l'abonnement Realtime de MenuClient sur `google_photo_fetch`.
 */
export function GooglePhotosBanner({
  fetch,
  pendingCount,
  onRetry,
  onDismiss,
  onDismissPending,
  onOpenTriage,
  busy,
}: {
  fetch: GooglePhotoFetch | null;
  pendingCount: number;
  onRetry: () => void;
  onDismiss: () => void;
  /** Arrêt définitif du tri : met de côté les photos restantes, le bandeau disparaît. */
  onDismissPending: () => void;
  onOpenTriage: () => void;
  busy: boolean;
}) {
  const inFlight = fetch?.status === "pending" || fetch?.status === "processing";
  const failed = fetch?.status === "failed";
  const toTriage = !inFlight && !failed && pendingCount > 0;
  if (!inFlight && !failed && !toTriage) return null;

  return (
    <div style={{ background: "var(--surface-card)", border: "1px solid var(--border-hair)", borderRadius: "var(--radius-sm)", padding: "12px 16px", marginBottom: 18, display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
      <Camera size={15} className={inFlight ? "forn-spin" : undefined} style={{ flex: "none", color: "var(--tomato-600)" }} />
      <span style={{ flex: 1, minWidth: 200, fontFamily: "var(--font-text)", fontSize: 13.5, color: failed ? "var(--tomato-600)" : "var(--ink-800)" }}>
        {inFlight ? (
          <>
            <strong>Récupération des photos de ta fiche Google…</strong> On te prévient dès qu&apos;elles sont
            prêtes à trier.
          </>
        ) : failed ? (
          <>
            <strong>La récupération des photos Google a échoué</strong>
            {fetch?.error ? ` : ${fetch.error}` : "."}
          </>
        ) : (
          <>
            <strong>
              {pendingCount} photo{pendingCount > 1 ? "s" : ""} Google à trier
            </strong>{" "}
            — associe-les à tes articles en quelques clics.
          </>
        )}
      </span>
      {failed && (
        <span style={{ display: "flex", gap: 8, flex: "none" }}>
          <Button variant="outline" iconLeft={<RefreshCw size={13} />} onClick={onRetry} disabled={busy}>
            {busy ? "Relance…" : "Relancer"}
          </Button>
          <Button variant="ghost" onClick={onDismiss} disabled={busy}>
            Ignorer
          </Button>
        </span>
      )}
      {toTriage && (
        <span style={{ display: "flex", gap: 8, flex: "none" }}>
          <Button variant="ghost" onClick={onDismissPending} disabled={busy}>
            Ne plus proposer
          </Button>
          <Button variant="primary" onClick={onOpenTriage}>
            Trier les photos
          </Button>
        </span>
      )}
    </div>
  );
}
