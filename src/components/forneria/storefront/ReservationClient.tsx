"use client";
import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Check } from "lucide-react";
import { Button, Input, QuantityStepper } from "../ui";
import { TopBar } from "./TopBar";
import { reservationDays, reservationSlots, type BookedLookup } from "@/lib/forneria/availability";
import { maxBookableParty, seatingMode, tableCheckFor, type SeatPlan, type SeatingRow } from "@/lib/forneria/salle/seating";
import { bookableZones } from "@/lib/forneria/salle/reservation-view";
import { createReservation } from "@/lib/forneria/actions/public";
import type { PizzeriaConfig, ReservationDay, ReservationSlot } from "@/lib/forneria/types";
import { vocab } from "@/lib/forneria/cuisines";

const chip = (sel: boolean, full: boolean): React.CSSProperties => ({
  fontFamily: "var(--font-text)",
  fontSize: 14,
  fontWeight: 600,
  fontVariantNumeric: "tabular-nums",
  minHeight: 44,
  padding: "9px 14px",
  borderRadius: "var(--radius-pill)",
  cursor: full ? "not-allowed" : "pointer",
  border: `1.5px solid ${sel ? "var(--ink-900)" : full ? "var(--border-hair)" : "var(--border-strong)"}`,
  background: sel ? "var(--ink-900)" : "var(--surface-card)",
  color: sel ? "var(--cream-50)" : full ? "var(--text-subtle)" : "var(--ink-800)",
  textDecoration: full ? "line-through" : "none",
  opacity: full ? 0.65 : 1,
});

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <div style={{ fontFamily: "var(--font-text)", fontSize: 13, fontWeight: 600, color: "var(--ink-800)", marginBottom: 10 }}>{label}</div>
      {children}
    </div>
  );
}

