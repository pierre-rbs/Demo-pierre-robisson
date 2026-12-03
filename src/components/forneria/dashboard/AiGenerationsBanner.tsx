"use client";
import * as React from "react";
import { RefreshCw, Sparkles } from "lucide-react";
import { Button } from "../ui";
import { aiImageStyleLabel, subjectForMenuType } from "@/lib/forneria/ai-image-styles";
import type { AiImageVariant, MenuItem } from "@/lib/forneria/types";

export type AiGeneration = { item: MenuItem; variant: AiImageVariant };

/**
 * Bandeau de suivi des générations IA sur la page Menu : liste les jobs en
 * file/en cours et les échecs (avec relance). Alimenté par les données du
 * serveur et rafraîchi par l'abonnement Realtime de MenuClient.
 */
export function AiGenerationsBanner({
  generations,
  cuisine = "pizzeria",
  onRetry,
  retryingKey,
}: {
  generations: AiGeneration[];
  /** Type de resto : libellés des styles du produit principal. */
  cuisine?: string | null;
  onRetry: (itemId: string, style: string) => void;
  retryingKey: string | null;
}) {
  if (!generations.length) return null;

  return (
    <div style={{ background: "var(--surface-card)", border: "1px solid var(--border-hair)", borderRadius: "var(--radius-sm)", padding: "12px 16px", marginBottom: 18, display: "flex", flexDirection: "column", gap: 8 }}>
      {generations.map(({ item, variant }) => {
        const key = `${item.id}:${variant.style}`;
        const inFlight = variant.status === "pending" || variant.status === "processing";
        return (
          <div key={key} style={{ display: "flex", alignItems: "center", gap: 10, fontFamily: "var(--font-text)", fontSize: 13.5 }}>
            <Sparkles size={15} className={inFlight ? "forn-spin" : undefined} style={{ flex: "none", color: "var(--tomato-600)" }} />
            <span style={{ flex: 1, minWidth: 0, color: inFlight ? "var(--ink-800)" : "var(--tomato-600)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              <strong>{item.name}</strong> — {aiImageStyleLabel(variant.style, subjectForMenuType(item.type, cuisine))} :{" "}
              {variant.status === "pending" && "en file d'attente…"}
              {variant.status === "processing" && "génération en cours…"}
              {variant.status === "failed" && `échec${variant.error ? ` (${variant.error})` : ""}`}
            </span>
            {variant.status === "failed" && (
              <Button
                variant="outline"
                iconLeft={<RefreshCw size={13} />}
                onClick={() => onRetry(item.id, variant.style)}
                disabled={retryingKey === key}
              >
                {retryingKey === key ? "Relance…" : "Relancer"}
              </Button>
            )}
          </div>
        );
      })}
    </div>
  );
}
