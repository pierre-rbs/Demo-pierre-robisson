import "server-only";
/**
 * Forneria — la compta côté serveur : lire le registre d'un mois, produire les
 * exports, imprimer un Z, envoyer le mois au comptable, et la passe quotidienne
 * qui clôture ce qui a été oublié (cron /api/cron/caisse).
 *
 * Lecture seule sur le registre, à une exception près — les clôtures, qui sont
 * elles-mêmes des écritures scellées (closure.ts) : on ne modifie rien, on fige.
 */
import { createServiceClient } from "@/lib/supabase/service";
import { addDaysToDateKey, dateKeyInTz, parseDateKey, slotInstantUtc } from "../time";
import { closeDay, closeMonth, closeYear } from "./closure";
import { appendCashEvent } from "./entries";
import {
  closureTicketDoc,
  csvEuros,
  dailySummaryCsv,
  dayLabel,
  summarizeByDay,
  ticketsJournalCsv,
  totalOfDays,
  type AccountingEntry,
  type ClosureForPrint,
} from "./accounting";
import { PAYMENT_METHOD_LABELS } from "./labels";
import { rateLabel } from "./vat";
import { docToPlain } from "../integrations/ticket-doc";
import { accountantExportEmail, sendEmail } from "../integrations/email";
import type { Json } from "@/types/supabase";

type Svc = ReturnType<typeof createServiceClient>;
type Result<T> = { ok: true; data: T } | { ok: false; error: string };

/** Bucket privé des fichiers de la pizzeria (les pièces jointes s'y lisent à l'envoi). */
const PRIVATE_BUCKET = "pizzeria-private";
/** L'opérateur inscrit sur une clôture faite par la passe quotidienne. */
const AUTO_OPERATOR = "Clôture automatique";

export type ClosureRow = ClosureForPrint & { id: string; period_start: string; period_end: string };

const CLOSURE_COLS =
  "id, kind, label, period_start, period_end, ticket_count, total_cents, vat_lines, payment_lines, entry_seq_from, entry_seq_to, grand_total_cents, hash, created_at, payload_canon";

/** « 2026-09 » → « septembre 2026 ». */
export function monthLabelFr(label: string): string {
  const [y, m] = label.split("-").map(Number);
  return new Intl.DateTimeFormat("fr-FR", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(y, m - 1, 1)));
}

/** Le mois (« 2026-09 ») qui précède celui du dateKey donné. */
export function previousMonthLabel(dateKey: string): string {
  const p = parseDateKey(dateKey);
  if (!p) return "";
  const y = p.m === 1 ? p.y - 1 : p.y;
  const m = p.m === 1 ? 12 : p.m - 1;
  return `${y}-${String(m).padStart(2, "0")}`;
}

/** Les bornes d'un mois (« 2026-09 ») en heure locale de la pizzeria. */
function monthBounds(label: string, timeZone: string): { start: Date; end: Date } | null {
  const [y, m] = label.split("-").map(Number);
  if (!y || !m || m < 1 || m > 12) return null;
  const start = slotInstantUtc(`${y}-${m}-1`, 0, timeZone);
  const end = slotInstantUtc(m === 12 ? `${y + 1}-1-1` : `${y}-${m + 1}-1`, 0, timeZone);
  return start && end ? { start, end } : null;
}

async function pizzeriaTimezone(svc: Svc, pizzeriaId: string): Promise<string> {
  const { data } = await svc.from("pizzeria").select("timezone").eq("id", pizzeriaId).maybeSingle();
  return data?.timezone || "Europe/Paris";
}

/** Les écritures d'une période, toutes — PostgREST plafonne à 1 000 lignes par lecture. */
async function entriesBetween(svc: Svc, pizzeriaId: string, start: Date, end: Date): Promise<AccountingEntry[]> {
  const out: AccountingEntry[] = [];
  const page = 1000;
  for (let from = 0; ; from += page) {
    const { data, error } = await svc
      .from("cash_entry")
      .select("seq, ticket_number, type, total_cents, created_at, mode, vat_lines, payments, items")
      .eq("pizzeria_id", pizzeriaId)
      .gte("created_at", start.toISOString())
      .lt("created_at", end.toISOString())
      .order("seq", { ascending: true })
      .range(from, from + page - 1);
    if (error) throw new Error(error.message);
    out.push(...(data ?? []));
    if (!data || data.length < page) break;
  }
  return out;
}

