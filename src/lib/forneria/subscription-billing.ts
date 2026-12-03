import "server-only";
/**
 * Forneria — la facturation de l'abonnement, de bout en bout.
 *
 * Trois gestes, partagés entre les server actions du back-office (le patron
 * clique), la page de retour de Stancer (le patron revient) et le cron
 * quotidien (personne ne clique) :
 *
 *  - startCardSetup : ouvre la page de paiement Stancer pour enregistrer une
 *    carte — empreinte non débitée pendant l'essai (`verify`), règlement du
 *    mois dû quand on est derrière le mur (`charge`) ;
 *  - resolvePendingIntent : au retour (ou au cron, si l'onglet a été fermé),
 *    relit l'intent chez Stancer — SOURCE DE VÉRITÉ, jamais le simple retour —
 *    garde la carte, enregistre le paiement, ouvre l'accès ;
 *  - chargeSubscription : prélève la carte enregistrée, serveur à serveur,
 *    inscrit le prélèvement (facture) et pousse la fin de période d'un mois.
 *    Un refus passe la ligne en past_due, réessaie trois fois à trois jours
 *    d'écart, puis le mur demande une autre carte.
 *
 * Idempotence : une ligne subscription_payment est posée AVANT d'appeler
 * Stancer et son id sert de unique_id — la même tentative ne débite jamais
 * deux fois ; un règlement sur la page hébergée en cours suspend le cron
 * (isPaymentDue) ; un intent déjà résolu n'est plus « pending ».
 *
 * Les emails sont best-effort (sendEmail ne jette jamais) : un reçu qui ne
 * part pas n'annule pas un prélèvement qui a réussi.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { createServiceClient } from "@/lib/supabase/service";
import type { Database } from "@/types/supabase";
import { platformBaseUrl } from "./public-url";
import { platformInbox } from "./platform-admin";
import {
  platformNoteEmail,
  sendEmail,
  subscriptionCardSavedEmail,
  subscriptionChargeFailedEmail,
  subscriptionReceiptEmail,
  subscriptionTrialReminderEmail,
} from "./integrations/email";
import { ensureSubscription, getSubscription, mapSubscription } from "./subscription-store";
import {
  billingConfigured,
  chargeStoredCard,
  createCustomer,
  createPaymentIntent,
  deletePaymentIntent,
  getCard,
  getPayment,
  getPaymentIntent,
  intentOutcome,
  paymentAuthorized,
  paymentSucceeded,
  type CardInfo,
  type Payment,
} from "./stancer-platform";
import {
  CARD_CHECK_CENTS,
  DAY_MS,
  MAX_CHARGE_ATTEMPTS,
  RETRY_AFTER_DAYS,
  TRIAL_REMINDER_DAYS,
  cancellationDue,
  cardLabel,
  computeAccess,
  daysUntil,
  effectivePriceHtCents,
  euros,
  fmtDay,
  invoiceAmounts,
  isPaymentDue,
  nextBillingPeriod,
  trialReminderDue,
  vatRate,
  type PendingIntentKind,
  type Subscription,
  type SubscriptionCard,
} from "./subscription";

type Svc = SupabaseClient<Database>;
type Period = { start: string; end: string };
type Amounts = ReturnType<typeof invoiceAmounts>;

type PizzeriaIdentity = { id: string; name: string; email: string; ownerId: string | null; isDemo: boolean };

async function loadPizzeria(svc: Svc, pizzeriaId: string): Promise<PizzeriaIdentity | null> {
  const { data } = await svc.from("pizzeria").select("id, name, email, owner_id, is_demo").eq("id", pizzeriaId).maybeSingle();
  if (!data) return null;
  return { id: data.id, name: data.name, email: data.email || "", ownerId: data.owner_id, isDemo: !!data.is_demo };
}

/** L'adresse où écrire au patron : celle de son compte, à défaut celle de l'établissement. */
async function ownerEmail(svc: Svc, pz: PizzeriaIdentity): Promise<string | null> {
  if (pz.ownerId) {
    try {
      const { data } = await svc.auth.admin.getUserById(pz.ownerId);
      if (data?.user?.email) return data.user.email;
    } catch {
      /* on retombe sur l'email de l'établissement */
    }
  }
  return pz.email || null;
}

/** Le taux de TVA appliqué aux factures (env SUBSCRIPTION_VAT_RATE ; vide = franchise en base). */
export function currentVatRate(): number {
  return vatRate(process.env.SUBSCRIPTION_VAT_RATE);
}

