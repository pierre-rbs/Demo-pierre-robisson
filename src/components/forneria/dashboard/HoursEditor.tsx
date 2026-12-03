"use client";
import * as React from "react";
import { Plus, X } from "lucide-react";
import { IconButton } from "../ui";
import { DAYS, DOW } from "@/lib/forneria/defaults";
import type { DaySchedule, WeekSchedule } from "@/lib/forneria/types";

export const timeStyle: React.CSSProperties = {
  fontFamily: "var(--font-text)",
  fontSize: 14,
  padding: "7px 9px",
  border: "1px solid var(--border-strong)",
  borderRadius: "var(--radius-sm)",
  background: "var(--surface-card)",
  color: "var(--ink-900)",
  fontVariantNumeric: "tabular-nums",
};

export function HoursEditor({ schedule, onChange, showAddresses = false }: { schedule: WeekSchedule; onChange: (s: WeekSchedule) => void; showAddresses?: boolean }) {
  const todayKey = DOW[new Date().getDay()];
  const setDay = (key: string, day: DaySchedule) => onChange({ ...schedule, [key]: day });
  const toggleClosed = (key: string) => {
    const d = schedule[key] || { closed: true, slots: [] };
    const willOpen = d.closed;
    setDay(key, { ...d, closed: !d.closed, slots: willOpen && !(d.slots || []).length ? [["11:30", "14:00"]] : d.slots || [] });
  };
  const setSlot = (key: string, i: number, j: 0 | 1, val: string) => {
    const d = schedule[key];
    setDay(key, { ...d, slots: d.slots.map((s, si) => (si === i ? (j === 0 ? [val, s[1]] : [s[0], val]) : s)) as [string, string][] });
  };
  const addSlot = (key: string) => {
    const d = schedule[key] || { closed: false, slots: [] };
    setDay(key, { ...d, closed: false, slots: [...(d.slots || []), ["18:30", "22:30"]] as [string, string][] });
  };
  const rmSlot = (key: string, i: number) => {
    const d = schedule[key];
    setDay(key, { ...d, slots: d.slots.filter((_, si) => si !== i) });
  };

  return (
    <div style={{ display: "flex", flexDirection: "column" }}>
      {DAYS.map(([key, label], i) => {
        const d = schedule[key] || { closed: true, slots: [] };
        const open = !d.closed;
        return (
          <div key={key} className="forn-hours-row" style={{ padding: "14px 0", borderTop: i ? "1px solid var(--border-hair)" : "none" }}>
            <div className="he-day">
              <div style={{ fontFamily: "var(--font-text)", fontSize: 15, fontWeight: 600, color: "var(--ink-900)", display: "flex", alignItems: "center", gap: 6 }}>
                {label}
                {key === todayKey && <span style={{ width: 6, height: 6, borderRadius: "50%", background: "var(--basil-500)" }} />}
              </div>
              <button onClick={() => toggleClosed(key)} style={{ marginTop: 4, background: "none", border: "none", cursor: "pointer", padding: 0, fontFamily: "var(--font-text)", fontSize: 12.5, fontWeight: 600, color: open ? "var(--basil-600)" : "var(--stone-500)" }}>
                {open ? "Ouvert" : "Fermé"}
              </button>
            </div>
            <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 8 }}>
              {!open && <span style={{ fontFamily: "var(--font-text)", fontSize: 14, color: "var(--text-subtle)", paddingTop: 7 }}>Fermé</span>}
              {open &&
                (d.slots || []).map((s, si) => (
                  <div key={si} style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    <input type="time" value={s[0]} onChange={(e) => setSlot(key, si, 0, e.target.value)} style={timeStyle} />
                    <span style={{ color: "var(--text-muted)" }}>–</span>
                    <input type="time" value={s[1]} onChange={(e) => setSlot(key, si, 1, e.target.value)} style={timeStyle} />
                    <IconButton variant="ghost" size="sm" label="Retirer le créneau" onClick={() => rmSlot(key, si)}>
                      <X size={15} />
                    </IconButton>
                  </div>
                ))}
              {open && (
                <button onClick={() => addSlot(key)} style={{ alignSelf: "flex-start", background: "none", border: "none", cursor: "pointer", padding: 0, display: "inline-flex", alignItems: "center", gap: 5, color: "var(--tomato-600)", fontFamily: "var(--font-text)", fontSize: 13, fontWeight: 600 }}>
                  <Plus size={14} /> Créneau
                </button>
              )}
              {open && showAddresses && (
                <input
                  value={d.address ?? ""}
                  placeholder="Adresse ce jour-là (sinon adresse principale)"
                  onChange={(e) => setDay(key, { ...d, address: e.target.value })}
                  style={{ ...timeStyle, fontVariantNumeric: "normal", width: "100%", maxWidth: 420 }}
                />
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