/** Les clôtures de la pizzeria, les plus récentes d'abord. */
export async function listClosures(pizzeriaId: string, limit = 120): Promise<ClosureRow[]> {
  const svc = createServiceClient();
  const { data } = await svc.from("cash_closure").select(CLOSURE_COLS).eq("pizzeria_id", pizzeriaId).order("seq", { ascending: false }).limit(limit);
  return (data ?? []) as ClosureRow[];
}

export type MonthExport = {
  label: string;
  monthLabel: string;
  timezone: string;
  entryCount: number;
  /** Le mois est-il clôturé ? Sinon l'export est provisoire. */
  closed: boolean;
  summaryCsv: string;
  journalCsv: string;
  tickets: number;
  totalCents: number;
  vatRows: { rate: string; base: string; vat: string }[];
  paymentRows: { label: string; amount: string }[];
};

/** L'export d'un mois (« 2026-09 ») : les deux fichiers et les totaux du corps d'email. */
export async function buildMonthExport(pizzeriaId: string, label: string): Promise<Result<MonthExport>> {
  const svc = createServiceClient();
  const timezone = await pizzeriaTimezone(svc, pizzeriaId);
  const bounds = monthBounds(label, timezone);
  if (!bounds) return { ok: false, error: "Mois invalide." };
  const entries = await entriesBetween(svc, pizzeriaId, bounds.start, bounds.end);

  const { data: closures } = await svc
    .from("cash_closure")
    .select("kind, label")
    .eq("pizzeria_id", pizzeriaId)
    .in("kind", ["jour", "mois"])
    .gte("period_start", bounds.start.toISOString())
    .lt("period_start", bounds.end.toISOString());
  const closedDays = new Set((closures ?? []).filter((c) => c.kind === "jour").map((c) => c.label));
  const closed = (closures ?? []).some((c) => c.kind === "mois" && c.label === label);

  const total = totalOfDays(summarizeByDay(entries, timezone));
  const eur = (c: number) => `${csvEuros(c).replace(/\B(?=(\d{3})+(?!\d))/g, " ")} €`;
  return {
    ok: true,
    data: {
      label,
      monthLabel: monthLabelFr(label),
      timezone,
      entryCount: entries.length,
      closed,
      summaryCsv: dailySummaryCsv(entries, timezone, closedDays),
      journalCsv: ticketsJournalCsv(entries, timezone),
      tickets: total.tickets,
      totalCents: total.totalCents,
      vatRows: Object.entries(total.vat)
        .sort(([a], [b]) => Number(a) - Number(b))
        .map(([rate, v]) => ({ rate: rateLabel(Number(rate)), base: eur(v.base), vat: eur(v.vat) })),
      paymentRows: Object.entries(total.payments)
        .filter(([, c]) => c !== 0)
        .map(([m, c]) => ({ label: PAYMENT_METHOD_LABELS[m as keyof typeof PAYMENT_METHOD_LABELS] ?? m, amount: eur(c) })),
    },
  };
}

/**
 * Imprime un Z : dans la file de l'imprimante si l'impression est active, et
 * rend toujours son texte — sans imprimante, l'écran le sort par le navigateur.
 * Une réimpression est un duplicata : elle le dit sur le papier et au journal.
 */
export async function printClosureTicket(
  pizzeriaId: string,
  closureId: string,
  opts: { duplicate?: boolean; operator?: string } = {},
): Promise<Result<{ queued: boolean; text: string }>> {
  const svc = createServiceClient();
  const [{ data: closure }, { data: pz }] = await Promise.all([
    svc.from("cash_closure").select(CLOSURE_COLS).eq("id", closureId).eq("pizzeria_id", pizzeriaId).maybeSingle(),
    svc.from("pizzeria").select("name, legal_name, siret, vat_number, address, timezone, pos_print").eq("id", pizzeriaId).maybeSingle(),
  ]);
  if (!closure || !pz) return { ok: false, error: "Clôture introuvable." };
  const doc = closureTicketDoc(
    closure as ClosureRow,
    { name: pz.name, legalName: pz.legal_name || undefined, address: pz.address || undefined, siret: pz.siret || undefined, vatNumber: pz.vat_number || undefined },
    pz.timezone || "Europe/Paris",
    { duplicate: opts.duplicate },
  );
  const queued = pz.pos_print === true;
  if (queued) {
    const { error } = await svc.from("order_event").insert({
      pizzeria_id: pizzeriaId,
      order_id: null,
      type: "ticket.z",
      payload: { doc } as unknown as Json,
      print_status: "pending",
      sumup_status: "skipped",
    });
    if (error) return { ok: false, error: error.message };
  }
  if (opts.duplicate) {
    await appendCashEvent({
      pizzeriaId,
      type: "duplicata.impression",
      detail: { document: "cloture", kind: closure.kind, label: closure.label },
      operator: opts.operator,
    });
  }
  return { ok: true, data: { queued, text: docToPlain(doc) } };
}