const subscriptionUrl = () => `${platformBaseUrl()}/dashboard/abonnement`;
const invoiceUrl = (paymentId: string) => `${platformBaseUrl()}/dashboard/abonnement/facture/${paymentId}`;
const fmtMonth = (iso: string) => new Date(iso).toLocaleDateString("fr-FR", { month: "long", year: "numeric" });
const periodLabel = (p: Period) => `du ${fmtDay(p.start)} au ${fmtDay(p.end)}`;

async function clearPending(svc: Svc, pizzeriaId: string): Promise<void> {
  await svc
    .from("subscription")
    .update({ pending_intent_id: null, pending_intent_kind: null, pending_intent_at: null })
    .eq("pizzeria_id", pizzeriaId);
}

// ----------------------------------------------------------------------------
// 1. Enregistrer une carte (page hébergée Stancer)
// ----------------------------------------------------------------------------

export async function startCardSetup(
  pizzeriaId: string,
  kind: PendingIntentKind,
): Promise<{ ok: true; url: string } | { ok: false; error: string }> {
  if (!billingConfigured()) return { ok: false, error: "Le paiement de l'abonnement n'est pas encore ouvert — écris-nous, on s'en occupe." };
  const svc = createServiceClient();
  const [pz, sub] = await Promise.all([loadPizzeria(svc, pizzeriaId), ensureSubscription(pizzeriaId)]);
  if (!pz || !sub) return { ok: false, error: "Établissement introuvable." };

  // Un client Stancer par établissement, créé au premier passage. Sans lui,
  // rien n'est bloqué : la carte se rattache au paiement.
  let customerId = sub.stancerCustomerId;
  if (!customerId) {
    const created = await createCustomer({ name: pz.name, email: await ownerEmail(svc, pz), externalId: pizzeriaId });
    if (created.ok) {
      customerId = created.data.id;
      await svc.from("subscription").update({ stancer_customer_id: customerId }).eq("pizzeria_id", pizzeriaId);
    }
  }

  const amountCents = kind === "charge" ? invoiceAmounts(effectivePriceHtCents(sub), currentVatRate()).totalCents : CARD_CHECK_CENTS;
  const description = kind === "charge" ? `Forneria — abonnement ${pz.name}` : "Forneria — empreinte carte (non débitée)";
  const intent = await createPaymentIntent({
    amountCents,
    description,
    orderId: pizzeriaId,
    customerId,
    returnUrl: `${platformBaseUrl()}/dashboard/abonnement/retour`,
    capture: kind === "charge",
  });
  if (!intent.ok) return { ok: false, error: `Stancer n'a pas pu ouvrir le paiement : ${intent.error}` };

  await svc
    .from("subscription")
    .update({ pending_intent_id: intent.data.id, pending_intent_kind: kind, pending_intent_at: new Date().toISOString() })
    .eq("pizzeria_id", pizzeriaId);
  return { ok: true, url: intent.data.url };
}

// ----------------------------------------------------------------------------
// 2. Au retour de Stancer
// ----------------------------------------------------------------------------

export type ReturnOutcome = "paid" | "card_saved" | "pending" | "failed" | "none";

/**
 * Relit l'intent en suspens chez Stancer et en tire les conséquences.
 * Idempotent : une fois résolu, l'intent n'est plus « pending » et un second
 * passage rend « none ».
 */
