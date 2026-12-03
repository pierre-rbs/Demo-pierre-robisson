/**
 * Forneria — CRM de prospection : étapes du kanban, méthodes de contact et
 * types partagés. Pas de `server-only` : importé aussi par les client
 * components (colonnes du kanban, labels des badges).
 */
import type { WeekSchedule } from "./types";

/**
 * Les étapes de la VENTE, pas les gestes : où en est la conversation. « Site
 * démo créé » et « Courrier envoyé » en étaient jusqu'au 25/09/2026 (migration
 * 20260925150000) — une démo se monte à tout moment, un courrier est un contact
 * parmi d'autres : les deux se lisent désormais dans le journal de la carte.
 */
export const PROSPECT_STAGES = [
  { value: "a_prospecter", label: "À prospecter" },
  { value: "relance", label: "Relance / contact" },
  { value: "discussion", label: "En discussion" },
  { value: "gagne", label: "Gagné" },
  { value: "perdu", label: "Perdu" },
] as const;
export type ProspectStage = (typeof PROSPECT_STAGES)[number]["value"];

export const CONTACT_METHODS = [
  { value: "courrier", label: "Courrier" },
  { value: "tel", label: "Téléphone" },
  { value: "visite", label: "Visite" },
  { value: "email", label: "Email" },
  { value: "instagram", label: "Instagram (DM)" },
] as const;
export type ContactMethod = (typeof CONTACT_METHODS)[number]["value"];

export type SubscriptionStatus = "trialing" | "active" | "past_due" | "canceled";

export const SUBSCRIPTION_STATUSES = [
  { value: "trialing", label: "Essai" },
  { value: "active", label: "Actif" },
  { value: "past_due", label: "Impayé" },
  { value: "canceled", label: "Résilié" },
] as const;

/** Carte du kanban : ligne prospect + infos jointes de la démo liée. */
export type ProspectRow = {
  id: string;
  name: string;
  city: string | null;
  address: string | null;
  /** Code postal (5 chiffres) — requis pour l'envoi postal du courrier. */
  postalCode: string | null;
  phone: string | null;
  email: string | null;
  notes: string | null;
  /** Site internet actuel du prospect (URL libre) — info de prospection, jamais copié vers la démo. */
  website: string | null;
  /** Food truck (et non pizzeria fixe) : les courriers PDF ajoutent le point
   * emplacements multiples / horaires par lieu / annonces de changement. */
  isFoodTruck: boolean;
  /** Type de resto (registre cuisines.ts) — copié vers la démo à sa création,
   * et décline les supports de prospection (PDF, emails). */
  cuisine: string;
  /** Horaires constatés du prospect — null = inconnus. Copiés vers la démo à sa création. */
  schedule: WeekSchedule | null;
  stage: ProspectStage;
  pizzeriaId: string | null;
  pizzeriaSlug: string | null;
  pizzeriaName: string | null;
  /** false = site fermé (prospect perdu) ; null si pas de démo liée. */
  pizzeriaPublished: boolean | null;
  /** Fiche Google Maps donnée à la création de la démo liée — null sinon. */
  googleMapsUrl: string | null;
  inviteUrl: string | null;
  /** Offre gratuite du lien d'invitation, en mois (0,5 = 14 jours) ; null = pas encore de lien. */
  inviteTrialMonths: number | null;
  lastContactAt: string | null;
  nextFollowupAt: string | null;
  position: number;
  createdAt: string;
  /** Témoignage affiché sur la page de vente — activable au cas par cas. */
  testimonialEnabled: boolean;
  testimonialMetric: string | null;
  testimonialMetricLabel: string | null;
  testimonialQuote: string | null;
  testimonialAuthor: string | null;
  /** Lien du nom de la pizzeria sur la landing — à défaut, le site démo lié publié. */
  testimonialUrl: string | null;
  testimonialLogoUrl: string | null;
  /** Token opaque du lien de désinscription inséré en pied des emails. */
  unsubscribeToken: string;
  /** Posé par /api/prospect/unsubscribe — ne plus recontacter par email. */
  unsubscribedAt: string | null;
  /** Chiffres du calcul de la lettre — null = moyennes du secteur (LETTER_DEFAULTS). */
  letterOrdersPerNight: number | null;
  letterNightsPerMonth: number | null;
  letterOnlineRatio: number | null;
  letterBasketUplift: number | null;
};

