/**
 * Forneria — ce que le comptable reçoit, et le Z imprimé (fonctions pures).
 *
 * Tout part du REGISTRE de caisse (cash_entry), jamais des commandes : c'est la
 * seule source scellée, celle qu'un contrôle relira. Une vente annulée y figure
 * deux fois — la vente, puis son annulation en négatif — et les totaux le
 * disent : on additionne des écritures signées.
 *
 * Deux exports par mois, au format du tableur français (point-virgule, virgule
 * décimale, BOM pour qu'Excel lise les accents) :
 *  - le récap PAR JOUR : tickets, TTC, HT et TVA par taux, règlements par
 *    moyen, et le Z qui a clôturé la journée ;
 *  - le JOURNAL des tickets : une ligne par écriture, pour le pointage.
 *
 * Les colonnes de TVA sont toujours 5,5 / 10 / 20 % (plus tout autre taux
 * présent) et les règlements toujours les cinq moyens : un comptable qui
 * importe chaque mois le même fichier veut les mêmes colonnes chaque mois.
 */
import type { CashItem, CashPayment, CashVatLine } from "./chain";
import { PAYMENT_METHODS, PAYMENT_METHOD_LABELS } from "./labels";
import { rateLabel } from "./vat";
import { dateKeyInTz, parseDateKey } from "../time";
import { rule, type TicketDoc } from "../integrations/ticket-doc";

export type AccountingEntry = {
  seq: number;
  ticket_number: number | null;
  type: string;
  total_cents: number;
  created_at: string;
  mode: string | null;
  vat_lines: unknown;
  payments: unknown;
  items?: unknown;
};

const STANDARD_RATES = [550, 1000, 2000];

export type DaySummary = {
  dateKey: string;
  tickets: number;
  totalCents: number;
  /** Par taux : base HT et TVA, en centimes. */
  vat: Record<number, { base: number; vat: number }>;
  /** Par moyen de règlement, en centimes. */
  payments: Record<string, number>;
};

const vatOf = (e: AccountingEntry) => (e.vat_lines ?? []) as CashVatLine[];
const paymentsOf = (e: AccountingEntry) => (e.payments ?? []) as CashPayment[];

/** Les taux à afficher : les trois taux courants, plus tout autre présent. */
export function accountingRates(entries: AccountingEntry[]): number[] {
  const set = new Set(STANDARD_RATES);
  for (const e of entries) for (const v of vatOf(e)) set.add(v.rate_bp);
  return [...set].sort((a, b) => a - b);
}

/** Les moyens de règlement à afficher : les cinq de la caisse, plus tout autre présent. */
export function accountingMethods(entries: AccountingEntry[]): string[] {
  const list: string[] = [...PAYMENT_METHODS];
  for (const e of entries) for (const p of paymentsOf(e)) if (!list.includes(p.method)) list.push(p.method);
  return list;
}

/** Les écritures regroupées par jour, en heure locale de la pizzeria. */
export function summarizeByDay(entries: AccountingEntry[], timeZone: string): DaySummary[] {
  const days = new Map<string, DaySummary>();
  for (const e of entries) {
    const key = dateKeyInTz(new Date(e.created_at), timeZone);
    let d = days.get(key);
    if (!d) {
      d = { dateKey: key, tickets: 0, totalCents: 0, vat: {}, payments: {} };
      days.set(key, d);
    }
    if (e.ticket_number !== null) d.tickets += 1;
    d.totalCents += e.total_cents;
    for (const v of vatOf(e)) {
      const cur = d.vat[v.rate_bp] ?? { base: 0, vat: 0 };
      d.vat[v.rate_bp] = { base: cur.base + v.base_cents, vat: cur.vat + v.vat_cents };
    }
    for (const p of paymentsOf(e)) d.payments[p.method] = (d.payments[p.method] ?? 0) + p.amount_cents;
  }
  const value = (k: string) => {
    const p = parseDateKey(k);
    return p ? p.y * 10000 + p.m * 100 + p.d : 0;
  };
  return [...days.values()].sort((a, b) => value(a.dateKey) - value(b.dateKey));
}

/** Le total d'une liste de jours, sous la même forme. */
export function totalOfDays(days: DaySummary[]): DaySummary {
  const t: DaySummary = { dateKey: "", tickets: 0, totalCents: 0, vat: {}, payments: {} };
  for (const d of days) {
    t.tickets += d.tickets;
    t.totalCents += d.totalCents;
    for (const [rate, v] of Object.entries(d.vat)) {
      const cur = t.vat[Number(rate)] ?? { base: 0, vat: 0 };
      t.vat[Number(rate)] = { base: cur.base + v.base, vat: cur.vat + v.vat };
    }
    for (const [m, c] of Object.entries(d.payments)) t.payments[m] = (t.payments[m] ?? 0) + c;
  }
  return t;
}

