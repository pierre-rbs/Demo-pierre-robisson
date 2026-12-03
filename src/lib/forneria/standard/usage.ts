import "server-only";
/**
 * Forneria — consommation du standard par pizzeria (minutes, coût) et
 * plafonds. Les plafonds se lisent à l'initiation d'un appel : au-delà, le
 * standard répond « rappelez plus tard » plutôt que de laisser filer une
 * facture — le pilote est à la minute, pas au forfait.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/supabase";
import { twilioFrNumberMonthlyCostEur } from "../api-pricing";
import { dateKeyInTz, parseDateKey, slotInstantUtc } from "../time";

type Svc = SupabaseClient<Database>;

/**
 * `costEur` : les appels — crédits ElevenLabs (voix + modèle de langage) et
 * minutes Twilio. Les trois champs suivants ne sont remplis que pour l'admin
 * (getStandardMonthCost) : les SMS partis, la location du numéro, et le tout.
 */
export type StandardUsage = { calls: number; minutes: number; costEur: number; smsEur?: number; numberEur?: number; totalEur?: number };

export async function getStandardUsage(svc: Svc, pizzeriaId: string, range: { from: Date; to: Date }): Promise<StandardUsage> {
  const { data } = await svc
    .from("phone_call")
    .select("duration_s, cost_eur")
    .eq("pizzeria_id", pizzeriaId)
    .gte("started_at", range.from.toISOString())
    .lt("started_at", range.to.toISOString());
  const rows = data || [];
  const seconds = rows.reduce((s, r) => s + (r.duration_s || 0), 0);
  const costEur = rows.reduce((s, r) => s + (Number(r.cost_eur) || 0), 0);
  return { calls: rows.length, minutes: Math.round(seconds / 60), costEur: Math.round(costEur * 100) / 100 };
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Ce que le standard d'une pizzeria coûte à la plateforme sur la période,
 * tout compris : les appels, les SMS envoyés à ses clients (journalisés dans
 * platform_cost) et la location mensuelle de son numéro. Pour l'admin
 * seulement — le plafond de minutes, lui, n'a besoin que de getStandardUsage.
 */
export async function getStandardMonthCost(svc: Svc, pizzeriaId: string, range: { from: Date; to: Date }, hasNumber: boolean): Promise<StandardUsage> {
  const [usage, sms] = await Promise.all([
    getStandardUsage(svc, pizzeriaId, range),
    svc.from("platform_cost").select("amount_eur").eq("pizzeria_id", pizzeriaId).eq("provider", "twilio").eq("kind", "sms").gte("occurred_at", range.from.toISOString()).lt("occurred_at", range.to.toISOString()),
  ]);
  const smsEur = round2((sms.data || []).reduce((s, r) => s + (Number(r.amount_eur) || 0), 0));
  const numberEur = hasNumber ? round2(twilioFrNumberMonthlyCostEur()) : 0;
  return { ...usage, smsEur, numberEur, totalEur: round2(usage.costEur + smsEur + numberEur) };
}

const capOf = (name: string, fallback: number) => {
  const n = Number(process.env[name]);
  return Number.isFinite(n) && n > 0 ? n : fallback;
};

/** Début du jour et du mois courants (fuseau pizzeria), en instants UTC. */
export function usageWindows(now: Date, timezone?: string | null): { day: { from: Date; to: Date }; month: { from: Date; to: Date } } {
  const tz = timezone || "Europe/Paris";
  const todayKey = dateKeyInTz(now, tz);
  const p = parseDateKey(todayKey)!;
  const dayStart = slotInstantUtc(todayKey, 0, tz) ?? now;
  const monthStart = slotInstantUtc(`${p.y}-${p.m}-1`, 0, tz) ?? dayStart;
  const to = new Date(now.getTime() + 60_000);
  return { day: { from: dayStart, to }, month: { from: monthStart, to } };
}

/** false, ou la fenêtre dépassée. Défauts : 60 min/jour, 300 min/mois par pizzeria. */
export async function isOverCap(svc: Svc, pizzeriaId: string, now: Date, timezone?: string | null): Promise<false | "day" | "month"> {
  const w = usageWindows(now, timezone);
  const [day, month] = await Promise.all([getStandardUsage(svc, pizzeriaId, w.day), getStandardUsage(svc, pizzeriaId, w.month)]);
  if (day.minutes >= capOf("STANDARD_DAILY_MINUTES_CAP", 60)) return "day";
  if (month.minutes >= capOf("STANDARD_MONTHLY_MINUTES_CAP", 300)) return "month";
  return false;
}
