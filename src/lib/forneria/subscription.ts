/**
 * Forneria — l'abonnement, côté règles.
 *
 * Une pizzeria essaie Forneria 14 jours sans carte. Ensuite, 79 € HT par mois,
 * sans engagement, prélevés sur la carte qu'elle a enregistrée chez Stancer —
 * sur le compte Stancer de la PLATEFORME, pas le sien (le sien encaisse ses
 * propres clients, cf. stancer.ts). Ce module dit, à partir d'une ligne
 * subscription et de l'heure qu'il est, dans quelle phase est l'établissement
 * et si le back-office doit se fermer : c'est le mur de section-gate.ts.
 *
 * Trois façons de se retrouver derrière le mur : l'essai est fini sans carte,
 * trois prélèvements ont été refusés (ou la période payée est dépassée depuis
 * plus d'une semaine), la résiliation a pris effet. Dans tous les cas la sortie
 * est la même : régler le mois en cours sur /dashboard/abonnement.
 *
 * Module PUR (ni "use client" ni server-only) : lu par le dashboard, les
 * server actions, le cron et les tests — même posture que sections.ts.
 */
import type { SubscriptionStatus } from "./crm-stages";

/** La durée d'essai annoncée partout ailleurs — landing, FAQ, JSON-LD, courrier. */
export const TRIAL_DAYS = 14;
/** Le prix, hors taxes, de la formule unique. */
export const MONTHLY_PRICE_HT = 79;
export const MONTHLY_PRICE_HT_CENTS = MONTHLY_PRICE_HT * 100;
/** L'empreinte carte (autorisation non capturée) qui enregistre la carte pendant l'essai. */
export const CARD_CHECK_CENTS = 100;
/** Après la fin d'une période payée, le temps laissé au prélèvement avant de fermer. */
export const PAST_DUE_GRACE_DAYS = 7;
/** Tentatives de prélèvement avant de fermer l'accès. */
export const MAX_CHARGE_ATTEMPTS = 3;
export const RETRY_AFTER_DAYS = 3;
/** Le rappel « ton essai se termine » part à J-3. */
export const TRIAL_REMINDER_DAYS = 3;
export const DAY_MS = 86_400_000;

export type PendingIntentKind = "verify" | "charge";

export type SubscriptionCard = { brand: string; last4: string; expMonth: number | null; expYear: number | null };

export type Subscription = {
  pizzeriaId: string;
  status: SubscriptionStatus;
  monthlyPrice: number;
  trialStart: string | null;
  trialEnd: string | null;
  startedAt: string | null;
  canceledAt: string | null;
  currentPeriodEnd: string | null;
  cancelRequestedAt: string | null;
  stancerCustomerId: string | null;
  stancerCardId: string | null;
  card: SubscriptionCard | null;
  cardAddedAt: string | null;
  chargeAttempts: number;
  nextChargeAt: string | null;
  lastChargeError: string | null;
  trialReminderSentAt: string | null;
  pendingIntent: { id: string; kind: PendingIntentKind; at: string } | null;
};

export type AccessPhase = "exempt" | "trial" | "trial_ended" | "active" | "past_due" | "ending" | "locked";
export type LockReason = "trial_ended" | "past_due" | "canceled";

export type SubscriptionAccess = {
  phase: AccessPhase;
  /** Le back-office se ferme derrière /dashboard/abonnement. */
  locked: boolean;
  /** Pourquoi il est (ou sera) fermé — posé aussi en past_due, avant le verrou. */
  reason: LockReason | null;
  /** Jours restants de la phase en cours (essai, période payée, délai de grâce) ; null = sans fin. */
  daysLeft: number | null;
  /** Fin de la phase en cours (ISO). */
  until: string | null;
  hasCard: boolean;
  /** Un mois est dû maintenant : enregistrer une carte doit aussi le régler. */
  chargeDue: boolean;
};

const NONE = { reason: null, daysLeft: null, until: null, chargeDue: false } as const;

/** Jours entiers d'ici à `iso` (arrondi au-dessus : « encore 1 jour » jusqu'à la dernière heure). */
export function daysUntil(iso: string, now: Date): number {
  return Math.ceil((Date.parse(iso) - now.getTime()) / DAY_MS);
}

/**
 * Dans quelle phase est l'établissement, et faut-il fermer. `exempt` = démo ou
 * admin plateforme : jamais de mur. Sans ligne d'abonnement (compte d'avant la
 * facturation, ligne pas encore créée), on se comporte comme en début d'essai —
 * c'est ensureSubscription() qui pose la ligne, avec l'essai à partir de là.
 */