export async function resolvePendingIntent(pizzeriaId: string, now = new Date()): Promise<{ outcome: ReturnOutcome; error?: string }> {
  const svc = createServiceClient();
  const sub = await getSubscription(pizzeriaId);
  if (!sub?.pendingIntent) return { outcome: "none" };
  const { id, kind } = sub.pendingIntent;

  const intent = await getPaymentIntent(id);
  if (!intent.ok) return { outcome: "pending", error: intent.error };
  const outcome = intentOutcome(intent.data);
  if (outcome === "pending") return { outcome: "pending" };
  if (outcome === "failed") {
    await clearPending(svc, pizzeriaId);
    return { outcome: "failed" };
  }

  // Le payeur est passé : le paiement, et la carte qu'il a tokenisée.
  let payment: Payment | null = null;
  if (intent.data.payment) {
    const p = await getPayment(intent.data.payment);
    if (p.ok) payment = p.data;
  }
  let card: CardInfo | null = payment?.card ?? null;
  const cardId = card?.id ?? intent.data.card ?? null;
  if (!card && cardId) {
    const c = await getCard(cardId);
    if (c.ok) card = c.data;
  }
  if (!cardId) {
    await clearPending(svc, pizzeriaId);
    return { outcome: "failed", error: "Aucune carte renvoyée par Stancer." };
  }
  // Une empreinte doit être autorisée ; un règlement, abouti.
  const settled = payment ? (kind === "charge" ? paymentSucceeded(payment) : paymentAuthorized(payment)) : true;
  if (!settled) {
    await clearPending(svc, pizzeriaId);
    return { outcome: "failed", error: `Paiement ${payment?.status ?? "sans statut"}.` };
  }

  const saved: SubscriptionCard = { brand: card?.brand || "", last4: card?.last4 || "", expMonth: card?.exp_month ?? null, expYear: card?.exp_year ?? null };
  const customerFromPayment = typeof payment?.customer === "string" ? payment.customer : (payment?.customer?.id ?? null);
  await svc
    .from("subscription")
    .update({
      stancer_card_id: cardId,
      card_brand: saved.brand || null,
      card_last4: saved.last4 || null,
      card_exp_month: saved.expMonth,
      card_exp_year: saved.expYear,
      card_added_at: now.toISOString(),
      stancer_customer_id: sub.stancerCustomerId ?? customerFromPayment ?? intent.data.customer ?? null,
      charge_attempts: 0,
      next_charge_at: null,
      last_charge_error: null,
      pending_intent_id: null,
      pending_intent_kind: null,
      pending_intent_at: null,
    })
    .eq("pizzeria_id", pizzeriaId);

  const fresh = await getSubscription(pizzeriaId);
  const pz = await loadPizzeria(svc, pizzeriaId);
  if (!fresh) return { outcome: "failed", error: "Abonnement introuvable." };

  if (kind === "charge") {
    const period = nextBillingPeriod(fresh, now);
    const rate = currentVatRate();
    const amounts = invoiceAmounts(effectivePriceHtCents(fresh), rate);
    const paymentId = await recordPaidPayment(svc, {
      pizzeriaId,
      period,
      amounts,
      rate,
      stancerPaymentId: payment?.id ?? null,
      intentId: id,
      card: saved,
      now,
    });
    await activate(svc, fresh, period, now);
    if (pz) await notifyReceipt(svc, pz, { paymentId, amounts, period, card: saved });
    return { outcome: "paid" };
  }

  // Empreinte : on libère le montant bloqué. Sans conséquence si ça échoue,
  // l'autorisation expire d'elle-même.
  await deletePaymentIntent(id);

  // Un mois est dû (essai fini, impayé, résiliation échue) : on le prélève
  // tout de suite avec la carte qui vient d'être enregistrée.
  if (computeAccess(fresh, now).chargeDue) {
    const charged = await chargeSubscription(fresh, now);
    return charged.ok ? { outcome: "paid" } : { outcome: "card_saved", error: charged.error };
  }

  if (pz) {
    const to = await ownerEmail(svc, pz);
    const firstCharge = fresh.status === "trialing" ? fresh.trialEnd : fresh.currentPeriodEnd;
    if (to) {
      await sendEmail({
        to,
        ...subscriptionCardSavedEmail({
          pizzeriaName: pz.name,
          cardLabel: cardLabel(saved),
          firstChargeLabel: firstCharge ? fmtDay(firstCharge) : null,
          priceLabel: euros(invoiceAmounts(effectivePriceHtCents(fresh), currentVatRate()).totalCents),
          url: subscriptionUrl(),
        }),
      });
    }
  }
  return { outcome: "card_saved" };
}

// ----------------------------------------------------------------------------
// 3. Prélever la carte enregistrée
// ----------------------------------------------------------------------------

export type ChargeResult = { ok: true; paymentId: string } | { ok: false; error: string };

