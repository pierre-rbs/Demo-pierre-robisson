"use client";
import * as React from "react";
import { CupSoda } from "lucide-react";
import { AI_IMAGE_STYLES, aiImageStyleLabel, type AiImageStyleId } from "@/lib/forneria/ai-image-styles";
import { pickDrinkVariant, type PlatformDrink, type PlatformDrinkImage } from "@/lib/forneria/platform-drinks";

/**
 * Bibliothèque plateforme de boissons dans la fiche article (type
 * « Boissons ») : les grandes marques déjà illustrées par l'admin. Toucher un
 * produit = « je vends ça » — nom + image pré-remplis, gratuit (aucun appel
 * OpenAI). Le segmenté choisit le style d'image appliqué ; une boisson sans
 * variante prête pour le style courant retombe sur l'autre (pickDrinkVariant).
 */
export function DrinkLibraryPicker({
  drinks,
  imageUrl,
  busy,
  onPick,
}: {
  drinks: PlatformDrink[];
  /** Image affichée de l'article — la vignette correspondante est marquée active. */
  imageUrl?: string | null;
  busy: boolean;
  onPick: (drink: PlatformDrink, variant: PlatformDrinkImage) => void;
}) {
  const [style, setStyle] = React.useState<AiImageStyleId>("top-down");
  const available = drinks
    .map((drink) => ({ drink, variant: pickDrinkVariant(drink, style) }))
    .filter((x): x is { drink: PlatformDrink; variant: PlatformDrinkImage } => !!x.variant);
  if (!available.length) return null;

  return (
    <div style={{ background: "var(--surface-card)", border: "1px solid var(--border-hair)", borderRadius: "var(--radius-sm)", padding: 16, display: "flex", flexDirection: "column", gap: 12 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <span style={{ display: "flex", alignItems: "center", gap: 8, fontFamily: "var(--font-text)", fontSize: 13.5, fontWeight: 600, color: "var(--ink-900)" }}>
          <CupSoda size={15} style={{ color: "var(--tomato-600)" }} /> Bibliothèque de boissons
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
                {aiImageStyleLabel(s.id, "boisson")}
              </button>
            );
          })}
        </div>
      </div>
      <p style={{ margin: 0, fontFamily: "var(--font-text)", fontSize: 12.5, color: "var(--text-muted)" }}>
        Les grandes marques déjà illustrées — touche un produit pour reprendre son nom et son image, il ne reste que ton prix.
      </p>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
        {available.map(({ drink, variant }) => {
          const active = !!imageUrl && imageUrl === variant.url;
          return (
            <button
              key={drink.id}
              type="button"
              onClick={() => !active && onPick(drink, variant)}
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
                  background: `center/cover url(${variant.url})`,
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
                {drink.name}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
