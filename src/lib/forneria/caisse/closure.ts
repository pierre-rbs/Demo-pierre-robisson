import "server-only";
/**
 * Forneria — les clôtures de caisse (le « Z »).
 *
 * La loi demande des clôtures périodiques : la journalière est obligatoire, le
 * mois et l'année s'y empilent. Une clôture ne vend rien et ne corrige rien :
 * elle fige ce que le registre dit déjà d'une période, et se scelle à son tour
 * dans une chaîne qui lui est propre.
 *
 * Une période close ne se re-clôture pas — la contrainte d'unicité
 * (pizzeria, kind, label) tient cette promesse en base, pas seulement ici.
 *
 * Les bornes sont calculées en HEURE LOCALE de la pizzeria : une journée
 * comptable va de minuit à minuit chez le pizzaiolo, pas à Greenwich. D'où la
 * réutilisation de `slotInstantUtc`, qui sert déjà aux créneaux de commande.
 */
import { createServiceClient } from "@/lib/supabase/service";
import { addDaysToDateKey, dateKeyInTz, slotInstantUtc } from "../time";
import { CAISSE_VERSION, closureContentCanon, type CashPayment, type CashVatLine } from "./chain";
import { appendCashEvent, ensureVersionLogged } from "./entries";
import type { Json } from "@/types/supabase";

export type ClosureKind = "jour" | "mois" | "annee";

export type ClosureTotals = {
  ticket_count: number;
  total_cents: number;
  vat_lines: CashVatLine[];
  payment_lines: CashPayment[];
  entry_seq_from: number | null;
  entry_seq_to: number | null;
};

type Result<T> = { ok: true; data: T } | { ok: false; error: string };

