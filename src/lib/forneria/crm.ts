import "server-only";
/**
 * Forneria — lectures du CRM de prospection et métriques plateforme.
 * Tout en service role (les tables CRM n'ont aucune policy RLS) : à n'appeler
 * QU'APRÈS un gate isPlatformAdmin — les RSC et actions s'en chargent.
 */
import { createServiceClient } from "@/lib/supabase/service";
import { prospectInviteUrl } from "./prospect-invite";
import {
  COST_KIND_LABELS,
  PROSPECT_STAGES,
  subscriptionRevenueToDate,
  type AcquisitionMetrics,
  type PlatformClientRow,
  type PlatformMetrics,
  type ProspectCostBreakdown,
  type ProspectEntryRow,
  type ProspectLetterRow,
  type ProspectRow,
  type ProspectScriptRow,
  type ReminderTaskRow,
  type ProspectStage,
  type SubscriptionRow,
} from "./crm-stages";
import {
  LEAD_PAGE_SIZE,
  LEAD_RECENT_VIEWS,
  NO_REASON_KEY,
  SOCIAL_GESTURES,
  SOCIAL_NETWORKS,
  departmentLabel,
  parisDayStart,
  type DismissReason,
  type LeadEnrichment,
  type LeadNetworkFacets,
  type LeadRecentView,
  type ProspectLeadFacets,
  type ProspectLeadQuery,
  type ProspectLeadRow,
} from "./crm-leads";
import { DM_VIEWS, dmDue, dmPaused, instagramHandle, type DmKind, type DmStats, type DmVariant, type DmView } from "./crm-dm";
export type { DmStats } from "./crm-dm";
import type { WeekSchedule } from "./types";
import { normalizeCuisine } from "./cuisines";
import { normalizeTrialMonths } from "./subscription";

/** Cartes du kanban : 4 requêtes fixes (prospects, tâches en cours, démos
 * liées, invitations). */
export async function listProspects(): Promise<ProspectRow[]> {
  const service = createServiceClient();
  const { data: prospects } = await service
    .from("prospect")
    .select(
      "id, name, city, address, postal_code, phone, email, notes, website, is_food_truck, cuisine, schedule, stage, pizzeria_id, last_contact_at, position, created_at, testimonial_enabled, testimonial_metric, testimonial_metric_label, testimonial_quote, testimonial_author, testimonial_url, testimonial_logo_url, unsubscribe_token, unsubscribed_at, letter_orders_per_night, letter_nights_per_month, letter_online_ratio, letter_basket_uplift",
    )
    .order("stage")
    .order("position")
    .order("created_at");
  if (!prospects?.length) return [];

  // Prochaine tâche en cours (non validée), MÊME en retard — calculée à la
  // lecture plutôt que via prospect.next_followup_at : la colonne dénormalisée
  // peut être périmée (une échéance passe sans recalcul). null = aucune tâche
  // en cours → warning sur la carte kanban (hors gagné/perdu).
  const { data: openTasks } = await service
    .from("prospect_contact")
    .select("prospect_id, contacted_at")
    .eq("kind", "reminder")
    .is("done_at", null)
    .order("contacted_at");
  const nextTaskByProspect = new Map<string, string>();
  for (const t of openTasks ?? []) {
    if (!nextTaskByProspect.has(t.prospect_id)) nextTaskByProspect.set(t.prospect_id, t.contacted_at);
  }

  const pizzeriaIds = [...new Set(prospects.map((p) => p.pizzeria_id).filter((id): id is string => !!id))];
  const [{ data: pizzerias }, { data: invites }] = await Promise.all([
    pizzeriaIds.length
      ? service.from("pizzeria").select("id, slug, name, published, custom_domain, domain_status, google_maps_url").in("id", pizzeriaIds)
      : Promise.resolve({ data: [] as { id: string; slug: string; name: string; published: boolean; custom_domain: string | null; domain_status: string | null; google_maps_url: string | null }[] }),
    pizzeriaIds.length
      ? service
          .from("prospect_invite")
          .select("pizzeria_id, token, trial_months")
          .in("pizzeria_id", pizzeriaIds)
          .eq("status", "pending")
          .gt("expires_at", new Date().toISOString())
      : Promise.resolve({ data: [] as { pizzeria_id: string; token: string; trial_months: number }[] }),
  ]);
  const pzById = new Map((pizzerias ?? []).map((pz) => [pz.id, pz]));
  const inviteByPz = new Map((invites ?? []).map((i) => [i.pizzeria_id, i]));

  return prospects.map((p) => {
    const pz = p.pizzeria_id ? pzById.get(p.pizzeria_id) : undefined;
    const invite = p.pizzeria_id ? inviteByPz.get(p.pizzeria_id) : undefined;
    return {
      id: p.id,
      name: p.name,
      city: p.city,
      address: p.address,
      postalCode: p.postal_code,
      phone: p.phone,
      email: p.email,
      notes: p.notes,
      website: p.website,
      isFoodTruck: p.is_food_truck,
      cuisine: normalizeCuisine(p.cuisine),
      schedule: (p.schedule as WeekSchedule | null) ?? null,
      stage: p.stage as ProspectStage,
      pizzeriaId: pz?.id ?? null,
      pizzeriaSlug: pz?.slug ?? null,
      pizzeriaName: pz?.name ?? null,
      pizzeriaPublished: pz ? pz.published : null,
      googleMapsUrl: pz?.google_maps_url ?? null,
      inviteUrl: pz && invite ? prospectInviteUrl(pz, invite.token) : null,
      inviteTrialMonths: invite ? normalizeTrialMonths(invite.trial_months) : null,
      lastContactAt: p.last_contact_at,
      nextFollowupAt: nextTaskByProspect.get(p.id) ?? null,
      position: p.position,
      createdAt: p.created_at,
      testimonialEnabled: p.testimonial_enabled,
      testimonialMetric: p.testimonial_metric,
      testimonialMetricLabel: p.testimonial_metric_label,
      testimonialQuote: p.testimonial_quote,
      testimonialAuthor: p.testimonial_author,
      testimonialUrl: p.testimonial_url,
      testimonialLogoUrl: p.testimonial_logo_url,
      unsubscribeToken: p.unsubscribe_token,
      unsubscribedAt: p.unsubscribed_at,
      letterOrdersPerNight: p.letter_orders_per_night,
      letterNightsPerMonth: p.letter_nights_per_month,
      letterOnlineRatio: p.letter_online_ratio,
      letterBasketUplift: p.letter_basket_uplift == null ? null : Number(p.letter_basket_uplift),
    };
  });
}

/** Journal complet d'une carte (contacts, événements, tâches) — le client
 * trie (tâches en cours épinglées en premier, puis récents d'abord). */