export function computeAccess(sub: Subscription | null, now: Date, exempt = false): SubscriptionAccess {
  if (exempt) return { phase: "exempt", locked: false, hasCard: !!sub?.stancerCardId, ...NONE };
  if (!sub) return { phase: "trial", locked: false, hasCard: false, ...NONE, daysLeft: TRIAL_DAYS };

  const hasCard = !!sub.stancerCardId;
  const t = now.getTime();
  const grace = PAST_DUE_GRACE_DAYS * DAY_MS;
  const graceEnd = (end: number) => new Date(end + grace).toISOString();

  switch (sub.status) {
    case "trialing": {
      const end = sub.trialEnd ? Date.parse(sub.trialEnd) : null;
      if (end === null || end > t) {
        return { phase: "trial", locked: false, reason: null, daysLeft: end === null ? null : daysUntil(sub.trialEnd!, now), until: sub.trialEnd, hasCard, chargeDue: false };
      }
      // Essai terminé, mais une période déjà réglée court encore (statut remis
      // en essai à la main depuis l'onglet Ventes) : l'argent a été encaissé,
      // l'accès reste ouvert jusqu'à sa fin.
      if (sub.currentPeriodEnd && Date.parse(sub.currentPeriodEnd) > t) {
        return { phase: "active", locked: false, reason: null, daysLeft: daysUntil(sub.currentPeriodEnd, now), until: sub.currentPeriodEnd, hasCard, chargeDue: false };
      }
      // Essai terminé. Avec une carte, le prélèvement tombe (cron, ou retour de
      // la page Stancer) : on laisse le délai de grâce. Sans carte, le mur.
      if (hasCard && end + grace > t) {
        return { phase: "trial_ended", locked: false, reason: null, daysLeft: daysUntil(graceEnd(end), now), until: sub.trialEnd, hasCard, chargeDue: true };
      }
      return { phase: "locked", locked: true, reason: "trial_ended", daysLeft: 0, until: sub.trialEnd, hasCard, chargeDue: true };
    }
    case "active": {
      const end = sub.currentPeriodEnd ? Date.parse(sub.currentPeriodEnd) : null;
      if (sub.cancelRequestedAt) {
        if (end === null || end > t) {
          return { phase: "ending", locked: false, reason: null, daysLeft: end === null ? null : daysUntil(sub.currentPeriodEnd!, now), until: sub.currentPeriodEnd, hasCard, chargeDue: false };
        }
        return { phase: "locked", locked: true, reason: "canceled", daysLeft: 0, until: sub.currentPeriodEnd, hasCard, chargeDue: true };
      }
      // Sans fin de période : abonnement posé à la main par l'admin (offert,
      // réglé par virement…) — jamais de mur.
      if (end === null) return { phase: "active", locked: false, reason: null, daysLeft: null, until: null, hasCard, chargeDue: false };
      if (end > t) return { phase: "active", locked: false, reason: null, daysLeft: daysUntil(sub.currentPeriodEnd!, now), until: sub.currentPeriodEnd, hasCard, chargeDue: false };
      // Période dépassée sans renouvellement enregistré (cron en retard) : grâce.
      if (end + grace > t) return { phase: "active", locked: false, reason: null, daysLeft: daysUntil(graceEnd(end), now), until: sub.currentPeriodEnd, hasCard, chargeDue: true };
      return { phase: "locked", locked: true, reason: "past_due", daysLeft: 0, until: sub.currentPeriodEnd, hasCard, chargeDue: true };
    }
    case "past_due": {
      const untilIso = sub.currentPeriodEnd ?? sub.trialEnd;
      const end = untilIso ? Date.parse(untilIso) : null;
      const exhausted = sub.chargeAttempts >= MAX_CHARGE_ATTEMPTS;
      const lapsed = end !== null && end + grace <= t;
      if (!hasCard || exhausted || lapsed) {
        return { phase: "locked", locked: true, reason: "past_due", daysLeft: 0, until: untilIso, hasCard, chargeDue: true };
      }
      return { phase: "past_due", locked: false, reason: "past_due", daysLeft: end === null ? null : daysUntil(graceEnd(end), now), until: untilIso, hasCard, chargeDue: true };
    }
    case "canceled": {
      const end = sub.currentPeriodEnd ? Date.parse(sub.currentPeriodEnd) : null;
      if (end !== null && end > t) {
        return { phase: "ending", locked: false, reason: null, daysLeft: daysUntil(sub.currentPeriodEnd!, now), until: sub.currentPeriodEnd, hasCard, chargeDue: false };
      }
      return { phase: "locked", locked: true, reason: "canceled", daysLeft: 0, until: sub.currentPeriodEnd, hasCard, chargeDue: true };
    }
  }
}

