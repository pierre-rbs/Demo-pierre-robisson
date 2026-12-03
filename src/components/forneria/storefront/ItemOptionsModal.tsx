"use client";
/**
 * Popup d'options à l'ajout au panier : choix de la taille (articles
 * multi-formats), suppléments cochables (0/1 chacun) et cross-sell sides puis
 * boissons (0/1 chacun, ajoutés comme lignes séparées du panier), avec le prix
 * total recalculé en direct sur le bouton d'ajout.
 */
import * as React from "react";
import { Check, Plus } from "lucide-react";
import { allergensLine } from "@/lib/forneria/allergens";
import { Button } from "../ui";
import { Modal } from "../Modal";
import { cheapestSize } from "@/lib/forneria/upsell";
import type { MenuItem, MenuSize } from "@/lib/forneria/types";

const euros = (n: number) => n.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " €";

/** Section de cross-sell affichée après les suppléments (sides, boissons…). */
export type CrossSellSection = { label: string; items: MenuItem[] };

/**
 * Rangée compacte de la liste d'options : miniature + nom (+ format) + prix +
 * pastille +/✓ — un tap sur toute la rangée pour (dé)sélectionner.
 */
function OptionRow({ item, sub, on, onToggle }: { item: MenuItem; sub?: string | null; on: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={on}
      aria-label={`${on ? "Retirer" : "Ajouter"} ${item.name} (+${euros(item.price)})`}
      style={{
        display: "flex",
        alignItems: "center",
        gap: 12,
        padding: "8px 12px 8px 8px",
        background: "var(--surface-card)",
        border: on ? "1.5px solid var(--tomato-500)" : "1px solid var(--border-hair)",
        borderRadius: "var(--radius-md)",
        boxShadow: on ? "var(--shadow-md)" : "var(--shadow-sm)",
        cursor: "pointer",
        textAlign: "left",
        transition: "border-color var(--dur-base) var(--ease-out), box-shadow var(--dur-base) var(--ease-out)",
      }}
    >
      <span
        style={{
          position: "relative",
          display: "block",
          width: 56,
          height: 56,
          flex: "none",
          borderRadius: "var(--radius-sm)",
          overflow: "hidden",
        }}
      >
        {item.image_url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={item.image_url}
            alt=""
            style={{
              position: "absolute",
              inset: 0,
              width: "100%",
              height: "100%",
              objectFit: "cover",
              objectPosition: `${item.image_focus_x ?? 50}% ${item.image_focus_y ?? 50}%`,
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
      </span>
      <span style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 2 }}>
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
          {item.name}
        </span>
        {sub && <span style={{ fontFamily: "var(--font-text)", fontSize: 12.5, color: "var(--text-muted)" }}>{sub}</span>}
      </span>
      <span style={{ flex: "none", fontFamily: "var(--font-text)", fontWeight: 700, fontSize: 14, color: "var(--ink-900)" }}>
        +{euros(item.price)}
      </span>
      <span
        aria-hidden
        style={{
          width: 28,
          height: 28,
          borderRadius: "50%",
          flex: "none",
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          background: on ? "var(--tomato-500)" : "transparent",
          border: on ? "1.5px solid var(--tomato-500)" : "1.5px solid var(--border-strong)",
          color: on ? "var(--cream-50)" : "var(--ink-800)",
          transition: "background var(--dur-base) var(--ease-out), border-color var(--dur-base) var(--ease-out)",
        }}
      >
        {on ? <Check size={15} strokeWidth={2.5} /> : <Plus size={15} strokeWidth={2.5} />}
      </span>
    </button>
  );
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <div style={{ fontFamily: "var(--font-text)", fontSize: 13, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.05em", color: "var(--text-muted)" }}>
      {children}
    </div>
  );
}

export function ItemOptionsModal({
  item,
  supplements,
  crossSell = [],
  initial,
  qty = 1,
  confirmLabel = "Ajouter",
  onConfirm,
  onClose,
}: {
  item: MenuItem;
  /** Suppléments applicables à l'article (déjà filtrés/triés). */
  supplements: MenuItem[];
  /** Sections cross-sell (sides puis boissons), déjà filtrées/triées — lignes séparées du panier. */
  crossSell?: CrossSellSection[];
  /** Options déjà retenues quand la popup rouvre une ligne du panier (taille, suppléments cochés). */
  initial?: { size?: string; supplementIds?: string[] };
  /** Quantité de la ligne éditée : le total du bouton la multiplie (1 à l'ajout). */
  qty?: number;
  /** Libellé du bouton de confirmation — « Mettre à jour » en édition. */
  confirmLabel?: string;
  onConfirm: (size: MenuSize | undefined, supplements: MenuItem[], extras: MenuItem[]) => void;
  onClose: () => void;
}) {
  const sizes = item.sizes ?? [];
  // En édition, on rouvre sur les options de la ligne ; à l'ajout, sur la
  // taille la moins chère (la taille persistée est retrouvée par son label,
  // seul champ stocké au panier).
  const [size, setSize] = React.useState<MenuSize | undefined>(
    () => sizes.find((s) => s.label === initial?.size) ?? cheapestSize(item),
  );
  const [checked, setChecked] = React.useState<Set<string>>(() => new Set(initial?.supplementIds ?? []));
  const [extraIds, setExtraIds] = React.useState<Set<string>>(new Set());

  const toggle = (set: React.Dispatch<React.SetStateAction<Set<string>>>) => (id: string) =>
    set((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const toggleSup = toggle(setChecked);
  const toggleExtra = toggle(setExtraIds);

  const picked = supplements.filter((s) => checked.has(s.id));
  // Popup élargie (donc deux colonnes d'options) seulement quand il y a de quoi
  // les remplir : quelques tailles seules n'ont pas besoin de 720 px.
  const optionRows = supplements.length + crossSell.reduce((n, sec) => n + sec.items.length, 0);
  // item.price d'un multi-format = prix le plus bas : cohérent avec la taille
  // la moins chère ajoutée par défaut pour les extras (HomeClient).
  const extras = crossSell.flatMap((sec) => sec.items).filter((x) => extraIds.has(x.id));
  // Les options portent sur TOUTE la ligne : éditer une ligne à 2 exemplaires
  // facture deux fois le supplément — le bouton doit l'annoncer. Les extras
  // cross-sell, eux, partent en lignes séparées à 1 exemplaire.
  const total =
    ((size?.price ?? item.price) + picked.reduce((s, x) => s + x.price, 0)) * qty +
    extras.reduce((s, x) => s + x.price, 0);

  return (
    <Modal
      title={item.name}
      onClose={onClose}
      width={optionRows >= 4 ? 720 : 460}
      align="center"
      fitViewport
      footer={
        <Button variant="primary" fullWidth onClick={() => onConfirm(size, picked, extras)}>
          {confirmLabel} — {euros(total)}
        </Button>
      }
    >
      <div style={{ padding: 22, display: "flex", flexDirection: "column", gap: 20 }}>
        {/* Dernier écran avant l'ajout : ce que le client mange, et ses
            allergènes confirmés (INCO) — rien tant qu'ils ne sont pas relus. */}
        {(item.ingredients || allergensLine(item)) && (
          <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            {item.ingredients && (
              <p style={{ margin: 0, fontFamily: "var(--font-text)", fontSize: 14, lineHeight: 1.5, color: "var(--text-muted)" }}>{item.ingredients}</p>
            )}
            {allergensLine(item) && (
              <p style={{ margin: 0, fontFamily: "var(--font-text)", fontSize: 12, lineHeight: 1.45, color: "var(--text-subtle)" }}>
                <span style={{ fontWeight: 600 }}>Allergènes :</span> {allergensLine(item)}
              </p>
            )}
          </div>
        )}
        {sizes.length > 0 && (
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <SectionTitle>Taille</SectionTitle>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              {sizes.map((s) => {
                const selected = size?.label === s.label;
                return (
                  <button
                    key={s.label}
                    type="button"
                    onClick={() => setSize(s)}
                    aria-pressed={selected}
                    style={{
                      fontFamily: "var(--font-text)",
                      fontWeight: 600,
                      fontSize: 13.5,
                      color: selected ? "var(--cream-50)" : "var(--ink-900)",
                      background: selected ? "var(--tomato-500)" : "var(--surface-card)",
                      border: "1px solid var(--tomato-500)",
                      padding: "8px 14px",
                      borderRadius: "var(--radius-pill)",
                      cursor: "pointer",
                      transition: "background var(--dur-base) var(--ease-out), color var(--dur-base) var(--ease-out)",
                    }}
                  >
                    {s.label} · {euros(s.price)}
                  </button>
                );
              })}
            </div>
          </div>
        )}
        {supplements.length > 0 && (
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <SectionTitle>Suppléments</SectionTitle>
            {/* Liste compacte, les plus commandés d'abord : une rangée par
                supplément sur mobile, deux colonnes dès qu'il y a la largeur
                (.forn-opt-grid). Le scroll est celui du corps du modal. */}
            <div className="forn-opt-grid">
              {supplements.map((s) => (
                <OptionRow key={s.id} item={s} on={checked.has(s.id)} onToggle={() => toggleSup(s.id)} />
              ))}
            </div>
          </div>
        )}
        {/* Cross-sell sides puis boissons : mêmes rangées, mais chaque sélection
            devient une ligne séparée du panier (format le moins cher d'office,
            affiché sous le nom pour les multi-formats). */}
        {crossSell.map(
          (sec) =>
            sec.items.length > 0 && (
              <div key={sec.label} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                <SectionTitle>{sec.label}</SectionTitle>
                <div className="forn-opt-grid">
                  {sec.items.map((x) => (
                    <OptionRow key={x.id} item={x} sub={cheapestSize(x)?.label} on={extraIds.has(x.id)} onToggle={() => toggleExtra(x.id)} />
                  ))}
                </div>
              </div>
            ),
        )}
      </div>
    </Modal>
  );
}