export async function listProspectEntries(prospectId: string): Promise<ProspectEntryRow[]> {
  const service = createServiceClient();
  const { data } = await service
    .from("prospect_contact")
    .select("id, kind, method, note, contacted_at, done_at, tag, parent_id")
    .eq("prospect_id", prospectId)
    .order("contacted_at", { ascending: false });
  return (data ?? []).map((c) => ({
    id: c.id,
    kind: c.kind as ProspectEntryRow["kind"],
    method: c.method as ProspectEntryRow["method"],
    note: c.note,
    at: c.contacted_at,
    doneAt: c.done_at,
    tag: c.tag,
    parentId: c.parent_id,
  }));
}

/** last_contact_at = contact le plus récent ; next_followup_at = prochaine
 * tâche en cours (non validée), même en retard — même sémantique que le calcul
 * à la lecture de listProspects. Partagé entre actions/crm.ts, actions/crm-email.ts
 * et le webhook de réception. */
export async function refreshProspectDenorm(
  service: ReturnType<typeof createServiceClient>,
  prospectId: string
) {
  const [{ data: lastContact }, { data: nextReminder }] = await Promise.all([
    service
      .from("prospect_contact")
      .select("contacted_at")
      .eq("prospect_id", prospectId)
      .eq("kind", "contact")
      .order("contacted_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
    service
      .from("prospect_contact")
      .select("contacted_at")
      .eq("prospect_id", prospectId)
      .eq("kind", "reminder")
      .is("done_at", null)
      .order("contacted_at")
      .limit(1)
      .maybeSingle(),
  ]);
  await service
    .from("prospect")
    .update({ last_contact_at: lastContact?.contacted_at ?? null, next_followup_at: nextReminder?.contacted_at ?? null })
    .eq("id", prospectId);
}

/** Courriers archivés d'une carte, la génération la plus récente d'abord. */
export async function listProspectLetters(prospectId: string): Promise<ProspectLetterRow[]> {
  const service = createServiceClient();
  const { data } = await service
    .from("prospect_letter")
    .select("id, generated_at, generated_by_email, send_status, sent_at, sent_by_email, send_ref, send_error, send_price_ttc")
    .eq("prospect_id", prospectId)
    .order("generated_at", { ascending: false });
  return (data ?? []).map((l) => ({
    id: l.id,
    generatedAt: l.generated_at,
    generatedByEmail: l.generated_by_email,
    sendStatus: l.send_status as ProspectLetterRow["sendStatus"],
    sentAt: l.sent_at,
    sentByEmail: l.sent_by_email,
    sendRef: l.send_ref,
    sendError: l.send_error,
    sendPriceTtc: l.send_price_ttc,
  }));
}

/** Coût du lead : lignes platform_cost du prospect, agrégées par nature. */
export async function listProspectCosts(prospectId: string): Promise<ProspectCostBreakdown> {
  const service = createServiceClient();
  const { data } = await service.from("platform_cost").select("kind, amount_eur").eq("prospect_id", prospectId);
  const byKind = new Map<string, { count: number; amountEur: number }>();
  let totalEur = 0;
  for (const row of data ?? []) {
    const amount = Number(row.amount_eur) || 0;
    totalEur += amount;
    const agg = byKind.get(row.kind) ?? { count: 0, amountEur: 0 };
    agg.count += 1;
    agg.amountEur += amount;
    byKind.set(row.kind, agg);
  }
  return {
    totalEur,
    lines: [...byKind.entries()]
      .map(([kind, agg]) => ({ kind, label: COST_KIND_LABELS[kind] ?? kind, ...agg }))
      .sort((a, b) => b.amountEur - a.amountEur),
  };
}

/** Description du client idéal (note plateforme 'ideal_customer'), '' si absente. */
export async function getIdealCustomerNote(): Promise<string> {
  const service = createServiceClient();
  const { data } = await service.from("platform_note").select("body").eq("key", "ideal_customer").maybeSingle();
  return data?.body ?? "";
}

/** Trames commerciales orales, ordre manuel puis ancienneté. */
export async function listProspectScripts(): Promise<ProspectScriptRow[]> {
  const service = createServiceClient();
  const { data } = await service
    .from("prospect_script")
    .select("id, title, objective, body, position")
    .order("position")
    .order("created_at");
  return data ?? [];
}

/**
 * Toutes les tâches (kind 'reminder'), tous prospects confondus, échéance
 * croissante (la plus urgente d'abord) — l'onglet Tâches filtre en retard /
 * du jour / à venir / fait.
 */
export async function listAllReminders(): Promise<ReminderTaskRow[]> {
  const service = createServiceClient();
  const { data } = await service
    .from("prospect_contact")
    .select("id, note, contacted_at, done_at, prospect:prospect_id (id, name, stage)")
    .eq("kind", "reminder")
    .order("contacted_at");
  return (data ?? []).flatMap((r) => {
    const p = r.prospect as unknown as { id: string; name: string; stage: string } | null;
    if (!p) return [];
    return [
      {
        id: r.id,
        prospectId: p.id,
        prospectName: p.name,
        prospectStage: p.stage as ProspectStage,
        note: r.note,
        at: r.contacted_at,
        doneAt: r.done_at,
      },
    ];
  });
}

const emptyPipeline = (): Record<ProspectStage, number> =>
  Object.fromEntries(PROSPECT_STAGES.map((s) => [s.value, 0])) as Record<ProspectStage, number>;

/**
 * Métriques de l'onglet Ventes. Clientes = is_demo false avec un owner ;
 * démos = is_demo true (flag éditable sur /dashboard/sites) ou orpheline.
 * Volumétrie début d'activité : agrégations en JS sur des requêtes fixes.
 */
export async function getPlatformMetrics(): Promise<PlatformMetrics> {
  const service = createServiceClient();
  const since30d = new Date(Date.now() - 30 * 86400_000).toISOString();

  const [{ data: pizzerias }, { data: stages }] = await Promise.all([
    service.from("pizzeria").select("id, name, slug, owner_id, created_at, is_demo"),
    service.from("prospect").select("stage"),
  ]);

  const clientPz = (pizzerias ?? []).filter((p) => p.owner_id && !p.is_demo);
  const demoCount = (pizzerias ?? []).length - clientPz.length;
  const clientIds = clientPz.map((p) => p.id);
  const clientOwnerIds = [...new Set(clientPz.map((p) => p.owner_id as string))];

  const [{ data: subs }, { data: claims }, { data: orders }, { data: sessions }, { data: costs }] = await Promise.all([
    service
      .from("subscription")
      .select("pizzeria_id, status, monthly_price, trial_start, trial_end, started_at, canceled_at, notes, card_last4, current_period_end, cancel_requested_at, charge_attempts, last_charge_error"),
    clientIds.length
      ? service.from("prospect_invite").select("pizzeria_id, claimed_at").eq("status", "claimed").in("pizzeria_id", clientIds)
      : Promise.resolve({ data: [] as { pizzeria_id: string; claimed_at: string | null }[] }),
    clientIds.length
      ? service.from("pizza_order").select("pizzeria_id, total, status, created_at").in("pizzeria_id", clientIds).gte("created_at", since30d)
      : Promise.resolve({ data: [] as { pizzeria_id: string; total: number; status: string; created_at: string }[] }),
    clientOwnerIds.length
      ? service.from("device_session").select("user_id, last_seen_at").in("user_id", clientOwnerIds)
      : Promise.resolve({ data: [] as { user_id: string; last_seen_at: string }[] }),
    service.from("platform_cost").select("kind, amount_eur, pizzeria_id, prospect_id"),
  ]);

  // Dépenses d'acquisition (journal platform_cost) : total, ventilation par
  // nature, coût par pizzeria (marge par client) et part mutualisée (lignes
  // sans prospect ni pizzeria — bibliothèques plateforme).
  const costByPz = new Map<string, number>();
  const acqByKind: Record<string, number> = {};
  const leadsWithCostSet = new Set<string>();
  let acqTotal = 0;
  let acqShared = 0;
  for (const c of costs ?? []) {
    const amount = Number(c.amount_eur) || 0;
    acqTotal += amount;
    acqByKind[c.kind] = (acqByKind[c.kind] ?? 0) + amount;
    if (c.pizzeria_id) costByPz.set(c.pizzeria_id, (costByPz.get(c.pizzeria_id) ?? 0) + amount);
    if (c.prospect_id) leadsWithCostSet.add(c.prospect_id);
    if (!c.pizzeria_id && !c.prospect_id) acqShared += amount;
  }
  const acqLeadAttributed = acqTotal - acqShared;
  const acquisition: AcquisitionMetrics = {
    totalEur: acqTotal,
    leadAttributedEur: acqLeadAttributed,
    platformSharedEur: acqShared,
    leadsWithCost: leadsWithCostSet.size,
    avgPerLeadEur: leadsWithCostSet.size ? acqLeadAttributed / leadsWithCostSet.size : 0,
    byKind: acqByKind,
  };

  const subByPz = new Map<string, SubscriptionRow>(
    (subs ?? []).map((s) => [
      s.pizzeria_id,
      {
        pizzeriaId: s.pizzeria_id,
        status: s.status as SubscriptionRow["status"],
        monthlyPrice: Number(s.monthly_price),
        trialStart: s.trial_start,
        trialEnd: s.trial_end,
        startedAt: s.started_at,
        canceledAt: s.canceled_at,
        notes: s.notes,
        cardLast4: s.card_last4,
        currentPeriodEnd: s.current_period_end,
        cancelRequestedAt: s.cancel_requested_at,
        chargeAttempts: s.charge_attempts ?? 0,
        lastChargeError: s.last_charge_error,
      },
    ]),
  );
  const claimByPz = new Map((claims ?? []).map((c) => [c.pizzeria_id, c.claimed_at]));

  const orderAgg = new Map<string, { count: number; revenue: number; lastAt: string | null }>();
  for (const o of orders ?? []) {
    if (o.status === "annulee") continue;
    const agg = orderAgg.get(o.pizzeria_id) ?? { count: 0, revenue: 0, lastAt: null };
    agg.count += 1;
    agg.revenue += Number(o.total);
    if (!agg.lastAt || o.created_at > agg.lastAt) agg.lastAt = o.created_at;
    orderAgg.set(o.pizzeria_id, agg);
  }

  const lastSeenByUser = new Map<string, string>();
  for (const s of sessions ?? []) {
    const prev = lastSeenByUser.get(s.user_id);
    if (!prev || s.last_seen_at > prev) lastSeenByUser.set(s.user_id, s.last_seen_at);
  }

  const now = new Date();
  const clients: PlatformClientRow[] = clientPz
    .map((p) => {
      const agg = orderAgg.get(p.id);
      const subscription = subByPz.get(p.id) ?? null;
      return {
        pizzeriaId: p.id,
        name: p.name,
        slug: p.slug,
        createdAt: p.created_at,
        subscription,
        suggestedTrialStart: claimByPz.get(p.id) ?? null,
        orders30d: agg?.count ?? 0,
        revenue30d: agg?.revenue ?? 0,
        lastOrderAt: agg?.lastAt ?? null,
        ownerLastSeenAt: lastSeenByUser.get(p.owner_id as string) ?? null,
        acquisitionCostEur: costByPz.get(p.id) ?? 0,
        revenueToDateEur: subscriptionRevenueToDate(subscription, now),
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name, "fr"));

  const pipeline = emptyPipeline();
  for (const row of stages ?? []) {
    const stage = row.stage as ProspectStage;
    if (stage in pipeline) pipeline[stage] += 1;
  }

  const mrr = clients.reduce((s, c) => s + (c.subscription?.status === "active" ? c.subscription.monthlyPrice : 0), 0);

  return { clientCount: clientPz.length, demoCount, mrr, clients, pipeline, acquisition };
}

/* ------------------------------------------------- Vivier (onglet « Base ») */

/** Les colonnes d'une ligne de la Base. Exportée : les server actions lisent la
 *  même chose, et deux chaînes jumelles à maintenir en phase finissent toujours
 *  par diverger. */
export const LEAD_COLUMNS =
  "id, source, score, segment, link_detail, confidence, name, city, postal_code, department, address, phone, website, manager_name, opened_on, siret, facebook_url, instagram_url, notes, prospect_id, promoted_at, dismissed_at, dismissed_reasons, rejected_links, enriched_at, ig_searched_at, fb_searched_at, link_suggestions, ig_followed_at, ig_liked_at, fb_followed_at, fb_liked_at, social_note, dm_commented_at, dm_sent_at, dm_variant, dm_relance1_at, dm_relance2_at, dm_replied_at, dm_paused_until, dm_cycle, dm_igsid, dm_note, dm_stopped_at";

type LeadDbRow = {
  id: string;
  source: string;
  score: number | null;
  segment: string | null;
  link_detail: string | null;
  confidence: string | null;
  name: string;
  city: string | null;
  postal_code: string | null;
  department: string | null;
  address: string | null;
  phone: string | null;
  website: string | null;
  manager_name: string | null;
  opened_on: string | null;
  siret: string | null;
  facebook_url: string | null;
  instagram_url: string | null;
  notes: string | null;
  prospect_id: string | null;
  promoted_at: string | null;
  dismissed_at: string | null;
  dismissed_reasons?: string[] | null;
  rejected_links?: string[] | null;
  enriched_at?: string | null;
  ig_searched_at?: string | null;
  fb_searched_at?: string | null;
  link_suggestions?: unknown;
  ig_followed_at?: string | null;
  ig_liked_at?: string | null;
  fb_followed_at?: string | null;
  fb_liked_at?: string | null;
  social_note?: string | null;
  dm_commented_at?: string | null;
  dm_sent_at?: string | null;
  dm_variant?: string | null;
  dm_relance1_at?: string | null;
  dm_relance2_at?: string | null;
  dm_replied_at?: string | null;
  dm_paused_until?: string | null;
  dm_cycle?: number | null;
  dm_igsid?: string | null;
  dm_note?: string | null;
  dm_stopped_at?: string | null;
};

export function mapProspectLead(row: LeadDbRow): ProspectLeadRow {
  return {
    id: row.id,
    source: row.source === "reserve" ? "reserve" : "prospects",
    score: row.score,
    segment: row.segment,
    linkDetail: row.link_detail,
    confidence: row.confidence,
    name: row.name,
    city: row.city,
    postalCode: row.postal_code,
    department: row.department,
    address: row.address,
    phone: row.phone,
    website: row.website,
    managerName: row.manager_name,
    openedOn: row.opened_on,
    siret: row.siret,
    facebookUrl: row.facebook_url,
    instagramUrl: row.instagram_url,
    notes: row.notes,
    prospectId: row.prospect_id,
    promotedAt: row.promoted_at,
    dismissedAt: row.dismissed_at,
    dismissedReasons: row.dismissed_reasons ?? [],
    rejectedLinks: row.rejected_links ?? [],
    enrichedAt: row.enriched_at ?? null,
    igSearchedAt: row.ig_searched_at ?? null,
    fbSearchedAt: row.fb_searched_at ?? null,
    linkSuggestions: (row.link_suggestions as LeadEnrichment | null) ?? null,
    igFollowedAt: row.ig_followed_at ?? null,
    igLikedAt: row.ig_liked_at ?? null,
    fbFollowedAt: row.fb_followed_at ?? null,
    fbLikedAt: row.fb_liked_at ?? null,
    socialNote: row.social_note ?? null,
    dmCommentedAt: row.dm_commented_at ?? null,
    dmSentAt: row.dm_sent_at ?? null,
    dmVariant: row.dm_variant === "A" || row.dm_variant === "B" || row.dm_variant === "C" ? row.dm_variant : null,
    dmRelance1At: row.dm_relance1_at ?? null,
    dmRelance2At: row.dm_relance2_at ?? null,
    dmRepliedAt: row.dm_replied_at ?? null,
    dmPausedUntil: row.dm_paused_until ?? null,
    dmCycle: row.dm_cycle ?? 0,
    dmIgsid: row.dm_igsid ?? null,
    dmNote: row.dm_note ?? null,
    dmStoppedAt: row.dm_stopped_at ?? null,
  };
}

/**
 * Les quatre états du passage social, traduits en filtres PostgREST. Miroir SQL
 * de `socialStatus` (crm-leads.ts) : si l'un des deux bouge, l'autre doit
 * suivre, sinon la pastille du tableau et le filtre qui l'a ramenée se
 * contrediront sous les yeux de l'admin.
 *
 * « À faire » reproduit MOT POUR MOT le prédicat de
 * prospect_lead_social_todo_idx (migration 20260904120000), `dismissed_at is
 * null` compris — c'est ce qui rend l'index partiel utilisable, et c'est ce qui
 * dicte la frontière entre « à faire » et « abonné, reste à aimer » : l'index
 * ne connaît que l'abonnement. Conséquence assumée : un lead écarté n'est
 * jamais « à faire », même vu depuis l'onglet « Écartés ». On ne se présente
 * pas à une maison qu'on a sortie du vivier.
 *
 * Les trois autres énumèrent les configurations de réseaux plutôt que
 * d'enchaîner des `.or()` : une seule clause par état, qui se relit sans avoir
 * à savoir comment PostgREST recombine des paramètres homonymes.
 */
const SOCIAL_TODO_FILTER = SOCIAL_GESTURES.filter((g) => g.kind === "follow")
  .map((g) => `and(${g.urlColumn}.not.is.null,${g.column}.is.null)`)
  .join(",");

const SOCIAL_PARTIAL_FILTER = [
  "and(instagram_url.not.is.null,facebook_url.is.null,ig_followed_at.not.is.null,ig_liked_at.is.null)",
  "and(facebook_url.not.is.null,instagram_url.is.null,fb_followed_at.not.is.null,fb_liked_at.is.null)",
  "and(instagram_url.not.is.null,facebook_url.not.is.null,ig_followed_at.not.is.null,fb_followed_at.not.is.null,or(ig_liked_at.is.null,fb_liked_at.is.null))",
].join(",");

const SOCIAL_DONE_FILTER = [
  "and(instagram_url.not.is.null,facebook_url.is.null,ig_followed_at.not.is.null,ig_liked_at.not.is.null)",
  "and(facebook_url.not.is.null,instagram_url.is.null,fb_followed_at.not.is.null,fb_liked_at.not.is.null)",
  "and(instagram_url.not.is.null,facebook_url.not.is.null,ig_followed_at.not.is.null,ig_liked_at.not.is.null,fb_followed_at.not.is.null,fb_liked_at.not.is.null)",
].join(",");

/**
 * Ce que filtre une vue « travail récent » : la colonne datée, et la borne
 * basse (minuit à Paris), ou null quand la vue n'en a pas — « tous les suivis ».
 * Partagé par la page et par son compteur, pour que la puce annonce exactement
 * le nombre de lignes que le clic ramène.
 *
 * social_at est la colonne générée de 20260919120000 : greatest() des quatre
 * gestes. enriched_at est posée par le repérage, compte trouvé ou non.
 */
function recentViewBound(view: (typeof LEAD_RECENT_VIEWS)[number]): { column: "social_at" | "enriched_at"; since: string | null } {
  return {
    column: view.kind === "social" ? "social_at" : "enriched_at",
    since: view.days === null ? null : parisDayStart(view.days - 1),
  };
}

/**
 * Le filtre PostgREST d'une vue de la séquence de DM — un seul groupe `and(...)`
 * à passer à `.or()`, avec `dismissed_at is null` posé à côté par l'appelant.
 * Miroir de dmCandidate / dmStage (crm-dm.ts), la date du jour en argument
 * parce que la pause se juge à l'instant de la lecture.
 */
export function dmViewFilter(view: DmView, nowIso: string): string {
  switch (view) {
    case "dm_a_commencer":
      return `and(dm_stopped_at.is.null,instagram_url.not.is.null,ig_followed_at.not.is.null,or(and(dm_commented_at.is.null,dm_sent_at.is.null,dm_paused_until.is.null),dm_paused_until.lte.${nowIso}))`;
    case "dm_en_sequence":
      return "and(dm_stopped_at.is.null,dm_replied_at.is.null,dm_paused_until.is.null,or(dm_sent_at.not.is.null,dm_commented_at.not.is.null))";
    case "dm_repondu":
      return "and(dm_stopped_at.is.null,dm_replied_at.not.is.null,dm_paused_until.is.null)";
    case "dm_pause":
      // Une séquence coupée à la main n'écrit plus non plus : même vue, sans date de retour.
      return `or(dm_stopped_at.not.is.null,dm_paused_until.gt.${nowIso})`;
  }
}

/**
 * Une page du vivier. Une seule requête PostgREST : filtres + count exact
 * (fenêtre) + range. À 6 000 lignes c'est instantané, et `planned` donnerait
 * un pager faux.
 */
export async function listProspectLeads(
  query: ProspectLeadQuery,
): Promise<{ rows: ProspectLeadRow[]; total: number; page: number; pageSize: number }> {
  const service = createServiceClient();
  // Borne haute : au-delà, le range PostgREST coûte sans rien ramener.
  const page = Math.min(Math.max(Math.trunc(query.page ?? 0), 0), 400);
  const from = page * LEAD_PAGE_SIZE;

  let req = service.from("prospect_lead").select(LEAD_COLUMNS, { count: "exact" });

  switch (query.status ?? "pending") {
    case "pending":
      req = req.is("prospect_id", null).is("dismissed_at", null);
      break;
    case "promoted":
      req = req.not("prospect_id", "is", null);
      break;
    case "dismissed":
      req = req.not("dismissed_at", "is", null);
      break;
    default:
      break;
  }

  const needle = (query.q ?? "").trim().slice(0, 60).toLowerCase();
  if (needle) {
    // % et _ sont des jokers SQL : sans échappement, « 34_ » ramènerait
    // n'importe quoi. search_text est une colonne générée — un seul filtre au
    // lieu d'un .or() sur quatre colonnes, dont l'échappement PostgREST bute
    // sur les virgules et parenthèses des noms de pizzeria.
    req = req.ilike("search_text", `%${needle.replace(/[%_\\]/g, (c) => `\\${c}`)}%`);
  }
  if (query.department) req = req.eq("department", query.department);
  if (query.scores?.length) req = req.in("score", query.scores);
  if (query.segment) req = req.eq("segment", query.segment);
  if (query.confidence) req = req.eq("confidence", query.confidence);
  // Motif d'écartement : @> sur le text[] (index GIN partiel). La sentinelle
  // remonte les écartements d'avant le catalogue, qui n'en portent aucun.
  if (query.dismissReason === NO_REASON_KEY) req = req.filter("dismissed_reasons", "eq", "{}");
  else if (query.dismissReason) req = req.contains("dismissed_reasons", [query.dismissReason]);
  if (query.source) req = req.eq("source", query.source);
  if (query.withPhone) req = req.not("phone", "is", null);
  if (query.social === "todo") req = req.is("dismissed_at", null).or(SOCIAL_TODO_FILTER);
  else if (query.social === "partial") req = req.or(SOCIAL_PARTIAL_FILTER);
  else if (query.social === "done") req = req.or(SOCIAL_DONE_FILTER);
  else if (query.social === "none") req = req.is("instagram_url", null).is("facebook_url", null);
  const recent = LEAD_RECENT_VIEWS.find((view) => view.value === query.recent);
  if (recent) {
    const { column, since } = recentViewBound(recent);
    req = since ? req.gte(column, since) : req.not(column, "is", null);
  }
  if (query.dm && DM_VIEWS.some((view) => view.value === query.dm)) {
    req = req.is("dismissed_at", null).or(dmViewFilter(query.dm, new Date().toISOString()));
  }

  switch (query.sort ?? "score") {
    case "name":
      req = req.order("name");
      break;
    case "city":
      req = req.order("city", { nullsFirst: false }).order("name");
      break;
    case "recent":
      // Décroissant : les ouvertures à venir en tête, puis les plus jeunes.
      req = req.order("opened_on", { ascending: false, nullsFirst: false });
      break;
    case "oldest":
      req = req.order("opened_on", { ascending: true, nullsFirst: false });
      break;
    case "social":
      req = req.order("social_at", { ascending: false, nullsFirst: false });
      break;
    case "links":
      req = req.order("enriched_at", { ascending: false, nullsFirst: false });
      break;
    case "dm":
      req = req
        .order("dm_replied_at", { ascending: false, nullsFirst: false })
        .order("dm_sent_at", { ascending: false, nullsFirst: false })
        .order("dm_commented_at", { ascending: false, nullsFirst: false });
      break;
    default:
      req = req.order("score", { ascending: false, nullsFirst: false }).order("city", { nullsFirst: false }).order("name");
  }
  // Départage stable OBLIGATOIRE : sans clé unique en dernier critère, deux
  // lignes de même score s'échangent d'une page à l'autre — doublons affichés
  // et leads jamais vus.
  req = req.order("id").range(from, from + LEAD_PAGE_SIZE - 1);

  const { data, count, error } = await req;
  if (error) {
    console.warn("[prospection] lecture du vivier", error);
    return { rows: [], total: 0, page, pageSize: LEAD_PAGE_SIZE };
  }
  return {
    rows: (data ?? []).map((row) => mapProspectLead(row as LeadDbRow)),
    total: count ?? 0,
    page,
    pageSize: LEAD_PAGE_SIZE,
  };
}

/**
 * Compteurs de la barre de filtres. Un seul appel RPC : PostgREST ne sait pas
 * agréger, et les remonter en une trentaine de count=exact serait absurde.
 */
export async function listProspectLeadFacets(): Promise<ProspectLeadFacets> {
  const empty: ProspectLeadFacets = {
    total: 0,
    pending: 0,
    promoted: 0,
    dismissed: 0,
    byScore: [],
    bySegment: [],
    byConfidence: [],
    bySource: [],
    byDepartment: [],
    byDismissReason: [],
    network: { instagram: 0, facebook: 0, both: 0, none: 0 },
    recent: Object.fromEntries(LEAD_RECENT_VIEWS.map((view) => [view.value, 0])) as Record<LeadRecentView, number>,
    dm: Object.fromEntries(DM_VIEWS.map((view) => [view.value, 0])) as Record<DmView, number>,
  };
  const service = createServiceClient();
  const [{ data, error }, recent, dm] = await Promise.all([service.rpc("prospect_lead_facets"), countRecentViews(), countDmViews()]);
  if (error || !data) {
    if (error) console.warn("[prospection] facettes du vivier", error);
    return { ...empty, recent, dm };
  }

  const facets: ProspectLeadFacets = {
    ...empty,
    byScore: [],
    bySegment: [],
    byConfidence: [],
    bySource: [],
    byDepartment: [],
    byDismissReason: [],
    network: { ...empty.network },
    recent,
    dm,
  };
  for (const { facet, value, n } of data) {
    const count = Number(n);
    if (facet === "total") facets.total = count;
    else if (facet === "status" && value === "pending") facets.pending = count;
    else if (facet === "status" && value === "promoted") facets.promoted = count;
    else if (facet === "status" && value === "dismissed") facets.dismissed = count;
    else if (facet === "score") facets.byScore.push({ value: Number(value), count });
    else if (facet === "segment") facets.bySegment.push({ value, count });
    else if (facet === "confidence") facets.byConfidence.push({ value, count });
    else if (facet === "source") facets.bySource.push({ value: value === "reserve" ? "reserve" : "prospects", count });
    else if (facet === "department") facets.byDepartment.push({ code: value, label: departmentLabel(value), count });
    // Une catégorie de réseau absente de la RPC vaut zéro : le groupe by ne
    // ramène que ce qui existe, et l'écran doit quand même afficher les quatre.
    else if (facet === "network" && value in facets.network) facets.network[value as keyof LeadNetworkFacets] = count;
    // Un motif à zéro (jamais employé, ou tous ré-inclus) n'a rien à faire dans
    // un filtre : il ne ramènerait aucune ligne.
    else if (facet === "dismiss_reason" && count > 0) facets.byDismissReason.push({ value, count });
  }
  // Le score se lit du plus chaud au plus froid ; le reste, du plus fourni au
  // plus rare — c'est l'ordre dans lequel l'admin les balaye.
  facets.byScore.sort((a, b) => b.value - a.value);
  facets.bySegment.sort((a, b) => b.count - a.count);
  facets.byConfidence.sort((a, b) => b.count - a.count);
  facets.byDepartment.sort((a, b) => b.count - a.count);
  facets.byDismissReason.sort((a, b) => b.count - a.count);
  return facets;
}

/**
 * Les compteurs des vues « travail récent », sur le périmètre par défaut de la
 * Base : vivier à traiter (ni carte ni écartée), pizzerias. C'est celui où la
 * puce s'ouvre, donc celui où son nombre doit tomber juste.
 *
 * Quatre count head en parallèle plutôt qu'une extension de la RPC des
 * facettes : les bornes dépendent de l'heure de Paris, qu'on calcule ici, et
 * une vue de plus ne demande pas de migration.
 */
async function countRecentViews(): Promise<Record<LeadRecentView, number>> {
  const service = createServiceClient();
  const counts = await Promise.all(
    LEAD_RECENT_VIEWS.map(async (view) => {
      const { column, since } = recentViewBound(view);
      let req = service
        .from("prospect_lead")
        .select("id", { count: "exact", head: true })
        .is("prospect_id", null)
        .is("dismissed_at", null)
        .eq("source", "prospects");
      req = since ? req.gte(column, since) : req.not(column, "is", null);
      const { count, error } = await req;
      if (error) console.warn(`[prospection] compteur ${view.value}`, error);
      return [view.value, count ?? 0] as const;
    }),
  );
  return Object.fromEntries(counts) as Record<LeadRecentView, number>;
}

/**
 * Les compteurs des vues de la séquence de DM, sur le vivier vivant : pizzerias,
 * écartées exclues, cartes comprises — le périmètre que le clic sur la puce
 * ramène (statut « Tous », le filtre de la vue faisant le reste).
 */
async function countDmViews(): Promise<Record<DmView, number>> {
  const service = createServiceClient();
  const nowIso = new Date().toISOString();
  const counts = await Promise.all(
    DM_VIEWS.map(async (view) => {
      const { count, error } = await service
        .from("prospect_lead")
        .select("id", { count: "exact", head: true })
        .eq("source", "prospects")
        .is("dismissed_at", null)
        .or(dmViewFilter(view.value, nowIso));
      if (error) console.warn(`[prospection] compteur ${view.value}`, error);
      return [view.value, count ?? 0] as const;
    }),
  );
  return Object.fromEntries(counts) as Record<DmView, number>;
}

/** Une fiche du vivier par son id. */
export async function getProspectLeadById(leadId: string): Promise<ProspectLeadRow | null> {
  const service = createServiceClient();
  const { data, error } = await service.from("prospect_lead").select(LEAD_COLUMNS).eq("id", leadId).maybeSingle();
  if (error || !data) return null;
  return mapProspectLead(data as LeadDbRow);
}

/**
 * La file du passage social, du plus chaud au plus froid. Deux files, et non
 * une :
 *
 * - `todo` (défaut) : on ne s'est pas encore abonné. Le filtre reproduit MOT
 *   POUR MOT le prédicat de prospect_lead_social_todo_idx (migration
 *   20260904120000) — c'est ce qui rend l'index utilisable. Le toucher d'un
 *   côté sans l'autre ferait retomber la requête en seq scan sans que rien ne
 *   le signale.
 * - `partial` : abonné partout, il reste une publication à aimer. Ces leads-là
 *   SORTENT du prédicat de l'index — sans cette file, ils n'étaient atteignables
 *   que depuis l'écran du dashboard, et le passage social d'un compte privé (on
 *   s'abonne, on ne peut pas aimer) ne se terminait jamais. Pas d'index pour ce
 *   filtre : à 6 000 lignes le seq scan est instantané, et un second index
 *   partiel coûterait plus qu'il ne rapporte.
 *
 * Le `total` est le compte de la file entière, pas de la page rendue : c'est
 * lui qui permet de dire ce qu'il reste après une session.
 *
 * Volontairement PAS de filtre sur prospect_id : une carte déjà au pipeline
 * mérite le passage social autant qu'un lead du vivier.
 */
export async function listSocialTodo(
  options: { limit?: number; department?: string; state?: "todo" | "partial" } = {},
): Promise<{ rows: ProspectLeadRow[]; total: number }> {
  const service = createServiceClient();
  const limit = Math.min(Math.max(Math.trunc(options.limit ?? 25), 1), LEAD_PAGE_SIZE);
  // `dismissed_at is null` dans les deux cas : on ne se présente pas à une
  // maison qu'on a sortie du vivier. Pour « todo » il fait partie du prédicat
  // de l'index, pour « partial » c'est la même règle, posée à la main.
  let req = service
    .from("prospect_lead")
    .select(LEAD_COLUMNS, { count: "exact" })
    .is("dismissed_at", null)
    .or(options.state === "partial" ? SOCIAL_PARTIAL_FILTER : SOCIAL_TODO_FILTER);
  if (options.department) req = req.eq("department", options.department);

  // Départage stable par id, comme le vivier : sans clé unique en dernier
  // critère, deux leads de même score s'échangent d'un appel à l'autre.
  const { data, error, count } = await req
    .order("score", { ascending: false, nullsFirst: false })
    .order("id")
    .limit(limit);
  if (error) {
    console.warn("[prospection] file du passage social", error);
    return { rows: [], total: 0 };
  }
  const rows = (data ?? []).map((row) => mapProspectLead(row as LeadDbRow));
  return { rows, total: count ?? rows.length };
}

/**
 * La file du repérage des liens : les maisons dont un réseau au moins n'est ni
 * connu ni cherché, du plus chaud au plus froid.
 *
 * C'est l'amont du passage social — celui-ci exige un lien déjà connu. Sans
 * cette file, la sélection se refaisait à chaque session et repassait sur des
 * fiches déjà fouillées la veille.
 *
 * RÉSEAU PAR RÉSEAU (migration 20260920120000). La file lisait enriched_at, une
 * date pour la maison entière : poser la Page Facebook sortait la fiche, et son
 * Instagram n'était plus jamais cherché. Désormais une fiche reste dans la file
 * tant qu'Instagram OU Facebook n'a été ni trouvé ni déclaré introuvable.
 *
 * Le filtre reproduit MOT POUR MOT le prédicat de prospect_lead_links_todo_idx,
 * au filtre `source` près qui le restreint : le toucher d'un côté sans l'autre
 * ferait retomber la requête en seq scan sans que rien ne le signale.
 *
 * - Les dates par réseau rendent la file finie : posées compte trouvé ou non.
 *   `retry` repasse sur les réseaux déjà cherchés sans succès, et il se demande.
 * - `source = 'prospects'` : les pizzerias. La réserve (« le nom ne dit pas si
 *   c'en est une ») ne mérite pas qu'on cherche son Instagram avant d'être
 *   qualifiée.
 * - À score égal, les maisons DÉJÀ fouillées passent devant : ce sont celles
 *   dont un réseau manque encore, souvent déjà suivies sur l'autre — trouver le
 *   second compte complète un passage social commencé.
 *
 * Le `total` est le compte de la file entière, pas de la page rendue — comme
 * pour le passage social, c'est lui qui dit ce qu'il reste après une session.
 *
 * Volontairement PAS de filtre sur prospect_id : une carte déjà au pipeline
 * mérite qu'on trouve son compte autant qu'un lead du vivier.
 */
const LINKS_TODO_FILTER = SOCIAL_NETWORKS.map((n) => `and(${n.urlColumn}.is.null,${n.searchedColumn}.is.null)`).join(",");
const LINKS_RETRY_FILTER = SOCIAL_NETWORKS.map((n) => `and(${n.urlColumn}.is.null,${n.searchedColumn}.not.is.null)`).join(",");

export async function listLinksTodo(
  options: { limit?: number; department?: string; retry?: boolean } = {},
): Promise<{ rows: ProspectLeadRow[]; total: number }> {
  const service = createServiceClient();
  const limit = Math.min(Math.max(Math.trunc(options.limit ?? 25), 1), LEAD_PAGE_SIZE);
  let req = service
    .from("prospect_lead")
    .select(LEAD_COLUMNS, { count: "exact" })
    .is("dismissed_at", null)
    .eq("source", "prospects")
    .or(options.retry ? LINKS_RETRY_FILTER : LINKS_TODO_FILTER);
  if (options.department) req = req.eq("department", options.department);

  // Départage stable par id, comme partout ailleurs : sans clé unique en
  // dernier critère, deux leads de même score s'échangent d'un appel à l'autre.
  const { data, error, count } = await req
    .order("score", { ascending: false, nullsFirst: false })
    .order("enriched_at", { ascending: true, nullsFirst: false })
    .order("id")
    .limit(limit);
  if (error) {
    console.warn("[prospection] file du repérage des liens", error);
    return { rows: [], total: 0 };
  }
  const rows = (data ?? []).map((row) => mapProspectLead(row as LeadDbRow));
  return { rows, total: count ?? rows.length };
}

/** Le catalogue des motifs d'écartement, dans l'ordre où l'écran les propose. */
export async function listDismissReasons(): Promise<DismissReason[]> {
  const service = createServiceClient();
  const { data, error } = await service
    .from("prospect_dismiss_reason")
    .select("id, label")
    .order("position")
    .order("label");
  if (error) {
    console.warn("[prospection] catalogue des motifs", error);
    return [];
  }
  return data ?? [];
}

/* ------------------------------------------------- Séquence de DM Instagram */

/** Un message de la séquence, tel que prospect_dm le garde. */
export type DmMessageRow = {
  id: string;
  leadId: string;
  kind: DmKind;
  variant: DmVariant | null;
  body: string;
  status: "brouillon" | "envoye" | "recu" | "abandonne";
  /** Envoyé / reçu le — null tant que c'est un brouillon. */
  at: string | null;
  igMessageId: string | null;
  contactId: string | null;
  /** Ce qui a été lu avant d'écrire (légende, carte, bio) — null = la photo seule. */
  citation: string | null;
  createdAt: string;
};

export const DM_COLUMNS = "id, lead_id, kind, variant, body, status, at, ig_message_id, contact_id, citation, created_at";

type DmDbRow = {
  id: string;
  lead_id: string;
  kind: string;
  variant: string | null;
  body: string;
  status: string;
  at: string | null;
  ig_message_id: string | null;
  contact_id: string | null;
  citation?: string | null;
  created_at: string;
};

export function mapDmMessage(row: DmDbRow): DmMessageRow {
  return {
    id: row.id,
    leadId: row.lead_id,
    kind: row.kind as DmKind,
    variant: row.variant === "A" || row.variant === "B" || row.variant === "C" ? row.variant : null,
    body: row.body,
    status: row.status as DmMessageRow["status"],
    at: row.at,
    igMessageId: row.ig_message_id,
    contactId: row.contact_id,
    citation: row.citation ?? null,
    createdAt: row.created_at,
  };
}

/** Les messages d'une fiche, du plus ancien au plus récent : le fil tel qu'il s'est écrit. */
export async function listDmMessages(leadId: string): Promise<DmMessageRow[]> {
  const service = createServiceClient();
  const { data, error } = await service.from("prospect_dm").select(DM_COLUMNS).eq("lead_id", leadId).order("created_at");
  if (error) {
    console.warn("[prospection] messages DM", error);
    return [];
  }
  return (data ?? []).map((row) => mapDmMessage(row as DmDbRow));
}

/**
 * Ce que la routine du jour a devant elle. Trois listes, dans l'ordre où elle
 * les traite : les relances dues, les DM à envoyer (commentaire posé la
 * veille), puis les maisons à commencer aujourd'hui (le commentaire de la
 * veille pour les DM de demain). `exhausted` sont les séquences arrivées à
 * J+10 sans réponse : l'appelant les met en pause.
 *
 * Les échéances se calculent ici en JS (dmDue) sur les fiches en séquence —
 * quelques dizaines à la fois, une lecture suffit — plutôt qu'en quatre
 * prédicats PostgREST qui devraient rester le miroir exact de crm-dm.ts.
 */
export type DmQueue = {
  relances: { lead: ProspectLeadRow; due: "relance1" | "relance2" }[];
  dms: ProspectLeadRow[];
  candidates: ProspectLeadRow[];
  exhausted: ProspectLeadRow[];
  totals: { candidates: number; inSequence: number; paused: number; replied: number };
};

/** Le filtre PostgREST des fiches en séquence : miroir de dmStage ≠ jamais/pause/repondu. */
const DM_IN_SEQUENCE_FILTER = "dm_sent_at.not.is.null,dm_commented_at.not.is.null";

export async function listDmQueue(options: { limit?: number; department?: string; now?: Date } = {}): Promise<DmQueue> {
  const service = createServiceClient();
  const now = options.now ?? new Date();
  const nowIso = now.toISOString();
  const limit = Math.min(Math.max(Math.trunc(options.limit ?? 5), 1), 50);

  // Les fiches en séquence : on a commenté ou écrit, pas de réponse, pas de
  // pause (une pause finie vaut « jamais » : la fiche repart par un commentaire),
  // pas coupée à la main. La carte vient avec : gagnée ou perdue, on ne relance plus.
  let inSeq = service
    .from("prospect_lead")
    .select(`${LEAD_COLUMNS}, prospect:prospect_id (stage)`)
    .is("dismissed_at", null)
    .is("dm_stopped_at", null)
    .is("dm_replied_at", null)
    .is("dm_paused_until", null)
    .or(DM_IN_SEQUENCE_FILTER)
    .order("dm_sent_at", { ascending: true, nullsFirst: false })
    .limit(500);
  if (options.department) inSeq = inSeq.eq("department", options.department);

  // Les maisons à commencer : suivies sur Instagram, jamais approchées ou
  // revenues de pause. Miroir de dmCandidate (crm-dm.ts). On lit large pour
  // pouvoir retirer en JS les cartes déjà gagnées ou perdues.
  let cand = service
    .from("prospect_lead")
    .select(`${LEAD_COLUMNS}, prospect:prospect_id (stage)`, { count: "exact" })
    .is("dismissed_at", null)
    .is("dm_stopped_at", null)
    .not("instagram_url", "is", null)
    .not("ig_followed_at", "is", null)
    .or(`and(dm_commented_at.is.null,dm_sent_at.is.null,dm_paused_until.is.null),dm_paused_until.lte.${nowIso}`)
    .order("score", { ascending: false, nullsFirst: false })
    .order("ig_followed_at", { ascending: true })
    .order("id")
    .limit(limit * 3);
  if (options.department) cand = cand.eq("department", options.department);

  const [seq, candidates, paused, replied] = await Promise.all([
    inSeq,
    cand,
    service.from("prospect_lead").select("id", { count: "exact", head: true }).or(`dm_stopped_at.not.is.null,dm_paused_until.gt.${nowIso}`),
    service.from("prospect_lead").select("id", { count: "exact", head: true }).not("dm_replied_at", "is", null),
  ]);
  if (seq.error) console.warn("[prospection] file DM (séquences)", seq.error);
  if (candidates.error) console.warn("[prospection] file DM (candidates)", candidates.error);

  const queue: DmQueue = {
    relances: [],
    dms: [],
    candidates: [],
    exhausted: [],
    totals: {
      candidates: candidates.count ?? 0,
      inSequence: 0,
      paused: paused.count ?? 0,
      replied: replied.count ?? 0,
    },
  };
  for (const raw of seq.data ?? []) {
    const { prospect, ...rest } = raw as LeadDbRow & { prospect: { stage: string } | null };
    if (prospect && (prospect.stage === "gagne" || prospect.stage === "perdu")) continue;
    queue.totals.inSequence += 1;
    const lead = mapProspectLead(rest);
    const due = dmDue(lead, now);
    if (due === "relance1" || due === "relance2") queue.relances.push({ lead, due });
    else if (due === "dm") queue.dms.push(lead);
    else if (due === "pause") queue.exhausted.push(lead);
  }
  for (const raw of candidates.data ?? []) {
    const { prospect, ...rest } = raw as LeadDbRow & { prospect: { stage: string } | null };
    if (prospect && (prospect.stage === "gagne" || prospect.stage === "perdu")) continue;
    const lead = mapProspectLead(rest);
    if (dmPaused(lead, now)) continue;
    queue.candidates.push(lead);
    if (queue.candidates.length >= limit) break;
  }
  return queue;
}

/**
 * La fiche qu'une conversation Instagram désigne : par l'IGSID appris à une
 * réponse précédente, sinon par le handle. Les fiches en séquence passent
 * devant — c'est à elles qu'on a écrit.
 */
export async function findLeadForConversation(input: { igsid?: string | null; username?: string | null }): Promise<ProspectLeadRow | null> {
  const service = createServiceClient();
  if (input.igsid) {
    const { data } = await service.from("prospect_lead").select(LEAD_COLUMNS).eq("dm_igsid", input.igsid).limit(1).maybeSingle();
    if (data) return mapProspectLead(data as LeadDbRow);
  }
  const handle = (input.username ?? "").trim().toLowerCase();
  if (!handle) return null;
  const { data } = await service
    .from("prospect_lead")
    .select(LEAD_COLUMNS)
    .ilike("instagram_url", `%instagram.com/${handle}%`)
    .limit(20);
  const rows = (data ?? []).map((row) => mapProspectLead(row as LeadDbRow)).filter((lead) => instagramHandle(lead.instagramUrl) === handle);
  if (!rows.length) return null;
  rows.sort((a, b) => Number(!!b.dmSentAt) - Number(!!a.dmSentAt));
  return rows[0];
}

/** Le bilan des variantes : envoyés, réponses, par variante et en tout. */
export async function getDmStats(now: Date = new Date()): Promise<DmStats> {
  const service = createServiceClient();
  const weekAgo = new Date(now.getTime() - 7 * 86_400_000).toISOString();
  const [leads, messages, paused] = await Promise.all([
    service.from("prospect_lead").select("dm_variant, dm_replied_at, dm_sent_at, dm_paused_until, dm_commented_at, dm_stopped_at").not("dm_commented_at", "is", null).limit(5000),
    service.from("prospect_dm").select("kind, at, status").in("status", ["envoye", "recu"]).limit(10000),
    service.from("prospect_lead").select("id", { count: "exact", head: true }).or(`dm_stopped_at.not.is.null,dm_paused_until.gt.${now.toISOString()}`),
  ]);
  const byVariant = new Map<DmVariant, { sent: number; replied: number }>([
    ["A", { sent: 0, replied: 0 }],
    ["B", { sent: 0, replied: 0 }],
    ["C", { sent: 0, replied: 0 }],
  ]);
  let inSequence = 0;
  for (const l of leads.data ?? []) {
    const v = l.dm_variant as DmVariant | null;
    if (l.dm_sent_at && v && byVariant.has(v)) {
      const b = byVariant.get(v)!;
      b.sent += 1;
      if (l.dm_replied_at) b.replied += 1;
    }
    const pausedNow = l.dm_paused_until && new Date(l.dm_paused_until).getTime() > now.getTime();
    if (!l.dm_replied_at && !pausedNow && !l.dm_paused_until && !l.dm_stopped_at) inSequence += 1;
  }
  const stats: DmStats = {
    byVariant: [...byVariant.entries()].map(([variant, v]) => ({ variant, ...v })),
    comments: 0,
    dms: 0,
    relances: 0,
    replies: 0,
    paused: paused.count ?? 0,
    inSequence,
    week: { comments: 0, dms: 0, relances: 0, replies: 0 },
  };
  for (const m of messages.data ?? []) {
    const recent = !!m.at && m.at >= weekAgo;
    if (m.kind === "commentaire") {
      stats.comments += 1;
      if (recent) stats.week.comments += 1;
    } else if (m.kind === "dm") {
      stats.dms += 1;
      if (recent) stats.week.dms += 1;
    } else if (m.kind === "relance1" || m.kind === "relance2") {
      stats.relances += 1;
      if (recent) stats.week.relances += 1;
    } else if (m.kind === "entrant") {
      stats.replies += 1;
      if (recent) stats.week.replies += 1;
    }
  }
  return stats;
}
