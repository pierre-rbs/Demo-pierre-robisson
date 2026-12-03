import { describe, expect, it } from "vitest";
import { aggregateEntries } from "./closure";

const vente = (seq: number, cents: number, rate: number, method: string, ticket: number | null = seq) => ({
  seq,
  ticket_number: ticket,
  total_cents: cents,
  vat_lines: [{ rate_bp: rate, base_cents: Math.round(cents / (1 + rate / 10000)), vat_cents: cents - Math.round(cents / (1 + rate / 10000)) }],
  payments: [{ method, amount_cents: cents }],
});

describe("aggregateEntries", () => {
  it("additionne les tickets, les taux et les moyens de paiement", () => {
    const z = aggregateEntries([vente(1, 1200, 550, "cb"), vente(2, 2350, 550, "especes"), vente(3, 890, 1000, "cb")]);
    expect(z.ticket_count).toBe(3);
    expect(z.total_cents).toBe(4440);
    expect(z.vat_lines.map((v) => v.rate_bp)).toEqual([550, 1000]);
    expect(z.payment_lines.find((p) => p.method === "cb")?.amount_cents).toBe(2090);
    expect(z.payment_lines.find((p) => p.method === "especes")?.amount_cents).toBe(2350);
  });

  it("laisse une annulation réduire le total, sans effacer le ticket d'origine", () => {
    const annulation = { seq: 2, ticket_number: 2, total_cents: -1200, vat_lines: [{ rate_bp: 550, base_cents: -1137, vat_cents: -63 }], payments: [{ method: "cb", amount_cents: -1200 }] };
    const z = aggregateEntries([vente(1, 1200, 550, "cb"), annulation]);
    expect(z.total_cents).toBe(0);
    expect(z.ticket_count).toBe(2);
    expect(z.payment_lines).toEqual([{ method: "cb", amount_cents: 0 }]);
  });

  it("trie taux et règlements, pour que la canonique ne dépende pas de l'ordre de la journée", () => {
    const ordre1 = aggregateEntries([vente(1, 100, 2000, "especes"), vente(2, 100, 550, "cb")]);
    const ordre2 = aggregateEntries([vente(1, 100, 550, "cb"), vente(2, 100, 2000, "especes")]);
    expect(ordre1.vat_lines).toEqual(ordre2.vat_lines);
    expect(ordre1.payment_lines).toEqual(ordre2.payment_lines);
  });

  it("ne compte comme ticket que ce qui en imprime un", () => {
    const z = aggregateEntries([vente(1, 1200, 550, "cb"), vente(2, 5000, 550, "especes", null)]);
    expect(z.ticket_count).toBe(1);
    expect(z.total_cents).toBe(6200);
  });

  it("borne la plage d'écritures couverte", () => {
    const z = aggregateEntries([vente(7, 100, 550, "cb"), vente(11, 100, 550, "cb")]);
    expect(z.entry_seq_from).toBe(7);
    expect(z.entry_seq_to).toBe(11);
  });

  it("supporte une période sans la moindre vente", () => {
    expect(aggregateEntries([])).toEqual({
      ticket_count: 0,
      total_cents: 0,
      vat_lines: [],
      payment_lines: [],
      entry_seq_from: null,
      entry_seq_to: null,
    });
  });
});
