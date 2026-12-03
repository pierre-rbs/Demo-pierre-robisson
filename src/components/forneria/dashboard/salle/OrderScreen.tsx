"use client";
/**
 * Forneria — la prise de commande.
 *
 * Deux volets sur iPad : la carte à gauche, le ticket à droite, TOUJOURS
 * visible. Sur mobile un seul volet, et le ticket devient une feuille
 * remontante — le serveur voit en permanence « 6 articles · 78,50 € » sans
 * quitter la carte.
 *
 * Sortir du ticket sans envoyer ne perd rien : les lignes restent en attente et
 * la table porte une pastille d'alerte sur le plan. Un serveur ne doit jamais
 * perdre une saisie par inadvertance.
 */
import * as React from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { ArrowLeft, ChevronUp, MessageSquare, Search } from "lucide-react";
import { BottomSheet } from "./BottomSheet";
import { BtnBig } from "./primitives";
import { addTicketLine, askBill, cancelTicketLine, markTicketServed, patchTicketLine, sendTicket, setLineQty, setRoundStatus } from "@/lib/forneria/actions/salle";
import { ROUND_STATUS_LABELS, pendingLines, roundLabel, roundsOf } from "@/lib/forneria/salle/rounds";
import { fmtCents, liveLines, ticketDueCents, ticketPaidCents, ticketTotalCents, unsentCount } from "@/lib/forneria/salle/ticket";
import { menuTypes } from "@/lib/forneria/cuisines";
import { isSpecialVisible } from "@/lib/forneria/menu-special";
import { applicableSupplements } from "@/lib/forneria/supplements";
import { fmtPrice } from "@/lib/forneria/format";
import { type Draft, type TicketPatch, type ViewLine, type ViewTicket, applyTicketPatches, sameDraft, synthLine } from "@/lib/forneria/salle/optimistic";
import { usePending } from "./usePending";
import type { MenuItem, MenuSize, PizzeriaConfig, RoomTicket, RoomTicketLine } from "@/lib/forneria/types";

type Res = { ok: true } | { ok: false; error: string };
const shout = (r: Res) => {
  if (!r.ok) toast.error(r.error);
  return r.ok;
};

/* -------------------------------------------------------------------------- */

export function TicketHead({ ticket, target, compact, onBack }: { ticket: RoomTicket; target: string; compact?: boolean; onBack: () => void }) {
  const mins = Math.max(0, Math.round((Date.now() - new Date(ticket.openedAt).getTime()) / 60000));
  const paid = ticketPaidCents(ticket);
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 12, padding: compact ? "12px 14px" : "14px 18px", borderBottom: "1px solid var(--border-hair)", background: "var(--cream-50)", flexWrap: "wrap" }}>
      <button type="button" onClick={onBack} style={{ display: "inline-flex", alignItems: "center", gap: 7, minHeight: 44, padding: "0 14px", borderRadius: 999, border: "1px solid var(--border-hair)", background: "#fff", cursor: "pointer", fontFamily: "var(--font-text)", fontWeight: 600, fontSize: 14 }}>
        <ArrowLeft size={17} /> Plan
      </button>
      <div style={{ minWidth: 0 }}>
        <div style={{ fontFamily: "var(--font-display)", textTransform: "uppercase", fontSize: compact ? 17 : 21, color: "var(--ink-900)", letterSpacing: ".02em" }}>{target}</div>
        <div style={{ fontSize: 12.5, color: "var(--text-muted)", fontFamily: "var(--font-text)" }}>
          {ticket.seats} couverts · {ticket.openedBy || "—"} · {mins} min · {ticket.publicRef}
        </div>
      </div>
      <div style={{ marginLeft: "auto", textAlign: "right" }}>
        <div style={{ fontFamily: "var(--font-display)", fontSize: compact ? 22 : 26, color: "var(--ink-900)", fontVariantNumeric: "tabular-nums" }}>{fmtCents(ticketTotalCents(ticket))}</div>
        {paid > 0 && (
          <div style={{ fontSize: 12, color: "var(--basil-600)", fontFamily: "var(--font-text)" }}>
            Payé {fmtCents(paid)} · reste {fmtCents(ticketDueCents(ticket))}
          </div>
        )}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */

/**
 * Le bandeau qui sépare deux envois. Il porte le seul geste que le serveur a à
 * faire une fois les plats au passe : dire qu'ils sont sur la table.
 */
function RoundHead({ label, tone, action }: { label: string; tone: string; action?: React.ReactNode }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "7px 14px", background: "var(--cream-50)", borderBottom: "1px solid var(--border-hair)", borderLeft: `4px solid ${tone}` }}>
      <span style={{ flex: 1, fontFamily: "var(--font-display)", textTransform: "uppercase", letterSpacing: ".06em", fontSize: 11.5, color: "var(--stone-500)" }}>{label}</span>
      {action}
    </div>
  );
}

const servBtn: React.CSSProperties = {
  border: "1px solid var(--basil-500)",
  background: "var(--basil-500)",
  color: "var(--cream-50)",
  borderRadius: 999,
  padding: "4px 14px",
  fontFamily: "var(--font-text)",
  fontWeight: 700,
  fontSize: 12.5,
  cursor: "pointer",
};

