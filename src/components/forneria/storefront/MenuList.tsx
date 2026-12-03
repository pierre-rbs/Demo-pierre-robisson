"use client";
/**
 * Variante « liste » de la carte (site_theme.sections.menu = "liste") : la
 * grille de cartes devient une liste typographique de menu imprimé — nom,
 * pointillés, prix. Réservée aux vitrines sur-mesure ; la variante « cartes »
 * (PizzaCard) reste le rendu de tous les autres tenants.
 *
 * Mêmes données et mêmes actions que la grille : cliquer une ligne ouvre la
 * popup d'options quand l'article en a, sinon ajoute au panier.
 */
import * as React from "react";
import { Plus } from "lucide-react";
import { Badge } from "../ui";
import { fmtPrice } from "@/lib/forneria/format";
import type { PizzaBadge } from "../PizzaCard";
import type { MenuItem } from "@/lib/forneria/types";

export type MenuListRow = {
  item: MenuItem;
  badges: PizzaBadge[];
  /** Allergènes confirmés, déjà formatés — null tant que le pizzaiolo n'a pas relu. */
  allergens?: string | null;
  onActivate: () => void;
};

export function MenuList({ rows }: { rows: MenuListRow[] }) {
  return (
    <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column" }}>
      {rows.map(({ item, badges, allergens, onActivate }, i) => {
        const from = item.sizes?.length ? Math.min(...item.sizes.map((s) => s.price)) : item.price;
        return (
          <li key={item.id}>
            <button
              type="button"
              onClick={onActivate}
              style={{
                width: "100%",
                textAlign: "left",
                cursor: "pointer",
                background: "none",
                border: "none",
                borderTop: i === 0 ? "none" : "var(--card-border)",
                padding: "18px 0",
                display: "flex",
                alignItems: "baseline",
                gap: 14,
                font: "inherit",
                color: "inherit",
              }}
            >
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: "flex", alignItems: "baseline", gap: 10, flexWrap: "wrap" }}>
                  <span
                    style={{
                      fontFamily: "var(--font-display)",
                      fontWeight: 600,
                      textTransform: "var(--section-title-case)" as React.CSSProperties["textTransform"],
                      letterSpacing: "0.02em",
                      fontSize: "var(--menu-item-size)",
                      color: "var(--ink-900)",
                    }}
                  >
                    {item.name}
                  </span>
                  {badges.map((b) => (
                    <Badge key={b.label} tone={b.tone}>
                      {b.label}
                    </Badge>
                  ))}
                </span>
                {item.ingredients && (
                  <span
                    style={{
                      display: "block",
                      marginTop: 4,
                      fontFamily: "var(--font-text)",
                      fontSize: 14.5,
                      lineHeight: 1.5,
                      color: "var(--text-muted)",
                    }}
                  >
                    {item.ingredients}
                  </span>
                )}
                {allergens && (
                  <span style={{ display: "block", marginTop: 4, fontFamily: "var(--font-text)", fontSize: 12.5, lineHeight: 1.45, color: "var(--text-subtle)" }}>
                    <span style={{ fontWeight: 600 }}>Allergènes :</span> {allergens}
                  </span>
                )}
              </span>
              {/* Les pointillés de menu imprimé : un filet en tirets qui relie
                  le nom au prix, et qui absorbe l'espace restant. */}
              <span aria-hidden style={{ flex: "1 1 24px", minWidth: 24, borderBottom: "1px dotted var(--border-strong)", transform: "translateY(-4px)" }} />
              <span style={{ display: "inline-flex", alignItems: "baseline", gap: 8, whiteSpace: "nowrap" }}>
                <span style={{ fontFamily: "var(--font-num, var(--font-text))", fontWeight: 700, fontSize: 17, color: "var(--tomato-600)" }}>
                  {item.sizes?.length ? `dès ${fmtPrice(from)}` : fmtPrice(item.price)}
                </span>
                <span
                  aria-hidden
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    width: 26,
                    height: 26,
                    borderRadius: "var(--radius-pill)",
                    background: "var(--tomato-500)",
                    color: "#fff",
                    alignSelf: "center",
                  }}
                >
                  <Plus size={15} />
                </span>
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
