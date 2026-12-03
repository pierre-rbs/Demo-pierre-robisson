"use client";
/**
 * Forneria — les écrans d'argent, partagés par la page Commandes.
 *
 * Trois modales, et une seule raison d'être séparées d'OrdersClient : elles
 * parlent de règlements, de remises et de clôture, là où l'écran des commandes
 * parle de préparation. Elles servent aussi bien à encaisser une commande déjà
 * enregistrée qu'une vente tapée au comptoir.
 */
import * as React from "react";
import Link from "next/link";
import { Ban, Check, Printer, X } from "lucide-react";
import { Badge, Button, Card, IconButton, Input, PriceTag } from "../ui";
import { Modal } from "../Modal";
import { printTextDocument } from "../printText";
import { fmtPrice } from "@/lib/forneria/format";
import { cancelCashTicket, closeCashDay, reprintCashClosure, reprintReceipt } from "@/lib/forneria/actions/caisse";
import { COUNTER_PAYMENT_METHODS, PAYMENT_METHOD_LABELS, type PaymentMethod } from "@/lib/forneria/caisse/labels";
import { rateLabel } from "@/lib/forneria/caisse/vat";
import type { CashDay } from "@/lib/forneria/caisse/queries";

export type Payment = { method: PaymentMethod; cents: number };

/* ------------------------------------------------------------------ Remise */

export function DiscountModal({ maxCents, onClose, onApply }: { maxCents: number; onClose: () => void; onApply: (cents: number, reason: string) => void }) {
  const [euros, setEuros] = React.useState("");
  const [reason, setReason] = React.useState("");
  const cents = Math.min(maxCents, Math.max(0, Math.round(parseFloat(euros.replace(",", ".")) * 100) || 0));

  return (
    <Modal title="Remise" onClose={onClose} width={420} fullscreenMobile={false}>
      <div style={{ padding: "8px 20px 20px", display: "grid", gap: 12 }}>
        <Input label="Montant de la remise (€)" inputMode="decimal" value={euros} onChange={(e) => setEuros(e.target.value)} placeholder="0,00" />
        <Input
          label="Motif"
          hint="Une remise se justifie : le motif part au journal de caisse."
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="Geste commercial, erreur de préparation…"
        />
        <Button variant="primary" size="lg" fullWidth disabled={cents <= 0 || !reason.trim()} onClick={() => onApply(cents, reason.trim())}>
          Appliquer −{fmtPrice(cents / 100)}
        </Button>
      </div>
    </Modal>
  );
}

/* -------------------------------------------------------------- Encaissement */

