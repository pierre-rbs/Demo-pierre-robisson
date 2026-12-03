"use client";
/**
 * Étiquettes des couches de la vue 3D : un trait de rappel part du bord de
 * chaque couche et mène à une pastille numérotée, les pastilles alignées en
 * colonne à droite de la pile — la lecture d'un schéma éclaté.
 *
 * Positionnées directement sur leurs nœuds DOM à chaque image (pas de
 * setState à 60 Hz) : la scène appelle `onLabels`, le parent relaie à
 * `placeRef.current`. `compact` : le numéro seul (la liste numérotée est à
 * côté), pour les cadres étroits.
 */
import * as React from "react";
import type { LabelPosition } from "@/lib/forneria/pizza-3d-scene";
import { layerSwatch } from "@/lib/forneria/pizza-3d-toppings";
import type { Pizza3dLayer } from "@/lib/forneria/types";

const pad = (n: number) => String(n).padStart(2, "0");

export type PlaceLabels = (positions: LabelPosition[]) => void;

export function Pizza3DLabels({
  layers,
  compact = false,
  placeRef,
}: {
  layers: Pizza3dLayer[];
  compact?: boolean;
  /** Rempli par le composant : la fonction à appeler depuis le onLabels de la scène. */
  placeRef: React.RefObject<PlaceLabels | null>;
}) {
  const rootRef = React.useRef<HTMLDivElement>(null);
  const rows = React.useRef<(HTMLSpanElement | null)[]>([]);
  const lines = React.useRef<(HTMLSpanElement | null)[]>([]);
  const pills = React.useRef<(HTMLSpanElement | null)[]>([]);
  const layersKey = layers.map((l) => l.label).join("|");

  React.useEffect(() => {
    // Largeurs des pastilles mesurées une fois (lectures groupées avant les
    // écritures : pas de mise en page forcée à chaque image).
    const widths: number[] = [];
    placeRef.current = (positions) => {
      const width = rootRef.current?.clientWidth ?? 0;
      for (const p of positions) widths[p.index] ||= pills.current[p.index]?.offsetWidth ?? 0;
      for (const p of positions) {
        const row = rows.current[p.index];
        const line = lines.current[p.index];
        if (!row || !line) continue;
        // La pastille reste dans le cadre ; le trait s'allonge ou raccourcit d'autant.
        const pillX = Math.max(p.x + 10, Math.min(p.labelX, width - widths[p.index] - 8));
        row.style.transform = `translate(${p.x}px, ${p.y}px) translateY(-50%)`;
        line.style.width = `${Math.max(6, pillX - p.x)}px`;
        row.style.opacity = p.visible ? "1" : "0";
      }
    };
    return () => {
      placeRef.current = null;
    };
  }, [placeRef, layersKey, compact]);

  return (
    <div ref={rootRef} aria-hidden style={{ position: "absolute", inset: 0, pointerEvents: "none", overflow: "hidden" }}>
      {layers.map((l, i) => (
        <span
          key={i}
          ref={(el) => {
            rows.current[i] = el;
          }}
          style={{
            position: "absolute",
            left: 0,
            top: 0,
            display: "flex",
            alignItems: "center",
            opacity: 0,
            transition: "opacity var(--dur-slow) var(--ease-out)",
            whiteSpace: "nowrap",
          }}
        >
          <span
            ref={(el) => {
              lines.current[i] = el;
            }}
            style={{ position: "relative", flex: "none", height: 1, width: 0, background: "rgba(252,248,240,0.5)" }}
          >
            <span style={{ position: "absolute", left: -3, top: -3, width: 7, height: 7, borderRadius: "50%", background: "var(--cream-50)" }} />
          </span>
          <span
            ref={(el) => {
              pills.current[i] = el;
            }}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 7,
              fontFamily: "var(--font-text)",
              fontSize: 12.5,
              color: "var(--ink-900)",
              background: "rgba(252,248,240,0.94)",
              padding: compact ? "4px 8px" : "5px 11px",
              borderRadius: "var(--radius-pill)",
              boxShadow: "var(--shadow-sm)",
            }}
          >
            <b style={{ color: "var(--tomato-600)", fontSize: 11, fontVariantNumeric: "tabular-nums" }}>{pad(i + 1)}</b>
            {!compact && (
              <>
                <span aria-hidden style={{ width: 8, height: 8, borderRadius: "50%", background: layerSwatch(l), flex: "none", boxShadow: "0 0 0 1.5px rgba(20,18,16,0.18)" }} />
                {l.label}
              </>
            )}
          </span>
        </span>
      ))}
    </div>
  );
}