/**
 * Envoie un mois au comptable : les deux fichiers déposés dans le bucket privé
 * (l'outbox les joint au moment de l'envoi), le récap dans le corps. Un mois
 * terminé mais pas encore clôturé est clôturé d'abord — le comptable reçoit des
 * chiffres figés, pas une photo qui peut encore bouger.
 */
export async function sendAccountantExport(pizzeriaId: string, label: string, opts: { operator?: string } = {}): Promise<Result<{ to: string }>> {
  const svc = createServiceClient();
  const { data: pz } = await svc
    .from("pizzeria")
    .select("name, legal_name, logo_url, accountant_email, owner_id, timezone")
    .eq("id", pizzeriaId)
    .maybeSingle();
  if (!pz) return { ok: false, error: "Pizzeria introuvable." };
  const to = (pz.accountant_email || "").trim();
  if (!/^\S+@\S+\.\S+$/.test(to)) return { ok: false, error: "Renseigne d'abord l'email de ton comptable." };

  const timezone = pz.timezone || "Europe/Paris";
  const today = dateKeyInTz(new Date(), timezone);
  const current = dayLabel(today).slice(0, 7);
  if (label < current) {
    const [y, m] = label.split("-").map(Number);
    await closeMonth({ pizzeriaId, year: y, month: m, operator: opts.operator || AUTO_OPERATOR });
  }

  const built = await buildMonthExport(pizzeriaId, label);
  if (!built.ok) return built;
  const ex = built.data;

  const folder = `compta/${pizzeriaId}/${label}`;
  const files = [
    { name: `ventes-par-jour-${label}.csv`, body: ex.summaryCsv },
    { name: `journal-tickets-${label}.csv`, body: ex.journalCsv },
  ];
  for (const f of files) {
    const { error } = await svc.storage.from(PRIVATE_BUCKET).upload(`${folder}/${f.name}`, Buffer.from(f.body, "utf8"), { contentType: "text/csv; charset=utf-8", upsert: true });
    if (error) return { ok: false, error: `Dépôt du fichier impossible (${error.message}).` };
  }

  const { data: owner } = pz.owner_id ? await svc.from("profiles").select("email").eq("id", pz.owner_id).maybeSingle() : { data: null };
  const sent = await sendEmail({
    to,
    // Le comptable répond au pizzaiolo, pas à Forneria.
    ...(owner?.email ? { replyTo: owner.email } : {}),
    ...accountantExportEmail({
      pizzeriaName: pz.name,
      legalName: pz.legal_name,
      logoUrl: pz.logo_url,
      monthLabel: ex.monthLabel,
      tickets: ex.tickets,
      totalTtc: `${csvEuros(ex.totalCents)} €`,
      vatRows: ex.vatRows,
      paymentRows: ex.paymentRows,
      closed: ex.closed,
    }),
    attachments: files.map((f) => ({ path: `${folder}/${f.name}`, filename: f.name, contentType: "text/csv" })),
  });
  if (!sent.ok) return { ok: false, error: `L'envoi a échoué (${sent.error}).` };
  await svc.from("pizzeria").update({ accountant_last_sent: label }).eq("id", pizzeriaId);
  return { ok: true, data: { to } };
}

/** Y a-t-il des écritures sur la période ? (Une clôture à zéro ne sert à personne.) */
async function hasEntries(svc: Svc, pizzeriaId: string, start: Date, end: Date): Promise<boolean> {
  const { count } = await svc
    .from("cash_entry")
    .select("id", { count: "exact", head: true })
    .eq("pizzeria_id", pizzeriaId)
    .gte("created_at", start.toISOString())
    .lt("created_at", end.toISOString());
  return (count ?? 0) > 0;
}

/** Parmi ces mois (« 2026-09 »), ceux qui ont eu au moins une vente. */
export async function monthsWithSales(pizzeriaId: string, labels: string[]): Promise<Set<string>> {
  const svc = createServiceClient();
  const tz = await pizzeriaTimezone(svc, pizzeriaId);
  const hits = await Promise.all(
    labels.map(async (label) => {
      const b = monthBounds(label, tz);
      return b && (await hasEntries(svc, pizzeriaId, b.start, b.end)) ? label : null;
    }),
  );
  return new Set(hits.filter((l): l is string => l !== null));
}

