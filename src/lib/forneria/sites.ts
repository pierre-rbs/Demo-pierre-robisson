import "server-only";
/**
 * Forneria — annuaire admin de TOUS les sites (démos + clients), pour la page
 * /dashboard/sites. Tout en service role (la liste croise pizzeria et
 * profiles, illisible en RLS standard) : à n'appeler QU'APRÈS un gate
 * isPlatformAdmin — même posture que crm.ts.
 */
import { createServiceClient } from "@/lib/supabase/service";
import { normalizeCuisine, type Cuisine } from "./cuisines";
import { subscriptionRevenueToDate } from "./crm-stages";
import { isSiteRequestStatus, type SiteRequest } from "./custom-site";
import { parseSiteTheme, type SiteTheme } from "./site-theme";

export type PlatformSiteRow = {
  id: string;
  slug: string;
  name: string;
  cuisine: Cuisine;
  published: boolean;
  isDemo: boolean;
  createdAt: string;
  ownerId: string | null;
  ownerEmail: string | null;
  customDomain: string | null;
  /** Commandes cumulées du site (hors annulées), depuis toujours. */
  ordersCount: number;
  /** CA resto : cumul des commandes du site (hors annulées) — l'argent du restaurateur. */
  revenueEur: number;
  /** CA Forneria : abonnement encaissé à date (mois entamés × prix) — l'argent de la plateforme. */
  forneriaRevenueEur: number;
  /** Coût plateforme cumulé attribué au site (platform_cost : IA, SerpAPI, courrier…). */
  costEur: number;
  /** Thème sur-mesure appliqué (`{}` = vitrine standard) — éditable ici. */
  siteTheme: SiteTheme;
  /** Demande d'activation du standard restée sans suite (null sinon) : un badge qui mène à sa page Standard. */
  standardRequestedAt: string | null;
};

/** Demande de site sur-mesure, jointe au site qui l'a envoyée. */
export type SiteRequestRow = SiteRequest & { slug: string; pizzeriaName: string; ownerEmail: string | null };

export async function listAllSites(): Promise<PlatformSiteRow[]> {
  const service = createServiceClient();
  const [{ data: pizzerias }, { data: orders }, { data: costs }, { data: subs }] = await Promise.all([
    service
      .from("pizzeria")
      .select("id, slug, name, cuisine, published, is_demo, created_at, owner_id, custom_domain, site_theme, standard_requested_at, standard_enabled")
      .order("created_at", { ascending: false }),
    // Cumul depuis toujours (l'annuaire juge la vie entière d'un site, pas
    // une fenêtre) — même convention que partout : seules les annulées sortent.
    service.from("pizza_order").select("pizzeria_id, total, status").neq("status", "annulee"),
    // Coûts attribués à un site ; les lignes sans pizzeria_id (frais
    // mutualisés ou démo supprimée) restent hors annuaire.
    service.from("platform_cost").select("pizzeria_id, amount_eur").not("pizzeria_id", "is", null),
    service.from("subscription").select("pizzeria_id, monthly_price, started_at, canceled_at"),
  ]);

  const orderAgg = new Map<string, { count: number; revenue: number }>();
  for (const o of orders ?? []) {
    const agg = orderAgg.get(o.pizzeria_id) ?? { count: 0, revenue: 0 };
    agg.count += 1;
    agg.revenue += Number(o.total);
    orderAgg.set(o.pizzeria_id, agg);
  }
  const costByPz = new Map<string, number>();
  for (const c of costs ?? []) {
    if (!c.pizzeria_id) continue;
    costByPz.set(c.pizzeria_id, (costByPz.get(c.pizzeria_id) ?? 0) + Number(c.amount_eur));
  }
  // Abonnement encaissé à date (même calcul que l'onglet Ventes) — 1-1 par pizzeria.
  const now = new Date();
  const forneriaByPz = new Map(
    (subs ?? []).map((s) => [
      s.pizzeria_id,
      subscriptionRevenueToDate({ monthlyPrice: Number(s.monthly_price), startedAt: s.started_at, canceledAt: s.canceled_at }, now),
    ]),
  );

  const ownerIds = [...new Set((pizzerias ?? []).map((p) => p.owner_id).filter((id): id is string => !!id))];
  const { data: owners } = ownerIds.length
    ? await service.from("profiles").select("id, email").in("id", ownerIds)
    : { data: [] as { id: string; email: string | null }[] };
  const emailById = new Map((owners ?? []).map((o) => [o.id, o.email]));

  return (pizzerias ?? []).map((p) => ({
    id: p.id,
    slug: p.slug,
    name: p.name,
    cuisine: normalizeCuisine(p.cuisine),
    published: p.published,
    isDemo: p.is_demo,
    createdAt: p.created_at,
    ownerId: p.owner_id,
    ownerEmail: (p.owner_id && emailById.get(p.owner_id)) || null,
    customDomain: p.custom_domain,
    ordersCount: orderAgg.get(p.id)?.count ?? 0,
    revenueEur: orderAgg.get(p.id)?.revenue ?? 0,
    forneriaRevenueEur: forneriaByPz.get(p.id) ?? 0,
    costEur: costByPz.get(p.id) ?? 0,
    siteTheme: parseSiteTheme(p.site_theme),
    standardRequestedAt: p.standard_enabled ? null : p.standard_requested_at,
  }));
}

/**
 * Toutes les demandes de site sur-mesure, la plus récente d'abord, avec le
 * site et le propriétaire qui les ont envoyées. Service role après gate
 * isPlatformAdmin — même posture que listAllSites().
 */
export async function listSiteRequests(): Promise<SiteRequestRow[]> {
  const service = createServiceClient();
  const { data } = await service
    .from("site_request")
    .select("*, pizzeria(slug, name, owner_id)")
    .order("created_at", { ascending: false });
  const rows = (data ?? []) as (Record<string, unknown> & {
    pizzeria: { slug: string; name: string; owner_id: string | null } | null;
  })[];

  const ownerIds = [...new Set(rows.map((r) => r.pizzeria?.owner_id).filter((id): id is string => !!id))];
  const { data: owners } = ownerIds.length
    ? await service.from("profiles").select("id, email").in("id", ownerIds)
    : { data: [] as { id: string; email: string | null }[] };
  const emailById = new Map((owners ?? []).map((o) => [o.id, o.email]));

  return rows.map((r) => ({
    id: String(r.id),
    pizzeriaId: String(r.pizzeria_id),
    status: isSiteRequestStatus(r.status) ? r.status : "nouvelle",
    brief: String(r.brief ?? ""),
    refs: String(r.refs ?? ""),
    phone: String(r.phone ?? ""),
    priceHt: Number(r.price_ht),
    quotedAt: (r.quoted_at as string | null) ?? null,
    paidAt: (r.paid_at as string | null) ?? null,
    deliveredAt: (r.delivered_at as string | null) ?? null,
    createdAt: String(r.created_at),
    slug: r.pizzeria?.slug ?? "",
    pizzeriaName: r.pizzeria?.name ?? "",
    ownerEmail: (r.pizzeria?.owner_id && emailById.get(r.pizzeria.owner_id)) || null,
  }));
}
