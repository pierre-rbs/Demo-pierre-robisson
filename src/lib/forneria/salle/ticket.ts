/**
 * Forneria — l'arithmétique d'un ticket de salle.
 *
 * Module PUR, partagé par l'écran et par le serveur : les deux doivent tomber
 * sur le même centime, sans quoi le bouton « Encaisser » proposerait un montant
 * que l'action refuserait.
 *
 * TOUT EST EN CENTIMES ENTIERS. Le prototype travaillait en euros flottants ;
 * c'est le seul endroit où on ne le suit pas. Une caisse ne s'autorise pas un
 * demi-centime d'écart, et la ventilation de TVA se ferait mal après coup.
 */
import type { PaymentMethod } from "../caisse/labels";
import type { RoomTicket, RoomTicketLine } from "../types";

/** Les lignes qui comptent : une ligne annulée reste visible mais ne se paie pas. */
export function liveLines(ticket: Pick<RoomTicket, "lines">): RoomTicketLine[] {
  return ticket.lines.filter((l) => l.status !== "annulee");
}

export function lineTotalCents(line: Pick<RoomTicketLine, "unitCents" | "qty">): number {
  return line.unitCents * line.qty;
}

/** Le TTC du ticket, remise déduite — jamais négatif. */
export function ticketTotalCents(ticket: Pick<RoomTicket, "lines" | "discountCents">): number {
  const gross = liveLines(ticket).reduce((s, l) => s + lineTotalCents(l), 0);
  return Math.max(0, gross - ticket.discountCents);
}

export function ticketPaidCents(ticket: Pick<RoomTicket, "payments">): number {
  return ticket.payments.reduce((s, p) => s + p.amountCents, 0);
}

export function ticketDueCents(ticket: Pick<RoomTicket, "lines" | "discountCents" | "payments">): number {
  return Math.max(0, ticketTotalCents(ticket) - ticketPaidCents(ticket));
}

/** Combien d'articles attendent encore de partir en cuisine. */
export function unsentCount(ticket: Pick<RoomTicket, "lines">): number {
  return liveLines(ticket)
    .filter((l) => l.status === "saisie")
    .reduce((s, l) => s + l.qty, 0);
}

/** Ce qui reste à encaisser sur une ligne, quand l'addition se partage par article. */
export function openQty(line: Pick<RoomTicketLine, "qty" | "paidQty">): number {
  return Math.max(0, line.qty - line.paidQty);
}

/**
 * Les parts égales. Le reliquat de la division va sur la DERNIÈRE part, pas
 * réparti : c'est la règle qui rend la somme exacte et l'explication simple à
 * la table (« les trois premiers 26,17 €, le dernier 26,16 € »).
 */
export function equalParts(totalCents: number, parts: number): number[] {
  const n = Math.max(1, Math.floor(parts));
  const base = Math.floor(totalCents / n);
  const out = Array<number>(n).fill(base);
  out[n - 1] = totalCents - base * (n - 1);
  return out;
}

/** Le montant d'une sélection d'articles (partage « par article »). */
export function selectionCents(lines: RoomTicketLine[], selection: Record<string, number>): number {
  return Object.entries(selection).reduce((sum, [id, qty]) => {
    const line = lines.find((l) => l.id === id);
    return sum + (line ? line.unitCents * Math.min(qty, openQty(line)) : 0);
  }, 0);
}

/** Ce que doit le convive n° `seat`, sur ce qu'il lui reste d'articles. */
export function seatCents(lines: RoomTicketLine[], seat: number): number {
  return lines.filter((l) => l.seat === seat).reduce((sum, l) => sum + l.unitCents * openQty(l), 0);
}

/** « 12,50 € » — les montants du ticket s'écrivent à la française. */
export function fmtCents(cents: number): string {
  return (cents / 100).toFixed(2).replace(".", ",") + " €";
}

/**
 * Ce qui part au registre quand le ticket se solde : UN règlement par moyen,
 * et le rendu de monnaie mis de côté.
 *
 * Deux subtilités s'y jouent, et toutes deux sur des centimes :
 *  · le registre exige que la somme des règlements égale EXACTEMENT le total ;
 *  · un client qui donne 40 € pour 37,50 € a réglé 37,50 €, pas 40 — les
 *    2,50 € repartent dans sa poche et ne sont pas un encaissement.
 * Le trop-perçu est donc retiré du règlement en espèces (le seul qui puisse en
 * produire) et compté comme rendu.
 */
export function settlementPayments(ticket: Pick<RoomTicket, "lines" | "discountCents" | "payments">):
  | { ok: true; payments: { method: PaymentMethod; amount_cents: number }[]; changeCents: number }
  | { ok: false; error: string } {
  const total = ticketTotalCents(ticket);
  const paid = ticketPaidCents(ticket);
  if (paid < total) return { ok: false, error: "Le ticket n'est pas soldé." };

  const byMethod = new Map<PaymentMethod, number>();
  for (const p of ticket.payments) byMethod.set(p.method, (byMethod.get(p.method) ?? 0) + p.amountCents);
  const payments = [...byMethod.entries()].map(([method, amount_cents]) => ({ method, amount_cents }));

  const overpaid = paid - total;
  if (overpaid > 0) {
    const cash = payments.find((p) => p.method === "especes");
    if (!cash || cash.amount_cents < overpaid) return { ok: false, error: "Trop-perçu impossible à rendre." };
    cash.amount_cents -= overpaid;
  }

  const given = ticket.payments.reduce((s, p) => s + (p.cashGivenCents || 0), 0);
  const cashDue = payments.filter((p) => p.method === "especes").reduce((s, p) => s + p.amount_cents, 0);
  return { ok: true, payments: payments.filter((p) => p.amount_cents > 0), changeCents: Math.max(0, given - cashDue, overpaid) };
}
