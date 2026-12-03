"use client";
/**
 * Réglages › Infos & horaires › « Congés et fermetures » : les fermetures
 * datées (closures.ts). Des jours entiers, bornes incluses ; la vitrine les
 * annonce et rouvre toute seule le lendemain du dernier jour. Les fermetures
 * passées disparaissent de la liste (et de la sauvegarde suivante).
 */
import * as React from "react";
import { CalendarX, X } from "lucide-react";
import { Button, Input } from "../ui";
import { closureDays, closureLabel, currentClosures, MAX_CLOSURE_DAYS, parseClosures } from "@/lib/forneria/closures";
import { dateKeyDiffDays, dateKeyInTz } from "@/lib/forneria/time";
import type { Closure } from "@/lib/forneria/types";

/** « 2026-9-24 » → « 2026-09-24 » (le format des champs date). */
function iso(dateKey: string): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

export function ClosuresEditor({ closures, timezone, onChange }: { closures: Closure[]; timezone?: string; onChange: (next: Closure[]) => void }) {
  const today = iso(dateKeyInTz(new Date(), timezone || "Europe/Paris"));
  const list = currentClosures(closures, today);
  const [from, setFrom] = React.useState(today);
  const [until, setUntil] = React.useState(today);
  const [note, setNote] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);

  const add = () => {
    if (!from || !until) return setError("Choisis les deux dates.");
    if (dateKeyDiffDays(today, from) < 0) return setError("La fermeture ne peut pas commencer dans le passé.");
    if (dateKeyDiffDays(from, until) < 0) return setError("La date de fin doit être après la date de début.");
    if (closureDays({ from, until }) > MAX_CLOSURE_DAYS) return setError(`${MAX_CLOSURE_DAYS} jours au plus : au-delà, mets plutôt ta vitrine hors ligne.`);
    setError(null);
    onChange(parseClosures([...list, { id: `${from}_${until}_${Date.now().toString(36)}`, from, until, note }]));
    setNote("");
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      {list.length > 0 && (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {list.map((c) => (
            <div key={c.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 12px", borderRadius: "var(--radius-sm)", background: "var(--cream-200)" }}>
              <CalendarX size={16} aria-hidden style={{ flex: "none", color: "var(--ink-800)" }} />
              <div style={{ flex: 1, minWidth: 0, fontFamily: "var(--font-text)" }}>
                <div style={{ fontSize: 14.5, fontWeight: 600, color: "var(--ink-900)" }}>Fermé {closureLabel(c)}</div>
                {c.note && <div style={{ fontSize: 13, color: "var(--text-muted)" }}>{c.note}</div>}
              </div>
              <Button variant="ghost" size="sm" iconLeft={<X size={14} />} onClick={() => onChange(list.filter((x) => x.id !== c.id))}>
                Retirer
              </Button>
            </div>
          ))}
        </div>
      )}
      <div style={{ display: "flex", alignItems: "flex-end", gap: 12, flexWrap: "wrap" }}>
        <Input label="Du" type="date" min={today} value={from} onChange={(e) => { setFrom(e.target.value); if (dateKeyDiffDays(e.target.value, until) < 0) setUntil(e.target.value); }} />
        <Input label="Au (inclus)" type="date" min={from || today} value={until} onChange={(e) => setUntil(e.target.value)} />
      </div>
      <Input label="Message pour tes clients (optionnel)" placeholder="Congés d'été, merci de votre fidélité !" value={note} onChange={(e) => setNote(e.target.value)} maxLength={160} />
      {error && <div style={{ fontFamily: "var(--font-text)", fontSize: 13, color: "var(--tomato-600)" }}>{error}</div>}
      <Button variant="outline" size="sm" onClick={add} style={{ alignSelf: "flex-start" }}>
        Ajouter la fermeture
      </Button>
    </div>
  );
}