export async function chargeSubscription(sub: Subscription, now = new Date()): Promise<ChargeResult> {
  if (!billingConfigured()) return { ok: false, error: "Le paiement de l'abonnement n'est pas encore ouvert." };
  if (!sub.stancerCardId) return { ok: false, error: "Aucune carte enregistrée." };
  const svc = createServiceClient();
  const pz = await loadPizzeria(svc, sub.pizzeriaId);
  if (!pz) return { ok: false, error: "Établissement introuvable." };

  // Une tentative encore en vol (double clic, cron concurrent) : on ne double pas.
  const { data: inflight } = await svc
    .from("subscription_payment")
    .select("id")
    .eq("pizzeria_id", sub.pizzeriaId)
    .eq("status", "pending")
    .gte("created_at", new Date(now.getTime() - 10 * 60_000).toISOString())
    .limit(1);
  if (inflight && inflight.length > 0) return { ok: false, error: "Un prélèvement est déjà en cours, patiente une minute." };

  const period = nextBillingPeriod(sub, now);
  const rate = currentVatRate();
  const amounts = invoiceAmounts(effectivePriceHtCents(sub), rate);
  const { data: row, error: insErr } = await svc
    .from("subscription_payment")
    .insert({
      pizzeria_id: sub.pizzeriaId,
      period_start: period.start,
      period_end: period.end,
      amount_ht_cents: amounts.htCents,
      vat_rate: rate,
      vat_cents: amounts.vatCents,
      total_cents: amounts.totalCents,
      status: "pending",
      card_brand: sub.card?.brand ?? null,
      card_last4: sub.card?.last4 ?? null,
    })
    .select("id")
    .single();
  if (insErr || !row) return { ok: false, error: "Enregistrement du prélèvement impossible, réessaie." };

  const res = await chargeStoredCard({
    amountCents: amounts.totalCents,
    cardId: sub.stancerCardId,
    customerId: sub.stancerCustomerId,
    description: `Forneria — abonnement ${fmtMonth(period.start)}`,
    orderId: sub.pizzeriaId,
    uniqueId: row.id,
  });

  if (res.ok) {
    const { data: invoiceNo } = await svc.rpc("next_subscription_invoice_no");
    await svc
      .from("subscription_payment")
      .update({
        status: "paid",
        stancer_payment_id: res.payment.id,
        invoice_no: invoiceNo ?? null,
        paid_at: now.toISOString(),
        card_brand: res.payment.card?.brand ?? sub.card?.brand ?? null,
        card_last4: res.payment.card?.last4 ?? sub.card?.last4 ?? null,
      })
      .eq("id", row.id);
    await activate(svc, sub, period, now);
    await notifyReceipt(svc, pz, { paymentId: row.id, amounts, period, card: sub.card });
    return { ok: true, paymentId: row.id };
  }

  await svc.from("subscription_payment").update({ status: "failed", error: res.error }).eq("id", row.id);

  // Stancer injoignable ou en erreur : ce n'est pas la carte, on ne compte pas
  // la tentative — le cron repassera demain.
  if (!res.declined) return { ok: false, error: `Le prélèvement n'a pas pu être tenté : ${res.error}` };

  const attempts = sub.chargeAttempts + 1;
  const last = attempts >= MAX_CHARGE_ATTEMPTS;
  const nextAt = last ? null : new Date(now.getTime() + RETRY_AFTER_DAYS * DAY_MS).toISOString();
  await svc
    .from("subscription")
    .update({ status: "past_due", charge_attempts: attempts, next_charge_at: nextAt, last_charge_error: res.error })
    .eq("pizzeria_id", sub.pizzeriaId);

  const to = await ownerEmail(svc, pz);
  if (to) {
    await sendEmail({
      to,
      ...subscriptionChargeFailedEmail({
        pizzeriaName: pz.name,
        totalLabel: euros(amounts.totalCents),
        retryLabel: nextAt ? fmtDay(nextAt) : null,
        lastAttempt: last,
        updateUrl: subscriptionUrl(),
      }),
    });
  }
  if (last) {
    await sendEmail({
      to: platformInbox(),
      ...platformNoteEmail({
        subject: `Impayé : ${pz.name}`,
        lines: [
          `${MAX_CHARGE_ATTEMPTS} prélèvements refusés pour ${pz.name} (${euros(amounts.totalCents)}).`,
          `Dernière erreur : ${res.error}`,
          "Le back-office est fermé jusqu'à une nouvelle carte.",
        ],
      }),
    });
  }
  return { ok: false, error: "Ta banque a refusé le prélèvement." };
}