const cell = (v: string): string => (/[";\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
/** Centimes → « 1234,50 » (virgule décimale, sans séparateur de milliers : le tableur calcule). */
export const csvEuros = (cents: number): string => (cents / 100).toFixed(2).replace(".", ",");
/** dateKey « 2026-9-8 » → « 08/09/2026 ». */
export function frDate(key: string): string {
  const p = parseDateKey(key);
  return p ? `${String(p.d).padStart(2, "0")}/${String(p.m).padStart(2, "0")}/${p.y}` : key;
}
/** dateKey « 2026-9-8 » → label de clôture « 2026-09-08 ». */
export function dayLabel(key: string): string {
  const p = parseDateKey(key);
  return p ? `${p.y}-${String(p.m).padStart(2, "0")}-${String(p.d).padStart(2, "0")}` : key;
}

const methodLabel = (m: string) => PAYMENT_METHOD_LABELS[m as keyof typeof PAYMENT_METHOD_LABELS] ?? m;

function amountColumns(s: Pick<DaySummary, "vat" | "payments" | "totalCents">, rates: number[], methods: string[]): string[] {
  const out: string[] = [];
  let ht = 0;
  let tva = 0;
  for (const r of rates) {
    const v = s.vat[r] ?? { base: 0, vat: 0 };
    ht += v.base;
    tva += v.vat;
    out.push(csvEuros(v.base), csvEuros(v.vat));
  }
  out.push(csvEuros(ht), csvEuros(tva));
  for (const m of methods) out.push(csvEuros(s.payments[m] ?? 0));
  return out;
}

function amountHeaders(rates: number[], methods: string[]): string[] {
  const out: string[] = [];
  for (const r of rates) out.push(`HT ${rateLabel(r)}`, `TVA ${rateLabel(r)}`);
  out.push("Total HT", "Total TVA");
  for (const m of methods) out.push(methodLabel(m));
  return out;
}

/**
 * Le récap du mois, un jour par ligne, et la ligne TOTAL. `closedDays` : les
 * labels des journées clôturées (« 2026-09-08 ») — la colonne Z dit lesquelles
 * le sont, pour qu'une journée ouverte se voie.
 */
export function dailySummaryCsv(entries: AccountingEntry[], timeZone: string, closedDays: Set<string>): string {
  const rates = accountingRates(entries);
  const methods = accountingMethods(entries);
  const days = summarizeByDay(entries, timeZone);
  const header = ["Date", "Tickets", "Total TTC", ...amountHeaders(rates, methods), "Z"].join(";");
  const lines = days.map((d) =>
    [frDate(d.dateKey), String(d.tickets), csvEuros(d.totalCents), ...amountColumns(d, rates, methods), closedDays.has(dayLabel(d.dateKey)) ? "clôturé" : "non clôturé"].join(";"),
  );
  const t = totalOfDays(days);
  lines.push(["TOTAL", String(t.tickets), csvEuros(t.totalCents), ...amountColumns(t, rates, methods), ""].join(";"));
  return "﻿" + [header, ...lines].join("\n");
}

/** Le journal des tickets du mois, une écriture par ligne. */
export function ticketsJournalCsv(entries: AccountingEntry[], timeZone: string): string {
  const rates = accountingRates(entries);
  const methods = accountingMethods(entries);
  const time = new Intl.DateTimeFormat("fr-FR", { timeZone, hour: "2-digit", minute: "2-digit" });
  const header = ["Date", "Heure", "N° ticket", "Écriture", "Type", "Mode", "Total TTC", ...amountHeaders(rates, methods), "Articles"].join(";");
  const lines = [...entries]
    .sort((a, b) => a.seq - b.seq)
    .map((e) => {
      const vat: DaySummary["vat"] = {};
      for (const v of vatOf(e)) vat[v.rate_bp] = { base: v.base_cents, vat: v.vat_cents };
      const payments: DaySummary["payments"] = {};
      for (const p of paymentsOf(e)) payments[p.method] = (payments[p.method] ?? 0) + p.amount_cents;
      const items = ((e.items ?? []) as CashItem[]).map((i) => `${i.qty}× ${i.label}`).join(", ");
      return [
        frDate(dateKeyInTz(new Date(e.created_at), timeZone)),
        time.format(new Date(e.created_at)),
        e.ticket_number != null ? String(e.ticket_number) : "",
        String(e.seq),
        e.type,
        e.mode ?? "",
        csvEuros(e.total_cents),
        ...amountColumns({ vat, payments, totalCents: e.total_cents }, rates, methods),
        cell(items),
      ].join(";");
    });
  return "﻿" + [header, ...lines].join("\n");
}

/* --------------------------------------------------------------------------
 * Le Z imprimé
 * ------------------------------------------------------------------------ */

export type ClosureForPrint = {
  kind: string;
  label: string;
  ticket_count: number;
  total_cents: number;
  vat_lines: unknown;
  payment_lines: unknown;
  entry_seq_from: number | null;
  entry_seq_to: number | null;
  grand_total_cents: number;
  hash: string;
  created_at: string;
  payload_canon?: string | null;
};

export type ClosureShop = { name: string; legalName?: string; address?: string; siret?: string; vatNumber?: string };

const KIND_TITLE: Record<string, string> = {
  jour: "CLOTURE JOURNALIERE (Z)",
  mois: "CLOTURE MENSUELLE",
  annee: "CLOTURE ANNUELLE",
};

/** La période en clair, sans accent (toutes les têtes thermiques ne rendent pas l'UTF-8). */
function periodLabel(kind: string, label: string): string {
  if (kind === "jour") {
    const [y, m, d] = label.split("-");
    return `Journee du ${d}/${m}/${y}`;
  }
  if (kind === "mois") {
    const [y, m] = label.split("-");
    return `Mois ${m}/${y}`;
  }
  return `Annee ${label}`;
}

const eur = (cents: number) => (cents / 100).toFixed(2).replace(".", ",") + " EUR";
const row = (left: string, right: string, width = 42) => left + " ".repeat(Math.max(1, width - left.length - right.length)) + right;

/**
 * La version du logiciel scellée dans la clôture. La canonique stockée préfixe
 * le contenu (JSON) des éléments de chaînage séparés par « | » : on lit à
 * partir de la première accolade.
 */
function sealedVersion(canon: string | null | undefined): string | null {
  const start = canon ? canon.indexOf("{") : -1;
  if (!canon || start < 0) return null;
  try {
    const v = (JSON.parse(canon.slice(start)) as { software_version?: unknown }).software_version;
    return typeof v === "string" ? v : null;
  } catch {
    return null;
  }
}

/**
 * Le Z tel qu'il s'imprime : émetteur, période, totaux, TVA par taux,
 * règlements, cumul perpétuel, sceau. `duplicate` marque une réimpression.
 */
export function closureTicketDoc(c: ClosureForPrint, shop: ClosureShop, timeZone: string, opts: { duplicate?: boolean } = {}): TicketDoc {
  const doc: TicketDoc = [];
  doc.push(rule("="));
  doc.push({ text: (shop.legalName || shop.name).toUpperCase(), bold: true, center: true });
  if (shop.legalName && shop.legalName !== shop.name) doc.push({ text: shop.name, center: true });
  if (shop.address) doc.push({ text: shop.address, center: true });
  if (shop.siret) doc.push({ text: `SIRET ${shop.siret}`, center: true });
  if (shop.vatNumber) doc.push({ text: `TVA ${shop.vatNumber}`, center: true });
  doc.push(rule("="));
  doc.push({ text: KIND_TITLE[c.kind] ?? "CLOTURE", size: "tall", bold: true, center: true });
  if (opts.duplicate) doc.push({ text: "*** DUPLICATA ***", bold: true, center: true });
  doc.push({ text: periodLabel(c.kind, c.label), bold: true, center: true });
  const stamp = new Intl.DateTimeFormat("fr-FR", { timeZone, dateStyle: "short", timeStyle: "short" }).format(new Date(c.created_at));
  doc.push({ text: `Cloturee le ${stamp.replace(" ", " a ")}`, center: true });
  doc.push(rule());

  doc.push({ text: row("Tickets", String(c.ticket_count)) });
  if (c.entry_seq_from != null && c.entry_seq_to != null) doc.push({ text: row("Ecritures", `${c.entry_seq_from} a ${c.entry_seq_to}`) });
  // Ligne alignée sur toute la largeur : en gras, pas en grand — agrandie,
  // elle ne tiendrait plus sur une ligne.
  doc.push({ text: row("TOTAL TTC", eur(c.total_cents)), bold: true });
  doc.push(rule());

  doc.push({ text: "TVA", bold: true });
  for (const v of (c.vat_lines ?? []) as CashVatLine[]) {
    doc.push({ text: row(`${rateLabel(v.rate_bp)} HT ${eur(v.base_cents)}`, `TVA ${eur(v.vat_cents)}`) });
  }
  doc.push(rule());

  doc.push({ text: "REGLEMENTS", bold: true });
  for (const p of (c.payment_lines ?? []) as CashPayment[]) doc.push({ text: row(methodLabel(p.method), eur(p.amount_cents)) });
  doc.push(rule());

  doc.push({ text: row("Cumul perpetuel", eur(c.grand_total_cents)) });
  doc.push({ text: `Sceau ${c.hash.slice(0, 24)}` });
  const version = sealedVersion(c.payload_canon);
  if (version) doc.push({ text: `Logiciel Forneria caisse ${version}` });
  doc.push(rule("="));
  doc.push({ text: "" });
  doc.push({ text: "" });
  return doc;
}
