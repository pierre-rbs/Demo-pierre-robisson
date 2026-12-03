"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { Receipt, Euro, Clock, Bell, Plus, X, Check, Globe, Phone, PhoneCall, Utensils, Store, ShoppingBag, Bike, CalendarDays, ChevronUp, ChevronDown, Eye, EyeOff, Calculator, Percent, Printer } from "lucide-react";
import { Badge, Button, Card, Checkbox, IconButton, Input, PriceTag, QuantityStepper, Switch } from "../ui";
import { Modal } from "../Modal";
import { Workload, bookedLookup } from "./Workload";
import type { BookedRow } from "./Workload";
import { menuTypes, vocab } from "@/lib/forneria/cuisines";
import { isSpecialVisible } from "@/lib/forneria/menu-special";
import { applicableSupplements } from "@/lib/forneria/supplements";
import { fmtPrice, formatOrderItemLabel, minToLabel } from "@/lib/forneria/format";
import { ovenLoadDays, realPickupSlots } from "@/lib/forneria/availability";
import { beep } from "./beep";
import type { BookedLookup } from "@/lib/forneria/availability";
import { addDaysToDateKey, dateKeyInTz, parseDateKey, relativeDayLabel } from "@/lib/forneria/time";
import { addManualOrder, advanceOrder, reprintKitchenTicket, setOrderStatus, settleOrder } from "@/lib/forneria/actions/orders";
import { counterSale } from "@/lib/forneria/actions/caisse";
import { intakeRoomOrder, setRoundStatus } from "@/lib/forneria/actions/salle";
import { kitchenCardsOf, ticketOfOrder, type KitchenCard } from "@/lib/forneria/salle/rounds";
import { groupOfTable, groupName, seatsOfTable, tableLabel, tableStateOf, tableTargetLabel, ticketOfTable } from "@/lib/forneria/salle/plan";
import type { PaymentMethod } from "@/lib/forneria/caisse/labels";
import { CashDayModal, DiscountModal, PaymentModal } from "./CashModals";
import type { CashDay } from "@/lib/forneria/caisse/queries";
import { completeTourStep } from "@/lib/forneria/actions/onboarding-tour";
import { isTourActive } from "@/lib/forneria/onboarding-tour";
import { TourHint } from "./TourHint";
import type { MenuItem, MenuSize, Order, OrderSource, OrderStatus, PickupSlot, PizzeriaConfig, RoomPlan, RoomTicket } from "@/lib/forneria/types";

const STATUS: Record<string, { label: string; tone: "tomato" | "amber" | "basil" | "neutral" }> = {
  nouvelle: { label: "Nouvelle", tone: "tomato" },
  "en-cours": { label: "En préparation", tone: "amber" },
  prete: { label: "Prête", tone: "basil" },
  remise: { label: "Remise", tone: "neutral" },
  annulee: { label: "Annulée", tone: "neutral" },
};
const SOURCES: Record<OrderSource, { label: string; icon: React.ReactNode; bg: string; fg: string }> = {
  ligne: { label: "En ligne", icon: <Globe size={13} />, bg: "var(--cream-200)", fg: "var(--ink-700)" },
  tel: { label: "Téléphone", icon: <Phone size={13} />, bg: "var(--amber-100)", fg: "var(--amber-500)" },
  salle: { label: "Salle", icon: <Utensils size={13} />, bg: "var(--basil-50)", fg: "var(--basil-600)" },
  comptoir: { label: "Comptoir", icon: <Store size={13} />, bg: "var(--tomato-50)", fg: "var(--tomato-600)" },
  // Prise par le standard téléphonique IA : le seul ton encore libre, et un
  // combiné plutôt qu'un robot — pour le pizzaiolo c'est un canal téléphone.
  standard: { label: "Standard", icon: <PhoneCall size={13} />, bg: "var(--ink-900)", fg: "var(--cream-100)" },
};
const MODE_STYLE: Record<string, { label: string; icon: React.ReactNode; bg: string; fg: string }> = {
  emporter: { label: "À emporter", icon: <ShoppingBag size={13} />, bg: "rgba(58,90,107,0.14)", fg: "#3A5A6B" },
  livraison: { label: "Livraison", icon: <Bike size={13} />, bg: "var(--amber-100)", fg: "var(--amber-500)" },
  salle: { label: "Sur place", icon: <Utensils size={13} />, bg: "var(--basil-50)", fg: "var(--basil-600)" },
};