async function recordPaidPayment(
  svc: Svc,
  input: {
    pizzeriaId: string;
    period: Period;
    amounts: Amounts;
    rate: number;
    stancerPaymentId: string | null;
    intentId: string;
    card: SubscriptionCard;
    now: Date;
  },
): Promise<string> {
  const { data: invoiceNo } = await svc.rpc("next_subscription_invoice_no");
  const { data } = await svc
    .from("subscription_payment")
    .insert({
      pizzeria_id: input.pizzeriaId,
      period_start: input.period.start,
      period_end: input.period.end,
      amount_ht_cents: input.amounts.htCents,
      vat_rate: input.rate,
      vat_cents: input.amounts.vatCents,
      total_cents: input.amounts.totalCents,
      status: "paid",
      stancer_intent_id: input.intentId,
      stancer_payment_id: input.stancerPaymentId,
      card_brand: input.card.brand || null,
      card_last4: input.card.last4 || null,
      invoice_no: invoiceNo ?? null,
      paid_at: input.now.toISOString(),
    })
    .select("id")
    .single();
  return data?.id ?? "";
}

/** Le mois est réglé : accès ouvert jusqu'à la fin de la période. */
async function activate(svc: Svc, sub: Subscription, period: Period, now: Date): Promise<void> {
  void now;
  await svc
    .from("subscription")
    .update({
      status: "active",
      started_at: sub.startedAt ?? period.start,
      current_period_end: period.end,
      charge_attempts: 0,
      next_charge_at: null,
      last_charge_error: null,
      canceled_at: null,
      cancel_requested_at: null,
    })
    .eq("pizzeria_id", sub.pizzeriaId);
}

async function notifyReceipt(
  svc: Svc,
  pz: PizzeriaIdentity,
  input: { paymentId: string; amounts: Amounts; period: Period; card: SubscriptionCard | null },
): Promise<void> {
  const to = await ownerEmail(svc, pz);
  if (to) {
    await sendEmail({
      to,
      ...subscriptionReceiptEmail({
        pizzeriaName: pz.name,
        totalLabel: euros(input.amounts.totalCents),
        periodLabel: periodLabel(input.period),
        invoiceUrl: input.paymentId ? invoiceUrl(input.paymentId) : subscriptionUrl(),
        cardLabel: cardLabel(input.card),
      }),
    });
  }
  await sendEmail({
    to: platformInbox(),
    ...platformNoteEmail({
      subject: `Abonnement encaissé : ${pz.name}`,
      lines: [`${euros(input.amounts.totalCents)} — période ${periodLabel(input.period)}.`],
    }),
  });
}

// ----------------------------------------------------------------------------
// 4. Résilier, reprendre
// ----------------------------------------------------------------------------

/** Sans engagement : l'accès court jusqu'à la fin de la période payée, puis se ferme. */
export async function requestCancel(pizzeriaId: string, now = new Date()): Promise<{ ok: true } | { ok: false; error: string }> {
  const svc = createServiceClient();
  const sub = await getSubscription(pizzeriaId);
  if (!sub) return { ok: false, error: "Aucun abonnement." };
  if (sub.status === "canceled") return { ok: true };
  if (sub.status === "past_due") {
    // Rien n'est dû (sans engagement) : effet immédiat.
    await svc.from("subscription").update({ status: "canceled", canceled_at: now.toISOString(), cancel_requested_at: now.toISOString() }).eq("pizzeria_id", pizzeriaId);
    return { ok: true };
  }
  await svc.from("subscription").update({ cancel_requested_at: now.toISOString() }).eq("pizzeria_id", pizzeriaId);
  return { ok: true };
}

/** Annule une résiliation pas encore effective (ou rouvre une période encore payée). */
export async function resumeSubscription(pizzeriaId: string, now = new Date()): Promise<{ ok: true } | { ok: false; error: string }> {
  const svc = createServiceClient();
  const sub = await getSubscription(pizzeriaId);
  if (!sub) return { ok: false, error: "Aucun abonnement." };
  if (sub.status === "canceled") {
    if (!sub.currentPeriodEnd || Date.parse(sub.currentPeriodEnd) <= now.getTime()) {
      return { ok: false, error: "La période payée est terminée : règle le mois pour reprendre." };
    }
    await svc.from("subscription").update({ status: "active", canceled_at: null, cancel_requested_at: null }).eq("pizzeria_id", pizzeriaId);
    return { ok: true };
  }
  await svc.from("subscription").update({ cancel_requested_at: null }).eq("pizzeria_id", pizzeriaId);
  return { ok: true };
}

// ----------------------------------------------------------------------------
// 5. La passe quotidienne (cron)
// ----------------------------------------------------------------------------

export type BillingPassReport = {
  pendingResolved: number;
  charged: number;
  failed: number;
  canceled: number;
  reminded: number;
  billing: "on" | "off";
};