/** Types d'entrées du journal d'un prospect (onglets du panneau de détail).
 * kind 'reminder' = « tâche » dans l'UI (la valeur DB ne bouge pas). */
export const ENTRY_KINDS = [
  { value: "contact", label: "Contacts" },
  { value: "event", label: "Événements" },
  { value: "reminder", label: "Tâches" },
] as const;
export type ProspectEntryKind = (typeof ENTRY_KINDS)[number]["value"];

/** Issues prédéfinies d'un contact ou événement consigné depuis une tâche
 * (tentative d'appel, etc.) — liste modifiable ici, la colonne tag reste du
 * texte. */
export const EVENT_TAGS = ["NRP", "Répondeur", "À rappeler", "RDV pris", "Intéressé", "Pas intéressé"] as const;
export type EventTag = (typeof EVENT_TAGS)[number];

export type ProspectEntryRow = {
  id: string;
  kind: ProspectEntryKind;
  /** Méthode d'échange — contacts uniquement. */
  method: ContactMethod | null;
  note: string | null;
  /** Date de l'échange/de l'événement, ou d'échéance pour une tâche. */
  at: string;
  /** Tâche validée (null = à faire) — tâches uniquement. */
  doneAt: string | null;
  /** Issue prédéfinie (EVENT_TAGS) — contacts et événements. */
  tag: string | null;
  /** Tâche d'origine quand l'entrée a été consignée depuis une tâche. */
  parentId: string | null;
};

/** Courrier de prospection archivé (section « Courriers » du panneau) —
 * une ligne par génération du PDF, la plus récente d'abord. */
export type ProspectLetterRow = {
  id: string;
  generatedAt: string;
  generatedByEmail: string;
  /** null tant qu'aucun envoi postal n'a été tenté. */
  sendStatus: "sending" | "sent" | "failed" | null;
  sentAt: string | null;
  sentByEmail: string | null;
  /** Référence d'envoi chez le prestataire postal. */
  sendRef: string | null;
  sendError: string | null;
  /** Prix TTC facturé par le prestataire (copie d'affichage — l'agrégation
   * des coûts lit platform_cost, jamais cette colonne). */
  sendPriceTtc: number | null;
};

/** Email réel du fil CRM (envoyé depuis le composeur ou reçu via Resend
 * Inbound) — le journal pointe dessus par contactId. Pour un envoi, delivery
 * reflète la ligne d'outbox (pending/sending = en cours, sent, failed). */
export type ProspectEmailRow = {
  id: string;
  direction: "sent" | "received";
  fromEmail: string;
  toEmail: string;
  subject: string;
  /** Envoyé : fragment TipTap (rendu .forn-richtext). Reçu : HTML brut du
   * correspondant — jamais rendu directement (iframe sandbox). */
  html: string | null;
  text: string | null;
  createdAt: string;
  /** Entrée miroir au journal (contact « email » ou événement de réception). */
  contactId: string | null;
  /** File d'envoi (pending/sending/sent/failed) puis, quand le webhook a le
   * verdict des serveurs mail, delivered/bounced/complained (prioritaires). */
  delivery: {
    status: "pending" | "sending" | "sent" | "failed" | "delivered" | "bounced" | "complained";
    error: string | null;
    sentAt: string | null;
  } | null;
  attachments: { id: string; fileName: string; mimeType: string; fileSize: number }[];
};

/**
 * Stage après un envoi postal réussi : un courrier est un premier contact, la
 * carte passe en « Relance / contact » si elle n'avait pas encore été
 * contactée — comme au premier DM. On n'écrase jamais une discussion en cours
 * ni un statut final.
 */
export function nextStageAfterLetterSent(stage: ProspectStage): ProspectStage | null {
  return stage === "a_prospecter" ? "relance" : null;
}

/** Trame commerciale orale (script d'appel) — onglet Trames + popup du deal.
 * Une trame = un objectif (obligatoire) ; body est du HTML (éditeur riche). */
export type ProspectScriptRow = {
  id: string;
  title: string;
  objective: string;
  body: string;
  position: number;
};

