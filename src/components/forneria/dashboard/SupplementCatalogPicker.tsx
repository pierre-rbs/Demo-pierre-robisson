"use client";
import * as React from "react";
import { UtensilsCrossed } from "lucide-react";
import { AI_IMAGE_STYLES, aiImageStyleLabel, type AiImageStyleId } from "@/lib/forneria/ai-image-styles";
import { pickSupplementVisual, type PlatformSupplement } from "@/lib/forneria/platform-supplements";

/**
 * Catalogue plateforme de suppléments dans la fiche article (type
 * « Supplément ») : les extras courants déjà illustrés par l'admin. Toucher
 * une vignette pré-remplit nom + image — le pizzaiolo complète prix et
 * ciblage. Même geste que la bibliothèque de boissons : segmenté Fond clair /
 * Fond cuisine, avec repli sur la photo brute tant que les variantes IA ne
 * sont pas prêtes.
 */
export function SupplementCatalogPicker({
  supplements,
  imageUrl,
  busy,
  onPick,
}: {
  supplements: PlatformSupplement[];
  /** Image affichée de l'article — la vignette correspondante est marquée active. */
  imageUrl?: string | null;
  busy: boolean;
  /** style null = photo brute uploadée (aucune variante IA prête). */
  onPick: (supplement: PlatformSupplement, style: string | null) => void;
}) {
  const [style, setStyle] = React.useState<AiImageStyleId>("top-down");
  const available = supplements
    .map((sup) => ({ sup, visual: pickSupplementVisual(sup, style) }))
    .filter((x): x is { sup: PlatformSupplement; visual: NonNullable<ReturnType<typeof pickSupplementVisual>> } => !!x.visual);
  if (!available.length) return null;

  return (
    <div style={{ background: "var(--surface-card)", border: "1px solid var(--border-hair)", borderRadius: "var(--radius-sm)", padding: 16, display: "flex", flexDirection: "column", gap: 12 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <span style={{ display: "flex", alignItems: "center", gap: 8, fontFamily: "var(--font-text)", fontSize: 13.5, fontWeight: 600, color: "var(--ink-900)" }}>
          <UtensilsCrossed size={15} style={{ color: "var(--tomato-600)" }} /> Catalogue de suppléments
        </span>
        <span style={{ flex: 1 }} />
        <div style={{ display: "flex", gap: 4 }}>
          {AI_IMAGE_STYLES.map((s) => {
            const active = s.id === style;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => setStyle(s.id)}
                style={{
                  border: "1px solid var(--border-hair)",
                  borderRadius: "var(--radius-pill)",
                  padding: "4px 10px",
                  fontFamily: "var(--font-text)",
                  fontSize: 11.5,
                  fontWeight: 600,
                  cursor: active ? "default" : "pointer",
                  background: active ? "var(--ink-900)" : "transparent",
                  color: active ? "#fff" : "var(--text-muted)",
                }}
              >
                {aiImageStyleLabel(s.id, "supplement")}
              </button>
            );
          })}
        </div>
      </div>
      <p style={{ margin: 0, fontFamily: "var(--font-text)", fontSize: 12.5, color: "var(--text-muted)" }}>
        Les extras courants déjà illustrés — touche-en un pour reprendre son nom et sa photo, il ne reste que ton prix
        et le ciblage.
      </p>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
        {available.map(({ sup, visual }) => {
          const active = !!imageUrl && imageUrl === visual.url;
          // Photo brute (aucune variante IA prête) : cadrage du catalogue.
          const focus = visual.style === null ? { x: sup.focusX, y: sup.focusY } : { x: 50, y: 50 };
          return (
            <button
              key={sup.id}
              type="button"
              onClick={() => !active && onPick(sup, visual.style)}
              disabled={busy}
              style={{ background: "none", border: "none", padding: 0, cursor: busy || active ? "default" : "pointer", display: "flex", flexDirection: "column", alignItems: "center", gap: 4, width: 72 }}
            >
              <span
                style={{
                  width: 64,
                  height: 64,
                  borderRadius: "var(--radius-sm)",
                  overflow: "hidden",
                  display: "block",
                  background: `url(${visual.url}) ${focus.x}% ${focus.y}%/cover no-repeat`,
                  border: active ? "2px solid var(--tomato-600)" : "1px solid var(--border-hair)",
                  boxShadow: active ? "0 0 0 2px rgba(200,60,40,0.15)" : "none",
                }}
              />
              <span
                style={{
                  fontFamily: "var(--font-text)",
                  fontSize: 11,
                  fontWeight: active ? 700 : 500,
                  color: active ? "var(--tomato-600)" : "var(--text-muted)",
                  textAlign: "center",
                  lineHeight: 1.25,
                  display: "-webkit-box",
                  WebkitLineClamp: 2,
                  WebkitBoxOrient: "vertical",
                  overflow: "hidden",
                }}
              >
                {sup.name}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
