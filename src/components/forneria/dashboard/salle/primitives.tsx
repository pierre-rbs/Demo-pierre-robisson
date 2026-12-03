"use client";
/**
 * Forneria — les primitives tactiles de la caisse.
 *
 * Le dashboard se manipule à la souris ; la salle se manipule au doigt, en
 * mouvement, parfois d'une seule main. D'où ces quelques éléments qui ne
 * viennent pas de ui.tsx : 56 px de haut sur les actions d'encaissement,
 * 52 px sur les touches du pavé, des montants en chiffres tabulaires assez
 * grands pour se lire sans se pencher.
 */
import * as React from "react";

type Tone = "ink" | "tomato" | "basil" | "ghost";
const TONES: Record<Tone, { bg: string; fg: string }> = {
  ink: { bg: "var(--ink-900)", fg: "var(--cream-50)" },
  tomato: { bg: "var(--tomato-500)", fg: "#fff" },
  basil: { bg: "var(--basil-500)", fg: "#fff" },
  ghost: { bg: "#fff", fg: "var(--ink-900)" },
};

/** Le bouton de la caisse : 56 px, un sous-titre facultatif, rien d'autre. */
export function BtnBig({
  children,
  tone = "ink",
  onClick,
  disabled,
  sub,
  style,
}: {
  children: React.ReactNode;
  tone?: Tone;
  onClick?: () => void;
  disabled?: boolean;
  sub?: React.ReactNode;
  style?: React.CSSProperties;
}) {
  const t = TONES[tone];
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      style={{
        minHeight: 56,
        padding: "12px 18px",
        borderRadius: 12,
        border: tone === "ghost" ? "1px solid var(--border-strong)" : "none",
        background: disabled ? "var(--cream-200)" : t.bg,
        color: disabled ? "var(--stone-500)" : t.fg,
        fontFamily: "var(--font-display)",
        textTransform: "uppercase",
        letterSpacing: ".05em",
        fontSize: 15,
        cursor: disabled ? "default" : "pointer",
        display: "grid",
        gap: 2,
        justifyItems: "center",
        ...style,
      }}
    >
      <span>{children}</span>
      {sub && <span style={{ fontFamily: "var(--font-text)", textTransform: "none", letterSpacing: 0, fontSize: 12.5, opacity: 0.72 }}>{sub}</span>}
    </button>
  );
}

/**
 * Le pavé numérique. La saisie est une CHAÎNE, pas un nombre : « 12, » est un
 * état valide pendant la frappe, et arrondir en cours de route ferait sauter
 * les décimales sous les doigts.
 */
export function Pad({
  value,
  onChange,
  onValidate,
  label,
  cta = "Valider",
  disabled,
}: {
  value: string;
  onChange: (v: string) => void;
  onValidate: () => void;
  label: string;
  cta?: string;
  disabled?: boolean;
}) {
  const keys = ["1", "2", "3", "4", "5", "6", "7", "8", "9", ",", "0", "←"];
  const tap = (k: string) => {
    let v = String(value || "");
    if (k === "←") v = v.slice(0, -1);
    else if (k === ",") {
      if (!v.includes(",")) v = (v || "0") + ",";
    } else if (v.includes(",") && v.split(",")[1].length >= 2) return;
    else v += k;
    onChange(v);
  };
  return (
    <div>
      <div style={{ background: "var(--cream-50)", border: "1px solid var(--border-strong)", borderRadius: 12, padding: "14px 16px", marginBottom: 10, textAlign: "right" }}>
        <div style={{ fontSize: 11.5, fontFamily: "var(--font-display)", letterSpacing: ".09em", textTransform: "uppercase", color: "var(--stone-500)" }}>{label}</div>
        <div style={{ fontFamily: "var(--font-display)", fontSize: 32, color: "var(--ink-900)", fontVariantNumeric: "tabular-nums" }}>
          {value || "0"}
          <span style={{ fontSize: 20 }}> €</span>
        </div>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 8 }}>
        {keys.map((k) => (
          <button
            key={k}
            type="button"
            onClick={() => tap(k)}
            style={{ minHeight: 52, borderRadius: 10, border: "1px solid var(--border-hair)", background: "#fff", fontFamily: "var(--font-display)", fontSize: 20, cursor: "pointer", color: "var(--ink-900)" }}
          >
            {k}
          </button>
        ))}
      </div>
      <BtnBig tone="tomato" onClick={onValidate} disabled={disabled} style={{ width: "100%", marginTop: 8 }}>
        {cta}
      </BtnBig>
    </div>
  );
}

/** « 12,50 » → 1250 centimes. Une saisie vide ou bancale vaut zéro. */
export function padToCents(value: string): number {
  const n = Number(String(value).replace(",", "."));
  return Number.isFinite(n) ? Math.round(n * 100) : 0;
}