/** Tâche de l'onglet Tâches (cross-prospects) — kind 'reminder' en DB. */
export type ReminderTaskRow = {
  id: string;
  prospectId: string;
  prospectName: string;
  prospectStage: ProspectStage;
  note: string | null;
  /** Date d'échéance. */
  at: string;
  /** Tâche validée (null = à faire). */
  doneAt: string | null;
};

export type SubscriptionRow = {
  pizzeriaId: string;
  status: SubscriptionStatus;
  monthlyPrice: number;
  trialStart: string | null;
  trialEnd: string | null;
  startedAt: string | null;
  canceledAt: string | null;
  notes: string | null;
  /** Facturation automatique (subscription-billing.ts) : carte, période payée, refus. */
  cardLast4: string | null;
  currentPeriodEnd: string | null;
  cancelRequestedAt: string | null;
  chargeAttempts: number;
  lastChargeError: string | null;
};

/** Métriques cross-pizzerias de l'onglet Ventes (service role, admin only). */
export type PlatformClientRow = {
  pizzeriaId: string;
  name: string;
  slug: string;
  createdAt: string;
  subscription: SubscriptionRow | null;
  /** claimed_at de l'invitation : défaut proposé pour trial_start. */
  suggestedTrialStart: string | null;
  orders30d: number;
  revenue30d: number;
  lastOrderAt: string | null;
  ownerLastSeenAt: string | null;
  /** Coût d'acquisition cumulé (platform_cost par pizzeria). */
  acquisitionCostEur: number;
  /** Abonnement encaissé à date : monthly_price × mois entamés depuis started_at. */
  revenueToDateEur: number;
};

/** Dépenses d'acquisition agrégées (journal platform_cost). */
export type AcquisitionMetrics = {
  totalEur: number;
  /** Part attribuée à un prospect ou une pizzeria. */
  leadAttributedEur: number;
  /** Frais plateforme mutualisés (bibliothèques boissons/suppléments). */
  platformSharedEur: number;
  /** Nombre de prospects distincts ayant au moins un coût. */
  leadsWithCost: number;
  avgPerLeadEur: number;
  byKind: Record<string, number>;
};

export type PlatformMetrics = {
  clientCount: number;
  demoCount: number;
  mrr: number;
  clients: PlatformClientRow[];
  pipeline: Record<ProspectStage, number>;
  acquisition: AcquisitionMetrics;
};

/** Coût du lead affiché dans le drawer : total + ventilation par nature. */
export type ProspectCostBreakdown = {
  totalEur: number;
  lines: { kind: string; label: string; count: number; amountEur: number }[];
};

/** Libellés français des natures de coût (journal platform_cost). */
export const COST_KIND_LABELS: Record<string, string> = {
  letter: "Courriers postaux",
  "menu-item-image": "Images IA des articles",
  "menu-import": "Imports de carte (IA)",
  "google-photos": "Photos Google (SerpAPI)",
  "google-place": "Horaires Google (SerpAPI)",
  "platform-drink": "Bibliothèque boissons",
  "platform-supplement": "Catalogue suppléments",
  "content-assist": "Assistant de contenu",
  "lead-enrich": "Recherche de liens (IA)",
};

/**
 * Abonnement encaissé à date : monthly_price × mois ENTAMÉS depuis started_at
 * (le 1er mois est compté dès le départ — facturation d'avance), borné à
 * canceled_at pour un résilié. 0 si l'abonnement n'a jamais démarré (essai en
 * cours, started_at null).
 */
export function subscriptionRevenueToDate(
  sub: { monthlyPrice: number; startedAt: string | null; canceledAt: string | null } | null,
  now: Date,
): number {
  if (!sub?.startedAt || sub.monthlyPrice <= 0) return 0;
  const start = new Date(sub.startedAt);
  const end = sub.canceledAt ? new Date(sub.canceledAt) : now;
  if (Number.isNaN(start.getTime()) || end <= start) return 0;
  const MONTH_MS = 30.44 * 24 * 3600 * 1000;
  const months = Math.ceil((end.getTime() - start.getTime()) / MONTH_MS);
  return sub.monthlyPrice * months;
}