type JoinedRow = Database["public"]["Tables"]["subscription"]["Row"] & {
  pizzeria: { is_demo: boolean | null; name: string; email: string; owner_id: string | null } | null;
};

export async function runBillingPass(now = new Date()): Promise<BillingPassReport> {
  const svc = createServiceClient();
  const report: BillingPassReport = { pendingResolved: 0, charged: 0, failed: 0, canceled: 0, reminded: 0, billing: billingConfigured() ? "on" : "off" };

  if (report.billing === "on") {
    // a. Intents laissés en suspens : le pizzaiolo a payé puis fermé l'onglet
    //    sans repasser par la page de retour. Au-delà d'un jour sans issue,
    //    on lâche l'intent (il a expiré chez Stancer).
    const { data: pend } = await svc
      .from("subscription")
      .select("pizzeria_id, pending_intent_at")
      .not("pending_intent_id", "is", null)
      .lt("pending_intent_at", new Date(now.getTime() - 2 * 60_000).toISOString())
      .limit(50);
    for (const row of pend ?? []) {
      const r = await resolvePendingIntent(row.pizzeria_id, now);
      if (r.outcome === "pending") {
        if (row.pending_intent_at && now.getTime() - Date.parse(row.pending_intent_at) > DAY_MS) await clearPending(svc, row.pizzeria_id);
      } else {
        report.pendingResolved++;
      }
    }

    // b. Prélèvements dus (fin d'essai, fin de période, nouvelle tentative).
    const { data: due } = await svc
      .from("subscription")
      .select("*, pizzeria!inner(is_demo, name, email, owner_id)")
      .not("stancer_card_id", "is", null)
      .in("status", ["trialing", "active", "past_due"])
      .is("cancel_requested_at", null)
      .limit(200);
    for (const row of (due ?? []) as JoinedRow[]) {
      if (row.pizzeria?.is_demo) continue;
      const sub = mapSubscription(row);
      if (!isPaymentDue(sub, now)) continue;
      const res = await chargeSubscription(sub, now);
      if (res.ok) report.charged++;
      else report.failed++;
    }
  }

  // c. Résiliations qui prennent effet.
  const { data: cancels } = await svc
    .from("subscription")
    .select("*")
    .not("cancel_requested_at", "is", null)
    .in("status", ["trialing", "active"])
    .limit(100);
  for (const row of cancels ?? []) {
    const sub = mapSubscription(row);
    if (!cancellationDue(sub, now)) continue;
    await svc.from("subscription").update({ status: "canceled", canceled_at: now.toISOString() }).eq("pizzeria_id", sub.pizzeriaId);
    report.canceled++;
  }

  // d. Rappel de fin d'essai (J-3, une fois). Les essais terminés depuis plus
  //    d'une semaine ne reçoivent rien : le mur parle de lui-même.
  const { data: trials } = await svc
    .from("subscription")
    .select("*, pizzeria!inner(is_demo, name, email, owner_id)")
    .eq("status", "trialing")
    .is("stancer_card_id", null)
    .is("trial_reminder_sent_at", null)
    .lte("trial_end", new Date(now.getTime() + TRIAL_REMINDER_DAYS * DAY_MS).toISOString())
    .gte("trial_end", new Date(now.getTime() - 7 * DAY_MS).toISOString())
    .limit(100);
  for (const row of (trials ?? []) as JoinedRow[]) {
    if (row.pizzeria?.is_demo || !row.pizzeria) continue;
    const sub = mapSubscription(row);
    if (!trialReminderDue(sub, now) || !sub.trialEnd) continue;
    const pz: PizzeriaIdentity = { id: sub.pizzeriaId, name: row.pizzeria.name, email: row.pizzeria.email || "", ownerId: row.pizzeria.owner_id, isDemo: false };
    const to = await ownerEmail(svc, pz);
    if (to) {
      await sendEmail({
        to,
        ...subscriptionTrialReminderEmail({
          pizzeriaName: pz.name,
          daysLeft: daysUntil(sub.trialEnd, now),
          trialEndLabel: fmtDay(sub.trialEnd),
          priceLabel: euros(invoiceAmounts(effectivePriceHtCents(sub), currentVatRate()).totalCents),
          url: subscriptionUrl(),
        }),
      });
    }
    await svc.from("subscription").update({ trial_reminder_sent_at: now.toISOString() }).eq("pizzeria_id", sub.pizzeriaId);
    report.reminded++;
  }

  return report;
}
