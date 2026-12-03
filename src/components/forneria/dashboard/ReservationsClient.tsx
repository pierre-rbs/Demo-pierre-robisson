"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { CalendarCheck, Users, Clock, Armchair, Plus, Globe, Phone, PhoneCall, CalendarX, Lock, Pin, Sparkles } from "lucide-react";
import { Badge, Button, Card, Input, QuantityStepper } from "../ui";
import { Modal } from "../Modal";
import { PlaceReservationModal } from "./reservations/PlaceReservationModal";
import { minToLabel } from "@/lib/forneria/format";
import { reservationDays, reservationSlots, type BookedLookup } from "@/lib/forneria/availability";
import { isFrozen, seatingMode, tableCheckFor, type SeatingRow } from "@/lib/forneria/salle/seating";
import { assignmentLabel, bookableCapacity, bookableZones } from "@/lib/forneria/salle/reservation-view";
import { addReservation, replanDay, setReservationStatus, unpinReservation } from "@/lib/forneria/actions/reservations";
import type { PizzeriaConfig, Reservation, ReservationDay, ReservationSlot, RoomPlan } from "@/lib/forneria/types";

const STATUS: Record<string, { label: string; tone: "basil" | "tomato" | "neutral" }> = {
  confirmee: { label: "Confirmée", tone: "basil" },
  annulee: { label: "Annulée", tone: "tomato" },
};
const SRC: Record<string, { label: string; icon: React.ReactNode; bg: string; fg: string }> = {
  "en ligne": { label: "En ligne", icon: <Globe size={13} />, bg: "var(--cream-200)", fg: "var(--ink-700)" },
  telephone: { label: "Téléphone", icon: <Phone size={13} />, bg: "var(--amber-100)", fg: "var(--amber-500)" },
  standard: { label: "Standard", icon: <PhoneCall size={13} />, bg: "var(--ink-900)", fg: "var(--cream-100)" },
};
const chip = (sel: boolean, full: boolean): React.CSSProperties => ({
  fontFamily: "var(--font-text)",
  fontSize: 13.5,
  fontWeight: 600,
  fontVariantNumeric: "tabular-nums",
  minHeight: 44,
  padding: "8px 13px",
  borderRadius: "var(--radius-pill)",
  cursor: "pointer",
  border: `1.5px solid ${sel ? "var(--ink-900)" : full ? "var(--border-hair)" : "var(--border-strong)"}`,
  background: sel ? "var(--ink-900)" : "var(--surface-card)",
  color: sel ? "var(--cream-50)" : full ? "var(--text-subtle)" : "var(--ink-800)",
  textDecoration: full && !sel ? "line-through" : "none",
  opacity: full && !sel ? 0.65 : 1,
});

function dkLabel(dateKey: string) {
  const [y, m, d] = dateKey.split("-").map(Number);
  const date = new Date(y, m - 1, d);
  const t = new Date();
  const t0 = new Date(t.getFullYear(), t.getMonth(), t.getDate());
  const diff = Math.round((date.getTime() - t0.getTime()) / 86400000);
  if (diff === 0) return "Aujourd'hui";
  if (diff === 1) return "Demain";
  if (diff === -1) return "Hier";
  return date.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "short" });
}

function dkPast(dateKey: string) {
  const [y, m, d] = dateKey.split("-").map(Number);
  const t = new Date();
  return new Date(y, m - 1, d).getTime() < new Date(t.getFullYear(), t.getMonth(), t.getDate()).getTime();
}

function Stat({ icon, label, value, tone, delta }: { icon: React.ReactNode; label: string; value: string; tone?: "basil" | "amber"; delta?: string | null }) {
  return (
    <Card padding="md">
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <span style={{ width: 38, height: 38, borderRadius: "var(--radius-sm)", display: "inline-flex", alignItems: "center", justifyContent: "center", background: "var(--cream-200)", color: "var(--ink-800)" }}>{icon}</span>
        {delta && (
          <Badge tone={tone} dot>
            {delta}
          </Badge>
        )}
      </div>
      <div style={{ fontFamily: "var(--font-display)", fontWeight: 700, fontSize: 34, color: "var(--ink-900)", marginTop: 14, lineHeight: 1 }}>{value}</div>
      <div style={{ fontFamily: "var(--font-text)", fontSize: 13.5, color: "var(--text-muted)", marginTop: 4 }}>{label}</div>
    </Card>
  );
}

