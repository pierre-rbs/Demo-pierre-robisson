import { describe, expect, it } from "vitest";
import { equalParts, fmtCents, lineTotalCents, liveLines, openQty, seatCents, selectionCents, settlementPayments, ticketDueCents, ticketPaidCents, ticketTotalCents, unsentCount } from "./ticket";
import type { RoomPayment, RoomTicket, RoomTicketLine } from "../types";

const line = (over: Partial<RoomTicketLine> & { id: string }): RoomTicketLine => ({
  menuItemId: null,
  label: "Margherita",
  size: null,
  supplements: [],
  unitCents: 1050,
  qty: 1,
  paidQty: 0,
  vatCategory: "immediat",
  seat: null,
  note: "",
  status: "saisie",
  cancelReason: "",
  sendNo: null,
  sentAt: null,
  createdBy: "",
  createdAt: "",
  ...over,
});

const pay = (over: Partial<RoomPayment> & { id: string }): RoomPayment => ({
  method: "cb",
  amountCents: 0,
  partLabel: "",
  cashGivenCents: 0,
  createdBy: "",
  createdAt: "",
  ...over,
});

const ticket = (lines: RoomTicketLine[], payments: RoomPayment[] = [], discountCents = 0): RoomTicket => ({
  id: "T",
  publicRef: "T0001",
  tableId: "t1",
  groupId: null,
  seats: 4,
  status: "saisie",
  orderId: null,
  discountCents,
  discountReason: "",
  tipCents: 0,
  sendCount: 0,
  openedBy: "",
  openedAt: "",
  closedAt: null,
  lines,
  payments,
});

describe("totaux", () => {
  it("compte en centimes entiers", () => {
    const tk = ticket([line({ id: "a", qty: 3, unitCents: 1050 }), line({ id: "b", unitCents: 450 })]);
    expect(lineTotalCents(tk.lines[0])).toBe(3150);
    expect(ticketTotalCents(tk)).toBe(3600);
  });

  it("ignore les lignes annulées mais les garde visibles", () => {
    const tk = ticket([line({ id: "a" }), line({ id: "b", status: "annulee" })]);
    expect(tk.lines).toHaveLength(2);
    expect(liveLines(tk)).toHaveLength(1);
    expect(ticketTotalCents(tk)).toBe(1050);
  });

  it("déduit la remise sans jamais passer sous zéro", () => {
    expect(ticketTotalCents(ticket([line({ id: "a" })], [], 300))).toBe(750);
    expect(ticketTotalCents(ticket([line({ id: "a" })], [], 99999))).toBe(0);
  });
});

describe("reste à payer", () => {
  it("décroît à chaque règlement", () => {
    const tk = ticket([line({ id: "a", qty: 2 })], [pay({ id: "p1", amountCents: 1000 })]);
    expect(ticketPaidCents(tk)).toBe(1000);
    expect(ticketDueCents(tk)).toBe(1100);
  });

  it("tombe à zéro, pas en dessous", () => {
    const tk = ticket([line({ id: "a" })], [pay({ id: "p1", amountCents: 1050 }), pay({ id: "p2", amountCents: 200 })]);
    expect(ticketDueCents(tk)).toBe(0);
  });
});

describe("envoi en cuisine", () => {
  it("compte ce qui n'est pas encore parti", () => {
    const tk = ticket([line({ id: "a", qty: 3 }), line({ id: "b", qty: 2, status: "envoyee" })]);
    expect(unsentCount(tk)).toBe(3);
  });
});

describe("partage par article", () => {
  const lines = [line({ id: "a", qty: 3, unitCents: 1050 }), line({ id: "b", unitCents: 450 })];

  it("scinde une quantité : 2 ici, 1 là", () => {
    expect(selectionCents(lines, { a: 2 })).toBe(2100);
    const rest = [line({ id: "a", qty: 3, unitCents: 1050, paidQty: 2 }), lines[1]];
    expect(openQty(rest[0])).toBe(1);
    expect(selectionCents(rest, { a: 3 })).toBe(1050);
  });

  it("ne compte pas plus que ce qui reste ouvert", () => {
    const paid = [line({ id: "a", qty: 2, unitCents: 1000, paidQty: 2 })];
    expect(selectionCents(paid, { a: 2 })).toBe(0);
  });
});

describe("partage par convive", () => {
  it("additionne ce qui reste au convive", () => {
    const lines = [line({ id: "a", seat: 1, unitCents: 1050 }), line({ id: "b", seat: 1, unitCents: 450, paidQty: 1 }), line({ id: "c", seat: 2, unitCents: 900 })];
    expect(seatCents(lines, 1)).toBe(1050);
    expect(seatCents(lines, 2)).toBe(900);
  });
});

describe("parts égales", () => {
  it("met le reliquat sur la dernière part, et la somme est exacte", () => {
    const parts = equalParts(7850, 3);
    expect(parts).toEqual([2616, 2616, 2618]);
    expect(parts.reduce((a, b) => a + b, 0)).toBe(7850);
  });

  it("supporte une part unique", () => {
    expect(equalParts(1234, 1)).toEqual([1234]);
  });
});

describe("fmtCents", () => {
  it("écrit les montants à la française", () => {
    expect(fmtCents(1050)).toBe("10,50 €");
    expect(fmtCents(0)).toBe("0,00 €");
  });
});

describe("ce qui part au registre", () => {
  it("regroupe les règlements par moyen : trois cartes font une ligne", () => {
    const tk = ticket(
      [line({ id: "a", qty: 3, unitCents: 1000 })],
      [pay({ id: "1", method: "cb", amountCents: 1000 }), pay({ id: "2", method: "cb", amountCents: 1000 }), pay({ id: "3", method: "especes", amountCents: 1000, cashGivenCents: 1000 })],
    );
    const res = settlementPayments(tk);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.payments).toEqual([
      { method: "cb", amount_cents: 2000 },
      { method: "especes", amount_cents: 1000 },
    ]);
    expect(res.changeCents).toBe(0);
  });

  it("refuse un ticket non soldé", () => {
    const tk = ticket([line({ id: "a", unitCents: 1000 })], [pay({ id: "1", amountCents: 400 })]);
    expect(settlementPayments(tk)).toEqual({ ok: false, error: "Le ticket n'est pas soldé." });
  });

  it("sort le rendu de monnaie du registre : 40 € donnés pour 37,50 €", () => {
    const tk = ticket([line({ id: "a", unitCents: 3750 })], [pay({ id: "1", method: "especes", amountCents: 4000, cashGivenCents: 4000 })]);
    const res = settlementPayments(tk);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    // Le registre reçoit 37,50 € — le client a payé son addition, pas 40 €.
    expect(res.payments).toEqual([{ method: "especes", amount_cents: 3750 }]);
    expect(res.changeCents).toBe(250);
  });

  it("la somme des règlements égale exactement le total", () => {
    const tk = ticket(
      [line({ id: "a", unitCents: 2615 })],
      [pay({ id: "1", method: "cb", amountCents: 1500 }), pay({ id: "2", method: "especes", amountCents: 2000, cashGivenCents: 2000 })],
    );
    const res = settlementPayments(tk);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.payments.reduce((s, p) => s + p.amount_cents, 0)).toBe(2615);
    expect(res.changeCents).toBe(885);
  });

  it("refuse un trop-perçu qu'aucune espèce ne peut rendre", () => {
    const tk = ticket([line({ id: "a", unitCents: 1000 })], [pay({ id: "1", method: "cb", amountCents: 1200 })]);
    expect(settlementPayments(tk)).toEqual({ ok: false, error: "Trop-perçu impossible à rendre." });
  });
});
