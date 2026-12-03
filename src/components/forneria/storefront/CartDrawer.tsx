"use client";
import * as React from "react";
import Link from "next/link";
import { Plus, ShoppingBag, X } from "lucide-react";
import { Button, IconButton, PriceTag, QuantityStepper } from "../ui";
import { cartKey, cartUnitPrice, useCart, type CartItem } from "../cart";
import { applicableSupplements } from "@/lib/forneria/supplements";
import { vocab } from "@/lib/forneria/cuisines";
import type { MenuItem } from "@/lib/forneria/types";

export function CartDrawer({
  slug,
  cuisine,
  menu,
  open,
  onClose,
  onEditLine,
  priceNotice = null,
}: {
  slug: string;
  cuisine?: string | null;
  /** Carte complète — sert à savoir quelle ligne peut encore recevoir un supplément. */
  menu: MenuItem[];
  open: boolean;
  onClose: () => void;
  /** Rouvre la popup d'options sur une ligne du panier (relance suppléments). */
  onEditLine: (line: CartItem, item: MenuItem) => void;
  /** Mention des prix (« Prix TTC ») sous le sous-total. */
  priceNotice?: string | null;
}) {
  const cart = useCart();
  const byId = React.useMemo(() => new Map(menu.map((m) => [m.id, m])), [menu]);
  return (
    <>
      <div
        onClick={onClose}
        style={{
          position: "fixed",
          inset: 0,
          background: "rgba(20,18,16,0.45)",
          opacity: open ? 1 : 0,
          pointerEvents: open ? "auto" : "none",
          transition: "opacity 220ms",
          zIndex: 40,
        }}
      />
      <aside
        style={{
          position: "fixed",
          top: 0,
          right: 0,
          height: "100%",
          width: "min(420px,92vw)",
          background: "var(--cream-50)",
          boxShadow: "var(--shadow-lg)",
          transform: open ? "translateX(0)" : "translateX(100%)",
          transition: "transform 260ms var(--ease-out)",
          zIndex: 50,
          display: "flex",
          flexDirection: "column",
        }}
      >
        <div style={{ padding: "20px 22px", display: "flex", alignItems: "center", justifyContent: "space-between", borderBottom: "1px solid var(--border-hair)" }}>
          <h2 style={{ margin: 0, fontFamily: "var(--font-display)", textTransform: "uppercase", fontSize: 22, color: "var(--ink-900)" }}>
            Ton panier
          </h2>
          <IconButton variant="soft" label="Fermer" onClick={onClose}>
            <X size={18} />
          </IconButton>
        </div>
        <div style={{ flex: 1, overflowY: "auto", padding: "14px 22px", display: "flex", flexDirection: "column", gap: 12 }}>
          {cart.items.length === 0 && (
            <div style={{ textAlign: "center", color: "var(--text-muted)", padding: "60px 0", fontFamily: "var(--font-text)" }}>
              <ShoppingBag size={34} style={{ display: "inline-block" }} />
              <p style={{ marginTop: 12 }}>
                Ton panier est vide.
                <br />
                {vocab(cuisine).cartEmpty}
              </p>
            </div>
          )}
          {cart.items.map((it, i) => {
            // Relance suppléments : proposée seulement s'il RESTE un supplément
            // applicable à cocher (article toujours à la carte, tous les autres
            // déjà pris → plus rien à vendre, le bouton disparaît).
            const menuItem = byId.get(it.id);
            const chosen = new Set((it.supplements ?? []).map((s) => s.id));
            const left = menuItem ? applicableSupplements(menuItem, menu).filter((s) => !chosen.has(s.id)) : [];
            return (
              <div
                key={cartKey(it)}
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: 10,
                  background: "var(--surface-card)",
                  border: "1px solid var(--border-hair)",
                  borderRadius: "var(--radius-md)",
                  padding: 12,
                }}
              >
                <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
                  {it.image ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={it.image} alt={it.name} style={{ width: 52, height: 52, borderRadius: "var(--radius-sm)", flex: "none", objectFit: "cover" }} />
                  ) : (
                    <div style={{ width: 52, height: 52, borderRadius: "var(--radius-sm)", flex: "none", background: "radial-gradient(circle at 38% 32%, var(--amber-400), var(--tomato-600))" }} />
                  )}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontFamily: "var(--font-display)", fontWeight: 600, textTransform: "uppercase", fontSize: 16, color: "var(--ink-900)" }}>
                      {it.name}
                    </div>
                    {it.size && (
                      <div style={{ fontFamily: "var(--font-text)", fontSize: 13, color: "var(--text-muted)" }}>{it.size}</div>
                    )}
                    {(it.supplements ?? []).map((s) => (
                      <div key={s.id} style={{ fontFamily: "var(--font-text)", fontSize: 12.5, color: "var(--text-muted)" }}>
                        + {s.name} · {s.price.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €
                      </div>
                    ))}
                    <PriceTag amount={cartUnitPrice(it)} size="sm" />
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 6 }}>
                    <QuantityStepper value={it.qty} min={1} size="sm" onChange={(n) => cart.setQty(cartKey(it), n)} />
                    <button
                      onClick={() => cart.remove(cartKey(it))}
                      style={{ background: "none", border: "none", color: "var(--text-muted)", cursor: "pointer", fontSize: 12, fontFamily: "var(--font-text)" }}
                    >
                      Retirer
                    </button>
                  </div>
                </div>
                {menuItem && left.length > 0 && (
                  <button
                    type="button"
                    className="forn-nudge"
                    onClick={() => onEditLine(it, menuItem)}
                    // Balancement décalé d'une ligne à l'autre : synchrones, les
                    // boutons feraient sursauter tout le panier d'un bloc.
                    style={{
                      animationDelay: `${i * 900}ms`,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: 7,
                      width: "100%",
                      padding: "9px 12px",
                      background: "var(--tomato-50)",
                      border: "1px dashed var(--tomato-400)",
                      borderRadius: "var(--radius-pill)",
                      color: "var(--tomato-600)",
                      fontFamily: "var(--font-text)",
                      fontWeight: 700,
                      fontSize: 13,
                      cursor: "pointer",
                    }}
                  >
                    <Plus size={15} strokeWidth={2.5} />
                    {chosen.size > 0 ? "Encore un supplément ?" : "Ajoute un supplément"}
                  </button>
                )}
              </div>
            );
          })}
        </div>
        {cart.items.length > 0 && (
          <div style={{ borderTop: "1px solid var(--border-hair)", padding: "18px 22px 22px", background: "var(--surface-card)" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 14 }}>
              <span style={{ fontFamily: "var(--font-text)", color: "var(--text-muted)", fontSize: 14 }}>Sous-total</span>
              <PriceTag amount={cart.subtotal} size="lg" />
            </div>
            {priceNotice && (
              <div style={{ margin: "-8px 0 12px", textAlign: "right", fontFamily: "var(--font-text)", fontSize: 11.5, color: "var(--text-subtle)" }}>{priceNotice}</div>
            )}
            <Link href={`/${slug}/commande`} style={{ textDecoration: "none" }}>
              <Button variant="primary" fullWidth size="lg">
                Commander →
              </Button>
            </Link>
          </div>
        )}
      </aside>
    </>
  );
}
