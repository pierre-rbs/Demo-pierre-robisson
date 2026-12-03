"use client";
import * as React from "react";
import { Card, Tabs } from "../ui";

type Serie = { label: string; total: number }[];

/**
 * Carte « Tendance » de la page Statistiques : CA par semaine ou par mois,
 * barres verticales (même langage visuel que « Ventes des 7 derniers jours »).
 * Séries calculées côté serveur, seul l'onglet actif vit côté client.
 */
export function StatsTrend({ weeks, months }: { weeks: Serie; months: Serie }) {
  const [tab, setTab] = React.useState<"weeks" | "months">("weeks");
  const serie = tab === "weeks" ? weeks : months;
  const max = Math.max(1, ...serie.map((s) => s.total));
  return (
    <Card padding="lg" style={{ gridColumn: "1 / -1" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap", marginBottom: 22 }}>
        <h3 style={{ margin: 0, fontFamily: "var(--font-display)", textTransform: "uppercase", fontSize: 18, color: "var(--ink-900)" }}>Tendance</h3>
        <Tabs
          items={[
            { value: "weeks", label: "8 semaines" },
            { value: "months", label: "6 mois" },
          ]}
          value={tab}
          onChange={(v) => setTab(v as "weeks" | "months")}
        />
      </div>
      <div style={{ display: "flex", alignItems: "flex-end", gap: "clamp(6px,1.5vw,18px)", height: 190 }}>
        {serie.map((s, i) => {
          const v = Math.round(s.total);
          const isMax = s.total === max && s.total > 0;
          return (
            <div key={`${tab}-${i}`} style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", gap: 8, height: "100%", justifyContent: "flex-end" }}>
              <span style={{ fontFamily: "var(--font-display)", fontSize: 12.5, color: "var(--ink-800)", fontVariantNumeric: "tabular-nums" }}>{v ? v : "—"}</span>
              <div style={{ width: "100%", maxWidth: 54, height: `${(s.total / max) * 100}%`, minHeight: v ? 4 : 0, borderRadius: "8px 8px 0 0", background: isMax ? "var(--tomato-500)" : "var(--amber-400)" }} />
              <span style={{ fontFamily: "var(--font-text)", fontSize: 12.5, color: "var(--text-muted)" }}>{s.label}</span>
            </div>
          );
        })}
      </div>
    </Card>
  );
}
