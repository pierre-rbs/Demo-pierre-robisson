"use client";
import * as React from "react";
import Link from "next/link";
import { Card } from "../ui";
import { ovenLoadDays } from "@/lib/forneria/availability";
import type { BookedLookup } from "@/lib/forneria/availability";
import type { PizzeriaConfig } from "@/lib/forneria/types";
import { vocab } from "@/lib/forneria/cuisines";

export type BookedRow = { date: string; mins: number; pizzas: number };

export function bookedLookup(rows: BookedRow[]): BookedLookup {
  const m = new Map<string, number>();
  for (const r of rows) m.set(`${r.date}_${r.mins}`, (m.get(`${r.date}_${r.mins}`) || 0) + r.pizzas);
  return (dateKey, mins) => m.get(`${dateKey}_${mins}`) || 0;
}

const barColor = (load: number) => (load >= 1 ? "var(--tomato-500)" : load >= 0.6 ? "var(--amber-400)" : "var(--basil-500)");

/** Charge du four : pizzas réservées par créneau de retrait, à partir de maintenant. */
export function Workload({ config, bookedRows }: { config: PizzeriaConfig; bookedRows: BookedRow[] }) {
  const days = React.useMemo(() => ovenLoadDays(config, bookedLookup(bookedRows)), [config, bookedRows]);
  const [dayKey, setDayKey] = React.useState<string | null>(null);
  // L'horizon de commande peut aller à J+30 : une semaine de puces, le reste
  // derrière « +N jours » pour ne pas noyer l'en-tête.
  const [showAllDays, setShowAllDays] = React.useState(false);
  const shownDays = showAllDays ? days : days.slice(0, 7);
  const day = days.find((d) => d.key === dayKey) || days[0];

  if (!day) return null;
  const slots = config.slots || { interval: 15, capacity: 8, lead: 20 };
  const totalBooked = day.slots.reduce((s, x) => s + (x.capacity - x.remaining), 0);
  const peak = day.slots.reduce<(typeof day.slots)[number] | null>(
    (best, x) => ((x.capacity - x.remaining) > (best ? best.capacity - best.remaining : -1) ? x : best),
    null,
  );
  const isToday = day.key === days[0].key;

  return (
    <Card padding="lg" style={{ marginBottom: 24 }}>
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 14, flexWrap: "wrap", marginBottom: 6 }}>
        <div>
          <h3 style={{ margin: 0, fontFamily: "var(--font-display)", textTransform: "uppercase", fontSize: 18, color: "var(--ink-900)" }}>{vocab(config.cuisine).workload}</h3>
          <p style={{ margin: "3px 0 0", fontFamily: "var(--font-text)", fontSize: 13, color: "var(--text-muted)" }}>
            {vocab(config.cuisine).items.charAt(0).toUpperCase() + vocab(config.cuisine).items.slice(1)} par créneau de {slots.interval || 15} min · capacité {slots.capacity || 8} —{" "}
            <Link href="/dashboard/reglages" style={{ color: "var(--tomato-600)" }}>Réglages › Créneaux de retrait</Link>
          </p>
        </div>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {shownDays.map((d) => {
            const on = d.key === day.key;
            return (
              <button key={d.key} onClick={() => setDayKey(d.key)} style={{ cursor: "pointer", whiteSpace: "nowrap", border: `1px solid ${on ? "var(--ink-900)" : "var(--border-hair)"}`, background: on ? "var(--ink-900)" : "var(--surface-card)", color: on ? "var(--cream-50)" : "var(--ink-800)", borderRadius: "var(--radius-pill)", padding: "6px 13px", fontFamily: "var(--font-text)", fontSize: 12.5, fontWeight: 600 }}>
                {d.label}
              </button>
            );
          })}
          {!showAllDays && days.length > 7 && (
            <button onClick={() => setShowAllDays(true)} style={{ cursor: "pointer", whiteSpace: "nowrap", border: "1px dashed var(--border-strong)", background: "var(--surface-card)", color: "var(--text-muted)", borderRadius: "var(--radius-pill)", padding: "6px 13px", fontFamily: "var(--font-text)", fontSize: 12.5, fontWeight: 600 }}>
              +{days.length - 7} jours
            </button>
          )}
        </div>
      </div>

      <div className="forn-scroll-x" style={{ display: "flex", alignItems: "flex-end", gap: 4, height: 128, paddingBottom: 4, paddingTop: 18 }}>
        {day.slots.length === 0 && (
          <div style={{ alignSelf: "center", width: "100%", textAlign: "center", fontFamily: "var(--font-text)", fontSize: 13.5, color: "var(--text-muted)" }}>
            Aucun créneau à venir {isToday ? "aujourd'hui — fermé ou journée terminée" : day.label.toLowerCase()}.
          </div>
        )}
        {day.slots.map((s, i) => {
          const booked = s.capacity - s.remaining;
          const load = booked / s.capacity;
          const interval = (config.slots || { interval: 15 }).interval || 15;
          const prev = day.slots[i - 1];
          const serviceBreak = prev != null && s.mins - prev.mins > interval;
          return (
            <React.Fragment key={s.mins}>
              {serviceBreak && <div aria-hidden style={{ flex: "0 0 1px", alignSelf: "stretch", margin: "0 8px", borderLeft: "1px dashed var(--border-strong)" }} />}
              <div title={`${s.t} · ${booked}/${s.capacity} ${vocab(config.cuisine).items}${s.full ? " · complet" : ""}`} style={{ flex: "1 0 44px", maxWidth: 64, display: "flex", flexDirection: "column", alignItems: "center", gap: 5, height: "100%", justifyContent: "flex-end" }}>
                <span style={{ fontFamily: "var(--font-display)", fontSize: 12.5, fontWeight: 600, color: s.full ? "var(--tomato-600)" : "var(--ink-800)", fontVariantNumeric: "tabular-nums", lineHeight: 1 }}>{booked}</span>
                <div style={{ width: "100%", maxWidth: 34, height: 64, borderRadius: 6, background: "var(--cream-200)", display: "flex", flexDirection: "column", justifyContent: "flex-end", overflow: "hidden" }}>
                  <div style={{ width: "100%", height: `${Math.min(100, Math.round(load * 100))}%`, background: barColor(load), transition: "height 300ms var(--ease-out)" }} />
                </div>
                <span style={{ fontFamily: "var(--font-text)", fontSize: 11, color: "var(--text-muted)", fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>{s.t}</span>
              </div>
            </React.Fragment>
          );
        })}
      </div>

      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap", marginTop: 12, paddingTop: 12, borderTop: "1px solid var(--border-hair)" }}>
        <span style={{ fontFamily: "var(--font-text)", fontSize: 13, color: "var(--text-body)" }}>
          <strong>{totalBooked}</strong> {totalBooked > 1 ? vocab(config.cuisine).items : vocab(config.cuisine).item} à sortir {isToday ? "d'ici la fermeture" : day.label.toLowerCase()}
          {peak && peak.capacity - peak.remaining > 0 ? <span style={{ color: "var(--text-muted)" }}> · pic à {peak.t}</span> : null}
        </span>
        <span style={{ display: "flex", gap: 14, fontFamily: "var(--font-text)", fontSize: 12, color: "var(--text-muted)" }}>
          {([["var(--basil-500)", "ok"], ["var(--amber-400)", "tendu"], ["var(--tomato-500)", "complet"]] as const).map(([c, l]) => (
            <span key={l} style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
              <span style={{ width: 9, height: 9, borderRadius: 3, background: c }} />
              {l}
            </span>
          ))}
        </span>
      </div>
    </Card>
  );
}
