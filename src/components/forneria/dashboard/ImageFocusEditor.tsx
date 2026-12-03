"use client";
import * as React from "react";

/**
 * Réglage du point focal de la photo d'un article : clic sur l'image pour
 * choisir le point à garder centré quand la vitrine recadre la photo (cartes,
 * mobile). Un aperçu montre le cadrage exact de la carte vitrine (16/10).
 */
export function ImageFocusEditor({
  imageUrl,
  x,
  y,
  onChange,
  title = "Recadrage sur la vitrine",
  hint = "Clique sur la photo pour choisir le point à garder centré quand l'image est recadrée (cartes, mobile).",
}: {
  imageUrl: string;
  x: number;
  y: number;
  onChange: (x: number, y: number) => void;
  /** Titre/explication remplaçables (ex. cadrage par défaut d'un fond IA). */
  title?: string;
  hint?: string;
}) {
  const pick = (e: React.MouseEvent<HTMLImageElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    onChange(
      Math.round(((e.clientX - r.left) / r.width) * 100),
      Math.round(((e.clientY - r.top) / r.height) * 100),
    );
  };

  return (
    <div style={{ background: "var(--surface-card)", border: "1px solid var(--border-hair)", borderRadius: "var(--radius-sm)", padding: 16, display: "flex", flexDirection: "column", gap: 10 }}>
      <div style={{ fontFamily: "var(--font-text)", fontSize: 13.5, fontWeight: 600, color: "var(--ink-900)" }}>{title}</div>
      <p style={{ margin: 0, fontFamily: "var(--font-text)", fontSize: 12.5, color: "var(--text-muted)" }}>{hint}</p>
      <div style={{ display: "flex", gap: 14, alignItems: "flex-start", flexWrap: "wrap" }}>
        <div style={{ position: "relative", flex: "1 1 200px", minWidth: 180 }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={imageUrl}
            alt="Choisir le point focal"
            onClick={pick}
            style={{ width: "100%", height: "auto", display: "block", borderRadius: "var(--radius-sm)", cursor: "crosshair" }}
          />
          {/* Repère du point focal courant */}
          <span
            aria-hidden
            style={{
              position: "absolute",
              left: `${x}%`,
              top: `${y}%`,
              transform: "translate(-50%, -50%)",
              width: 18,
              height: 18,
              borderRadius: "50%",
              border: "2px solid #fff",
              boxShadow: "0 0 0 2px var(--tomato-600), 0 1px 6px rgba(0,0,0,0.4)",
              pointerEvents: "none",
            }}
          />
        </div>
        <div style={{ flex: "1 1 160px", minWidth: 150, display: "flex", flexDirection: "column", gap: 6 }}>
          <div style={{ fontFamily: "var(--font-text)", fontSize: 12, color: "var(--text-muted)" }}>Aperçu carte vitrine</div>
          <div
            style={{
              width: "100%",
              aspectRatio: "16 / 10",
              borderRadius: "var(--radius-sm)",
              border: "1px solid var(--border-hair)",
              background: `url(${imageUrl}) ${x}% ${y}%/cover no-repeat`,
            }}
          />
        </div>
      </div>
    </div>
  );
}