async function closureExists(svc: Svc, pizzeriaId: string, kind: string, label: string): Promise<boolean> {
  const { data } = await svc.from("cash_closure").select("id").eq("pizzeria_id", pizzeriaId).eq("kind", kind).eq("label", label).maybeSingle();
  return !!data;
}

/**
 * Combien de jours en arrière la passe va chercher une journée oubliée : un
 * mois entier, pour qu'une panne du cron de plusieurs jours ne laisse aucune
 * journée sans son Z.
 */
const CATCH_UP_DAYS = 31;

export type CaissePassReport = { pizzerias: number; days: number; months: number; years: number; sent: number; errors: string[] };

/**
 * La passe quotidienne (cron) : pour chaque pizzeria qui tient un registre,
 * clôture les journées passées restées ouvertes (31 jours), le mois précédent, l'année
 * précédente — et envoie le mois clôturé au comptable si c'est demandé.
 * Idempotente : une période ne se clôture qu'une fois (contrainte en base), un
 * mois ne s'envoie qu'une fois (accountant_last_sent).
 */
export async function runCaissePass(): Promise<CaissePassReport> {
  const svc = createServiceClient();
  const report: CaissePassReport = { pizzerias: 0, days: 0, months: 0, years: 0, sent: 0, errors: [] };
  const { data: registers } = await svc.from("cash_register").select("pizzeria_id");

  for (const { pizzeria_id: pizzeriaId } of registers ?? []) {
    report.pizzerias += 1;
    try {
      const { data: pz } = await svc
        .from("pizzeria")
        .select("timezone, accountant_email, accountant_auto, accountant_last_sent")
        .eq("id", pizzeriaId)
        .maybeSingle();
      if (!pz) continue;
      const tz = pz.timezone || "Europe/Paris";
      const today = dateKeyInTz(new Date(), tz);

      for (let d = 1; d <= CATCH_UP_DAYS; d++) {
        const key = addDaysToDateKey(today, -d);
        const start = slotInstantUtc(key, 0, tz);
        const end = slotInstantUtc(addDaysToDateKey(key, 1), 0, tz);
        if (!start || !end || (await closureExists(svc, pizzeriaId, "jour", dayLabel(key)))) continue;
        if (!(await hasEntries(svc, pizzeriaId, start, end))) continue;
        const res = await closeDay({ pizzeriaId, dateKey: key, operator: AUTO_OPERATOR });
        if (res.ok) report.days += 1;
        else report.errors.push(`${pizzeriaId} jour ${key} : ${res.error}`);
      }

      const prevMonth = previousMonthLabel(today);
      const monthB = monthBounds(prevMonth, tz);
      if (monthB && !(await closureExists(svc, pizzeriaId, "mois", prevMonth)) && (await hasEntries(svc, pizzeriaId, monthB.start, monthB.end))) {
        const [y, m] = prevMonth.split("-").map(Number);
        const res = await closeMonth({ pizzeriaId, year: y, month: m, operator: AUTO_OPERATOR });
        if (res.ok) report.months += 1;
        else report.errors.push(`${pizzeriaId} mois ${prevMonth} : ${res.error}`);
      }

      const prevYear = String(Number(today.split("-")[0]) - 1);
      const yStart = slotInstantUtc(`${prevYear}-1-1`, 0, tz);
      const yEnd = slotInstantUtc(`${Number(prevYear) + 1}-1-1`, 0, tz);
      if (yStart && yEnd && !(await closureExists(svc, pizzeriaId, "annee", prevYear)) && (await hasEntries(svc, pizzeriaId, yStart, yEnd))) {
        const res = await closeYear({ pizzeriaId, year: Number(prevYear), operator: AUTO_OPERATOR });
        if (res.ok) report.years += 1;
        else report.errors.push(`${pizzeriaId} année ${prevYear} : ${res.error}`);
      }

      // Le comptable reçoit le mois écoulé, une fois, s'il y a eu des ventes.
      if (pz.accountant_auto && pz.accountant_email && pz.accountant_last_sent !== prevMonth && monthB && (await hasEntries(svc, pizzeriaId, monthB.start, monthB.end))) {
        const res = await sendAccountantExport(pizzeriaId, prevMonth);
        if (res.ok) report.sent += 1;
        else report.errors.push(`${pizzeriaId} envoi ${prevMonth} : ${res.error}`);
      }
    } catch (e) {
      report.errors.push(`${pizzeriaId} : ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  return report;
}