export function Lines({
  ticket,
  canManage,
  editable,
  selection,
  onToggle,
  onStep,
  onChanged,
}: {
  ticket: ViewTicket;
  canManage: boolean;
  editable?: boolean;
  selection?: Record<string, number> | null;
  onToggle?: (line: RoomTicketLine) => void;
  /** Le − / + confié au parent, qui le pose à l'écran avant d'écrire. */
  onStep?: (line: ViewLine, delta: 1 | -1) => void;
  onChanged: () => void;
}) {
  const lines = liveLines(ticket);
  const cancelled = ticket.lines.filter((l) => l.status === "annulee");
  // Le ticket se lit envoi par envoi : ce qui attend de partir, puis chaque
  // paquet déjà en cuisine avec son propre état. C'est ainsi que le serveur
  // sait quoi aller chercher au passe sans relire toute la table.
  const rounds = roundsOf(ticket);
  const pending = pendingLines(ticket);

  // Retour visuel : une ligne dont la quantité vient d'augmenter (nouvel
  // article ou +1) flashe brièvement — le serveur voit l'ajout sans avoir à
  // relire le ticket. Rien au premier rendu, seulement sur les évolutions.
  const prevQtyRef = React.useRef<Record<string, number> | null>(null);
  const justAdded = React.useMemo(() => {
    const prev = prevQtyRef.current;
    const ids = new Set<string>();
    if (prev) {
      for (const l of ticket.lines) {
        if (l.status === "annulee") continue;
        const before = prev[l.id];
        if (before === undefined || l.qty > before) ids.add(l.id);
      }
    }
    return ids;
  }, [ticket]);
  React.useEffect(() => {
    const next: Record<string, number> = {};
    for (const l of ticket.lines) next[l.id] = l.qty;
    prevQtyRef.current = next;
  }, [ticket]);

  if (!lines.length && !cancelled.length) {
    return <div style={{ padding: "28px 16px", textAlign: "center", color: "var(--text-muted)", fontFamily: "var(--font-text)", fontSize: 14 }}>Rien de commandé. Tape un article dans la carte.</div>;
  }

  const cancel = async (l: RoomTicketLine) => {
    if (l.status !== "saisie" && !canManage) {
      toast.error("Ligne envoyée : seul le responsable peut l'annuler.");
      return;
    }
    const motif = l.status === "saisie" ? "Retirée avant envoi" : prompt("Motif d'annulation ?");
    if (motif === null) return;
    if (shout(await cancelTicketLine(ticket.id, l.id, motif || "Sans motif"))) onChanged();
  };

  const row = (l: ViewLine) => (
    <Row
      key={l.id}
      l={l}
      ticketId={ticket.id}
      editable={editable}
      selection={selection}
      onToggle={onToggle}
      onStep={onStep}
      onChanged={onChanged}
      onCancel={cancel}
      justAdded={justAdded.has(l.id)}
    />
  );

  return (
    <div>
      {pending.length > 0 && (
        <>
          {rounds.length > 0 && <RoundHead label="À envoyer" tone="var(--amber-500)" />}
          {pending.map(row)}
        </>
      )}

      {rounds.map((r) => (
        <div key={r.sendNo}>
          <RoundHead
            label={`${roundLabel(r.sendNo)} · ${ROUND_STATUS_LABELS[r.status]}`}
            tone={r.status === "prete" ? "var(--tomato-500)" : r.status === "servie" ? "var(--stone-400)" : "var(--basil-500)"}
            action={
              editable && r.status !== "servie" ? (
                <button
                  type="button"
                  onClick={async () => shout(await setRoundStatus(ticket.id, r.sendNo, "servie")) && onChanged()}
                  style={servBtn}
                >
                  Servir
                </button>
              ) : null
            }
          />
          {r.lines.map(row)}
        </div>
      ))}

      {/* Une ligne annulée reste visible, barrée : c'est ce qu'un contrôle veut voir. */}
      {cancelled.map((l) => (
        <div key={l.id} style={{ display: "flex", justifyContent: "space-between", gap: 10, padding: "8px 14px", borderBottom: "1px solid var(--border-hair)", color: "var(--stone-500)", fontFamily: "var(--font-text)", fontSize: 13, textDecoration: "line-through" }}>
          <span>
            {l.qty}× {l.label}
          </span>
          <span style={{ textDecoration: "none", fontSize: 11.5 }}>Annulée{l.cancelReason ? ` · ${l.cancelReason}` : ""}</span>
        </div>
      ))}

      {ticket.discountCents > 0 && (
        <div style={{ display: "flex", justifyContent: "space-between", padding: "10px 14px", fontFamily: "var(--font-text)", fontSize: 14, color: "var(--tomato-600)" }}>
          <span>Remise{ticket.discountReason ? ` · ${ticket.discountReason}` : ""}</span>
          <span>− {fmtCents(ticket.discountCents)}</span>
        </div>
      )}
    </div>
  );
}

const stepBtn: React.CSSProperties = {
  width: 44,
  height: 44,
  borderRadius: 9,
  border: "1px solid var(--border-hair)",
  background: "#fff",
  cursor: "pointer",
  color: "var(--ink-800)",
  fontSize: 16,
};

/** Distance de glissement (px) à franchir pour valider un -1 / +1. */
const SWIPE_THRESHOLD = 56;