function Stat({ icon, label, value, delta, tone }: { icon: React.ReactNode; label: string; value: string; delta?: string; tone?: "tomato" | "basil" }) {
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

function QuickAdd({ config, menu, booked, roomPlan, roomTickets, onClose, onSaved }: { config: PizzeriaConfig; menu: MenuItem[]; booked: BookedLookup; roomPlan: RoomPlan; roomTickets: RoomTicket[]; onClose: () => void; onSaved: () => void }) {
  const [src, setSrc] = React.useState<OrderSource>("tel");
  // Clé composite id::taille::suppléments : chaque combinaison = une ligne.
  const [lines, setLines] = React.useState<Record<string, { item: MenuItem; size?: MenuSize; qty: number; sups?: MenuItem[] }>>({});
  const [who, setWho] = React.useState("");
  const [tableId, setTableId] = React.useState<string | null>(null);
  const [slotSel, setSlotSel] = React.useState<PickupSlot | null>(null);
  const [pending, setPending] = React.useState(false);
  // Une salle dessinée change la donne : on désigne une vraie table, et les
  // articles rejoignent son ticket au lieu de créer une commande à côté.
  const hasRoom = roomPlan.tables.length > 0;
  const roomMode = src === "salle" && hasRoom;

  // Les suppléments ne sont pas des articles vendables seuls : ils s'ajoutent
  // par cases à cocher sous les lignes du panier de droite. Une « pizza du
  // moment » hors fenêtre ne se vend pas non plus par téléphone.
  const items = menu.filter((m) => m.dispo !== false && m.type !== "supplement" && isSpecialVisible(m, new Date(), config.timezone));
  const lineKey = (m: MenuItem, size?: MenuSize, sups: MenuItem[] = []) => {
    const sup = sups.map((s) => s.id).sort().join("+");
    return [m.id, size?.label, sup && `sup:${sup}`].filter(Boolean).join("::");
  };
  const lineUnitPrice = (l: { item: MenuItem; size?: MenuSize; sups?: MenuItem[] }) =>
    (l.size?.price ?? l.item.price) + (l.sups ?? []).reduce((s, x) => s + x.price, 0);
  const pizzaCount = Object.values(lines).filter((l) => (l.item.type ? l.item.type === "pizza" : true)).reduce((s, l) => s + l.qty, 0);
  const total = Object.values(lines).reduce((s, l) => s + lineUnitPrice(l) * l.qty, 0);
  // Les jours ouverts de l'horizon de commande, puis tous les créneaux du jour
  // choisi : au-delà de quelques jours, dix créneaux à plat ne suffisent plus.
  const days = React.useMemo(() => {
    const now = new Date();
    return ovenLoadDays(config, booked, now)
      .map((d) => ({ key: d.key, label: d.label, slots: realPickupSlots(config, pizzaCount || 1, booked, Infinity, now, { dateKey: d.key }) }))
      .filter((d) => d.slots.length);
  }, [config, pizzaCount, booked]);
  const [dayKey, setDayKey] = React.useState<string | null>(null);
  const day = days.find((d) => d.key === dayKey) || days.find((d) => d.slots.some((s) => !s.full)) || days[0];
  const slots = React.useMemo(() => (day ? day.slots : []), [day]);
  React.useEffect(() => {
    if (slotSel && slots.some((s) => s.dateKey === slotSel.dateKey && s.mins === slotSel.mins && !s.full)) return;
    setSlotSel(slots.find((s) => !s.full) || null);
  }, [slots, slotSel]);

  const addLine = (m: MenuItem, size?: MenuSize) =>
    setLines((p) => {
      const k = lineKey(m, size);
      return { ...p, [k]: { item: m, size, qty: (p[k]?.qty || 0) + 1 } };
    });
  const setQty = (key: string, q: number) =>
    setLines((p) => {
      if (q <= 0) {
        const n = { ...p };
        delete n[key];
        return n;
      }
      return { ...p, [key]: { ...p[key], qty: q } };
    });
  // Cocher/décocher un supplément re-clé la ligne (et fusionne si la
  // combinaison existe déjà). Pour « 1 avec, 1 sans » : baisser la quantité
  // puis re-cliquer l'article à gauche (nouvelle ligne sans suppléments).
  const toggleSup = (key: string, sup: MenuItem, on: boolean) =>
    setLines((p) => {
      const l = p[key];
      if (!l) return p;
      const sups = on ? [...(l.sups ?? []), sup] : (l.sups ?? []).filter((s) => s.id !== sup.id);
      const nk = lineKey(l.item, l.size, sups);
      const n = { ...p };
      delete n[key];
      n[nk] = n[nk] ? { ...n[nk], qty: n[nk].qty + l.qty } : { ...l, sups };
      return n;
    });

  // Encaisser tout de suite, c'est une vente au comptoir : la commande et son
  // écriture au registre partent ensemble, avec ticket client à la clé.
  // Enregistrer sans encaisser reste le geste du téléphone — on note, on
  // encaissera à la remise.
  const [paying, setPaying] = React.useState(false);
  const [discounting, setDiscounting] = React.useState(false);
  const [discountCents, setDiscountCents] = React.useState(0);
  const [discountReason, setDiscountReason] = React.useState("");
  const discount = Math.min(discountCents, Math.round(total * 100));
  const dueCents = Math.round(total * 100) - discount;

  const counterLines = () =>
    Object.values(lines).map((l) => ({
      menuItemId: l.item.id,
      // Les suppléments sont dans le prix : ils doivent aussi être dans le
      // libellé, sinon le ticket client ne dit pas ce qui a été vendu.
      label: l.sups?.length ? `${l.item.name} + ${l.sups.map((x) => x.name).join(" + ")}` : l.item.name,
      qty: l.qty,
      unitCents: Math.round(lineUnitPrice(l) * 100),
      vatCategory: l.item.vat_category || "immediat",
      size: l.size?.label ?? null,
    }));

  const encaisser = async (payments: { method: PaymentMethod; cents: number }[], cashGivenCents: number) => {
    const res = await counterSale({
      mode: src === "salle" ? "salle" : "emporter",
      lines: counterLines(),
      payments: payments.map((p) => ({ method: p.method, amount_cents: p.cents })),
      discountCents: discount || undefined,
      discountReason: discountReason || undefined,
      cashGivenCents: cashGivenCents || undefined,
      clientName: who || undefined,
    });
    if (res.ok) {
      setPaying(false);
      onSaved();
    }
    return res;
  };

  // Table choisie : le ticket de salle prend la main. Il ouvre la table si elle
  // est libre, complète son addition si elle est déjà servie — jamais une
  // seconde commande en parallèle de celle qui court.
  const sendToRoom = async () => {
    if (!tableId) return;
    setPending(true);
    const res = await intakeRoomOrder({
      tableId,
      seats: roomPlan.tables.find((t) => t.id === tableId)?.seats ?? 2,
      lines: Object.values(lines).map((l) => ({
        menuItemId: l.item.id,
        label: l.sups?.length ? `${l.item.name} + ${l.sups.map((x) => x.name).join(" + ")}` : l.item.name,
        size: l.size?.label ?? null,
        supplements: (l.sups ?? []).map((x) => ({ id: x.id, name: x.name, price: x.price })),
        unitCents: Math.round(lineUnitPrice(l) * 100),
        vatCategory: l.item.vat_category || "immediat",
        qty: l.qty,
      })),
    });
    setPending(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success("Ajouté au ticket de la table.");
    onSaved();
  };

  const save = async () => {
    setPending(true);
    await addManualOrder({
      source: src,
      client_name: who || (src === "salle" ? "Salle" : src === "comptoir" ? "Comptoir" : "Client"),
      items: Object.values(lines).map((l) => ({
        id: l.item.id,
        name: l.item.name,
        qty: l.qty,
        size: l.size?.label,
        unit_price: lineUnitPrice(l),
        supplements: l.sups?.length ? l.sups.map((s) => ({ id: s.id, name: s.name, price: s.price })) : undefined,
      })),
      pizza_count: pizzaCount,
      total,
      mode: src === "salle" ? "salle" : "emporter",
      slot_date: slotSel ? slotSel.dateKey : null,
      slot_mins: slotSel ? slotSel.mins : null,
    });
    setPending(false);
    onSaved();
  };

  const grouped = menuTypes(config.cuisine).map((t) => ({ t, items: items.filter((m) => (m.type || "pizza") === t.value) })).filter((g) => g.items.length);

  return (
    <Modal
      title="Nouvelle commande"
      onClose={onClose}
      width={840}
      footer={
        <>
          {discount > 0 && (
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6, fontFamily: "var(--font-text)", fontSize: 13, color: "var(--tomato-600)" }}>
              <span>Remise{discountReason ? ` · ${discountReason}` : ""}</span>
              <span>−{fmtPrice(discount / 100)}</span>
            </div>
          )}
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 12 }}>
            <span style={{ fontFamily: "var(--font-display)", textTransform: "uppercase", fontSize: 15, color: "var(--ink-900)" }}>Total</span>
            <PriceTag amount={dueCents / 100} size="lg" />
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <Button variant="ghost" size="sm" iconLeft={<Percent size={15} />} disabled={!Object.keys(lines).length} onClick={() => setDiscounting(true)}>
              Remise
            </Button>
            {roomMode ? (
              <Button variant="primary" size="lg" style={{ flex: "1 1 220px" }} disabled={!Object.keys(lines).length || !tableId} loading={pending} onClick={sendToRoom} iconRight={<Check size={18} />}>
                Ajouter à la table
              </Button>
            ) : (
              <>
                <Button variant="outline" size="lg" style={{ flex: "1 1 160px" }} disabled={!Object.keys(lines).length} loading={pending} onClick={save} iconRight={<Check size={18} />}>
                  À encaisser plus tard
                </Button>
                <Button variant="primary" size="lg" style={{ flex: "1 1 160px" }} disabled={!Object.keys(lines).length || dueCents <= 0} onClick={() => setPaying(true)}>
                  Encaisser
                </Button>
              </>
            )}
          </div>
        </>
      }
    >
      <div className="forn-grid-collapse" style={{ "--cols": "minmax(0,1.5fr) minmax(0,1fr)" } as React.CSSProperties}>
            <div className="forn-modal-col" style={{ padding: 22, display: "flex", flexDirection: "column", gap: 18 }}>
              {grouped.map((g) => (
                <div key={g.t.value}>
                  <div style={{ fontFamily: "var(--font-display)", textTransform: "uppercase", letterSpacing: "0.06em", fontSize: 12, color: "var(--text-muted)", fontWeight: 600, marginBottom: 8 }}>{g.t.label}</div>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(140px,1fr))", gap: 8 }}>
                    {g.items
                      // Un bouton par taille pour les articles multi-formats.
                      .flatMap((m) =>
                        m.sizes?.length
                          ? m.sizes.map((s) => ({ m, s: s as MenuSize | undefined, key: `${m.id}::${s.label}` }))
                          : [{ m, s: undefined as MenuSize | undefined, key: m.id }],
                      )
                      .map(({ m, s, key }) => (
                        <button key={key} onClick={() => addLine(m, s)} style={{ cursor: "pointer", textAlign: "left", border: "1px solid var(--border-hair)", background: "var(--surface-card)", borderRadius: "var(--radius-sm)", padding: "10px 12px", display: "flex", flexDirection: "column", gap: 3 }}>
                          <span style={{ fontFamily: "var(--font-text)", fontWeight: 600, fontSize: 13.5, color: "var(--ink-900)", lineHeight: 1.2 }}>
                            {s ? `${m.name} — ${s.label}` : m.name}
                          </span>
                          <span style={{ fontFamily: "var(--font-display)", fontSize: 13, color: "var(--tomato-600)", fontVariantNumeric: "tabular-nums" }}>{fmtPrice(s?.price ?? m.price)}</span>
                        </button>
                      ))}
                  </div>
                </div>
              ))}
            </div>
            <div className="forn-modal-col" style={{ background: "var(--surface-card)", borderLeft: "1px solid var(--border-hair)", padding: 22, display: "flex", flexDirection: "column", gap: 16 }}>
              <div>
                <div style={{ fontFamily: "var(--font-text)", fontSize: 12.5, fontWeight: 600, color: "var(--ink-800)", marginBottom: 7 }}>Origine</div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 6 }}>
                  {([["tel", "Tél."], ["salle", "Salle"], ["comptoir", "Comptoir"]] as [OrderSource, string][]).map(([v, l]) => (
                    <button key={v} onClick={() => setSrc(v)} style={{ cursor: "pointer", border: `1.5px solid ${src === v ? "var(--ink-900)" : "var(--border-hair)"}`, background: src === v ? "var(--ink-900)" : "var(--surface-card)", color: src === v ? "var(--cream-50)" : "var(--ink-800)", borderRadius: "var(--radius-sm)", padding: "8px 6px", fontFamily: "var(--font-text)", fontSize: 13, fontWeight: 600 }}>
                      {l}
                    </button>
                  ))}
                </div>
              </div>
              {roomMode ? (
                <RoomTablePicker plan={roomPlan} tickets={roomTickets} value={tableId} onChange={setTableId} />
              ) : (
                <Input label={src === "salle" ? "Table / nom" : "Nom (optionnel)"} placeholder={src === "salle" ? "Table 6" : "Client"} value={who} onChange={(e) => setWho(e.target.value)} />
              )}
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {Object.keys(lines).length === 0 && <p style={{ margin: "4px 0", fontFamily: "var(--font-text)", fontSize: 13.5, color: "var(--text-muted)" }}>Tape un article à gauche pour l&apos;ajouter.</p>}
                {Object.entries(lines).map(([key, l]) => {
                  const sups = applicableSupplements(l.item, menu);
                  return (
                    <div key={key} style={{ display: "flex", flexDirection: "column", gap: 5 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <span style={{ flex: 1, minWidth: 0, fontFamily: "var(--font-text)", fontSize: 13.5, color: "var(--ink-900)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          {l.size ? `${l.item.name} — ${l.size.label}` : l.item.name}
                        </span>
                        <QuantityStepper value={l.qty} min={0} size="sm" onChange={(q) => setQty(key, q)} />
                        <span style={{ width: 56, textAlign: "right", fontFamily: "var(--font-display)", fontSize: 13.5, color: "var(--ink-900)", fontVariantNumeric: "tabular-nums" }}>{fmtPrice(lineUnitPrice(l) * l.qty)}</span>
                      </div>
                      {sups.length > 0 && (
                        <div style={{ display: "flex", flexWrap: "wrap", gap: "4px 12px", paddingLeft: 2 }}>
                          {sups.map((s) => (
                            <Checkbox
                              key={s.id}
                              label={`${s.name} +${fmtPrice(s.price)}`}
                              style={{ fontSize: 12, gap: 6 }}
                              checked={(l.sups ?? []).some((x) => x.id === s.id)}
                              onChange={(e) => toggleSup(key, s, e.target.checked)}
                            />
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
              {pizzaCount > 0 && !roomMode && (
                <div>
                  <div style={{ fontFamily: "var(--font-text)", fontSize: 12.5, fontWeight: 600, color: "var(--ink-800)", marginBottom: 7 }}>{vocab(config.cuisine).slotLabel}</div>
                  {days.length > 1 && (
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 8 }}>
                      {days.map((d) => {
                        const on = day != null && d.key === day.key;
                        return (
                          <button key={d.key} onClick={() => setDayKey(d.key)} style={{ cursor: "pointer", fontFamily: "var(--font-text)", fontSize: 12, fontWeight: 600, padding: "5px 10px", borderRadius: "var(--radius-pill)", border: `1px solid ${on ? "var(--ink-900)" : "var(--border-strong)"}`, background: on ? "var(--ink-900)" : "var(--cream-100)", color: on ? "var(--cream-50)" : "var(--ink-800)" }}>
                            {d.label}
                          </button>
                        );
                      })}
                    </div>
                  )}
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                    {slots.map((s) => {
                      const sel = slotSel && slotSel.dateKey === s.dateKey && slotSel.mins === s.mins;
                      return (
                        <button key={s.dateKey + s.mins} disabled={s.full} onClick={() => setSlotSel(s)} style={{ cursor: s.full ? "not-allowed" : "pointer", fontFamily: "var(--font-text)", fontSize: 12.5, fontWeight: 600, fontVariantNumeric: "tabular-nums", padding: "6px 10px", borderRadius: "var(--radius-pill)", border: `1.5px solid ${sel ? "var(--ink-900)" : "var(--border-hair)"}`, background: sel ? "var(--ink-900)" : "var(--surface-card)", color: sel ? "var(--cream-50)" : s.full ? "var(--text-subtle)" : "var(--ink-800)", textDecoration: s.full ? "line-through" : "none" }}>
                          {s.t}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
      </div>

      {discounting && (
        <DiscountModal
          maxCents={Math.round(total * 100)}
          onClose={() => setDiscounting(false)}
          onApply={(cents, reason) => {
            setDiscountCents(cents);
            setDiscountReason(reason);
            setDiscounting(false);
          }}
        />
      )}

      {paying && <PaymentModal totalCents={dueCents} onClose={() => setPaying(false)} onConfirm={encaisser} />}
    </Modal>
  );
}

/**
 * Le choix de la table, groupé par zone. Un point tomate signale une table déjà
 * occupée : y ajouter des articles complète son addition, ce qui est presque
 * toujours ce qu'on veut quand un client rappelle le serveur.
 */
function RoomTablePicker({ plan, tickets, value, onChange }: { plan: RoomPlan; tickets: RoomTicket[]; value: string | null; onChange: (id: string) => void }) {
  const picked = plan.tables.find((t) => t.id === value);
  const pickedTicket = picked ? ticketOfTable(picked.id, tickets, plan.groups) : undefined;
  const pickedLabel = picked ? tableTargetLabel(picked, plan) : "";
  return (
    <div>
      <div style={{ fontFamily: "var(--font-text)", fontSize: 12.5, fontWeight: 600, color: "var(--ink-800)", marginBottom: 7 }}>Table</div>
      {plan.zones.map((z) => {
        const zt = plan.tables.filter((t) => t.zoneId === z.id);
        if (!zt.length) return null;
        return (
          <div key={z.id} style={{ marginBottom: 10 }}>
            <div style={{ fontFamily: "var(--font-display)", textTransform: "uppercase", letterSpacing: ".08em", fontSize: 10.5, color: "var(--stone-500)", marginBottom: 5 }}>{z.name}</div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(64px,1fr))", gap: 6 }}>
              {zt.map((t) => {
                const tk = ticketOfTable(t.id, tickets, plan.groups);
                const busy = tableStateOf(t, tk) !== "libre";
                const on = value === t.id;
                const g = groupOfTable(t.id, plan.groups);
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => onChange(t.id)}
                    title={busy ? "Table occupée : les articles rejoindront son ticket" : `${seatsOfTable(t, plan)} couverts`}
                    style={{ cursor: "pointer", minHeight: 48, borderRadius: "var(--radius-sm)", border: `1.5px solid ${on ? "var(--ink-900)" : "var(--border-hair)"}`, background: on ? "var(--ink-900)" : "var(--surface-card)", color: on ? "var(--cream-50)" : "var(--ink-800)", display: "grid", placeItems: "center", gap: 1, position: "relative" }}
                  >
                    <span style={{ fontFamily: "var(--font-display)", fontSize: 14, letterSpacing: ".02em" }}>{g ? groupName(g, plan.tables) : t.name}</span>
                    <span style={{ fontFamily: "var(--font-text)", fontSize: 10.5, opacity: 0.7 }}>{seatsOfTable(t, plan)} cv</span>
                    {busy && <span style={{ position: "absolute", top: 4, right: 5, width: 7, height: 7, borderRadius: "50%", background: "var(--tomato-500)" }} />}
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
      <p style={{ margin: "4px 0 0", fontFamily: "var(--font-text)", fontSize: 12, color: "var(--text-muted)", lineHeight: 1.5 }}>
        {picked
          ? pickedTicket
            ? `${pickedLabel} : les articles rejoindront le ticket en cours.`
            : `Un ticket sera ouvert sur ${pickedLabel.toLowerCase()} · ${seatsOfTable(picked, plan)} couverts.`
          : "Choisis la table à servir. L'encaissement se fera depuis Salle & caisse."}
      </p>
    </div>
  );
}

const dkVal = (k: string) => {
  const p = parseDateKey(k);
  return p ? p.y * 10000 + p.m * 100 + p.d : 0;
};

// Empreinte de l'état d'une commande côté actions : statut + paiement.
// Tant qu'elle n'a pas changé après un refresh, l'action est « en vol ».
const orderSig = (o: Order) => `${o.status}|${o.payment_status}`;

/** Réimprime le bon cuisine ; le composant a son propre état « toast » (arrivée d'une commande), d'où ce relais. */
async function reprint(o: Order) {
  const res = await reprintKitchenTicket(o.id);
  if (res.ok) toast.success(`Bon ${o.public_ref} renvoyé à l'imprimante`);
  else toast.error(res.error);
}

export function OrdersClient({
  focusRef = null,
  config,
  menu,
  orders,
  bookedRows,
  cashDay,
  roomPlan,
  roomTickets,
}: {
  /** Référence (#1043) à mettre en avant à l'ouverture — lien depuis un appel du standard. */
  focusRef?: string | null;
  config: PizzeriaConfig;
  menu: MenuItem[];
  orders: Order[];
  bookedRows: BookedRow[];
  /** L'état de la caisse du jour : totaux, tickets, clôture. */
  cashDay: CashDay;
  /** Le plan de salle : « Nouvelle commande » y désigne une vraie table. */
  roomPlan: RoomPlan;
  /** Les tickets de salle ouverts, pour dire quelles tables travaillent. */
  roomTickets: RoomTicket[];
}) {
  const router = useRouter();
  const [sound, setSound] = React.useState(false);
  const [filter, setFilter] = React.useState<"tous" | OrderSource>("tous");
  // multi-sélection de dateKeys ; vide = toutes — par défaut, aujourd'hui
  const [dayFilter, setDayFilter] = React.useState<string[]>(() => [dateKeyInTz(new Date(), config.timezone || "Europe/Paris")]);
  const [dayOpen, setDayOpen] = React.useState(false);
  // les commandes terminées (remises + encaissées) sont masquées par défaut
  const [showDone, setShowDone] = React.useState(false);

  // Lien profond depuis la page du standard (?ref=#1043) : on lève les filtres
  // qui pourraient cacher la carte, puis on la fait défiler au centre.
  React.useEffect(() => {
    if (!focusRef) return;
    const target = orders.find((o) => o.public_ref === focusRef);
    if (!target) return;
    setFilter("tous");
    // Une commande remise ou annulée vit sous « Terminées » : on l'ouvre.
    if (target.status === "remise" || target.status === "annulee") setShowDone(true);
    const t = setTimeout(() => document.getElementById(`order-${target.id}`)?.scrollIntoView({ block: "center", behavior: "smooth" }), 200);
    return () => clearTimeout(t);
  }, [focusRef, orders]);
  const [adding, setAdding] = React.useState(false);
  const [toast, setToast] = React.useState<Order | null>(null);

  // toujours en direct : les commandes arrivent même pizzeria fermée
  React.useEffect(() => {
    const id = setInterval(() => router.refresh(), 15000);
    return () => clearInterval(id);
  }, [router]);

  // toast + bip quand une commande inconnue apparaît après un refresh
  const knownIds = React.useRef<Set<string> | null>(null);
  const soundRef = React.useRef(sound);
  soundRef.current = sound;
  React.useEffect(() => {
    if (!knownIds.current) {
      knownIds.current = new Set(orders.map((o) => o.id));
      return;
    }
    const fresh = orders.filter((o) => !knownIds.current!.has(o.id));
    orders.forEach((o) => knownIds.current!.add(o.id));
    if (!fresh.length) return;
    const o = fresh[0];
    setToast(o);
    if (soundRef.current) beep();
    const t = setTimeout(() => setToast((cur) => (cur && cur.id === o.id ? null : cur)), 4200);
    return () => clearTimeout(t);
  }, [orders]);

  const tz = config.timezone || "Europe/Paris";
  const todayKey = dateKeyInTz(new Date(), tz);
  const orderDayKey = (o: Order) => o.slot_date || dateKeyInTz(new Date(o.created_at), tz);

  // Tuto « Bien démarrer » : la commande de test est détectée à l'arrivée d'une
  // commande en ligne (createOrder est anonyme côté vitrine, le cochage se fait
  // donc ici, sous le contexte owner) ; accepter/prête/remise se cochent dans
  // advanceOrder. Le polling 15 s fait vivre les hints sans action manuelle.
  const tour = config.onboardingTour ?? null;
  const tourActive = isTourActive(tour);
  const orderTestPending = tourActive && !tour.steps.order_test && orders.some((o) => o.source === "ligne");
  React.useEffect(() => {
    if (!orderTestPending) return;
    completeTourStep("order_test").then(() => router.refresh());
  }, [orderTestPending, router]);

  const booked = React.useMemo(() => bookedLookup(bookedRows), [bookedRows]);
  // commande à régler sur place : encaissement obligatoire avant la remise
  const needsSettle = (o: Order) => o.payment_status !== "paid" && o.payment_status !== "refunded";
  // terminée = remise ET encaissée, ou annulée : plus aucune action possible dessus
  const isDone = (o: Order) => (o.status === "remise" && !needsSettle(o)) || o.status === "annulee";
  const visibleBase = showDone ? orders : orders.filter((o) => !isDone(o));
  const list = visibleBase.filter((o) => filter === "tous" || o.source === filter);
  const newCount = orders.filter((o) => o.status === "nouvelle").length;
  const todayOrders = orders.filter((o) => orderDayKey(o) === todayKey);
  const todayRevenue = todayOrders.filter((o) => o.status !== "annulee").reduce((s, o) => s + (o.total || 0), 0);
  const FILTERS: [("tous" | OrderSource), string][] = [["tous", "Toutes"], ["ligne", "En ligne"], ["tel", "Téléphone"], ["standard", "Standard"], ["salle", "Salle"], ["comptoir", "Comptoir"]];

  // groupement par jour de retrait (slot_date ; sans créneau → jour de saisie)
  const groups: { key: string; items: Order[] }[] = [];
  list.forEach((o) => {
    const key = orderDayKey(o);
    let g = groups.find((x) => x.key === key);
    if (!g) {
      g = { key, items: [] };
      groups.push(g);
    }
    g.items.push(o);
  });
  groups.sort((a, b) => dkVal(a.key) - dkVal(b.key));
  groups.forEach((g) => g.items.sort((a, b) => (a.slot_mins ?? 9999) - (b.slot_mins ?? 9999) || Date.parse(b.created_at) - Date.parse(a.created_at)));
  // dates proposées au filtre : toujours aujourd'hui et demain, plus les jours ayant des commandes
  const dayOptions = [todayKey, addDaysToDateKey(todayKey, 1)];
  groups.forEach((g) => {
    if (!dayOptions.includes(g.key)) dayOptions.push(g.key);
  });
  dayOptions.sort((a, b) => dkVal(a) - dkVal(b));
  const daySel = dayFilter.filter((k) => dayOptions.includes(k));
  const shownGroups = daySel.length ? groups.filter((g) => daySel.includes(g.key)) : groups;
  const dayBtnLabel = daySel.length === 0 ? "Toutes les dates" : daySel.length === 1 ? relativeDayLabel(daySel[0], todayKey) : `${daySel.length} dates`;
  const toggleDay = (k: string) => setDayFilter((p) => (p.includes(k) ? p.filter((x) => x !== k) : [...p, k]));
  // terminées dans le périmètre courant (source + dates) : ce que le toggle masque/révèle
  const doneInScope = orders.filter((o) => isDone(o) && (filter === "tous" || o.source === filter) && (daySel.length === 0 || daySel.includes(orderDayKey(o))));

  // Anti double-appui : une action à la fois par commande. Le bouton reste
  // verrouillé (balayage animé) jusqu'à ce que le refresh livre le nouvel
  // état — pas seulement la fin de l'action, sinon il se réactive alors que
  // la carte affiche encore l'ancien statut.
  const [busy, setBusy] = React.useState<Record<string, string>>({});
  React.useEffect(() => {
    setBusy((p) => {
      if (!Object.keys(p).length) return p;
      const n = { ...p };
      let changed = false;
      const byId = new Map(orders.map((o) => [o.id, o]));
      Object.keys(n).forEach((id) => {
        const o = byId.get(id);
        if (!o || orderSig(o) !== n[id]) {
          delete n[id];
          changed = true;
        }
      });
      return changed ? n : p;
    });
  }, [orders]);
  const run = async (o: Order, action: () => Promise<{ ok: boolean }>) => {
    if (busy[o.id]) return;
    setBusy((p) => ({ ...p, [o.id]: orderSig(o) }));
    const unlock = () =>
      setBusy((p) => {
        const n = { ...p };
        delete n[o.id];
        return n;
      });
    try {
      const res = await action();
      if (!res.ok) return unlock();
      router.refresh();
    } catch {
      unlock();
    }
  };
  const advance = (o: Order) => run(o, () => advanceOrder(o.id, o.status));
  const cancel = (o: Order) => run(o, () => setOrderStatus(o.id, "annulee"));
  // Encaisser, c'est d'abord dire COMMENT : les règlements partent au registre
  // de caisse et se retrouvent dans la clôture de journée. On ne les devine pas.
  const [settling, setSettling] = React.useState<Order | null>(null);
  const [showDay, setShowDay] = React.useState(false);

  // On sert une table, on remet un sac à emporter : le même geste, le mot du
  // canal. C'est le même moment que « servi » en salle — le plat est devant le
  // client, la préparation est finie.
  // Une commande du standard « à confirmer » se confirme d'un geste : le même
  // bouton, un autre mot — et le client reçoit la réponse par SMS.
  const actionLabel = (s: OrderStatus, mode: string, toConfirm = false) =>
    s === "nouvelle" ? (toConfirm ? "Confirmer" : "Accepter") : s === "en-cours" ? "Prête" : s === "prete" ? (mode === "salle" ? "Servir" : "Remettre") : "Terminé";

  // Un envoi n'avance pas comme une commande : ce sont les lignes du ticket de
  // salle qui bougent, et la commande en déduit son statut.
  const advanceCard = (card: KitchenCard) => {
    const ticket = ticketOfOrder(card.order.id, roomTickets);
    if (card.sendNo == null || !ticket) return advance(card.order);
    return run(card.order, () => setRoundStatus(ticket.id, card.sendNo as number, card.status === "prete" ? "servie" : "prete"));
  };

  return (
    <div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 16, marginBottom: 24 }}>
        <Stat icon={<Receipt size={19} />} label="Commandes du jour" value={String(todayOrders.length)} />
        <Stat icon={<Euro size={19} />} label="Chiffre du jour" value={fmtPrice(todayRevenue)} tone="basil" delta="aujourd'hui" />
        <Stat icon={<Clock size={19} />} label="Temps moyen" value="17 min" />
        <Stat icon={<Bell size={19} />} label="En attente" value={String(newCount)} delta={newCount ? "à traiter" : "à jour"} tone={newCount ? "tomato" : "basil"} />
      </div>

      <Workload config={config} bookedRows={bookedRows} />

      {tourActive && !tour.steps.order_completed && (
        <div style={{ marginBottom: 18 }}>
          {!tour.steps.order_test ? (
            <TourHint>
              Passe-toi une commande de test depuis{" "}
              <a href={`/${config.slug}/commande`} target="_blank" rel="noopener" style={{ color: "inherit", fontWeight: 700, textDecoration: "underline" }}>
                ta vitrine
              </a>{" "}
              (paiement sur place) — tu vas la voir arriver ici 🍕
            </TourHint>
          ) : !tour.steps.order_accepted && orders.some((o) => o.status === "nouvelle") ? (
            <TourHint>Ta commande est là ! Touche « Accepter » pour la passer en préparation</TourHint>
          ) : tour.steps.order_accepted && orders.some((o) => o.status === "en-cours" || o.status === "prete") ? (
            <TourHint>Continue le cycle : « Prête » quand la commande est prête, puis « Remettre » quand le client repart avec 🔄</TourHint>
          ) : null}
        </div>
      )}

      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16, gap: 14, flexWrap: "wrap" }}>
        <h2 style={{ margin: 0, fontFamily: "var(--font-display)", textTransform: "uppercase", fontSize: 24, color: "var(--ink-900)" }}>Toutes les commandes</h2>
        <div style={{ display: "flex", alignItems: "center", gap: 16, flexWrap: "wrap" }}>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 8, fontFamily: "var(--font-text)", fontSize: 13, color: "var(--text-muted)" }}>
            <span style={{ width: 8, height: 8, borderRadius: "50%", background: "var(--basil-500)", boxShadow: "0 0 0 4px rgba(47,93,58,0.18)" }} />
            En direct
          </span>
          <Switch checked={sound} onChange={setSound} label="Son" />
          <Button variant="outline" iconLeft={<Calculator size={17} />} onClick={() => setShowDay(true)}>
            Caisse
          </Button>
          <Button variant="primary" iconLeft={<Plus size={17} />} onClick={() => setAdding(true)}>
            Ajouter
          </Button>
        </div>
      </div>

      <div className="forn-stack-mobile" style={{ gap: 8, marginBottom: 16 }}>
        {/* Pills scrollables ; le filtre jour reste HORS du conteneur scroll-x
            (son dropdown position:absolute serait clippé par l'overflow). */}
        <div className="forn-scroll-x" style={{ display: "flex", gap: 8, alignItems: "center", flex: 1 }}>
          {FILTERS.map(([v, l]) => {
            const on = filter === v;
            const count = v === "tous" ? visibleBase.length : visibleBase.filter((o) => o.source === v).length;
            return (
              <button key={v} onClick={() => setFilter(v)} style={{ cursor: "pointer", flex: "none", whiteSpace: "nowrap", border: `1px solid ${on ? "var(--ink-900)" : "var(--border-hair)"}`, background: on ? "var(--ink-900)" : "var(--surface-card)", color: on ? "var(--cream-50)" : "var(--ink-800)", borderRadius: "var(--radius-pill)", padding: "7px 14px", fontFamily: "var(--font-text)", fontSize: 13, fontWeight: 600 }}>
                {l} <span style={{ opacity: 0.6 }}>{count}</span>
              </button>
            );
          })}
        </div>
        <div style={{ marginLeft: "auto", display: "flex", gap: 8, flexWrap: "wrap" }}>
          {(showDone || doneInScope.length > 0) && (
            <button onClick={() => setShowDone((v) => !v)} style={{ cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 7, whiteSpace: "nowrap", border: `1px solid ${showDone ? "var(--ink-900)" : "var(--border-strong)"}`, background: showDone ? "var(--ink-900)" : "var(--surface-card)", color: showDone ? "var(--cream-50)" : "var(--ink-900)", borderRadius: "var(--radius-sm)", padding: "8px 13px", fontFamily: "var(--font-text)", fontSize: 13, fontWeight: 600 }}>
              {showDone ? <EyeOff size={15} /> : <Eye size={15} />} Terminées <span style={{ opacity: 0.6, fontVariantNumeric: "tabular-nums" }}>{doneInScope.length}</span>
            </button>
          )}
          <div style={{ position: "relative" }}>
          <button onClick={() => setDayOpen((v) => !v)} style={{ cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 7, whiteSpace: "nowrap", border: `1px solid ${daySel.length ? "var(--ink-900)" : "var(--border-strong)"}`, background: "var(--surface-card)", color: "var(--ink-900)", borderRadius: "var(--radius-sm)", padding: "8px 13px", fontFamily: "var(--font-text)", fontSize: 13, fontWeight: 600 }}>
            <CalendarDays size={15} /> {dayBtnLabel} {dayOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </button>
          {dayOpen && (
            <>
              <div onClick={() => setDayOpen(false)} style={{ position: "fixed", inset: 0, zIndex: 40 }} />
              <div style={{ position: "absolute", top: "calc(100% + 6px)", right: 0, zIndex: 41, minWidth: 230, maxWidth: "min(280px, calc(100vw - 24px))", background: "var(--cream-50)", border: "1px solid var(--border-hair)", borderRadius: "var(--radius-md)", boxShadow: "var(--shadow-lg)", padding: 8 }}>
                {dayOptions.map((k) => {
                  const on = daySel.includes(k);
                  const count = groups.find((g) => g.key === k)?.items.length || 0;
                  return (
                    <button key={k} onClick={() => toggleDay(k)} style={{ cursor: "pointer", width: "100%", display: "flex", alignItems: "center", gap: 10, border: "none", background: "transparent", borderRadius: "var(--radius-sm)", padding: "9px 10px", textAlign: "left" }}>
                      <span style={{ width: 17, height: 17, flex: "none", borderRadius: 5, border: `1.5px solid ${on ? "var(--ink-900)" : "var(--border-strong)"}`, background: on ? "var(--ink-900)" : "var(--surface-card)", color: "var(--cream-50)", display: "inline-flex", alignItems: "center", justifyContent: "center" }}>{on && <Check size={12} />}</span>
                      <span style={{ flex: 1, fontFamily: "var(--font-text)", fontSize: 13.5, fontWeight: 600, color: "var(--ink-900)" }}>{relativeDayLabel(k, todayKey)}</span>
                      <span style={{ fontFamily: "var(--font-text)", fontSize: 12.5, color: "var(--text-muted)", fontVariantNumeric: "tabular-nums" }}>{count}</span>
                    </button>
                  );
                })}
                <div style={{ borderTop: "1px solid var(--border-hair)", marginTop: 6, paddingTop: 6 }}>
                  <button onClick={() => { setDayFilter([]); setDayOpen(false); }} disabled={!daySel.length} style={{ cursor: daySel.length ? "pointer" : "default", width: "100%", border: "none", background: "transparent", padding: "8px 10px", textAlign: "left", fontFamily: "var(--font-text)", fontSize: 13, fontWeight: 600, color: daySel.length ? "var(--tomato-600)" : "var(--text-subtle)" }}>
                    Toutes les dates
                  </button>
                </div>
              </div>
            </>
          )}
          </div>
        </div>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 22 }}>
        {shownGroups.length === 0 && (
          <Card padding="lg" style={{ textAlign: "center", color: "var(--text-muted)", fontFamily: "var(--font-text)" }}>
            {doneInScope.length > 0 && !showDone ? (
              <>
                Aucune commande en cours.{" "}
                <button onClick={() => setShowDone(true)} style={{ cursor: "pointer", background: "none", border: "none", padding: 0, font: "inherit", fontWeight: 600, color: "var(--tomato-600)", textDecoration: "underline" }}>
                  Afficher {doneInScope.length > 1 ? `les ${doneInScope.length} terminées` : "la terminée"}
                </button>
              </>
            ) : (
              "Aucune commande ici."
            )}
          </Card>
        )}
        {shownGroups.map((g) => {
          const pizzas = g.items.filter((o) => o.status !== "annulee").reduce((s, o) => s + (o.pizza_count || 0), 0);
          return (
            <div key={g.key}>
              <div style={{ display: "flex", alignItems: "baseline", gap: 10, marginBottom: 10 }}>
                <h3 style={{ margin: 0, fontFamily: "var(--font-display)", textTransform: "uppercase", letterSpacing: "0.04em", fontSize: 15, color: "var(--ink-900)" }}>{relativeDayLabel(g.key, todayKey)}</h3>
                <span style={{ fontFamily: "var(--font-text)", fontSize: 12.5, color: "var(--text-muted)" }}>
                  {g.items.length} commande{g.items.length > 1 ? "s" : ""} · {pizzas} {pizzas > 1 ? vocab(config.cuisine).items : vocab(config.cuisine).item}
                </span>
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                {/* Une table commande en plusieurs fois : chaque envoi fait sa
                    carte, avec son état et son geste. Le reste — emporter,
                    livraison — n'a qu'un envoi et ne change pas. */}
                {g.items.flatMap((o) => kitchenCardsOf(o, ticketOfOrder(o.id, roomTickets))).map((card) => {
                  const o = card.order;
                  const isNew = card.status === "nouvelle";
                  const cancelled = o.status === "annulee";
                  const itemsStr = card.items.map(formatOrderItemLabel).join(", ");
                  // Les consignes de préparation ne se noient pas dans la liste
                  // des articles : « sans oignons » se lit à part, sinon elle se
                  // perd entre deux virgules et l'assiette revient.
                  const notes = card.items.filter((it) => it.note).map((it) => `${it.name} — ${it.note}`);
                  const src = SOURCES[o.source];
                  const mode = MODE_STYLE[o.mode] || MODE_STYLE.emporter;
                  const table = card.sendNo != null ? ticketOfOrder(o.id, roomTickets) : undefined;
                  return (
                    <Card key={card.key} id={`order-${o.id}`} padding="md" className="forn-order-card" style={{ borderColor: o.public_ref === focusRef ? "var(--ink-900)" : isNew ? (o.to_confirm ? "var(--amber-400)" : "var(--tomato-400)") : "var(--border-hair)", opacity: cancelled ? 0.6 : isDone(o) ? 0.75 : 1 }}>
                      <div className="frz oc-head">
                        <div style={{ minWidth: 62 }}>
                          <div style={{ fontFamily: "var(--font-display)", fontWeight: 700, fontSize: 19, color: o.slot_mins != null ? "var(--ink-900)" : "var(--text-subtle)", fontVariantNumeric: "tabular-nums", lineHeight: 1.1 }}>{o.slot_mins != null ? minToLabel(o.slot_mins) : "—"}</div>
                          <div style={{ fontSize: 11.5, color: "var(--text-subtle)", fontFamily: "var(--font-text)" }}>{o.public_ref}</div>
                        </div>
                        {isNew && o.to_confirm ? (
                          <Badge tone="amber" solid>
                            À confirmer
                          </Badge>
                        ) : (
                          <Badge tone={STATUS[card.status].tone} solid>
                            {card.status === "remise" && o.mode === "salle" ? "Servie" : STATUS[card.status].label}
                          </Badge>
                        )}
                      </div>
                      <div className="frz oc-main">
                        <div style={{ flex: 1, minWidth: 150 }}>
                          <div style={{ fontFamily: "var(--font-text)", fontWeight: 700, fontSize: 15, color: "var(--ink-900)" }}>
                            {o.client_name}
                            {card.roundLabel && <span style={{ color: "var(--text-muted)", fontWeight: 600 }}> · {card.roundLabel}</span>}
                          </div>
                          <div className="oc-items" style={{ fontSize: 13.5, color: "var(--text-muted)", overflow: "hidden", textOverflow: "ellipsis" }}>{itemsStr}</div>
                          {notes.map((n, i) => (
                            <div key={i} style={{ fontSize: 12.5, fontWeight: 700, color: "var(--tomato-600)" }}>
                              {n}
                            </div>
                          ))}
                          {o.notes && (
                            <div style={{ fontSize: 12.5, fontStyle: "italic", color: "var(--text-muted)" }}>“{o.notes}”</div>
                          )}
                        </div>
                      </div>
                      <div className="frz oc-meta">
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 5, padding: "3px 9px", borderRadius: "var(--radius-pill)", background: src.bg, color: src.fg, fontFamily: "var(--font-text)", fontSize: 12, fontWeight: 700, whiteSpace: "nowrap" }}>
                          {src.icon} {src.label}
                        </span>
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 5, padding: "3px 9px", borderRadius: "var(--radius-pill)", background: mode.bg, color: mode.fg, fontFamily: "var(--font-text)", fontSize: 12, fontWeight: 700, whiteSpace: "nowrap" }}>
                          {mode.icon} {mode.label}
                        </span>
                        <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 4 }}>
                          <PriceTag amount={card.totalCents / 100} size="md" />
                          {o.payment_status === "paid" ? (
                            <span style={{ fontFamily: "var(--font-text)", fontSize: 11.5, fontWeight: 700, color: "var(--basil-600)" }}>{o.payment_provider === "stancer" ? "Payé en ligne" : "Encaissée"}</span>
                          ) : o.payment_status === "refunded" ? (
                            <span style={{ fontFamily: "var(--font-text)", fontSize: 11.5, fontWeight: 700, color: "var(--text-muted)" }}>Remboursé</span>
                          ) : (
                            <span style={{ fontFamily: "var(--font-text)", fontSize: 11.5, fontWeight: 600, color: "var(--tomato-600)" }}>À encaisser</span>
                          )}
                        </div>
                      </div>
                      {!cancelled && (
                        <div className="frz oc-actions">
                          {/* Une table ne s'encaisse pas ici : le partage de
                              l'addition, le pourboire et la remise vivent en
                              salle, et deux chemins d'encaissement écriraient
                              deux ventes au registre pour un seul repas. */}
                          {table ? (
                            card.status === "remise" ? (
                              <Button size="sm" variant="outline" onClick={() => router.push(`/dashboard/salle?table=${table.tableId ?? ""}`)}>
                                Ouvrir la table
                              </Button>
                            ) : (
                              <Button size="sm" variant={card.status === "prete" ? "olive" : "primary"} loading={!!busy[o.id]} onClick={() => advanceCard(card)}>
                                {actionLabel(card.status, o.mode, o.to_confirm)}
                              </Button>
                            )
                          ) : needsSettle(o) && (o.status === "prete" || o.status === "remise") ? (
                            <Button size="sm" variant="primary" loading={!!busy[o.id]} onClick={() => setSettling(o)}>
                              Encaisser
                            </Button>
                          ) : (
                            <Button size="sm" variant={o.status === "prete" ? "olive" : o.status === "remise" ? "outline" : "primary"} disabled={o.status === "remise"} loading={!!busy[o.id]} onClick={() => advance(o)}>
                              {actionLabel(o.status, o.mode, o.to_confirm)}
                            </Button>
                          )}
                          {!table && config.posPrint && (
                            <IconButton variant="ghost" label="Réimprimer le bon" onClick={() => reprint(o)}>
                              <Printer size={16} />
                            </IconButton>
                          )}
                          {!table && (
                            <IconButton variant="ghost" label="Annuler" onClick={() => cancel(o)}>
                              <X size={16} />
                            </IconButton>
                          )}
                        </div>
                      )}
                    </Card>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      {adding && <QuickAdd config={config} menu={menu} booked={booked} roomPlan={roomPlan} roomTickets={roomTickets} onClose={() => setAdding(false)} onSaved={() => { setAdding(false); router.refresh(); }} />}

      {settling && (
        <PaymentModal
          totalCents={Math.round(settling.total * 100)}
          title={`Encaisser ${settling.public_ref}`}
          onClose={() => setSettling(null)}
          onConfirm={async (payments, cashGivenCents) => {
            const res = await settleOrder(
              settling.id,
              payments.map((p) => ({ method: p.method, amount_cents: p.cents })),
              cashGivenCents,
            );
            if (res.ok) {
              setSettling(null);
              router.refresh();
            }
            return res;
          }}
        />
      )}

      {showDay && cashDay && <CashDayModal day={cashDay} onClose={() => setShowDay(false)} onChanged={() => router.refresh()} />}

      {toast && (
        <div className="forn-toast" style={{ background: "var(--ink-900)", color: "var(--cream-50)", borderRadius: "var(--radius-md)", boxShadow: "var(--shadow-lg)", padding: "14px 18px", display: "flex", alignItems: "center", gap: 14 }}>
          <span style={{ width: 38, height: 38, borderRadius: "var(--radius-pill)", flex: "none", background: "var(--tomato-500)", display: "inline-flex", alignItems: "center", justifyContent: "center" }}>
            <Bell size={18} />
          </span>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontFamily: "var(--font-display)", textTransform: "uppercase", letterSpacing: "0.03em", fontSize: 14, fontWeight: 600 }}>Nouvelle commande {toast.public_ref}</div>
            <div style={{ fontFamily: "var(--font-text)", fontSize: 13, color: "var(--stone-300)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {SOURCES[toast.source]?.label} · {toast.client_name} · {(toast.items || []).map(formatOrderItemLabel).join(", ")}
            </div>
          </div>
          <button onClick={() => setToast(null)} style={{ background: "none", border: "none", color: "var(--stone-400)", cursor: "pointer", padding: 4 }}>
            <X size={16} />
          </button>
        </div>
      )}
    </div>
  );
}
