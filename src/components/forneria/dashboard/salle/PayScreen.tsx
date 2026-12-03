"use client";
/**
 * Forneria — l'encaissement.
 *
 * Trois blocs toujours visibles : ce qui a été commandé, ce qui reste à payer,
 * le pavé des moyens. Un ticket partiellement payé ne se ferme pas : il reste
 * ouvert avec son solde, lisible depuis le plan.
 *
 * « Offert » n'est pas un moyen de paiement — la nomenclature du registre n'en
 * connaît pas — c'est une remise de 100 % avec motif, qui sort du chiffre
 * d'affaires et se journalise. Le bouton est là, sa mécanique est ailleurs.
 */
import * as React from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { Banknote, CreditCard, Gift, Percent, ScrollText, Ticket } from "lucide-react";
import { BtnBig, Pad, padToCents } from "./primitives";
import { Lines, TicketHead } from "./OrderScreen";
import { addTip, applyTicketDiscount, closeTicket, payTicket } from "@/lib/forneria/actions/salle";
import { equalParts, fmtCents, liveLines, openQty, seatCents, selectionCents, ticketDueCents, ticketPaidCents, ticketTotalCents } from "@/lib/forneria/salle/ticket";
import { PAYMENT_METHOD_LABELS, type PaymentMethod } from "@/lib/forneria/caisse/labels";
import type { RoomTicket, RoomTicketLine } from "@/lib/forneria/types";

type Res = { ok: true } | { ok: false; error: string };
const shout = (r: Res) => {
  if (!r.ok) toast.error(r.error);
  return r.ok;
};

type Mode = "total" | "egal" | "article" | "convive" | "libre";
const MODES: [Mode, string][] = [
  ["total", "Tout"],
  ["egal", "Parts égales"],
  ["article", "Par article"],
  ["convive", "Par convive"],
  ["libre", "Montant libre"],
];

const MEANS: { k: PaymentMethod | "offert"; label: string; icon: React.ReactNode }[] = [
  { k: "cb", label: "Carte", icon: <CreditCard size={20} /> },
  { k: "especes", label: "Espèces", icon: <Banknote size={20} /> },
  { k: "ticket-resto", label: "Titres-resto", icon: <Ticket size={20} /> },
  { k: "cheque", label: "Chèque", icon: <ScrollText size={20} /> },
  { k: "offert", label: "Offert", icon: <Gift size={20} /> },
];