/**
 * Une ligne du ticket, telle qu'elle se lit et se corrige. Sur mobile, viser
 * les boutons − / + est pénible ; on peut aussi glisser la ligne pour
 * ajuster la quantité, les boutons restant affichés en repli.
 */
function Row({
  l,
  ticketId,
  editable,
  selection,
  onToggle,
  onStep,
  onChanged,
  onCancel,
  justAdded,
}: {
  l: ViewLine;
  ticketId: string;
  editable?: boolean;
  selection?: Record<string, number> | null;
  onToggle?: (line: RoomTicketLine) => void;
  onStep?: (line: ViewLine, delta: 1 | -1) => void;
  onChanged: () => void;
  onCancel: (line: RoomTicketLine) => void;
  justAdded: boolean;
}) {
  const locked = l.status !== "saisie";
  const picked = selection?.[l.id] ?? 0;
  const open = Math.max(0, l.qty - l.paidQty);
  // Tant que le serveur n'a pas rendu la ligne, on la montre mais on n'y touche
  // pas : ni glissement, ni − / +, ni note — l'identifiant n'existe encore que
  // chez nous, et une correction partirait dans le vide.
  const pendingLine = !!l.optimistic;
  const swipeable = !!editable && !locked && !onToggle && !pendingLine;

  const [drag, setDrag] = React.useState(0);
  const dragInfo = React.useRef<{ pointerId: number; startX: number; startY: number; axis: "x" | "y" | null } | null>(null);

  const step = async (delta: 1 | -1) => {
    if (onStep) return onStep(l, delta);
    if (shout(await setLineQty(ticketId, l.id, l.qty + delta))) onChanged();
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if (!swipeable) return;
    dragInfo.current = { pointerId: e.pointerId, startX: e.clientX, startY: e.clientY, axis: null };
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const info = dragInfo.current;
    if (!info || info.pointerId !== e.pointerId) return;
    const dx = e.clientX - info.startX;
    const dy = e.clientY - info.startY;
    if (info.axis === null) {
      // On ne tranche entre glisser (quantité) et défiler (vertical) qu'une
      // fois l'intention claire — sinon un défilement déclenche le geste.
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      info.axis = Math.abs(dx) > Math.abs(dy) ? "x" : "y";
    }
    if (info.axis === "x") {
      e.currentTarget.setPointerCapture(e.pointerId);
      setDrag(dx);
    }
  };
  const endDrag = async (e: React.PointerEvent) => {
    const info = dragInfo.current;
    dragInfo.current = null;
    if (!info || info.axis !== "x") {
      setDrag(0);
      return;
    }
    const dx = e.clientX - info.startX;
    setDrag(0);
    if (dx >= SWIPE_THRESHOLD) await step(1);
    else if (dx <= -SWIPE_THRESHOLD) await step(-1);
  };
  const cancelDrag = () => {
    dragInfo.current = null;
    setDrag(0);
  };

  return (
    <div style={{ position: "relative", overflow: "hidden" }}>
      {swipeable && drag !== 0 && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            display: "flex",
            alignItems: "center",
            justifyContent: drag > 0 ? "flex-start" : "flex-end",
            padding: "0 22px",
            background: drag > 0 ? "var(--basil-500)" : "var(--tomato-500)",
            color: "#fff",
            fontFamily: "var(--font-display)",
            fontSize: 17,
          }}
        >
          {drag > 0 ? "+1" : "−1"}
        </div>
      )}
      <div
        onClick={onToggle ? () => onToggle(l) : undefined}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={cancelDrag}
        className={justAdded ? "forn-line-added" : undefined}
        style={{
          display: "flex",
          alignItems: "center",
          gap: 10,
          padding: "10px 14px",
          borderBottom: "1px solid var(--border-hair)",
          background: picked ? "color-mix(in srgb, var(--tomato-500) 8%, transparent)" : "#fff",
          cursor: onToggle ? "pointer" : "default",
          opacity: onToggle && open === 0 ? 0.45 : 1,
          position: "relative",
          touchAction: swipeable ? "pan-y" : undefined,
          transform: drag ? `translateX(${drag}px)` : undefined,
          transition: drag ? "none" : "transform .18s ease",
        }}
      >
        {onToggle && (
          <span style={{ width: 22, height: 22, borderRadius: 6, border: `2px solid ${picked ? "var(--tomato-500)" : "var(--border-strong)"}`, background: picked ? "var(--tomato-500)" : "#fff", color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 12, flex: "none", fontWeight: 700 }}>
            {picked ? (picked > 1 ? picked : "✓") : ""}
          </span>
        )}
        <span style={{ fontFamily: "var(--font-display)", fontSize: 15, minWidth: 26, color: "var(--ink-900)" }}>{l.qty}×</span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontFamily: "var(--font-text)", fontWeight: 600, fontSize: 14.5, color: "var(--ink-900)" }}>
            {l.label}
            {l.size ? ` — ${l.size}` : ""}
          </div>
          <div style={{ fontSize: 12, color: "var(--text-muted)", display: "flex", gap: 8, flexWrap: "wrap" }}>
            {l.seat && <span>Convive {l.seat}</span>}
            {l.note && <span style={{ color: "var(--tomato-600)" }}>{l.note}</span>}
            {l.paidQty > 0 && <span style={{ color: "var(--basil-600)" }}>{l.paidQty} payé</span>}
          </div>
        </div>
        {editable && !pendingLine && (
          <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
            <button
              type="button"
              title={locked ? "Annuler la ligne" : "Retirer un article"}
              onClick={async (e) => {
                e.stopPropagation();
                if (locked) return onCancel(l);
                await step(-1);
              }}
              style={stepBtn}
            >
              {locked ? "×" : "−"}
            </button>
            {!locked && (
              <button
                type="button"
                title="Ajouter un article"
                onClick={async (e) => {
                  e.stopPropagation();
                  await step(1);
                }}
                style={stepBtn}
              >
                +
              </button>
            )}
            <button
              type="button"
              title="Note pour la cuisine"
              onClick={async (e) => {
                e.stopPropagation();
                const n = prompt("Note pour la cuisine", l.note || "");
                if (n === null) return;
                if (shout(await patchTicketLine(ticketId, l.id, { note: n }))) onChanged();
              }}
              style={{ ...stepBtn, display: "grid", placeItems: "center" }}
            >
              <MessageSquare size={15} />
            </button>
          </div>
        )}
        <span style={{ fontFamily: "var(--font-display)", fontSize: 15, minWidth: 62, textAlign: "right", fontVariantNumeric: "tabular-nums", color: "var(--ink-900)" }}>{fmtCents(l.unitCents * l.qty)}</span>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */

type Pick = { item: MenuItem; size?: MenuSize; sups: MenuItem[] };

function PickSheet({ item, menu, onClose, onAdd }: { item: MenuItem; menu: MenuItem[]; onClose: () => void; onAdd: (p: Pick) => void }) {
  const sizes = item.sizes ?? [];
  const sups = applicableSupplements(item, menu);
  const [size, setSize] = React.useState<MenuSize | undefined>(sizes[0]);
  const [chosen, setChosen] = React.useState<MenuItem[]>([]);
  const unit = (size?.price ?? item.price) + chosen.reduce((s, x) => s + x.price, 0);
  return (
    <div onClick={onClose} style={{ position: "fixed", inset: 0, background: "rgba(28,22,19,.5)", zIndex: 55, display: "grid", placeItems: "center", padding: 20 }}>
      <div onClick={(e) => e.stopPropagation()} style={{ background: "#fff", borderRadius: 16, padding: 20, width: 380, maxWidth: "100%", maxHeight: "90%", overflowY: "auto" }}>
        <div style={{ fontFamily: "var(--font-display)", textTransform: "uppercase", fontSize: 19, color: "var(--ink-900)" }}>{item.name}</div>
        {sizes.length > 0 && (
          <>
            <div style={sheetLabel}>Format</div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(96px,1fr))", gap: 8 }}>
              {sizes.map((s) => (
                <button key={s.label} type="button" onClick={() => setSize(s)} style={chip(size?.label === s.label)}>
                  {s.label}
                  <span style={{ display: "block", fontSize: 12, opacity: 0.75 }}>{fmtPrice(s.price)}</span>
                </button>
              ))}
            </div>
          </>
        )}
        {sups.length > 0 && (
          <>
            <div style={sheetLabel}>Suppléments</div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(130px,1fr))", gap: 8 }}>
              {sups.map((s) => {
                const on = chosen.some((x) => x.id === s.id);
                return (
                  <button key={s.id} type="button" onClick={() => setChosen((c) => (on ? c.filter((x) => x.id !== s.id) : [...c, s]))} style={chip(on)}>
                    {s.name}
                    <span style={{ display: "block", fontSize: 12, opacity: 0.75 }}>+{fmtPrice(s.price)}</span>
                  </button>
                );
              })}
            </div>
          </>
        )}
        <div style={{ display: "flex", gap: 8, marginTop: 18 }}>
          <BtnBig tone="ghost" onClick={onClose} style={{ flex: 1 }}>
            Annuler
          </BtnBig>
          <BtnBig tone="tomato" onClick={() => onAdd({ item, size, sups: chosen })} style={{ flex: 1 }} sub={fmtPrice(unit)}>
            Ajouter
          </BtnBig>
        </div>
      </div>
    </div>
  );
}

const sheetLabel: React.CSSProperties = {
  fontFamily: "var(--font-display)",
  textTransform: "uppercase",
  letterSpacing: ".08em",
  fontSize: 11,
  color: "var(--stone-500)",
  margin: "16px 0 8px",
};

const chip = (on: boolean): React.CSSProperties => ({
  minHeight: 52,
  padding: "8px 10px",
  borderRadius: 10,
  border: `1px solid ${on ? "var(--ink-900)" : "var(--border-hair)"}`,
  background: on ? "var(--ink-900)" : "#fff",
  color: on ? "var(--cream-50)" : "var(--ink-900)",
  fontFamily: "var(--font-text)",
  fontWeight: 600,
  fontSize: 13,
  cursor: "pointer",
  textAlign: "left",
});

/* -------------------------------------------------------------------------- */