export function PaymentModal({
  totalCents,
  title,
  onClose,
  onConfirm,
}: {
  totalCents: number;
  /** Par défaut « Encaisser <montant> » ; sinon la référence de la commande. */
  title?: string;
  onClose: () => void;
  onConfirm: (payments: Payment[], cashGivenCents: number) => Promise<{ ok: boolean; error?: string }>;
}) {
  const [payments, setPayments] = React.useState<Payment[]>([]);
  const [cashGiven, setCashGiven] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const paid = payments.reduce((s, p) => s + p.cents, 0);
  const rest = totalCents - paid;
  const cashDue = payments.filter((p) => p.method === "especes").reduce((s, p) => s + p.cents, 0);
  const givenCents = Math.round(parseFloat(cashGiven.replace(",", ".")) * 100) || 0;
  const change = Math.max(0, givenCents - cashDue);

  // Un moyen touché solde le reste : c'est le geste de tous les jours. Un
  // paiement partagé s'obtient en touchant deux moyens de suite.
  const add = (method: PaymentMethod) => {
    if (rest <= 0) return;
    setPayments((prev) => {
      const i = prev.findIndex((p) => p.method === method);
      if (i >= 0) {
        const next = [...prev];
        next[i] = { ...next[i], cents: next[i].cents + rest };
        return next;
      }
      return [...prev, { method, cents: rest }];
    });
  };
  const half = (method: PaymentMethod) => {
    if (rest <= 0) return;
    const part = Math.round(rest / 2);
    setPayments((prev) => [...prev.filter((p) => p.method !== method), { method, cents: (prev.find((p) => p.method === method)?.cents ?? 0) + part }]);
  };

  const confirm = async () => {
    setBusy(true);
    setError(null);
    const res = await onConfirm(payments, givenCents);
    if (!res.ok) {
      setError(res.error || "Encaissement refusé.");
      setBusy(false);
    }
  };

  return (
    <Modal title={title || `Encaisser ${fmtPrice(totalCents / 100)}`} onClose={onClose} width={460}>
      <div style={{ padding: "8px 20px 20px", display: "grid", gap: 14 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
          <span style={{ fontFamily: "var(--font-text)", fontSize: 14, color: "var(--text-subtle)" }}>Reste à payer</span>
          <PriceTag amount={Math.max(0, rest) / 100} size="lg" />
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
          {COUNTER_PAYMENT_METHODS.map((m) => (
            <Button key={m} variant={m === "cb" ? "primary" : "outline"} size="lg" disabled={rest <= 0} onClick={() => add(m)}>
              {PAYMENT_METHOD_LABELS[m]}
            </Button>
          ))}
        </div>
        <Button variant="ghost" size="sm" disabled={rest <= 0} onClick={() => half("especes")}>
          Payer la moitié en espèces
        </Button>

        {payments.length > 0 && (
          <div style={{ display: "grid", gap: 6 }}>
            {payments.map((p) => (
              <div key={p.method} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                <span style={{ fontFamily: "var(--font-text)", fontSize: 14 }}>{PAYMENT_METHOD_LABELS[p.method]}</span>
                <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <strong style={{ fontFamily: "var(--font-text)", fontSize: 14 }}>{fmtPrice(p.cents / 100)}</strong>
                  <IconButton variant="ghost" label="Retirer" onClick={() => setPayments((prev) => prev.filter((x) => x.method !== p.method))}>
                    <X size={14} />
                  </IconButton>
                </span>
              </div>
            ))}
          </div>
        )}

        {cashDue > 0 && (
          <div style={{ display: "grid", gap: 6 }}>
            <Input label="Espèces reçues (€)" inputMode="decimal" value={cashGiven} onChange={(e) => setCashGiven(e.target.value)} placeholder={(cashDue / 100).toFixed(2)} />
            {change > 0 && (
              <div style={{ display: "flex", justifyContent: "space-between", fontFamily: "var(--font-text)", fontSize: 15, fontWeight: 600, color: "var(--tomato-600)" }}>
                <span>À rendre</span>
                <span>{fmtPrice(change / 100)}</span>
              </div>
            )}
          </div>
        )}

        {error && <p style={{ fontFamily: "var(--font-text)", fontSize: 13, color: "var(--tomato-600)", margin: 0 }}>{error}</p>}

        <Button variant="primary" size="lg" fullWidth loading={busy} disabled={rest !== 0} onClick={confirm} iconRight={<Check size={18} />}>
          {rest === 0 ? "Valider l'encaissement" : `Reste ${fmtPrice(Math.max(0, rest) / 100)}`}
        </Button>
      </div>
    </Modal>
  );
}

/* -------------------------------------------------------------- La journée */

export function CashDayModal({ day, onClose, onChanged }: { day: CashDay; onClose: () => void; onChanged: () => void }) {
  const [busy, setBusy] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [cancelling, setCancelling] = React.useState<string | null>(null);
  const [motif, setMotif] = React.useState("");
  const [notice, setNotice] = React.useState<string | null>(null);

  const run = async (key: string, fn: () => Promise<{ ok: boolean; error?: string }>) => {
    setBusy(key);
    setError(null);
    setNotice(null);
    const res = await fn();
    setBusy(null);
    if (!res.ok) setError(res.error || "Action refusée.");
    else onChanged();
    return res;
  };

  /**
   * Réimprimer un ticket. Avec une imprimante branchée, le duplicata part à la
   * file et l'écran le dit ; sans imprimante — le cas de tout le monde tant que
   * le réglage n'est pas fait — le document sort par le navigateur, sur papier
   * ou en PDF. Ce bouton ne doit jamais rester sans effet visible.
   */
  const reprint = async (t: CashDay["tickets"][number]) => {
    setBusy(t.id);
    setError(null);
    setNotice(null);
    const res = await reprintReceipt(t.id);
    setBusy(null);
    if (!res.ok) {
      setError(res.error || "Réimpression refusée.");
      return;
    }
    const num = t.ticketNumber != null ? `N${t.ticketNumber}` : `#${t.seq}`;
    if (res.queued) setNotice(`Duplicata du ticket ${num} envoyé à l'imprimante.`);
    else printTextDocument(res.text, `Ticket ${num}`);
  };

  return (
    <Modal title="Journée de caisse" onClose={onClose} width={620} fitViewport>
      <div style={{ padding: "8px 20px 20px", display: "grid", gap: 16 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
          <span style={{ fontFamily: "var(--font-text)", fontSize: 14, color: "var(--text-subtle)" }}>
            {day.totals.ticket_count} ticket{day.totals.ticket_count > 1 ? "s" : ""}
          </span>
          <PriceTag amount={day.totals.total_cents / 100} size="lg" />
        </div>

        {day.totals.vat_lines.length > 0 && (
          <div>
            <div style={{ fontFamily: "var(--font-display)", textTransform: "uppercase", fontSize: 13, marginBottom: 6 }}>TVA</div>
            {day.totals.vat_lines.map((v) => (
              <div key={v.rate_bp} style={{ display: "flex", justifyContent: "space-between", fontFamily: "var(--font-text)", fontSize: 13 }}>
                <span>{rateLabel(v.rate_bp)} · base {fmtPrice(v.base_cents / 100)}</span>
                <span>{fmtPrice(v.vat_cents / 100)}</span>
              </div>
            ))}
          </div>
        )}

        {day.totals.payment_lines.length > 0 && (
          <div>
            <div style={{ fontFamily: "var(--font-display)", textTransform: "uppercase", fontSize: 13, marginBottom: 6 }}>Règlements</div>
            {day.totals.payment_lines.map((p) => (
              <div key={p.method} style={{ display: "flex", justifyContent: "space-between", fontFamily: "var(--font-text)", fontSize: 13 }}>
                <span>{PAYMENT_METHOD_LABELS[p.method] || p.method}</span>
                <span>{fmtPrice(p.amount_cents / 100)}</span>
              </div>
            ))}
          </div>
        )}

        <div>
          <div style={{ fontFamily: "var(--font-display)", textTransform: "uppercase", fontSize: 13, marginBottom: 6 }}>Tickets</div>
          <div style={{ display: "grid", gap: 6 }}>
            {day.tickets.map((t) => (
              <div key={t.id} style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 0", borderBottom: "1px solid var(--border-hair)" }}>
                <span style={{ fontFamily: "var(--font-text)", fontSize: 13, fontWeight: 600, width: 44 }}>
                  {t.ticketNumber != null ? `N${t.ticketNumber}` : `#${t.seq}`}
                </span>
                <span style={{ flex: 1, minWidth: 0, fontFamily: "var(--font-text)", fontSize: 13, color: "var(--text-subtle)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {t.type === "vente" ? t.items.map((i) => `${i.qty}× ${i.label}`).join(", ") : "Annulation"}
                </span>
                <span style={{ fontFamily: "var(--font-text)", fontSize: 13, fontWeight: 600 }}>{fmtPrice(t.totalCents / 100)}</span>
                <IconButton variant="ghost" label="Réimprimer" disabled={busy === t.id} onClick={() => reprint(t)}>
                  <Printer size={15} />
                </IconButton>
                {t.type === "vente" && (
                  <IconButton variant="ghost" label="Annuler ce ticket" onClick={() => { setCancelling(t.id); setMotif(""); }}>
                    <Ban size={15} />
                  </IconButton>
                )}
              </div>
            ))}
            {!day.tickets.length && (
              <p style={{ fontFamily: "var(--font-text)", fontSize: 13, color: "var(--text-subtle)", margin: 0 }}>Aucun ticket aujourd&apos;hui.</p>
            )}
          </div>
        </div>

        {cancelling && (
          <Card padding="sm" style={{ display: "grid", gap: 8 }}>
            <Input
              label="Motif de l'annulation"
              hint="Obligatoire : l'annulation et son motif entrent au journal, le ticket d'origine reste."
              value={motif}
              onChange={(e) => setMotif(e.target.value)}
            />
            <div style={{ display: "flex", gap: 8 }}>
              <Button variant="outline" size="sm" onClick={() => setCancelling(null)}>Renoncer</Button>
              <Button
                variant="primary"
                size="sm"
                disabled={!motif.trim()}
                loading={busy === cancelling}
                onClick={async () => {
                  const res = await run(cancelling, () => cancelCashTicket(cancelling, motif));
                  if (res.ok) setCancelling(null);
                }}
              >
                Annuler le ticket
              </Button>
            </div>
          </Card>
        )}

        {error && <p style={{ fontFamily: "var(--font-text)", fontSize: 13, color: "var(--tomato-600)", margin: 0 }}>{error}</p>}
        {notice && <p style={{ fontFamily: "var(--font-text)", fontSize: 13, color: "var(--basil-600)", margin: 0 }}>{notice}</p>}

        {day.closed ? (
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <Badge tone="neutral">Journée clôturée</Badge>
            {day.closureId && (
              <Button
                variant="outline"
                size="sm"
                iconLeft={<Printer size={14} />}
                loading={busy === "z"}
                onClick={async () => {
                  const id = day.closureId as string;
                  setBusy("z");
                  setError(null);
                  const res = await reprintCashClosure(id);
                  setBusy(null);
                  if (!res.ok) return setError(res.error);
                  if (res.queued) setNotice("Duplicata du Z envoyé à l'imprimante.");
                  else printTextDocument(res.text, `Z ${day.dateKey}`);
                }}
              >
                Réimprimer le Z
              </Button>
            )}
          </div>
        ) : (
          <Button
            variant="olive"
            size="lg"
            fullWidth
            loading={busy === "close"}
            disabled={!day.tickets.length}
            onClick={async () => {
              const res = await run("close", () => closeCashDay(day.dateKey));
              if (res.ok && "zQueued" in res && res.zQueued) setNotice("Journée clôturée : le Z sort sur l'imprimante.");
            }}
          >
            Clôturer la journée
          </Button>
        )}
        <Link href="/dashboard/compta" style={{ fontFamily: "var(--font-text)", fontSize: 13, color: "var(--text-link)" }}>
          Clôtures passées et export pour le comptable →
        </Link>
      </div>
    </Modal>
  );
}