export function PayScreen({
  ticket,
  target,
  canManage,
  compact,
  onBack,
  onResume,
  onClosed,
}: {
  ticket: RoomTicket;
  target: string;
  canManage: boolean;
  compact: boolean;
  onBack: () => void;
  onResume: () => void;
  onClosed: (res: { text: string | null; queued: boolean }) => void;
}) {
  const router = useRouter();
  const [mode, setMode] = React.useState<Mode>("total");
  const [parts, setParts] = React.useState(ticket.seats || 2);
  const [partIndex, setPartIndex] = React.useState(0);
  const [selection, setSelection] = React.useState<Record<string, number>>({});
  const [seat, setSeat] = React.useState(1);
  const [free, setFree] = React.useState("");
  const [mean, setMean] = React.useState<PaymentMethod | null>(null);
  const [cash, setCash] = React.useState("");
  const [trCount, setTrCount] = React.useState(0);
  const [trValue, setTrValue] = React.useState(900);
  const [tipDone, setTipDone] = React.useState(false);
  const refresh = () => router.refresh();

  const total = ticketTotalCents(ticket);
  const paid = ticketPaidCents(ticket);
  const due = ticketDueCents(ticket);
  const lines = liveLines(ticket);
  const closed = due <= 0;

  const partsList = equalParts(total, parts);
  const amount = (() => {
    if (mode === "total") return due;
    if (mode === "egal") return Math.min(partsList[Math.min(partIndex, partsList.length - 1)] ?? 0, due);
    if (mode === "article") return Math.min(selectionCents(lines, selection), due);
    if (mode === "convive") return Math.min(seatCents(lines, seat), due);
    return Math.min(padToCents(free), due);
  })();
  const lineQtys =
    mode === "article"
      ? selection
      : mode === "convive"
        ? Object.fromEntries(lines.filter((l) => l.seat === seat && openQty(l) > 0).map((l) => [l.id, openQty(l)]))
        : undefined;
  const partLabel = mode === "convive" ? `Convive ${seat}` : mode === "egal" ? `Part ${partIndex + 1}/${parts}` : "";

  const toggle = (l: RoomTicketLine) => {
    const max = openQty(l);
    if (!max) return;
    setSelection((s) => {
      const cur = s[l.id] || 0;
      const next = cur >= max ? 0 : cur + 1;
      const o = { ...s };
      if (next) o[l.id] = next;
      else delete o[l.id];
      return o;
    });
  };

  const record = async (extra?: { cashGivenCents?: number; method?: PaymentMethod; amountCents?: number }) => {
    const res = await payTicket(ticket.id, {
      method: extra?.method ?? mean ?? "cb",
      amountCents: extra?.amountCents ?? amount,
      partLabel,
      cashGivenCents: extra?.cashGivenCents,
      lineQtys,
    });
    if (!shout(res)) return;
    setMean(null);
    setCash("");
    setTrCount(0);
    setSelection({});
    setFree("");
    if (mode === "convive" && seat < ticket.seats) setSeat(seat + 1);
    if (mode === "egal" && partIndex < parts - 1) setPartIndex(partIndex + 1);
    refresh();
  };

  const offer = async () => {
    const motif = prompt("Motif du geste commercial ?");
    if (motif === null) return;
    // Offrir, c'est remiser à 100 % : le montant sort du chiffre d'affaires au
    // lieu d'y entrer sous un moyen de paiement qui n'existe pas.
    const gross = lines.reduce((s, l) => s + l.unitCents * l.qty, 0);
    if (shout(await applyTicketDiscount(ticket.id, gross, motif || "Geste commercial"))) refresh();
  };

  const finish = async () => {
    const res = await closeTicket(ticket.id);
    if (!res.ok) return toast.error(res.error);
    onClosed({ text: res.text ?? null, queued: !!res.queued });
  };

  /* ------------------------------------------------------------------ gauche */
  const left = (
    <div style={{ display: "flex", flexDirection: "column", minHeight: 0, height: "100%", background: "#fff" }}>
      <div style={{ padding: "10px 14px", borderBottom: "1px solid var(--border-hair)", display: "flex", gap: 6, overflowX: "auto" }}>
        {MODES.map(([k, l]) => (
          <button
            key={k}
            type="button"
            onClick={() => {
              setMode(k);
              setSelection({});
            }}
            style={pill(mode === k)}
          >
            {l}
          </button>
        ))}
      </div>

      {mode === "egal" && (
        <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "12px 14px", borderBottom: "1px solid var(--border-hair)", flexWrap: "wrap" }}>
          <span style={{ fontFamily: "var(--font-text)", fontSize: 14 }}>Nombre de parts</span>
          <div style={{ display: "flex", alignItems: "center", gap: 6, marginLeft: "auto" }}>
            <button type="button" onClick={() => setParts(Math.max(1, parts - 1))} style={roundBtn}>
              −
            </button>
            <span style={{ fontFamily: "var(--font-display)", fontSize: 20, minWidth: 28, textAlign: "center" }}>{parts}</span>
            <button type="button" onClick={() => setParts(parts + 1)} style={roundBtn}>
              +
            </button>
          </div>
          <span style={{ fontFamily: "var(--font-display)", fontSize: 17, color: "var(--tomato-600)" }}>
            {fmtCents(partsList[Math.min(partIndex, partsList.length - 1)] ?? 0)} · part {Math.min(partIndex + 1, parts)}/{parts}
          </span>
        </div>
      )}

      {mode === "convive" && (
        <div style={{ display: "flex", gap: 6, padding: "10px 14px", borderBottom: "1px solid var(--border-hair)", overflowX: "auto" }}>
          {Array.from({ length: ticket.seats }, (_, i) => i + 1).map((n) => {
            const amt = seatCents(lines, n);
            return (
              <button key={n} type="button" onClick={() => setSeat(n)} style={{ flex: "none", minHeight: 48, padding: "0 12px", borderRadius: 10, border: `1px solid ${seat === n ? "var(--tomato-500)" : "var(--border-hair)"}`, background: seat === n ? "var(--tomato-50)" : "#fff", cursor: "pointer", display: "grid", gap: 1, fontFamily: "var(--font-text)" }}>
                <span style={{ fontSize: 12, color: "var(--text-muted)" }}>Convive {n}</span>
                <span style={{ fontFamily: "var(--font-display)", fontSize: 14 }}>{amt ? fmtCents(amt) : "—"}</span>
              </button>
            );
          })}
        </div>
      )}

      <div style={{ flex: 1, overflowY: "auto" }}>
        <Lines ticket={ticket} canManage={canManage} selection={mode === "article" ? selection : null} onToggle={mode === "article" ? toggle : undefined} onChanged={refresh} />
        {ticket.payments.length > 0 && (
          <div style={{ padding: "12px 14px", borderTop: "1px solid var(--border-hair)", background: "var(--cream-50)" }}>
            <div style={{ fontFamily: "var(--font-display)", textTransform: "uppercase", letterSpacing: ".08em", fontSize: 11.5, color: "var(--stone-500)", marginBottom: 7 }}>Règlements enregistrés</div>
            {ticket.payments.map((p) => (
              <div key={p.id} style={{ display: "flex", justifyContent: "space-between", fontFamily: "var(--font-text)", fontSize: 13.5, padding: "3px 0" }}>
                <span>
                  {PAYMENT_METHOD_LABELS[p.method]}
                  {p.partLabel ? ` · ${p.partLabel}` : ""}
                </span>
                <span style={{ fontVariantNumeric: "tabular-nums" }}>{fmtCents(p.amountCents)}</span>
              </div>
            ))}
            {ticket.tipCents > 0 && (
              <div style={{ display: "flex", justifyContent: "space-between", fontFamily: "var(--font-text)", fontSize: 13.5, color: "var(--basil-600)", paddingTop: 4 }}>
                <span>Pourboire</span>
                <span>{fmtCents(ticket.tipCents)}</span>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );

  /* ------------------------------------------------------------------ droite */
  const received = padToCents(cash);
  const change = Math.max(0, received - amount);
  const trTotal = trCount * trValue;

  const right = (
    <div style={{ display: "flex", flexDirection: "column", minHeight: 0, height: "100%", background: "var(--cream-50)", borderLeft: compact ? "none" : "1px solid var(--border-hair)", padding: 14, gap: 12, overflowY: "auto" }}>
      <div style={{ background: closed ? "var(--basil-50)" : "#fff", border: "1px solid var(--border-hair)", borderRadius: 14, padding: "14px 16px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", fontFamily: "var(--font-text)", fontSize: 13.5, color: "var(--text-muted)" }}>
          <span>Total</span>
          <span>{fmtCents(total)}</span>
        </div>
        {paid > 0 && (
          <div style={{ display: "flex", justifyContent: "space-between", fontFamily: "var(--font-text)", fontSize: 13.5, color: "var(--basil-600)" }}>
            <span>Déjà payé</span>
            <span>{fmtCents(paid)}</span>
          </div>
        )}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginTop: 6 }}>
          <span style={{ fontFamily: "var(--font-display)", textTransform: "uppercase", letterSpacing: ".07em", fontSize: 12.5, color: "var(--stone-500)" }}>{closed ? "Soldé" : "Reste à payer"}</span>
          <span style={{ fontFamily: "var(--font-display)", fontSize: 34, color: closed ? "var(--basil-600)" : "var(--ink-900)", fontVariantNumeric: "tabular-nums" }}>{fmtCents(due)}</span>
        </div>
      </div>

      {closed ? (
        <>
          {!tipDone && (
            <div style={{ background: "#fff", border: "1px solid var(--border-hair)", borderRadius: 14, padding: 14 }}>
              <div style={{ fontFamily: "var(--font-display)", textTransform: "uppercase", letterSpacing: ".08em", fontSize: 11.5, color: "var(--stone-500)", marginBottom: 8 }}>Pourboire pour {ticket.openedBy || "l'équipe"}</div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 6 }}>
                {[0, 100, 200, 500].map((v) => (
                  <button
                    key={v}
                    type="button"
                    onClick={async () => {
                      if (v && !shout(await addTip(ticket.id, v))) return;
                      setTipDone(true);
                      if (v) refresh();
                    }}
                    style={{ minHeight: 48, borderRadius: 10, border: "1px solid var(--border-hair)", background: "#fff", cursor: "pointer", fontFamily: "var(--font-display)", fontSize: 15 }}
                  >
                    {v ? `${v / 100} €` : "Aucun"}
                  </button>
                ))}
              </div>
            </div>
          )}
          <BtnBig tone="basil" onClick={finish} style={{ width: "100%" }} sub="La table passe à redresser">
            Clôturer &amp; libérer
          </BtnBig>
          <BtnBig tone="ghost" onClick={onResume} style={{ width: "100%" }}>
            Reprendre la commande
          </BtnBig>
        </>
      ) : (
        <>
          <div style={{ background: "#fff", border: "1px solid var(--border-hair)", borderRadius: 14, padding: "12px 14px", display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
            <span style={{ fontFamily: "var(--font-display)", textTransform: "uppercase", letterSpacing: ".07em", fontSize: 12, color: "var(--stone-500)" }}>Part à encaisser</span>
            <span style={{ fontFamily: "var(--font-display)", fontSize: 24, color: "var(--tomato-600)", fontVariantNumeric: "tabular-nums" }}>{fmtCents(amount)}</span>
          </div>

          {mode === "libre" && !mean && <Pad value={free} onChange={setFree} label="Montant reçu à imputer" onValidate={() => {}} cta="Choisis un moyen ci-dessous" disabled />}

          {!mean && (
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              {MEANS.map((m) => {
                const disabled = m.k === "offert" ? !canManage : amount <= 0;
                return (
                  <button
                    key={m.k}
                    type="button"
                    disabled={disabled}
                    onClick={() => (m.k === "offert" ? offer() : setMean(m.k as PaymentMethod))}
                    style={{
                      minHeight: 62,
                      borderRadius: 12,
                      border: "1px solid var(--border-hair)",
                      background: disabled ? "var(--cream-200)" : "#fff",
                      color: disabled ? "var(--stone-500)" : "var(--ink-900)",
                      cursor: disabled ? "default" : "pointer",
                      display: "grid",
                      placeItems: "center",
                      gap: 4,
                      fontFamily: "var(--font-display)",
                      textTransform: "uppercase",
                      letterSpacing: ".05em",
                      fontSize: 12.5,
                    }}
                  >
                    {m.icon}
                    {m.label}
                  </button>
                );
              })}
            </div>
          )}

          {mean === "cb" && (
            <div style={{ background: "#fff", border: "1px solid var(--border-hair)", borderRadius: 14, padding: 16, display: "grid", gap: 10, justifyItems: "center", textAlign: "center" }}>
              <CreditCard size={26} />
              <div style={{ fontFamily: "var(--font-text)", fontSize: 14.5 }}>
                Montant envoyé au terminal : <strong>{fmtCents(amount)}</strong>
              </div>
              <div style={{ fontSize: 12.5, color: "var(--text-muted)", fontFamily: "var(--font-text)" }}>Fais présenter la carte sur le TPE.</div>
              <div style={{ display: "flex", gap: 8, width: "100%" }}>
                <BtnBig tone="ghost" onClick={() => setMean(null)} style={{ flex: 1 }}>
                  Annuler
                </BtnBig>
                <BtnBig tone="basil" onClick={() => record()} style={{ flex: 1 }}>
                  Paiement accepté
                </BtnBig>
              </div>
            </div>
          )}

          {mean === "cheque" && (
            <div style={{ background: "#fff", border: "1px solid var(--border-hair)", borderRadius: 14, padding: 16, display: "grid", gap: 10 }}>
              <div style={{ fontFamily: "var(--font-text)", fontSize: 14.5 }}>
                Chèque de <strong>{fmtCents(amount)}</strong>
              </div>
              <div style={{ display: "flex", gap: 8 }}>
                <BtnBig tone="ghost" onClick={() => setMean(null)} style={{ flex: 1 }}>
                  Annuler
                </BtnBig>
                <BtnBig tone="basil" onClick={() => record()} style={{ flex: 1 }}>
                  Encaisser
                </BtnBig>
              </div>
            </div>
          )}

          {mean === "especes" && (
            <div style={{ display: "grid", gap: 10 }}>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 6 }}>
                {[500, 1000, 2000, 5000].map((b) => (
                  <button key={b} type="button" onClick={() => setCash(String((received + b) / 100).replace(".", ","))} style={{ minHeight: 48, borderRadius: 10, border: "1px solid var(--border-hair)", background: "#fff", cursor: "pointer", fontFamily: "var(--font-display)", fontSize: 15 }}>
                    +{b / 100} €
                  </button>
                ))}
              </div>
              <button type="button" onClick={() => setCash(String(amount / 100).replace(".", ","))} style={{ minHeight: 44, borderRadius: 10, border: "1px dashed var(--border-strong)", background: "transparent", cursor: "pointer", fontFamily: "var(--font-text)", fontSize: 13.5 }}>
                Appoint exact · {fmtCents(amount)}
              </button>
              <Pad
                value={cash}
                onChange={setCash}
                label="Reçu du client"
                cta={`Encaisser${change ? ` · rendu ${fmtCents(change)}` : ""}`}
                onValidate={() => {
                  if (received <= 0) return;
                  void record({ cashGivenCents: received });
                }}
              />
              {change > 0 && (
                <div style={{ background: "var(--basil-50)", borderRadius: 12, padding: "12px 14px", display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
                  <span style={{ fontFamily: "var(--font-display)", textTransform: "uppercase", letterSpacing: ".07em", fontSize: 12.5, color: "var(--basil-600)" }}>À rendre</span>
                  <span style={{ fontFamily: "var(--font-display)", fontSize: 30, color: "var(--basil-600)", fontVariantNumeric: "tabular-nums" }}>{fmtCents(change)}</span>
                </div>
              )}
              <BtnBig
                tone="ghost"
                onClick={() => {
                  setMean(null);
                  setCash("");
                }}
                style={{ width: "100%" }}
              >
                Annuler
              </BtnBig>
            </div>
          )}

          {mean === "ticket-resto" && (
            <div style={{ background: "#fff", border: "1px solid var(--border-hair)", borderRadius: 14, padding: 14, display: "grid", gap: 10 }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                <span style={{ fontFamily: "var(--font-text)", fontSize: 14 }}>Nombre de titres</span>
                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <button type="button" onClick={() => setTrCount(Math.max(0, trCount - 1))} style={roundBtn}>
                    −
                  </button>
                  <span style={{ fontFamily: "var(--font-display)", fontSize: 20, minWidth: 26, textAlign: "center" }}>{trCount}</span>
                  <button type="button" onClick={() => setTrCount(trCount + 1)} style={roundBtn}>
                    +
                  </button>
                </div>
              </div>
              <div style={{ display: "flex", gap: 6 }}>
                {[700, 900, 1100, 1300].map((v) => (
                  <button key={v} type="button" onClick={() => setTrValue(v)} style={{ flex: 1, minHeight: 44, borderRadius: 10, border: `1px solid ${trValue === v ? "var(--ink-900)" : "var(--border-hair)"}`, background: trValue === v ? "var(--ink-900)" : "#fff", color: trValue === v ? "var(--cream-50)" : "var(--ink-900)", cursor: "pointer", fontFamily: "var(--font-display)", fontSize: 14 }}>
                    {v / 100} €
                  </button>
                ))}
              </div>
              <div style={{ fontFamily: "var(--font-text)", fontSize: 13.5, color: "var(--text-muted)" }}>
                Valeur présentée {fmtCents(trTotal)} · imputé {fmtCents(Math.min(trTotal, amount))}
                {trTotal > amount ? " · pas de rendu sur titre" : ""}
              </div>
              <div style={{ display: "flex", gap: 8 }}>
                <BtnBig
                  tone="ghost"
                  onClick={() => {
                    setMean(null);
                    setTrCount(0);
                  }}
                  style={{ flex: 1 }}
                >
                  Annuler
                </BtnBig>
                <BtnBig tone="basil" disabled={!trCount} onClick={() => record({ method: "ticket-resto", amountCents: Math.min(trTotal, amount) })} style={{ flex: 1 }}>
                  Encaisser
                </BtnBig>
              </div>
            </div>
          )}

          {canManage && !mean && (
            <button
              type="button"
              onClick={async () => {
                const v = prompt("Remise en € sur le ticket ?", "0");
                if (v === null) return;
                const motif = prompt("Motif ?");
                if (motif === null) return;
                if (shout(await applyTicketDiscount(ticket.id, padToCents(v), motif))) refresh();
              }}
              style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 7, minHeight: 44, borderRadius: 10, border: "1px dashed var(--border-strong)", background: "transparent", cursor: "pointer", fontFamily: "var(--font-text)", fontSize: 13.5, color: "var(--text-muted)" }}
            >
              <Percent size={15} /> Appliquer une remise
            </button>
          )}
        </>
      )}
    </div>
  );

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", minHeight: 0 }}>
      <TicketHead ticket={ticket} target={target} compact={compact} onBack={onBack} />
      {compact ? (
        <div style={{ flex: 1, minHeight: 0, overflowY: "auto" }}>
          {right}
          <div style={{ borderTop: "1px solid var(--border-hair)" }}>{left}</div>
        </div>
      ) : (
        <div style={{ flex: 1, minHeight: 0, display: "grid", gridTemplateColumns: "minmax(0,1fr) 392px" }}>
          {left}
          {right}
        </div>
      )}
    </div>
  );
}

const pill = (on: boolean): React.CSSProperties => ({
  flex: "none",
  minHeight: 44,
  padding: "0 13px",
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

const roundBtn: React.CSSProperties = {
  width: 44,
  height: 44,
  borderRadius: 10,
  border: "1px solid var(--border-hair)",
  background: "#fff",
  cursor: "pointer",
  fontSize: 18,
};