function MenuGrid({
  config,
  menu,
  seats,
  seat,
  setSeat,
  compact,
  onPick,
}: {
  config: PizzeriaConfig;
  menu: MenuItem[];
  seats: number;
  seat: number | null;
  setSeat: (n: number | null) => void;
  compact?: boolean;
  /** Le rectangle de la tuile touchée : l'article s'envole de là vers le ticket. */
  onPick: (item: MenuItem, from: DOMRect) => void;
}) {
  const [q, setQ] = React.useState("");
  const [type, setType] = React.useState<string>("tout");
  const types = menuTypes(config.cuisine);
  const items = menu
    .filter((m) => m.dispo !== false && m.type !== "supplement" && isSpecialVisible(m, new Date(), config.timezone))
    .filter((m) => type === "tout" || (m.type || "pizza") === type)
    .filter((m) => !q || m.name.toLowerCase().includes(q.toLowerCase()));

  return (
    <div style={{ display: "flex", flexDirection: "column", minHeight: 0, height: "100%" }}>
      <div style={{ padding: compact ? "10px 12px" : "12px 16px", borderBottom: "1px solid var(--border-hair)", display: "grid", gap: 8 }}>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <div style={{ position: "relative", flex: 1, minWidth: 0 }}>
            <Search size={16} style={{ position: "absolute", left: 14, top: 14, color: "var(--text-muted)" }} />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Rechercher un article…"
              style={{ width: "100%", boxSizing: "border-box", minHeight: 44, padding: "0 14px 0 38px", borderRadius: 999, border: "1px solid var(--border-strong)", font: "inherit", fontFamily: "var(--font-text)", fontSize: 14.5 }}
            />
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 6, flex: "none" }}>
            <span style={{ fontSize: 11.5, fontFamily: "var(--font-display)", letterSpacing: ".08em", textTransform: "uppercase", color: "var(--stone-500)" }}>Convive</span>
            <select
              value={seat ?? ""}
              onChange={(e) => setSeat(e.target.value ? Number(e.target.value) : null)}
              style={{ minHeight: 44, borderRadius: 999, border: "1px solid var(--border-strong)", padding: "0 10px", font: "inherit", fontFamily: "var(--font-text)", fontSize: 14, background: "#fff" }}
            >
              <option value="">Table</option>
              {Array.from({ length: seats }, (_, i) => (
                <option key={i} value={i + 1}>
                  {i + 1}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div style={{ display: "flex", gap: 6, overflowX: "auto", paddingBottom: 2 }}>
          {[{ value: "tout", label: "Tout" }, ...types].map((t) => (
            <button key={t.value} type="button" onClick={() => setType(t.value)} style={typePill(type === t.value)}>
              {t.label}
            </button>
          ))}
        </div>
      </div>
      <div style={{ flex: 1, overflowY: "auto", padding: compact ? 12 : 16, display: "grid", gridTemplateColumns: `repeat(auto-fill, minmax(${compact ? 104 : 118}px, 1fr))`, gap: 10, alignContent: "start" }}>
        {items.map((m) => (
          <button
            key={m.id}
            type="button"
            className="forn-tile"
            onClick={(e) => onPick(m, e.currentTarget.getBoundingClientRect())}
            style={{ minHeight: compact ? 92 : 104, borderRadius: 12, border: "1px solid var(--border-hair)", background: "#fff", boxShadow: "var(--shadow-sm)", cursor: "pointer", padding: "10px 9px", display: "grid", alignContent: "space-between", gap: 6, textAlign: "left" }}
          >
            <span style={{ fontFamily: "var(--font-text)", fontWeight: 700, fontSize: 13.5, lineHeight: 1.25, color: "var(--ink-900)" }}>{m.name}</span>
            <span style={{ fontFamily: "var(--font-display)", fontSize: 15, color: "var(--tomato-600)", fontVariantNumeric: "tabular-nums" }}>{fmtPrice(m.sizes?.length ? Math.min(...m.sizes.map((s) => s.price)) : m.price)}</span>
          </button>
        ))}
        {!items.length && <div style={{ gridColumn: "1/-1", textAlign: "center", padding: 24, color: "var(--text-muted)", fontFamily: "var(--font-text)" }}>Aucun article.</div>}
      </div>
    </div>
  );
}

const typePill = (on: boolean): React.CSSProperties => ({
  flex: "none",
  minHeight: 40,
  padding: "0 14px",
  borderRadius: 999,
  border: `1px solid ${on ? "var(--ink-900)" : "var(--border-hair)"}`,
  background: on ? "var(--ink-900)" : "#fff",
  color: on ? "var(--cream-50)" : "var(--ink-800)",
  fontFamily: "var(--font-display)",
  textTransform: "uppercase",
  letterSpacing: ".05em",
  fontSize: 12,
  cursor: "pointer",
  whiteSpace: "nowrap",
});

/* -------------------------------------------------------------------------- */

/** Durée du vol de la pastille, calée sur l'animation CSS `forn-fly`. */
const FLIGHT_MS = 560;
/** Montée du pouce (px) qui ouvre le ticket depuis le bandeau. */
const SWIPE_OPEN_PX = 24;
/** Délai de regroupement des − / + avant l'écriture. Invisible : l'écran a déjà bougé. */
const STEP_FLUSH_MS = 220;

export function OrderScreen({
  ticket,
  target,
  config,
  menu,
  canManage,
  compact,
  onBack,
  onPay,
  onPreview,
}: {
  ticket: RoomTicket;
  target: string;
  config: PizzeriaConfig;
  menu: MenuItem[];
  canManage: boolean;
  compact: boolean;
  onBack: () => void;
  onPay: () => void;
  onPreview: (lines: RoomTicketLine[], sendNo: number) => void;
}) {
  const router = useRouter();
  const [seat, setSeat] = React.useState<number | null>(null);
  const [sheet, setSheet] = React.useState(false);
  const [picking, setPicking] = React.useState<{ item: MenuItem; from: DOMRect } | null>(null);
  const refresh = () => router.refresh();

  const patches = usePending<RoomTicket, TicketPatch>(ticket);
  const keyRef = React.useRef(0);
  const inflightRef = React.useRef(new Set<Promise<unknown>>());

  const view = React.useMemo(() => applyTicketPatches(ticket, patches.live.map((x) => x.item)), [ticket, patches.live]);
  const pending = unsentCount(view);
  // Le minuteur des − / + lit la vue au moment où il part, pas à la frappe.
  const viewRef = React.useRef(view);
  viewRef.current = view;

  /* --- Le vol de la tuile vers le ticket ------------------------------------ */

  const dockRef = React.useRef<HTMLElement | null>(null);
  const [flights, setFlights] = React.useState<Flight[]>([]);

  const fly = (label: string, from: DOMRect) => {
    const dock = dockRef.current?.getBoundingClientRect();
    if (!dock) return;
    const key = ++keyRef.current;
    const x = from.left + from.width / 2;
    const y = from.top + from.height / 2;
    setFlights((f) => [...f, { key, label, x, y, dx: dock.left + dock.width / 2 - x, dy: dock.top + Math.min(28, dock.height / 2) - y }]);
    setTimeout(() => setFlights((f) => f.filter((v) => v.key !== key)), FLIGHT_MS);
  };

  // Sur mobile le ticket est replié : un léger rebond du bandeau signale un
  // ajout même sans l'ouvrir.
  const prevPendingRef = React.useRef<number | null>(null);
  const [bump, setBump] = React.useState(false);
  React.useEffect(() => {
    const prev = prevPendingRef.current;
    prevPendingRef.current = pending;
    if (prev !== null && pending > prev) {
      setBump(true);
      const t = setTimeout(() => setBump(false), 500);
      return () => clearTimeout(t);
    }
  }, [pending]);

  /* --- Ajouter ------------------------------------------------------------- */

  const add = async (p: Pick, from: DOMRect | null) => {
    setPicking(null);
    const label = p.sups.length ? `${p.item.name} + ${p.sups.map((s) => s.name).join(" + ")}` : p.item.name;
    const unitCents = Math.round(((p.size?.price ?? p.item.price) + p.sups.reduce((s, x) => s + x.price, 0)) * 100);
    const draft: Draft = {
      menuItemId: p.item.id,
      label,
      size: p.size?.label ?? null,
      supplements: p.sups.map((s) => ({ id: s.id, name: s.name, price: s.price })),
      unitCents,
      vatCategory: p.item.vat_category || "immediat",
      seat,
    };

    // L'article est sur le ticket AVANT l'aller-retour serveur : c'est ce qui
    // fait la différence entre une caisse qui répond et une caisse qui rame.
    // Le serveur incrémente une ligne identique non envoyée plutôt que d'en
    // empiler une seconde — on vise la même ligne pour tomber sur le même
    // ticket, sans quoi l'affichage sauterait au retour.
    const twin = ticket.lines.find((l) => sameDraft(l, draft));
    const key = patches.push({ kind: "add", matchId: twin?.id ?? null, draft, line: synthLine(++keyRef.current, draft) });
    if (from) fly(p.item.name, from);

    const run = (async () => {
      const res = await addTicketLine(ticket.id, draft);
      if (!res.ok) {
        // Rien n'a été écrit : le geste s'efface, le total redescend.
        patches.drop([key]);
        toast.error(res.error);
        return;
      }
      // Écrit. Le geste tient jusqu'au prochain ticket serveur, qui le porte.
      patches.settle([key]);
      refresh();
    })();
    inflightRef.current.add(run);
    void run.finally(() => inflightRef.current.delete(run));
  };

  /* --- Monter et descendre une quantité ------------------------------------ */

  // Un tap se voit tout de suite ; l'écriture part une fraction de seconde plus
  // tard, une seule fois pour la rafale. Cinq « + » d'affilée, c'est un seul
  // appel — et surtout pas cinq appels qui se marchent dessus, chacun calculant
  // sa cible depuis la même quantité périmée.
  const stepTimers = React.useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const stepKeys = React.useRef(new Map<string, number[]>());
  const stepChains = React.useRef(new Map<string, Promise<unknown>>());

  React.useEffect(() => {
    const timers = stepTimers.current;
    return () => timers.forEach(clearTimeout);
  }, []);

  const flushStep = (lineId: string) => {
    stepTimers.current.delete(lineId);
    const keys = stepKeys.current.get(lineId) ?? [];
    stepKeys.current.delete(lineId);
    if (!keys.length) return;

    // La cible est la quantité QU'ON VOIT : elle porte déjà tout ce qui est en
    // vol, y compris une écriture partie mais pas encore revenue.
    const shown = viewRef.current.lines.find((l) => l.id === lineId);
    const qty = shown?.qty ?? 0;

    // Une ligne à la fois : deux écritures croisées sur la même ligne
    // pourraient revenir dans le désordre et rétablir l'ancienne quantité.
    const run = (stepChains.current.get(lineId) ?? Promise.resolve()).then(async () => {
      const res = await setLineQty(ticket.id, lineId, qty);
      if (!res.ok) {
        patches.drop(keys);
        toast.error(res.error);
        return;
      }
      patches.settle(keys);
      refresh();
    });
    stepChains.current.set(lineId, run.finally(() => {
      if (stepChains.current.get(lineId) === run) stepChains.current.delete(lineId);
    }));
    inflightRef.current.add(run);
    void run.finally(() => inflightRef.current.delete(run));
  };

  const step = (line: ViewLine, delta: 1 | -1) => {
    // Une ligne que le serveur ne connaît pas encore n'a pas d'identifiant à
    // corriger ; ses − / + ne sont d'ailleurs pas affichés.
    if (line.optimistic) return;
    const key = patches.push({ kind: "qty", lineId: line.id, delta });
    stepKeys.current.set(line.id, [...(stepKeys.current.get(line.id) ?? []), key]);
    const running = stepTimers.current.get(line.id);
    if (running) clearTimeout(running);
    stepTimers.current.set(line.id, setTimeout(() => flushStep(line.id), STEP_FLUSH_MS));
  };

  const pick = (m: MenuItem, from: DOMRect) => {
    if (m.sizes?.length || applicableSupplements(m, menu).length) setPicking({ item: m, from });
    else void add({ item: m, sups: [] }, from);
  };

  const send = async () => {
    // Un envoi juste après un tap ne doit pas laisser l'article au sol :
    // on attend que les ajouts en vol soient écrits.
    if (inflightRef.current.size) await Promise.allSettled([...inflightRef.current]);
    const res = await sendTicket(ticket.id);
    if (!res.ok) return toast.error(res.error);
    const fresh = ticket.lines.filter((l) => res.lineIds.includes(l.id));
    onPreview(fresh, res.sendNo);
    refresh();
  };

  const actions = (
    <div style={{ display: "grid", gap: 8, padding: compact ? "10px 12px" : 14, borderTop: "1px solid var(--border-hair)", background: "var(--cream-50)" }}>
      <BtnBig tone={pending ? "tomato" : "ghost"} disabled={!pending} onClick={send} sub={pending ? `${pending} article${pending > 1 ? "s" : ""}` : undefined}>
        Envoyer en cuisine
      </BtnBig>
      {/* Le raccourci quand tout arrive ensemble ; envoi par envoi, le geste est
          dans le ticket, sur le bandeau de chaque suite. */}
      {(ticket.status === "envoye" || ticket.status === "prete") && (
        <BtnBig tone="basil" onClick={async () => shout(await markTicketServed(ticket.id)) && refresh()}>
          Tout servir
        </BtnBig>
      )}
      <BtnBig
        tone="ink"
        disabled={!liveLines(view).length}
        onClick={async () => {
          if (inflightRef.current.size) await Promise.allSettled([...inflightRef.current]);
          if (shout(await askBill(ticket.id))) {
            refresh();
            onPay();
          }
        }}
      >
        Encaisser
      </BtnBig>
    </div>
  );

  const ticketPane = (
    <div style={{ display: "flex", flexDirection: "column", minHeight: 0, height: "100%", background: "#fff", borderLeft: compact ? "none" : "1px solid var(--border-hair)" }}>
      <div style={{ padding: "12px 14px", borderBottom: "1px solid var(--border-hair)", display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
        <span style={{ fontFamily: "var(--font-display)", textTransform: "uppercase", letterSpacing: ".07em", fontSize: 12.5, color: "var(--stone-500)" }}>Ticket {ticket.publicRef}</span>
        <span style={{ fontFamily: "var(--font-display)", fontSize: 20, color: "var(--ink-900)", fontVariantNumeric: "tabular-nums" }}>{fmtCents(ticketTotalCents(view))}</span>
      </div>
      <div style={{ flex: 1, overflowY: "auto", overscrollBehavior: "contain" }}>
        <Lines ticket={view} canManage={canManage} editable onStep={step} onChanged={refresh} />
      </div>
      {actions}
    </div>
  );

  const ghostsInFlight = <FlightLayer flights={flights} />;

  if (compact) {
    return (
      <div style={{ display: "flex", flexDirection: "column", height: "100%", minHeight: 0 }}>
        <TicketHead ticket={view} target={target} compact onBack={onBack} />
        <div style={{ flex: 1, minHeight: 0 }}>
          <MenuGrid config={config} menu={menu} seats={ticket.seats} seat={seat} setSeat={setSeat} compact onPick={pick} />
        </div>
        <TicketBar
          dockRef={dockRef}
          total={fmtCents(ticketTotalCents(view))}
          pending={pending}
          bump={bump}
          onOpen={() => setSheet(true)}
        />
        <BottomSheet open={sheet} onClose={() => setSheet(false)} label={`Ticket ${ticket.publicRef}`}>
          {ticketPane}
        </BottomSheet>
        {picking && <PickSheet item={picking.item} menu={menu} onClose={() => setPicking(null)} onAdd={(p) => add(p, picking.from)} />}
        {ghostsInFlight}
      </div>
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", minHeight: 0 }}>
      <TicketHead ticket={view} target={target} onBack={onBack} />
      <div style={{ flex: 1, minHeight: 0, display: "grid", gridTemplateColumns: "minmax(0,1fr) 386px" }}>
        <MenuGrid config={config} menu={menu} seats={ticket.seats} seat={seat} setSeat={setSeat} onPick={pick} />
        <div ref={(n) => void (dockRef.current = n)} style={{ minHeight: 0 }}>
          {ticketPane}
        </div>
      </div>
      {picking && <PickSheet item={picking.item} menu={menu} onClose={() => setPicking(null)} onAdd={(p) => add(p, picking.from)} />}
      {ghostsInFlight}
    </div>
  );
}

/* -------------------------------------------------------------------------- */

/**
 * Le bandeau noir du mobile. Il est FIXÉ au bas de la fenêtre : posé dans le
 * flux, il s'arrêtait quelques pixels au-dessus du bord et laissait une bande
 * crème sous le noir. Le creux du bas (encoche, barre d'accueil) est rempli par
 * le padding, si bien que le noir descend vraiment jusqu'en bas.
 *
 * Le tap ouvre le ticket, le glissement vers le haut aussi — c'est le geste
 * qu'on tente d'instinct sur une feuille qui dépasse.
 */
function TicketBar({ dockRef, total, pending, bump, onOpen }: { dockRef: React.MutableRefObject<HTMLElement | null>; total: string; pending: number; bump: boolean; onOpen: () => void }) {
  const [height, setHeight] = React.useState(88);
  const barRef = React.useRef<HTMLButtonElement | null>(null);
  const swipe = React.useRef<{ pointerId: number; startY: number; moved: boolean } | null>(null);

  // La hauteur réelle réserve sa place dans le flux : sans cette cale, la
  // dernière rangée d'articles passerait sous le bandeau.
  React.useEffect(() => {
    const el = barRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => setHeight(el.offsetHeight));
    ro.observe(el);
    setHeight(el.offsetHeight);
    return () => ro.disconnect();
  }, []);

  const onPointerDown = (e: React.PointerEvent) => {
    swipe.current = { pointerId: e.pointerId, startY: e.clientY, moved: false };
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const s = swipe.current;
    if (!s || s.pointerId !== e.pointerId || s.moved) return;
    if (e.clientY - s.startY <= -SWIPE_OPEN_PX) {
      s.moved = true;
      onOpen();
    }
  };
  const endSwipe = () => {
    swipe.current = null;
  };

  return (
    <>
      <div aria-hidden style={{ flex: "none", height }} />
      <button
        type="button"
        ref={(n) => {
          barRef.current = n;
          dockRef.current = n;
        }}
        onClick={() => {
          if (!swipe.current?.moved) onOpen();
        }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endSwipe}
        onPointerCancel={endSwipe}
        className={bump ? "forn-ticket-bump" : undefined}
        aria-label="Voir le ticket"
        style={{
          position: "fixed",
          left: 0,
          right: 0,
          bottom: 0,
          zIndex: 30,
          minHeight: 76,
          padding: "10px 16px calc(12px + var(--safe-b))",
          borderTop: "1px solid var(--border-hair)",
          background: "var(--ink-900)",
          color: "var(--cream-50)",
          cursor: "pointer",
          display: "grid",
          gap: 4,
          justifyItems: "center",
          border: "none",
          width: "100%",
          touchAction: "none",
        }}
      >
        <span style={{ width: 44, height: 4, borderRadius: 4, background: "rgba(253,250,243,.45)" }} />
        <span style={{ display: "flex", alignItems: "center", gap: 10, width: "100%", justifyContent: "space-between" }}>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 9, fontFamily: "var(--font-display)", textTransform: "uppercase", letterSpacing: ".05em", fontSize: 14 }}>
            <span style={{ display: "inline-grid", placeItems: "center", width: 26, height: 26, borderRadius: "50%", background: "var(--tomato-500)" }}>
              <ChevronUp size={17} />
            </span>
            Voir le ticket
          </span>
          <span style={{ fontSize: 19, fontVariantNumeric: "tabular-nums", fontFamily: "var(--font-display)" }}>{total}</span>
        </span>
        <span style={{ fontSize: 12, color: "var(--stone-400)", fontFamily: "var(--font-text)" }}>
          {pending ? `${pending} article${pending > 1 ? "s" : ""} à envoyer` : "Glisse vers le haut pour envoyer ou encaisser"}
        </span>
      </button>
    </>
  );
}

/* -------------------------------------------------------------------------- */

type Flight = { key: number; label: string; x: number; y: number; dx: number; dy: number };

/** La pastille qui part de la tuile et file vers le ticket. */
function FlightLayer({ flights }: { flights: Flight[] }) {
  return (
    <>
      {flights.map((f) => (
        <span
          key={f.key}
          aria-hidden
          className="forn-fly"
          style={{ left: f.x, top: f.y, "--forn-fly-dx": `${f.dx}px`, "--forn-fly-dy": `${f.dy}px` } as React.CSSProperties}
        >
          {f.label}
        </span>
      ))}
    </>
  );
}
