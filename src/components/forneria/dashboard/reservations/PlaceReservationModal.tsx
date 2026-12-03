"use client";
/**
 * Forneria — placer une réservation à la main.
 *
 * Le pizzaiolo désigne les tables lui-même : n'importe lesquelles, réservables
 * ou non, voisines ou non — c'est lui qui connaît sa salle. On l'informe
 * seulement : qui tient déjà une table à cette heure-là, combien de places
 * il installe, et si deux tables d'un même groupe ne se touchent pas.
 */
import * as React from "react";
import toast from "react-hot-toast";
import { Badge, Button } from "../../ui";
import { Modal } from "../../Modal";
import { minToLabel } from "@/lib/forneria/format";
import { placeReservation } from "@/lib/forneria/actions/reservations";
import { comboLetters, conflictingReservation, isContiguousRun } from "@/lib/forneria/salle/reservation-view";
import type { PizzeriaConfig, Reservation, RoomPlan } from "@/lib/forneria/types";

export function PlaceReservationModal({
  reservation,
  plan,
  dayReservations,
  config,
  onClose,
  onDone,
}: {
  reservation: Reservation;
  plan: RoomPlan;
  /** Les autres réservations du même jour, non annulées. */
  dayReservations: Reservation[];
  config: PizzeriaConfig;
  onClose: () => void;
  onDone: () => void;
}) {
  const duration = config.reservation.duration || 90;
  const firstZone = plan.tables.find((t) => t.id === reservation.table_ids[0])?.zoneId ?? reservation.zone_id ?? plan.zones[0]?.id ?? null;
  const [zoneId, setZoneId] = React.useState<string | null>(firstZone);
  const [picked, setPicked] = React.useState<string[]>(reservation.table_ids);
  const [pending, setPending] = React.useState(false);

  const zone = plan.zones.find((z) => z.id === zoneId) ?? plan.zones[0];
  const zoneTables = zone ? plan.tables.filter((t) => t.zoneId === zone.id) : [];
  const letters = zone ? comboLetters(plan, zone.id) : {};
  const seats = picked.reduce((n, id) => n + (plan.tables.find((t) => t.id === id)?.seats ?? 0), 0);
  const missing = Math.max(0, reservation.party - seats);
  const contiguous = isContiguousRun(plan, picked);
  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));

  const save = async () => {
    setPending(true);
    const res = await placeReservation(reservation.id, picked);
    setPending(false);
    if (!res.ok) return toast.error(res.error);
    toast.success("Réservation placée.");
    onDone();
  };

  return (
    <Modal
      title={`Placer ${reservation.name}`}
      onClose={onClose}
      width={640}
      fitViewport
      headerExtra={
        <Badge tone="neutral">
          {reservation.party} couvert{reservation.party > 1 ? "s" : ""} · {minToLabel(reservation.mins)}
        </Badge>
      }
      footer={
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
          <span style={{ fontFamily: "var(--font-text)", fontSize: 13.5, color: missing ? "var(--tomato-600)" : "var(--text-muted)", fontWeight: missing ? 600 : 400 }}>
            {picked.length ? `${seats} place${seats > 1 ? "s" : ""} pour ${reservation.party} couvert${reservation.party > 1 ? "s" : ""}${missing ? ` · il manque ${missing}` : ""}` : "Choisis une ou plusieurs tables."}
          </span>
          <div style={{ display: "flex", gap: 10 }}>
            <Button variant="outline" onClick={onClose}>
              Annuler
            </Button>
            <Button variant="primary" disabled={!picked.length || pending} loading={pending} onClick={save}>
              Placer ici
            </Button>
          </div>
        </div>
      }
    >
      <div style={{ padding: 22, display: "flex", flexDirection: "column", gap: 16 }}>
        {plan.zones.length > 1 && (
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {plan.zones.map((z) => {
              const on = zone?.id === z.id;
              return (
                <button key={z.id} type="button" onClick={() => setZoneId(z.id)} style={segment(on)}>
                  {z.name}
                  {z.bookable ? "" : " (fermée)"}
                </button>
              );
            })}
          </div>
        )}

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(88px,1fr))", gap: 8 }}>
          {zoneTables.map((t) => {
            const on = picked.includes(t.id);
            const busy = conflictingReservation(t.id, reservation.mins, dayReservations, reservation.id, duration);
            return (
              <button
                key={t.id}
                type="button"
                disabled={!!busy}
                onClick={() => toggle(t.id)}
                title={busy ? `${busy.name} · ${minToLabel(busy.mins)}` : t.bookable ? `${t.seats} couverts` : "Hors réservation en ligne"}
                style={{
                  cursor: busy ? "not-allowed" : "pointer",
                  minHeight: 64,
                  borderRadius: "var(--radius-sm)",
                  border: `1.5px ${t.bookable ? "solid" : "dashed"} ${on ? "var(--ink-900)" : "var(--border-hair)"}`,
                  background: on ? "var(--ink-900)" : "var(--surface-card)",
                  color: on ? "var(--cream-50)" : "var(--ink-800)",
                  opacity: busy ? 0.45 : 1,
                  display: "grid",
                  placeItems: "center",
                  gap: 1,
                  position: "relative",
                  padding: "6px 4px",
                }}
              >
                <span style={{ fontFamily: "var(--font-display)", fontSize: 15, letterSpacing: ".02em" }}>{t.name}</span>
                <span style={{ fontFamily: "var(--font-text)", fontSize: 10.5, opacity: 0.75 }}>{t.seats} cv</span>
                {busy && (
                  <span style={{ fontFamily: "var(--font-text)", fontSize: 10, opacity: 0.9, whiteSpace: "nowrap", maxWidth: "100%", overflow: "hidden", textOverflow: "ellipsis" }}>
                    {busy.name.split(" ")[0]} {minToLabel(busy.mins)}
                  </span>
                )}
                {letters[t.id] && (
                  <span style={{ position: "absolute", top: 4, left: 5, fontFamily: "var(--font-display)", fontSize: 10, opacity: 0.7 }}>{letters[t.id]}</span>
                )}
              </button>
            );
          })}
          {!zoneTables.length && <p style={{ gridColumn: "1/-1", margin: 0, fontFamily: "var(--font-text)", fontSize: 14, color: "var(--text-muted)" }}>Aucune table dans cet espace.</p>}
        </div>

        {!contiguous && (
          <p style={{ margin: 0, padding: "10px 12px", borderRadius: "var(--radius-sm)", background: "var(--amber-100)", color: "var(--amber-500)", fontFamily: "var(--font-text)", fontSize: 13, fontWeight: 600 }}>
            Ces tables ne sont pas voisines dans leur groupe — vérifie qu&apos;on peut les coller.
          </p>
        )}
        <p style={{ margin: 0, fontFamily: "var(--font-text)", fontSize: 12.5, color: "var(--text-muted)", lineHeight: 1.5 }}>
          Une table grisée est déjà tenue à cet horaire. Une table en pointillé n&apos;est pas proposée en ligne, mais tu peux y installer qui tu veux. Placée à la
          main, cette réservation ne bougera plus sans toi.
        </p>
      </div>
    </Modal>
  );
}

const segment = (on: boolean): React.CSSProperties => ({
  minHeight: 44,
  padding: "0 14px",
  borderRadius: 999,
  border: `1px solid ${on ? "var(--ink-900)" : "var(--border-hair)"}`,
  background: on ? "var(--ink-900)" : "#fff",
  color: on ? "var(--cream-50)" : "var(--ink-800)",
  fontFamily: "var(--font-display)",
  textTransform: "uppercase",
  letterSpacing: ".05em",
  fontSize: 12.5,
  cursor: "pointer",
});
