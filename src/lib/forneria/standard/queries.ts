import "server-only";
/**
 * Forneria — lecture du journal des appels pour le back-office (client RLS :
 * la section « standard » lit, le service role écrit).
 */
import { createClient } from "@/lib/supabase/server";
import type { Database } from "@/types/supabase";
import type { PhoneCall, PhoneCallEvent, PhoneCallLine } from "../types";

type Row = Database["public"]["Tables"]["phone_call"]["Row"] & {
  pizza_order?: { public_ref: string; status: string; total: number | string; to_confirm: boolean } | null;
  reservation?: { public_ref: string } | null;
};

export function mapPhoneCall(row: Row): PhoneCall {
  return {
    id: row.id,
    pizzeria_id: row.pizzeria_id,
    provider_call_id: row.provider_call_id,
    direction: row.direction as PhoneCall["direction"],
    caller_number: row.caller_number,
    status: row.status as PhoneCall["status"],
    outcome: (row.outcome as PhoneCall["outcome"]) ?? null,
    started_at: row.started_at,
    ended_at: row.ended_at,
    duration_s: row.duration_s,
    summary: row.summary,
    transcript: Array.isArray(row.transcript) ? (row.transcript as PhoneCallLine[]) : [],
    events: Array.isArray(row.events) ? (row.events as PhoneCallEvent[]) : [],
    cost_eur: row.cost_eur != null ? Number(row.cost_eur) : null,
    order_id: row.order_id,
    reservation_id: row.reservation_id,
    callback_requested: row.callback_requested,
    callback_note: row.callback_note ?? "",
    callback_done_at: row.callback_done_at,
    customer_name: row.customer_name ?? "",
    customer_phone: row.customer_phone ?? "",
    seen_at: row.seen_at,
    order_ref: row.pizza_order?.public_ref ?? null,
    order_status: (row.pizza_order?.status as PhoneCall["order_status"]) ?? null,
    order_total: row.pizza_order ? Number(row.pizza_order.total) : null,
    order_to_confirm: row.pizza_order?.to_confirm ?? false,
    reservation_ref: row.reservation?.public_ref ?? null,
  };
}

const SELECT = "*, pizza_order(public_ref, status, total, to_confirm), reservation(public_ref)";

/** Les derniers appels, les plus récents d'abord. */
export async function getPhoneCalls(pizzeriaId: string, opts: { limit?: number } = {}): Promise<PhoneCall[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("phone_call")
    .select(SELECT)
    .eq("pizzeria_id", pizzeriaId)
    .order("started_at", { ascending: false })
    .limit(opts.limit ?? 200);
  return ((data as Row[] | null) || []).map(mapPhoneCall);
}

/** Appels terminés jamais ouverts — la pastille du menu. */
export async function countUnseenCalls(pizzeriaId: string): Promise<number> {
  const supabase = await createClient();
  const { count } = await supabase
    .from("phone_call")
    .select("id", { count: "exact", head: true })
    .eq("pizzeria_id", pizzeriaId)
    .eq("status", "terminee")
    .is("seen_at", null);
  return count ?? 0;
}