/** "2026-9-8" (dateKey du repo, non paddé) → "2026-09-08" (label triable). */
function padDateKey(dateKey: string): string {
  const [y, m, d] = dateKey.split("-");
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/** Additionne les ventilations et les règlements d'une période. */
export function aggregateEntries(
  rows: {
    seq: number;
    ticket_number: number | null;
    total_cents: number;
    vat_lines: unknown;
    payments: unknown;
  }[],
): ClosureTotals {
  const vat = new Map<number, CashVatLine>();
  const pay = new Map<string, CashPayment>();
  let total = 0;
  let tickets = 0;

  for (const row of rows) {
    total += row.total_cents;
    if (row.ticket_number !== null) tickets += 1;
    for (const v of (row.vat_lines ?? []) as CashVatLine[]) {
      const prev = vat.get(v.rate_bp) ?? { rate_bp: v.rate_bp, base_cents: 0, vat_cents: 0 };
      vat.set(v.rate_bp, {
        rate_bp: v.rate_bp,
        base_cents: prev.base_cents + v.base_cents,
        vat_cents: prev.vat_cents + v.vat_cents,
      });
    }
    for (const p of (row.payments ?? []) as CashPayment[]) {
      const prev = pay.get(p.method) ?? { method: p.method, amount_cents: 0 };
      pay.set(p.method, { method: p.method, amount_cents: prev.amount_cents + p.amount_cents });
    }
  }

  return {
    ticket_count: tickets,
    total_cents: total,
    // Tri stable : la canonique d'une clôture ne doit pas dépendre de l'ordre
    // dans lequel les taux et les moyens de paiement sont apparus dans la journée.
    vat_lines: [...vat.values()].sort((a, b) => a.rate_bp - b.rate_bp),
    payment_lines: [...pay.values()].sort((a, b) => a.method.localeCompare(b.method)),
    entry_seq_from: rows.length ? Math.min(...rows.map((r) => r.seq)) : null,
    entry_seq_to: rows.length ? Math.max(...rows.map((r) => r.seq)) : null,
  };
}

/** Clôture une période bornée par deux instants. Usage interne des trois entrées ci-dessous. */
async function closePeriod(args: {
  pizzeriaId: string;
  kind: ClosureKind;
  label: string;
  start: Date;
  end: Date;
  operator?: string;
}): Promise<Result<{ id: string; seq: number; totals: ClosureTotals }>> {
  await ensureVersionLogged(args.pizzeriaId);
  const svc = createServiceClient();
  const { data: rows, error } = await svc
    .from("cash_entry")
    .select("seq, ticket_number, total_cents, vat_lines, payments")
    .eq("pizzeria_id", args.pizzeriaId)
    .gte("created_at", args.start.toISOString())
    .lt("created_at", args.end.toISOString())
    .order("seq", { ascending: true });
  if (error) return { ok: false, error: error.message };

  const totals = aggregateEntries(rows ?? []);
  const canon = closureContentCanon({
    kind: args.kind,
    label: args.label,
    period_start: args.start.toISOString(),
    period_end: args.end.toISOString(),
    entry_seq_from: totals.entry_seq_from,
    entry_seq_to: totals.entry_seq_to,
    ticket_count: totals.ticket_count,
    total_cents: totals.total_cents,
    vat_lines: totals.vat_lines,
    payment_lines: totals.payment_lines,
  });

  const { data, error: rpcError } = await svc.rpc("cash_append_closure", {
    p_pizzeria: args.pizzeriaId,
    p_kind: args.kind,
    p_label: args.label,
    p_period_start: args.start.toISOString(),
    p_period_end: args.end.toISOString(),
    p_canon: canon,
    p_software_version: CAISSE_VERSION,
    p_entry_seq_from: totals.entry_seq_from ?? undefined,
    p_entry_seq_to: totals.entry_seq_to ?? undefined,
    p_ticket_count: totals.ticket_count,
    p_total_cents: totals.total_cents,
    p_vat_lines: totals.vat_lines as unknown as Json,
    p_payment_lines: totals.payment_lines as unknown as Json,
  });
  if (rpcError) {
    // 23505 : la période est déjà close. Ce n'est pas une panne, c'est la règle.
    if (rpcError.code === "23505") return { ok: false, error: `Période déjà clôturée (${args.label}).` };
    return { ok: false, error: rpcError.message };
  }
  const row = data as unknown as { id: string; seq: number };

  await appendCashEvent({
    pizzeriaId: args.pizzeriaId,
    type: "cloture.generation",
    detail: { kind: args.kind, label: args.label, ticket_count: totals.ticket_count, total_cents: totals.total_cents },
    operator: args.operator,
  });
  return { ok: true, data: { id: row.id, seq: row.seq, totals } };
}

/** Le fuseau de la pizzeria, avec le repli du reste du code. */
async function pizzeriaTimezone(pizzeriaId: string): Promise<string> {
  const svc = createServiceClient();
  const { data } = await svc.from("pizzeria").select("timezone").eq("id", pizzeriaId).maybeSingle();
  return data?.timezone || "Europe/Paris";
}

/**
 * Clôture une journée. `dateKey` au format du repo ("2026-9-8") ; par défaut la
 * journée en cours chez le pizzaiolo.
 */
export async function closeDay(args: { pizzeriaId: string; dateKey?: string; operator?: string }) {
  const tz = await pizzeriaTimezone(args.pizzeriaId);
  const dateKey = args.dateKey || dateKeyInTz(new Date(), tz);
  const start = slotInstantUtc(dateKey, 0, tz);
  const end = slotInstantUtc(addDaysToDateKey(dateKey, 1), 0, tz);
  if (!start || !end) return { ok: false as const, error: `Date de clôture invalide (${dateKey}).` };
  return closePeriod({ pizzeriaId: args.pizzeriaId, kind: "jour", label: padDateKey(dateKey), start, end, operator: args.operator });
}

/** Clôture un mois entier. `year` et `month` (1-12) en heure locale. */
export async function closeMonth(args: { pizzeriaId: string; year: number; month: number; operator?: string }) {
  const tz = await pizzeriaTimezone(args.pizzeriaId);
  const start = slotInstantUtc(`${args.year}-${args.month}-1`, 0, tz);
  const nextMonth = args.month === 12 ? `${args.year + 1}-1-1` : `${args.year}-${args.month + 1}-1`;
  const end = slotInstantUtc(nextMonth, 0, tz);
  if (!start || !end) return { ok: false as const, error: "Mois de clôture invalide." };
  const label = `${args.year}-${String(args.month).padStart(2, "0")}`;
  return closePeriod({ pizzeriaId: args.pizzeriaId, kind: "mois", label, start, end, operator: args.operator });
}

/** Clôture une année. */
export async function closeYear(args: { pizzeriaId: string; year: number; operator?: string }) {
  const tz = await pizzeriaTimezone(args.pizzeriaId);
  const start = slotInstantUtc(`${args.year}-1-1`, 0, tz);
  const end = slotInstantUtc(`${args.year + 1}-1-1`, 0, tz);
  if (!start || !end) return { ok: false as const, error: "Année de clôture invalide." };
  return closePeriod({ pizzeriaId: args.pizzeriaId, kind: "annee", label: String(args.year), start, end, operator: args.operator });
}
