import { describe, expect, it } from "vitest";
import { closureTicketDoc, dailySummaryCsv, summarizeByDay, ticketsJournalCsv, totalOfDays, type AccountingEntry } from "./accounting";
import { docToPlain } from "../integrations/ticket-doc";

const tz = "Europe/Paris";
const vente = (seq: number, at: string, total: number, vat: [number, number, number][], pay: [string, number][], ticket: number | null = seq): AccountingEntry => ({
  seq,
  ticket_number: ticket,
  type: total < 0 ? "annulation" : "vente",
  total_cents: total,
  created_at: at,
  mode: "emporter",
  vat_lines: vat.map(([rate_bp, base_cents, vat_cents]) => ({ rate_bp, base_cents, vat_cents })),
  payments: pay.map(([method, amount_cents]) => ({ method, amount_cents })),
  items: [{ label: "Margherita", qty: 2, unit_cents: 1100, rate_bp: 1000 }],
});

// 29/09 à 23h30 à Paris = 21h30 UTC ; 30/09 à 00h30 à Paris = 29/09 22h30 UTC.
const entries: AccountingEntry[] = [
  vente(1, "2026-09-29T19:00:00Z", 2200, [[1000, 2000, 200]], [["cb", 2200]]),
  vente(2, "2026-09-29T21:30:00Z", 1055, [[550, 1000, 55]], [["especes", 1055]]),
  vente(3, "2026-09-29T22:30:00Z", 2200, [[1000, 2000, 200]], [["en-ligne", 2200]]),
  vente(4, "2026-09-30T12:00:00Z", -2200, [[1000, -2000, -200]], [["en-ligne", -2200]]),
];

describe("summarizeByDay", () => {
  it("range les écritures au jour LOCAL, annulations en négatif", () => {
    const days = summarizeByDay(entries, tz);
    expect(days.map((d) => d.dateKey)).toEqual(["2026-9-29", "2026-9-30"]);
    expect(days[0]).toMatchObject({ tickets: 2, totalCents: 3255 });
    // 30/09 : la vente de 0h30 et son annulation s'annulent.
    expect(days[1]).toMatchObject({ tickets: 2, totalCents: 0 });
    expect(days[1].vat[1000]).toEqual({ base: 0, vat: 0 });
    expect(totalOfDays(days)).toMatchObject({ tickets: 4, totalCents: 3255 });
  });
});

describe("dailySummaryCsv", () => {
  const csv = dailySummaryCsv(entries, tz, new Set(["2026-09-29"]));
  const [header, d1, d2, total] = csv.replace(/^﻿/, "").split("\n");

  it("colonnes stables : les trois taux, les cinq règlements, la colonne Z", () => {
    expect(csv.startsWith("﻿")).toBe(true);
    expect(header).toBe(
      "Date;Tickets;Total TTC;HT 5,5 %;TVA 5,5 %;HT 10 %;TVA 10 %;HT 20 %;TVA 20 %;Total HT;Total TVA;Carte bancaire;Espèces;Titre-restaurant;Chèque;Payé en ligne;Z",
    );
  });

  it("un jour par ligne, virgule décimale, Z clôturé ou non", () => {
    expect(d1).toBe("29/09/2026;2;32,55;10,00;0,55;20,00;2,00;0,00;0,00;30,00;2,55;22,00;10,55;0,00;0,00;0,00;clôturé");
    expect(d2.endsWith(";non clôturé")).toBe(true);
    expect(total.startsWith("TOTAL;4;32,55;")).toBe(true);
  });
});

describe("ticketsJournalCsv", () => {
  it("une écriture par ligne, heure locale, articles lisibles", () => {
    const lines = ticketsJournalCsv(entries, tz).replace(/^﻿/, "").split("\n");
    expect(lines).toHaveLength(5);
    expect(lines[2].startsWith("29/09/2026;23:30;2;2;vente;emporter;10,55;")).toBe(true);
    expect(lines[4]).toContain(";annulation;");
    expect(lines[1].endsWith(";2× Margherita")).toBe(true);
  });
});

describe("closureTicketDoc", () => {
  const closure = {
    kind: "jour",
    label: "2026-09-29",
    ticket_count: 2,
    total_cents: 3255,
    vat_lines: [{ rate_bp: 550, base_cents: 1000, vat_cents: 55 }, { rate_bp: 1000, base_cents: 2000, vat_cents: 200 }],
    payment_lines: [{ method: "cb", amount_cents: 2200 }, { method: "especes", amount_cents: 1055 }],
    entry_seq_from: 1,
    entry_seq_to: 2,
    grand_total_cents: 98765,
    hash: "a".repeat(64),
    created_at: "2026-09-29T22:05:00Z",
    payload_canon: `2|${"b".repeat(64)}|{"kind":"jour","software_version":"1.4.0"}`,
  };

  it("porte l'émetteur, la période, la TVA, les règlements, le cumul, le sceau et la version", () => {
    const plain = docToPlain(closureTicketDoc(closure, { name: "Pizzeria Pilote", siret: "123 456 789 00012" }, tz));
    expect(plain).toContain("CLOTURE JOURNALIERE (Z)");
    expect(plain).toContain("Journee du 29/09/2026");
    expect(plain).toContain("Cloturee le 30/09/2026 a 00:05");
    expect(plain).toContain("SIRET 123 456 789 00012");
    expect(plain).toMatch(/TOTAL TTC\s+32,55 EUR/);
    expect(plain).toMatch(/5,5 % HT 10,00 EUR\s+TVA 0,55 EUR/);
    expect(plain).toMatch(/Espèces\s+10,55 EUR/);
    expect(plain).toMatch(/Cumul perpetuel\s+987,65 EUR/);
    expect(plain).toContain(`Sceau ${"a".repeat(24)}`);
    expect(plain).toContain("Logiciel Forneria caisse 1.4.0");
    expect(plain).not.toContain("DUPLICATA");
  });

  it("marque le duplicata", () => {
    expect(docToPlain(closureTicketDoc(closure, { name: "X" }, tz, { duplicate: true }))).toContain("*** DUPLICATA ***");
  });
});
