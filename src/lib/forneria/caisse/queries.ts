import "server-only";
/**
 * Forneria — ce que l'écran de caisse a besoin de relire.
 *
 * Lecture seule, sur la journée en cours chez le pizzaiolo : les tickets déjà
 * encaissés, leurs totaux, et l'état de la clôture. Les bornes se calculent en
 * heure locale, comme celles du Z — sinon l'écran et le Z ne raconteraient pas
 * la même journée.
 */
import { createServiceClient } from "@/lib/supabase/service";
import { addDaysToDateKey, dateKeyInTz, slotInstantUtc } from "../time";
import { aggregateEntries, type ClosureTotals } from "./closure";
import type { CashItem, CashPayment, CashVatLine } from "./chain";

/** Un ticket de la journée, tel que l'écran le liste. */
export type CashDayTicket = {
  id: string;
  seq: number;
  ticketNumber: number | null;
  type: string;
  totalCents: number;
  createdAt: string;
  mode: string | null;
  items: CashItem[];
  vatLines: CashVatLine[];
  payments: CashPayment[];
  cancelsEntryId: string | null;
};

export type CashDay = {
  dateKey: string;
  timezone: string;
  tickets: CashDayTicket[];
  totals: ClosureTotals;
  /** La journée a-t-elle déjà été clôturée ? Un Z ne se tire qu'une fois. */
  closed: boolean;
  closedAt: string | null;
  /** La clôture du jour, pour en réimprimer le Z. */
  closureId: string | null;
};

export async function getCashDay(pizzeriaId: string, dateKey?: string): Promise<CashDay> {
  const svc = createServiceClient();
  const { data: pz } = await svc.from("pizzeria").select("timezone").eq("id", pizzeriaId).maybeSingle();
  const timezone = pz?.timezone || "Europe/Paris";
  const day = dateKey || dateKeyInTz(new Date(), timezone);
  const start = slotInstantUtc(day, 0, timezone);
  const end = slotInstantUtc(addDaysToDateKey(day, 1), 0, timezone);

  const empty: ClosureTotals = {
    ticket_count: 0,
    total_cents: 0,
    vat_lines: [],
    payment_lines: [],
    entry_seq_from: null,
    entry_seq_to: null,
  };
  if (!start || !end) return { dateKey: day, timezone, tickets: [], totals: empty, closed: false, closedAt: null, closureId: null };

  const { data: rows } = await svc
    .from("cash_entry")
    .select("id, seq, ticket_number, type, total_cents, created_at, mode, items, vat_lines, payments, cancels_entry_id")
    .eq("pizzeria_id", pizzeriaId)
    .gte("created_at", start.toISOString())
    .lt("created_at", end.toISOString())
    .order("seq", { ascending: false });

  const list = rows ?? [];
  const label = `${day.split("-")[0]}-${String(day.split("-")[1]).padStart(2, "0")}-${String(day.split("-")[2]).padStart(2, "0")}`;
  const { data: closure } = await svc
    .from("cash_closure")
    .select("id, created_at")
    .eq("pizzeria_id", pizzeriaId)
    .eq("kind", "jour")
    .eq("label", label)
    .maybeSingle();

  return {
    dateKey: day,
    timezone,
    tickets: list.map((r) => ({
      id: r.id,
      seq: r.seq,
      ticketNumber: r.ticket_number,
      type: r.type,
      totalCents: r.total_cents,
      createdAt: r.created_at,
      mode: r.mode,
      items: (r.items ?? []) as unknown as CashItem[],
      vatLines: (r.vat_lines ?? []) as unknown as CashVatLine[],
      payments: (r.payments ?? []) as unknown as CashPayment[],
      cancelsEntryId: r.cancels_entry_id,
    })),
    totals: aggregateEntries(
      list.map((r) => ({
        seq: r.seq,
        ticket_number: r.ticket_number,
        total_cents: r.total_cents,
        vat_lines: r.vat_lines,
        payments: r.payments,
      })),
    ),
    closed: !!closure,
    closedAt: closure?.created_at ?? null,
    closureId: closure?.id ?? null,
  };
}