/** `iso` + n mois, en gardant le jour du mois (le 31 janvier + 1 mois = 28/29 février). */
export function addMonthsIso(iso: string, months: number): string {
  const d = new Date(iso);
  const day = d.getUTCDate();
  const target = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + months, 1, d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds(), d.getUTCMilliseconds()));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(day, lastDay));
  return target.toISOString();
}

/**
 * L'offre gratuite d'un lien d'invitation de prospection, en mois — réglée
 * carte par carte dans le CRM. 0,5 = les TRIAL_DAYS jours de l'essai standard
 * (un demi-mois calendaire ne tombe jamais juste) ; sinon des mois pleins, 12
 * au plus. La base porte la même contrainte (prospect_invite.trial_months).
 */
export const STANDARD_TRIAL_MONTHS = 0.5;
/**
 * L'offre d'un nouveau lien d'invitation. Phase partenaires (septembre 2026) :
 * 1 an offert aux premières pizzerias qui font tourner Forneria. Quand la
 * solution se vendra, repasser à STANDARD_TRIAL_MONTHS (14 jours) — les liens
 * déjà émis gardent leur offre. L'inscription directe (landing) reste à
 * TRIAL_DAYS dans tous les cas.
 */
export const PROSPECT_OFFER_MONTHS = 12;
/** Les durées proposées dans le CRM. */
export const TRIAL_OFFER_MONTHS = [0.5, 1, 3, 12] as const;

export function isTrialMonths(n: number): boolean {
  return n === 0.5 || (Number.isInteger(n) && n >= 1 && n <= 12);
}

/** Valeur lue en base (numeric) → une durée valide, l'offre des liens à défaut. */
export function normalizeTrialMonths(raw: unknown): number {
  const n = Number(raw);
  return isTrialMonths(n) ? n : PROSPECT_OFFER_MONTHS;
}

/** Fin de l'essai d'une offre de `months` mois démarrée à `startIso` — le jour où le mur tombe sans carte. */
export function trialEndIso(startIso: string, months: number): string {
  if (months === 0.5) return new Date(Date.parse(startIso) + TRIAL_DAYS * DAY_MS).toISOString();
  return addMonthsIso(startIso, months);
}

/** « 14 jours », « 1 mois », « 3 mois », « 1 an ». */
export function trialOfferLabel(months: number): string {
  if (months === 0.5) return `${TRIAL_DAYS} jours`;
  if (months === 12) return "1 an";
  return `${months} mois`;
}

/** « 14 jours gratuits », « 1 mois gratuit », « 3 mois gratuits », « 1 an gratuit ». */
export function trialOfferFree(months: number): string {
  const plural = months === 0.5 || (months > 1 && months < 12);
  return `${trialOfferLabel(months)} gratuit${plural ? "s" : ""}`;
}

/**
 * La durée de l'essai d'un abonnement, dite comme l'offre qui l'a ouvert
 * (« 14 jours », « 1 mois », « 1 an ») : le mur ne doit pas annoncer 14 jours
 * à qui en a eu un an. Dates retouchées à la main dans l'onglet Ventes : le
 * nombre de jours.
 */
export function trialLengthLabel(trialStart: string | null, trialEnd: string | null): string {
  if (!trialStart || !trialEnd) return trialOfferLabel(STANDARD_TRIAL_MONTHS);
  const start = Date.parse(trialStart);
  const days = Math.round((Date.parse(trialEnd) - start) / DAY_MS);
  if (days === TRIAL_DAYS) return trialOfferLabel(0.5);
  for (let m = 1; m <= 12; m++) {
    if (Math.round((Date.parse(addMonthsIso(trialStart, m)) - start) / DAY_MS) === days) return trialOfferLabel(m);
  }
  return `${days} jour${days > 1 ? "s" : ""}`;
}

/**
 * La période que couvre le prochain prélèvement. Un renouvellement dans les
 * temps enchaîne sur la période précédente (pas de trou, pas de jour payé deux
 * fois) ; en retard — mur franchi, réactivation après résiliation — le mois
 * démarre aujourd'hui : le pizzaiolo ne paie pas des jours où il était dehors.
 */
export function nextBillingPeriod(sub: Subscription, now: Date): { start: string; end: string } {
  const t = now.getTime();
  const grace = PAST_DUE_GRACE_DAYS * DAY_MS;
  // L'ancre est la DERNIÈRE date déjà couverte, essai ou période payée, quel
  // que soit le statut : un statut remis en « Essai » à la main après un
  // paiement ne doit jamais refacturer une période déjà réglée.
  const covered = [sub.trialEnd, sub.currentPeriodEnd].filter((d): d is string => !!d).map((d) => Date.parse(d));
  const anchor = covered.length > 0 ? Math.max(...covered) : null;
  const start = anchor !== null && t - anchor < grace ? anchor : t;
  const startIso = new Date(start).toISOString();
  return { start: startIso, end: addMonthsIso(startIso, 1) };
}