const fieldLabel: React.CSSProperties = { fontFamily: "var(--font-text)", fontSize: 13, fontWeight: 600, color: "var(--ink-800)", marginBottom: 8 };

function AddRes({ config, plan, bookedRows, onClose, onSaved }: { config: PizzeriaConfig; plan: RoomPlan; bookedRows: SeatingRow[]; onClose: () => void; onSaved: () => void }) {
  const days = React.useMemo(() => reservationDays(config), [config]);
  const r = config.reservation;
  const tableMode = seatingMode(plan) === "tables";
  const zones = React.useMemo(() => bookableZones(plan), [plan]);
  const [party, setParty] = React.useState(2);
  const [zoneId, setZoneId] = React.useState<string | null>(null);
  const [day, setDay] = React.useState<ReservationDay | null>(days[0] || null);
  const [slot, setSlot] = React.useState<ReservationSlot | null>(null);
  const [f, setF] = React.useState({ name: "", phone: "", notes: "" });
  const [pending, setPending] = React.useState(false);
  const [refused, setRefused] = React.useState<string | null>(null);

  const bookedSeats: BookedLookup = React.useCallback(
    (dateKey, mins) => bookedRows.filter((b) => b.date === dateKey && Math.abs(b.mins - mins) < (r.duration || 90)).reduce((s, b) => s + b.party, 0),
    [bookedRows, r.duration],
  );
  const tableCheck = React.useMemo(() => (tableMode ? tableCheckFor(plan, bookedRows, config, party, zoneId) : undefined), [tableMode, plan, bookedRows, config, party, zoneId]);
  const services = React.useMemo(
    () => (day ? reservationSlots(config, day.dateKey, day.offset, party, bookedSeats, new Date(), tableCheck) : []),
    [config, day, party, bookedSeats, tableCheck],
  );
  React.useEffect(() => {
    const all = services.flatMap((s) => s.slots);
    // Au téléphone, un créneau complet reste choisissable : la réservation
    // sera à placer à la main. On ne garde que l'existence du créneau.
    setSlot((prev) => (prev && all.some((x) => x.mins === prev.mins) ? all.find((x) => x.mins === prev.mins)! : null));
  }, [services]);

  const full = !!slot?.full && tableMode;
  const canSave = !!(day && slot && f.name.trim() && f.phone.trim()) && !pending;
  const save = async (force: boolean) => {
    if (!day || !slot) return;
    setPending(true);
    setRefused(null);
    const res = await addReservation({ name: f.name, phone: f.phone, party, date: day.dateKey, mins: slot.mins, notes: f.notes, zoneId, force });
    setPending(false);
    if (!res.ok) {
      if (res.reason === "no_table") setRefused(res.error);
      else toast.error(res.error);
      return;
    }
    if (tableMode && !res.placed) toast("Réservation enregistrée, à placer à la main.", { icon: "🪑" });
    onSaved();
  };

  return (
    <Modal
      title="Nouvelle réservation"
      onClose={onClose}
      width={560}
      footer={
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 12, flexWrap: "wrap" }}>
          <Button variant="outline" onClick={onClose}>
            Annuler
          </Button>
          {refused ? (
            <Button variant="primary" disabled={!canSave} loading={pending} onClick={() => save(true)}>
              Enregistrer quand même (à placer à la main)
            </Button>
          ) : (
            <Button variant="primary" disabled={!canSave} loading={pending} onClick={() => save(full)}>
              {full ? "Enregistrer quand même" : "Enregistrer"}
            </Button>
          )}
        </div>
      }
    >
      <div style={{ padding: 22, display: "flex", flexDirection: "column", gap: 18 }}>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(200px,1fr))", gap: 14 }}>
          <Input label="Nom" placeholder="Famille Rossi" value={f.name} onChange={(e) => setF((p) => ({ ...p, name: e.target.value }))} />
          <Input label="Téléphone" type="tel" placeholder="06 12 34 56 78" value={f.phone} onChange={(e) => setF((p) => ({ ...p, phone: e.target.value }))} />
        </div>
        <div>
          <div style={fieldLabel}>Couverts</div>
          <QuantityStepper value={party} min={1} max={20} onChange={setParty} />
        </div>
        {tableMode && zones.length >= 2 && (
          <div>
            <div style={fieldLabel}>Espace</div>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              <button type="button" onClick={() => setZoneId(null)} style={chip(zoneId === null, false)}>
                Peu importe
              </button>
              {zones.map((z) => (
                <button key={z.id} type="button" onClick={() => setZoneId(z.id)} style={chip(zoneId === z.id, false)}>
                  {z.name}
                </button>
              ))}
            </div>
          </div>
        )}
        <div>
          <div style={fieldLabel}>Jour</div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {days.map((d) => (
              <button key={d.dateKey} type="button" onClick={() => setDay(d)} style={chip(!!day && day.dateKey === d.dateKey, false)}>
                {d.label}
              </button>
            ))}
          </div>
        </div>
        <div>
          <div style={fieldLabel}>Créneau</div>
          {services.length === 0 && <p style={{ margin: 0, fontFamily: "var(--font-text)", fontSize: 14, color: "var(--text-muted)" }}>Aucun créneau ce jour-là.</p>}
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {services.map((svc) => (
              <div key={svc.name}>
                <div style={{ fontFamily: "var(--font-display)", textTransform: "uppercase", letterSpacing: "0.06em", fontSize: 11, color: "var(--text-muted)", fontWeight: 600, marginBottom: 6 }}>{svc.name}</div>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  {svc.slots.map((s) => (
                    <button
                      key={s.mins}
                      type="button"
                      disabled={s.full && !tableMode}
                      onClick={() => setSlot(s)}
                      style={chip(!!slot && slot.mins === s.mins, s.full)}
                      title={s.full ? (tableMode ? "Aucune table libre : à placer à la main" : "Complet") : tableMode ? `${s.remaining} table${s.remaining > 1 ? "s" : ""} libre${s.remaining > 1 ? "s" : ""}` : `${s.remaining} couverts libres`}
                    >
                      {s.t}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
          {full && (
            <p style={{ margin: "10px 0 0", fontFamily: "var(--font-text)", fontSize: 13, color: "var(--amber-500)", fontWeight: 600 }}>
              Aucune table libre pour {party} à cet horaire : la réservation sera à placer à la main.
            </p>
          )}
        </div>
        <Input label="Note (optionnel)" placeholder="Anniversaire, chaise haute…" value={f.notes} onChange={(e) => setF((p) => ({ ...p, notes: e.target.value }))} />
        {refused && <p style={{ margin: 0, color: "var(--tomato-600)", fontFamily: "var(--font-text)", fontSize: 14 }}>{refused}</p>}
      </div>
    </Modal>
  );
}

export function ReservationsClient({ config, reservations, bookedRows, plan }: { config: PizzeriaConfig; reservations: Reservation[]; bookedRows: SeatingRow[]; plan: RoomPlan }) {
  const router = useRouter();
  const [adding, setAdding] = React.useState(false);
  const [placing, setPlacing] = React.useState<Reservation | null>(null);
  const [busyDay, setBusyDay] = React.useState<string | null>(null);
  const r = config.reservation;
  const tableMode = seatingMode(plan) === "tables";
  const now = new Date();

  const setStatus = async (id: string, status: "confirmee" | "annulee") => {
    const res = await setReservationStatus(id, status);
    if (!res.ok) {
      // Rétablir sans table libre : on le dit, et on laisse le choix de la
      // reprendre « à placer », comme au téléphone.
      if (res.reason === "no_table" && confirm(`${res.error}\nRétablir quand même ? Elle sera à placer à la main.`)) {
        const forced = await setReservationStatus(id, status, { force: true });
        if (!forced.ok) toast.error(forced.error);
      } else if (res.reason !== "no_table") toast.error(res.error);
    }
    router.refresh();
  };
  const unpin = async (id: string) => {
    const res = await unpinReservation(id);
    if (!res.ok) return toast.error(res.error);
    router.refresh();
  };
  const replan = async (dateKey: string, label: string) => {
    setBusyDay(dateKey);
    const res = await replanDay(dateKey);
    setBusyDay(null);
    if (!res.ok) return toast.error(res.error);
    toast.success(`Plan de ${label.toLowerCase()} recalculé : ${res.placed} placée${res.placed > 1 ? "s" : ""}${res.unplaced ? `, ${res.unplaced} à placer à la main` : ""}.`);
    router.refresh();
  };

  if (r.enabled === false) {
    return (
      <div>
        <h2 style={{ margin: "0 0 8px", fontFamily: "var(--font-display)", textTransform: "uppercase", fontSize: 24, color: "var(--ink-900)" }}>Réservations</h2>
        <Card padding="lg" style={{ textAlign: "center", color: "var(--text-muted)", fontFamily: "var(--font-text)" }}>
          <CalendarX size={32} style={{ display: "inline-block" }} />
          <p style={{ margin: "12px 0 16px" }}>La réservation est désactivée. Active-la dans Réglages › Réservation.</p>
        </Card>
      </div>
    );
  }

  const todayKey = `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`;
  const todays = reservations.filter((x) => x.date === todayKey && x.status !== "annulee");
  const todayCovers = todays.reduce((s, x) => s + (x.party || 0), 0);
  const upcoming = todays.filter((x) => x.status === "confirmee").sort((a, b) => a.mins - b.mins)[0];
  const capacity = bookableCapacity(plan);

  const sorted = reservations.slice().sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.mins - b.mins));
  const groups: { key: string; label: string; items: Reservation[] }[] = [];
  sorted.forEach((x) => {
    let g = groups.find((gg) => gg.key === x.date);
    if (!g) {
      g = { key: x.date, label: dkLabel(x.date), items: [] };
      groups.push(g);
    }
    g.items.push(x);
  });

  return (
    <div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 16, marginBottom: 24 }}>
        <Stat icon={<CalendarCheck size={19} />} label="Réservations aujourd'hui" value={String(todays.length)} delta={todays.length ? "à recevoir" : "rien"} tone="basil" />
        <Stat icon={<Users size={19} />} label="Couverts réservés (jour)" value={String(todayCovers)} />
        <Stat icon={<Clock size={19} />} label="Prochaine" value={upcoming ? minToLabel(upcoming.mins) : "—"} delta={upcoming ? upcoming.name.split(" ")[0] : null} tone="amber" />
        {tableMode ? (
          <Stat icon={<Armchair size={19} />} label="Capacité salle (tables)" value={String(capacity.seats)} delta={`${capacity.tables} table${capacity.tables > 1 ? "s" : ""}`} />
        ) : (
          <Stat icon={<Armchair size={19} />} label="Capacité salle" value={String(r.seats || 30)} />
        )}
      </div>

      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16, gap: 14, flexWrap: "wrap" }}>
        <h2 style={{ margin: 0, fontFamily: "var(--font-display)", textTransform: "uppercase", fontSize: 24, color: "var(--ink-900)" }}>Carnet de réservations</h2>
        <Button variant="primary" iconLeft={<Plus size={17} />} onClick={() => setAdding(true)}>
          Ajouter
        </Button>
      </div>

      {groups.length === 0 && (
        <Card padding="lg" style={{ textAlign: "center", color: "var(--text-muted)", fontFamily: "var(--font-text)" }}>
          Aucune réservation pour l&apos;instant.
        </Card>
      )}
      <div style={{ display: "flex", flexDirection: "column", gap: 22 }}>
        {groups.map((g) => {
          const live = g.items.filter((x) => x.status !== "annulee");
          const canReplan = tableMode && live.length > 0 && !dkPast(g.key);
          return (
            <div key={g.key}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, marginBottom: 10, flexWrap: "wrap" }}>
                <div style={{ fontFamily: "var(--font-display)", textTransform: "uppercase", letterSpacing: "0.04em", fontSize: 15, color: "var(--ink-900)" }}>{g.label}</div>
                {canReplan && (
                  <Button size="sm" variant="ghost" iconLeft={<Sparkles size={14} />} loading={busyDay === g.key} onClick={() => replan(g.key, g.label)} title="Les réservations figées ou placées à la main ne bougent pas">
                    Replacer automatiquement
                  </Button>
                )}
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                {g.items.map((x) => {
                  const s = SRC[x.source] || SRC.telephone;
                  const cancelled = x.status === "annulee";
                  const frozen = isFrozen(x, config, now);
                  const label = assignmentLabel(x, plan);
                  const wish = x.zone_id ? plan.zones.find((z) => z.id === x.zone_id)?.name : null;
                  return (
                    <Card key={x.id} padding="md" className="forn-res-card" style={{ opacity: cancelled ? 0.6 : 1 }}>
                      <div className="frz rc-head">
                        <div style={{ minWidth: 64 }}>
                          <div style={{ fontFamily: "var(--font-display)", fontWeight: 700, fontSize: 20, color: "var(--ink-900)", fontVariantNumeric: "tabular-nums" }}>{minToLabel(x.mins)}</div>
                        </div>
                        <div style={{ width: 46, flex: "none", display: "flex", alignItems: "center", gap: 5, fontFamily: "var(--font-display)", fontWeight: 700, fontSize: 18, color: "var(--tomato-600)" }}>
                          <Users size={16} /> {x.party}
                        </div>
                        <Badge tone={STATUS[x.status].tone} solid>
                          {STATUS[x.status].label}
                        </Badge>
                      </div>
                      <div className="frz rc-main">
                        <div style={{ flex: 1, minWidth: 150 }}>
                          <div style={{ fontFamily: "var(--font-text)", fontWeight: 700, fontSize: 15, color: "var(--ink-900)" }}>{x.name}</div>
                          <div style={{ fontSize: 13, color: "var(--text-muted)" }}>
                            <a href={`tel:${x.phone}`} style={{ color: "inherit", textDecoration: "underline", textUnderlineOffset: 2 }}>{x.phone}</a>
                            {x.notes ? ` · ${x.notes}` : ""}
                          </div>
                          {tableMode && !cancelled && (
                            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginTop: 6 }}>
                              {label ? (
                                <span style={{ display: "inline-flex", alignItems: "center", gap: 5, fontFamily: "var(--font-text)", fontSize: 13, fontWeight: 600, color: "var(--ink-800)" }}>
                                  <Armchair size={13} /> {label}
                                </span>
                              ) : (
                                <Badge tone="amber" solid>
                                  À placer
                                </Badge>
                              )}
                              {x.pinned && (
                                <Badge tone="neutral">
                                  <Pin size={11} style={{ marginRight: 4 }} /> Placée à la main
                                </Badge>
                              )}
                              {frozen && (
                                <span title="Plan figé : le système ne déplace plus cette réservation">
                                  <Badge tone="neutral">
                                    <Lock size={11} style={{ marginRight: 4 }} /> Plan figé
                                  </Badge>
                                </span>
                              )}
                              {wish && <span style={{ fontFamily: "var(--font-text)", fontSize: 12.5, color: "var(--text-muted)" }}>Souhait : {wish}</span>}
                            </div>
                          )}
                        </div>
                      </div>
                      <div className="frz rc-actions">
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 5, padding: "3px 9px", borderRadius: "var(--radius-pill)", background: s.bg, color: s.fg, fontFamily: "var(--font-text)", fontSize: 12, fontWeight: 700 }}>
                          {s.icon} {s.label}
                        </span>
                        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "flex-end" }}>
                          {!cancelled && plan.tables.length > 0 && (
                            <Button size="sm" variant="ghost" onClick={() => setPlacing(x)}>
                              {label ? "Changer de tables" : "Placer"}
                            </Button>
                          )}
                          {!cancelled && x.pinned && !frozen && (
                            <Button size="sm" variant="ghost" onClick={() => unpin(x.id)}>
                              Laisser le système placer
                            </Button>
                          )}
                          {!cancelled ? (
                            <Button size="sm" variant="outline" onClick={() => setStatus(x.id, "annulee")}>
                              Annuler
                            </Button>
                          ) : (
                            <Button size="sm" variant="outline" onClick={() => setStatus(x.id, "confirmee")}>
                              Rétablir
                            </Button>
                          )}
                        </div>
                      </div>
                    </Card>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      {adding && (
        <AddRes
          config={config}
          plan={plan}
          bookedRows={bookedRows}
          onClose={() => setAdding(false)}
          onSaved={() => {
            setAdding(false);
            router.refresh();
          }}
        />
      )}
      {placing && (
        <PlaceReservationModal
          reservation={placing}
          plan={plan}
          config={config}
          dayReservations={reservations.filter((x) => x.date === placing.date && x.id !== placing.id && x.status !== "annulee")}
          onClose={() => setPlacing(null)}
          onDone={() => {
            setPlacing(null);
            router.refresh();
          }}
        />
      )}
    </div>
  );
}