export function ReservationClient({
  config,
  slug,
  bookedRows,
  seating,
}: {
  config: PizzeriaConfig;
  slug: string;
  bookedRows: SeatingRow[];
  /** Le plan de salle, sans rien de personnel : zones, tables, listes groupables. */
  seating: SeatPlan;
}) {
  const router = useRouter();
  const r = config.reservation || ({} as PizzeriaConfig["reservation"]);
  const days = React.useMemo(() => reservationDays(config), [config]);
  // Une salle dessinée : c'est une table qu'on réserve, pas un couvert.
  const tableMode = seatingMode(seating) === "tables";
  const zones = React.useMemo(() => bookableZones(seating), [seating]);
  const maxOnline = tableMode ? Math.max(0, Math.min(r.maxParty || 8, maxBookableParty(seating))) : r.maxParty || 8;
  const closed = tableMode && maxOnline < 1;

  const [party, setParty] = React.useState(2);
  const [zoneId, setZoneId] = React.useState<string | null>(null);
  const [day, setDay] = React.useState<ReservationDay | null>(null);
  const [slot, setSlot] = React.useState<ReservationSlot | null>(null);
  const [form, setForm] = React.useState({ name: "", phone: "", email: "", notes: "" });
  const [done, setDone] = React.useState(false);
  const [pending, setPending] = React.useState(false);
  const [err, setErr] = React.useState<string | null>(null);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));

  React.useEffect(() => {
    if (maxOnline >= 1 && party > maxOnline) setParty(maxOnline);
  }, [maxOnline, party]);

  const bookedSeats: BookedLookup = React.useCallback(
    (dateKey, mins) =>
      bookedRows
        .filter((b) => b.date === dateKey && Math.abs(b.mins - mins) < (r.duration || 90))
        .reduce((s, b) => s + b.party, 0),
    [bookedRows, r.duration],
  );
  const tableCheck = React.useMemo(() => (tableMode ? tableCheckFor(seating, bookedRows, config, party, zoneId) : undefined), [tableMode, seating, bookedRows, config, party, zoneId]);

  React.useEffect(() => {
    if (!day && days.length) setDay(days[0]);
  }, [day, days]);

  const services = React.useMemo(
    () => (day ? reservationSlots(config, day.dateKey, day.offset, party, bookedSeats, new Date(), tableCheck) : []),
    [config, day, party, bookedSeats, tableCheck],
  );
  const anyFree = services.some((s) => s.slots.some((x) => !x.full));
  const zone = zones.find((z) => z.id === zoneId) ?? null;

  React.useEffect(() => {
    const all = services.flatMap((s) => s.slots);
    setSlot((prev) => (prev && all.some((x) => x.mins === prev.mins && !x.full) ? prev : null));
  }, [services]);

  const emailOk = /^\S+@\S+\.\S+$/.test(form.email.trim());
  const canBook = !!(day && slot && form.name.trim() && form.phone.trim() && emailOk) && !pending;
  const book = async () => {
    if (!day || !slot) return;
    setPending(true);
    setErr(null);
    const res = await createReservation({
      slug,
      name: form.name,
      phone: form.phone,
      email: form.email,
      party,
      dateKey: day.dateKey,
      mins: slot.mins,
      notes: form.notes,
      zoneId,
    });
    setPending(false);
    if (res.ok) {
      setDone(true);
      return;
    }
    // Refusé : la table est partie entre-temps. Le créneau se désélectionne
    // et la grille se redessine avec les réservations à jour.
    setErr(res.error);
    setSlot(null);
    router.refresh();
  };

  return (
    <>
      <TopBar config={config} slug={slug} active="Réserver" />
      <main style={{ maxWidth: 720, margin: "0 auto", padding: "clamp(36px,6vw,64px) 20px clamp(56px,8vw,88px)" }}>
        {done && day && slot ? (
          <div style={{ textAlign: "center", padding: "clamp(16px,4vw,40px) 0" }}>
            <div style={{ width: 76, height: 76, margin: "0 auto 20px", borderRadius: "var(--radius-pill)", background: "var(--basil-50)", color: "var(--basil-500)", display: "flex", alignItems: "center", justifyContent: "center" }}>
              <Check size={38} />
            </div>
            <h2 style={{ margin: "0 0 12px", fontFamily: "var(--font-display)", fontWeight: 700, textTransform: "uppercase", fontSize: "clamp(28px,4vw,44px)", color: "var(--ink-900)", lineHeight: 1.02 }}>
              Table réservée !
            </h2>
            <p style={{ margin: "0 auto 8px", maxWidth: 440, fontFamily: "var(--font-text)", fontSize: 17, lineHeight: 1.6, color: "var(--text-body)" }}>
              {day.label} à <strong>{slot.t}</strong> · <strong>{party}</strong> couvert{party > 1 ? "s" : ""}
              {zone ? ` · ${zone.name}` : ""}. À très vite, {form.name.split(" ")[0]} !
            </p>
            <p style={{ margin: "0 auto 28px", maxWidth: 440, fontFamily: "var(--font-text)", fontSize: 14.5, color: "var(--text-muted)" }}>
              On t&apos;a envoyé la confirmation à {form.email}. En cas d&apos;imprévu, appelle-nous au {config.phone}.
            </p>
            <Link href={`/${slug}`} style={{ textDecoration: "none" }}>
              <Button variant="primary" size="lg">
                Retour à l&apos;accueil
              </Button>
            </Link>
          </div>
        ) : closed ? (
          <div style={{ background: "var(--surface-card)", border: "1px solid var(--border-hair)", borderRadius: "var(--radius-md)", boxShadow: "var(--shadow-sm)", padding: "clamp(24px,5vw,40px)", textAlign: "center" }}>
            <h2 style={{ margin: "0 0 10px", fontFamily: "var(--font-display)", fontWeight: 700, textTransform: "uppercase", fontSize: "clamp(22px,3vw,30px)", color: "var(--ink-900)", lineHeight: 1.05 }}>
              Réservation en ligne complète
            </h2>
            <p style={{ margin: "0 auto", maxWidth: 440, fontFamily: "var(--font-text)", fontSize: 15.5, lineHeight: 1.6, color: "var(--text-body)" }}>
              Aucune table n&apos;est proposée en ligne pour le moment. Appelle-nous au <strong>{config.phone}</strong>, on te trouvera une place.
            </p>
          </div>
        ) : (
          <div style={{ background: "var(--surface-card)", border: "1px solid var(--border-hair)", borderRadius: "var(--radius-md)", boxShadow: "var(--shadow-sm)", padding: "clamp(20px,4vw,32px)", display: "flex", flexDirection: "column", gap: 26 }}>
            <Field label="Nombre de couverts">
              <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
                <QuantityStepper value={party} min={1} max={maxOnline} onChange={setParty} />
                <span style={{ fontFamily: "var(--font-text)", fontSize: 14, color: "var(--text-muted)" }}>
                  jusqu&apos;à {maxOnline} en ligne · au-delà, appelle-nous
                </span>
              </div>
            </Field>

            {tableMode && zones.length >= 2 && (
              <Field label="Où préfères-tu être installé ?">
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <button type="button" onClick={() => setZoneId(null)} style={chip(zoneId === null, false)}>
                    Peu importe
                  </button>
                  {zones.map((z) => {
                    const max = maxBookableParty(seating, z.id);
                    const tooSmall = max < party;
                    return (
                      <button
                        key={z.id}
                        type="button"
                        disabled={tooSmall}
                        onClick={() => setZoneId(z.id)}
                        title={tooSmall ? `Jusqu'à ${max} personnes` : undefined}
                        style={chip(zoneId === z.id, tooSmall)}
                      >
                        {z.name}
                        {tooSmall ? ` · jusqu'à ${max}` : ""}
                      </button>
                    );
                  })}
                </div>
              </Field>
            )}

            <Field label="Jour">
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                {days.map((d) => (
                  <button key={d.dateKey} type="button" onClick={() => setDay(d)} style={chip(!!day && day.dateKey === d.dateKey, false)}>
                    {d.label}
                  </button>
                ))}
              </div>
            </Field>

            <Field label="Créneau">
              {services.length === 0 && (
                <p style={{ margin: 0, fontFamily: "var(--font-text)", fontSize: 14.5, color: "var(--text-muted)" }}>Aucun créneau ce jour-là. Essaie un autre jour.</p>
              )}
              {services.length > 0 && !anyFree && (
                <p style={{ margin: "0 0 12px", fontFamily: "var(--font-text)", fontSize: 14, color: "var(--text-muted)" }}>
                  {zone
                    ? `Aucune table libre en ${zone.name} ce jour-là pour ${party} — essaie « Peu importe » ou un autre jour.`
                    : `Aucune table libre ce jour-là pour ${party} — essaie un autre jour.`}
                </p>
              )}
              <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                {services.map((svc) => (
                  <div key={svc.name}>
                    <div style={{ fontFamily: "var(--font-display)", textTransform: "uppercase", letterSpacing: "0.06em", fontSize: 12, color: "var(--text-muted)", fontWeight: 600, marginBottom: 8 }}>
                      {svc.name}
                    </div>
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                      {svc.slots.map((s) => (
                        <button
                          key={s.mins}
                          type="button"
                          disabled={s.full}
                          onClick={() => setSlot(s)}
                          style={chip(!!slot && slot.mins === s.mins, s.full)}
                          title={s.full ? "Complet" : tableMode ? "Table disponible" : `${s.remaining} couverts libres`}
                        >
                          {s.t}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </Field>

            <div style={{ borderTop: "1px solid var(--border-hair)", paddingTop: 22, display: "flex", flexDirection: "column", gap: 14 }}>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(200px,1fr))", gap: 14 }}>
                <Input label="Nom" placeholder={vocab(config.cuisine).namePlaceholder} value={form.name} onChange={set("name")} />
                <Input label="Téléphone" type="tel" placeholder="06 12 34 56 78" value={form.phone} onChange={set("phone")} />
              </div>
              <Input label="Email" type="email" placeholder="toi@email.fr" value={form.email} onChange={set("email")} />
              <Input
                label="Une demande spéciale ? (optionnel)"
                placeholder={tableMode && zones.length >= 2 ? "Anniversaire, chaise haute, poussette…" : "Table en terrasse, anniversaire…"}
                value={form.notes}
                onChange={set("notes")}
              />
            </div>

            {err && <p style={{ margin: 0, color: "var(--tomato-600)", fontFamily: "var(--font-text)", fontSize: 14 }}>{err}</p>}

            <Button variant="primary" size="lg" fullWidth disabled={!canBook} onClick={book} iconRight={<ArrowRight size={18} />}>
              {slot && day ? `Réserver pour ${day.label.toLowerCase()} à ${slot.t}` : "Choisis un créneau"}
            </Button>
          </div>
        )}
      </main>
    </>
  );
}