/** Un prélèvement automatique est-il dû ? (cron) */
export function isPaymentDue(sub: Subscription, now: Date): boolean {
  if (!sub.stancerCardId || sub.cancelRequestedAt) return false;
  const t = now.getTime();
  // Une période payée court encore : rien n'est dû, quel que soit le statut.
  if (sub.currentPeriodEnd && Date.parse(sub.currentPeriodEnd) > t) return false;
  // Un règlement sur la page Stancer est en cours : on ne double pas.
  if (sub.pendingIntent?.kind === "charge" && t - Date.parse(sub.pendingIntent.at) < DAY_MS) return false;
  switch (sub.status) {
    case "trialing":
      return !!sub.trialEnd && Date.parse(sub.trialEnd) <= t;
    case "active":
      return !!sub.currentPeriodEnd && Date.parse(sub.currentPeriodEnd) <= t;
    case "past_due":
      return sub.chargeAttempts < MAX_CHARGE_ATTEMPTS && (!sub.nextChargeAt || Date.parse(sub.nextChargeAt) <= t);
    default:
      return false;
  }
}

/** La résiliation demandée prend-elle effet maintenant ? (cron) */
export function cancellationDue(sub: Subscription, now: Date): boolean {
  if (!sub.cancelRequestedAt || (sub.status !== "active" && sub.status !== "trialing")) return false;
  const endIso = sub.currentPeriodEnd ?? sub.trialEnd;
  return !endIso || Date.parse(endIso) <= now.getTime();
}

/** Faut-il envoyer le rappel de fin d'essai ? (cron, une seule fois) */
export function trialReminderDue(sub: Subscription, now: Date): boolean {
  if (sub.status !== "trialing" || sub.stancerCardId || sub.trialReminderSentAt || !sub.trialEnd) return false;
  return Date.parse(sub.trialEnd) - now.getTime() <= TRIAL_REMINDER_DAYS * DAY_MS;
}

/** Le prix appliqué : celui saisi par l'admin s'il y en a un, sinon la formule unique. */
export function effectivePriceHtCents(sub: Subscription | null): number {
  return sub && sub.monthlyPrice > 0 ? Math.round(sub.monthlyPrice * 100) : MONTHLY_PRICE_HT_CENTS;
}

/**
 * Taux de TVA lu de l'env (SUBSCRIPTION_VAT_RATE) : « 0.2 » ou « 20 » → 0,2 ;
 * vide ou invalide → 0 (franchise en base, art. 293 B du CGI).
 */
export function vatRate(raw: string | undefined | null): number {
  const n = Number(String(raw ?? "").replace(",", ".").trim());
  if (!Number.isFinite(n) || n <= 0) return 0;
  const rate = n > 1 ? n / 100 : n;
  return Math.min(rate, 1);
}

export function invoiceAmounts(htCents: number, rate: number): { htCents: number; vatCents: number; totalCents: number } {
  const vatCents = Math.round(htCents * rate);
  return { htCents, vatCents, totalCents: htCents + vatCents };
}

export function vatMention(rate: number): string {
  if (rate <= 0) return "TVA non applicable, art. 293 B du CGI";
  return `TVA ${(rate * 100).toLocaleString("fr-FR")} %`;
}

/** « 79,00 € » — montants en centimes. */
export function euros(cents: number): string {
  return (cents / 100).toLocaleString("fr-FR", { style: "currency", currency: "EUR" });
}

/** « 14 septembre 2026 » */
export function fmtDay(iso: string): string {
  return new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });
}

export function cardLabel(card: SubscriptionCard | null): string {
  if (!card) return "Aucune carte";
  const brand = card.brand ? card.brand.charAt(0).toUpperCase() + card.brand.slice(1) : "Carte";
  return `${brand} •••• ${card.last4}`;
}

/** Ce que voit le pizzaiolo : HT, TTC et la mention de TVA. */
export function pricingLabels(sub: Subscription | null, rate: number): { htLabel: string; totalLabel: string; vatMention: string; vatRate: number } {
  const amounts = invoiceAmounts(effectivePriceHtCents(sub), rate);
  return { htLabel: euros(amounts.htCents), totalLabel: euros(amounts.totalCents), vatMention: vatMention(rate), vatRate: rate };
}
