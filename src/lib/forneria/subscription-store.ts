import "server-only";
/**
 * Forneria — lecture (et création à la volée) de l'abonnement d'un
 * établissement, et de ses prélèvements.
 *
 * Tout passe par le service role : la ligne subscription est lisible par le
 * patron sous RLS, mais le dashboard doit aussi savoir fermer la porte à un
 * salarié, qui ne la lit pas — et le cron n'a pas de session. Le droit de
 * la modifier n'existe qu'ici et dans subscription-billing.ts.
 */
import { cache } from "react";
import { createServiceClient } from "@/lib/supabase/service";
import type { Database } from "@/types/supabase";
import { isPlatformAdminIgnoringView } from "./platform-admin";
import { DAY_MS, MONTHLY_PRICE_HT, TRIAL_DAYS, computeAccess, type PendingIntentKind, type Subscription, type SubscriptionAccess } from "./subscription";
import type { SubscriptionStatus } from "./crm-stages";

type SubRow = Database["public"]["Tables"]["subscription"]["Row"];
type PayRow = Database["public"]["Tables"]["subscription_payment"]["Row"];

export function mapSubscription(row: SubRow): Subscription {
  return {
    pizzeriaId: row.pizzeria_id,
    status: row.status as SubscriptionStatus,
    monthlyPrice: Number(row.monthly_price) || 0,
    trialStart: row.trial_start,
    trialEnd: row.trial_end,
    startedAt: row.started_at,
    canceledAt: row.canceled_at,
    currentPeriodEnd: row.current_period_end,
    cancelRequestedAt: row.cancel_requested_at,
    stancerCustomerId: row.stancer_customer_id,
    stancerCardId: row.stancer_card_id,
    card: row.stancer_card_id && row.card_last4 ? { brand: row.card_brand || "", last4: row.card_last4, expMonth: row.card_exp_month, expYear: row.card_exp_year } : null,
    cardAddedAt: row.card_added_at,
    chargeAttempts: row.charge_attempts ?? 0,
    nextChargeAt: row.next_charge_at,
    lastChargeError: row.last_charge_error,
    trialReminderSentAt: row.trial_reminder_sent_at,
    pendingIntent:
      row.pending_intent_id && row.pending_intent_kind && row.pending_intent_at
        ? { id: row.pending_intent_id, kind: row.pending_intent_kind as PendingIntentKind, at: row.pending_intent_at }
        : null,
  };
}

export async function getSubscription(pizzeriaId: string): Promise<Subscription | null> {
  const svc = createServiceClient();
  const { data } = await svc.from("subscription").select("*").eq("pizzeria_id", pizzeriaId).maybeSingle();
  return data ? mapSubscription(data) : null;
}

/**
 * La ligne d'abonnement, créée si elle manque : essai de TRIAL_DAYS à partir
 * de maintenant. Un compte d'avant la facturation, ou une pizzeria créée par
 * un chemin qui n'ouvrait pas d'abonnement, repart donc avec un essai complet
 * — jamais un mur à la première visite. ignoreDuplicates : on n'écrase jamais
 * une ligne existante (saisie admin, passage en « gagné » du CRM).
 */
export async function ensureSubscription(pizzeriaId: string): Promise<Subscription | null> {
  // Lecture d'abord : le dashboard passe ici à chaque page, on n'écrit que la
  // première fois.
  const existing = await getSubscription(pizzeriaId);
  if (existing) return existing;
  const svc = createServiceClient();
  const now = Date.now();
  await svc.from("subscription").upsert(
    {
      pizzeria_id: pizzeriaId,
      status: "trialing",
      monthly_price: MONTHLY_PRICE_HT,
      trial_start: new Date(now).toISOString(),
      trial_end: new Date(now + TRIAL_DAYS * DAY_MS).toISOString(),
    },
    { onConflict: "pizzeria_id", ignoreDuplicates: true },
  );
  return getSubscription(pizzeriaId);
}

/**
 * L'abonnement et l'accès qu'il donne, pour la pizzeria active — mémoïsé par
 * requête (layout + page + garde le lisent tous). Démo et admin plateforme
 * sont exemptés : pas de mur, et pas de ligne créée pour une démo.
 */
export const getSubscriptionAccessFor = cache(
  async (pizzeriaId: string, isDemo: boolean): Promise<{ subscription: Subscription | null; access: SubscriptionAccess }> => {
    const exempt = isDemo || (await isPlatformAdminIgnoringView());
    const subscription = exempt ? await getSubscription(pizzeriaId) : await ensureSubscription(pizzeriaId);
    return { subscription, access: computeAccess(subscription, new Date(), exempt) };
  },
);

export type SubscriptionPayment = {
  id: string;
  pizzeriaId: string;
  periodStart: string;
  periodEnd: string;
  amountHtCents: number;
  vatRate: number;
  vatCents: number;
  totalCents: number;
  status: "pending" | "paid" | "failed";
  invoiceNo: string | null;
  cardBrand: string | null;
  cardLast4: string | null;
  error: string | null;
  createdAt: string;
  paidAt: string | null;
};

export function mapPayment(row: PayRow): SubscriptionPayment {
  return {
    id: row.id,
    pizzeriaId: row.pizzeria_id,
    periodStart: row.period_start,
    periodEnd: row.period_end,
    amountHtCents: row.amount_ht_cents,
    vatRate: Number(row.vat_rate) || 0,
    vatCents: row.vat_cents,
    totalCents: row.total_cents,
    status: row.status as SubscriptionPayment["status"],
    invoiceNo: row.invoice_no,
    cardBrand: row.card_brand,
    cardLast4: row.card_last4,
    error: row.error,
    createdAt: row.created_at,
    paidAt: row.paid_at,
  };
}

/** Les prélèvements (réussis ou non), du plus récent au plus ancien. */
export async function listSubscriptionPayments(pizzeriaId: string, limit = 24): Promise<SubscriptionPayment[]> {
  const svc = createServiceClient();
  const { data } = await svc
    .from("subscription_payment")
    .select("*")
    .eq("pizzeria_id", pizzeriaId)
    .neq("status", "pending")
    .order("created_at", { ascending: false })
    .limit(limit);
  return (data ?? []).map(mapPayment);
}

export async function getSubscriptionPayment(pizzeriaId: string, id: string): Promise<SubscriptionPayment | null> {
  const svc = createServiceClient();
  const { data } = await svc.from("subscription_payment").select("*").eq("pizzeria_id", pizzeriaId).eq("id", id).maybeSingle();
  return data ? mapPayment(data) : null;
}
