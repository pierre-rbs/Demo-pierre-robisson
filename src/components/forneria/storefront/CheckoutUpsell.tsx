"use client";
/**
 * Bloc « Et avec ça ? » de l'étape Panier du checkout : suggestions de
 * desserts et boissons ajoutables en un tap. Jamais bloquant (le CTA
 * « Continuer » reste inchangé), une seule sollicitation : un article ajouté
 * sort des suggestions, le bloc disparaît quand il n'y a plus rien à proposer.
 */
import * as React from "react";
import posthog from "posthog-js";
import { Plus } from "lucide-react";
import { useCart } from "../cart";
import { ItemOptionsModal } from "./ItemOptionsModal";
import { applicableSupplements } from "@/lib/forneria/supplements";
import { pickUpsellItems } from "@/lib/forneria/upsell";
import { fmtPrice } from "@/lib/forneria/format";
import type { MenuItem, MenuSize } from "@/lib/forneria/types";

const TYPE_LABEL: Record<string, string> = { dessert: "Dessert", boisson: "Boisson" };

export function CheckoutUpsell({
  menu,
  slug,
  timezone,
}: {
  menu: MenuItem[];
  slug: string;
  timezone?: string | null;
}) {
  const cart = useCart();
  // Article dont la popup d'options (taille + suppléments) est ouverte.
  const [options, setOptions] = React.useState<MenuItem | null>(null);
  const suggestions = React.useMemo(
    () => pickUpsellItems(menu, cart.items, new Date(), timezone),
    [menu, cart.items, timezone],
  );
  if (suggestions.length === 0) return null;

  const add = (m: MenuItem, size?: MenuSize, sups?: MenuItem[]) => {
    const unitPrice = size?.price ?? m.price;
    cart.add({
      id: m.id,
      name: m.name,
      price: unitPrice,
      size: size?.label,
      supplements: sups?.length ? sups.map((s) => ({ id: s.id, name: s.name, price: s.price })) : undefined,
      ingredients: m.ingredients,
      type: m.type,
      image: m.image_url,
      upsell: true,
    });
    // Distinct d'item_added_to_cart : c'est la métrique du panier qui monte
    // grâce aux suggestions (l'argument « +15 % » de la landing).
    posthog.capture("upsell_item_added", {
      item_id: m.id,
      item_type: m.type,
      item_size: size?.label ?? null,
      unit_price: unitPrice,
      pizzeria_slug: slug,
    });
    setOptions(null);
  };

  return (
    <div style={{ marginTop: 24 }}>
      <h3
        style={{
          margin: "0 0 12px",
          fontFamily: "var(--font-display)",
          fontWeight: 600,
          textTransform: "uppercase",
          letterSpacing: "0.03em",
          fontSize: 19,
          color: "var(--ink-900)",
        }}
      >
        Et avec ça ?
      </h3>
      {/* auto-fill 150px : 2 cartes de front sur mobile, 3-4 selon la largeur
          de la colonne sur desktop — piloté par le conteneur, pas le viewport. */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(min(100%/2 - 6px, 150px), 1fr))", gap: 12 }}>
        {suggestions.map((m) => {
          const hasOptions = (m.sizes?.length ?? 0) > 0 || applicableSupplements(m, menu).length > 0;
          return (
            <button
              key={m.id}
              type="button"
              className="fr-upsell-card"
              onClick={() => (hasOptions ? setOptions(m) : add(m))}
              aria-label={`Ajouter ${m.name} (${fmtPrice(m.price)})`}
              style={{
                display: "flex",
                flexDirection: "column",
                padding: 0,
                background: "var(--surface-card)",
                border: "1px solid var(--border-hair)",
                borderRadius: "var(--radius-md)",
                boxShadow: "var(--shadow-sm)",
                overflow: "hidden",
                cursor: "pointer",
                textAlign: "left",
                transition: "transform var(--dur-base) var(--ease-out), box-shadow var(--dur-base) var(--ease-out)",
              }}
            >
              <span style={{ position: "relative", display: "block", width: "100%", aspectRatio: "4 / 3" }}>
                {m.image_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={m.image_url}
                    alt=""
                    style={{
                      position: "absolute",
                      inset: 0,
                      width: "100%",
                      height: "100%",
                      objectFit: "cover",
                      objectPosition: `${m.image_focus_x ?? 50}% ${m.image_focus_y ?? 50}%`,
                    }}
                  />
                ) : (
                  <span
                    aria-hidden
                    style={{
                      position: "absolute",
                      inset: 0,
                      background: "radial-gradient(circle at 38% 32%, var(--amber-400), var(--tomato-600))",
                    }}
                  />
                )}
                <span
                  style={{
                    position: "absolute",
                    top: 8,
                    left: 8,
                    padding: "3px 9px",
                    borderRadius: "var(--radius-pill)",
                    background: "var(--cream-50)",
                    fontFamily: "var(--font-text)",
                    fontWeight: 700,
                    fontSize: 10.5,
                    textTransform: "uppercase",
                    letterSpacing: "0.07em",
                    color: "var(--ink-800)",
                    boxShadow: "var(--shadow-sm)",
                  }}
                >
                  {TYPE_LABEL[m.type] ?? m.type}
                </span>
              </span>
              <span style={{ display: "flex", flexDirection: "column", gap: 6, padding: "10px 12px 12px", flex: 1 }}>
                <span
                  style={{
                    fontFamily: "var(--font-display)",
                    fontWeight: 600,
                    textTransform: "uppercase",
                    fontSize: 15,
                    lineHeight: 1.15,
                    color: "var(--ink-900)",
                  }}
                >
                  {m.name}
                </span>
                <span style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginTop: "auto" }}>
                  <span style={{ fontFamily: "var(--font-text)", fontWeight: 700, fontSize: 14.5, color: "var(--ink-900)" }}>
                    {(m.sizes?.length ?? 0) > 0 ? "dès " : "+"}
                    {fmtPrice(m.price)}
                  </span>
                  <span
                    aria-hidden
                    style={{
                      width: 30,
                      height: 30,
                      borderRadius: "50%",
                      flex: "none",
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                      background: "var(--tomato-500)",
                      color: "var(--cream-50)",
                      boxShadow: "var(--shadow-sm)",
                    }}
                  >
                    <Plus size={17} strokeWidth={2.5} />
                  </span>
                </span>
              </span>
            </button>
          );
        })}
      </div>
      <style>{`
        .fr-upsell-card:hover{transform:translateY(-2px);box-shadow:var(--shadow-md)}
        .fr-upsell-card:active{transform:translateY(0)}
      `}</style>
      {options && (
        <ItemOptionsModal
          item={options}
          supplements={applicableSupplements(options, menu)}
          onConfirm={(size, sups) => add(options, size, sups)}
          onClose={() => setOptions(null)}
        />
      )}
    </div>
  );
}
