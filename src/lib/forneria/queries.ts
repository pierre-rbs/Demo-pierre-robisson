import "server-only";
/**
 * Forneria — lectures serveur (RLS-aware) + agrégations de capacité.
 */
import { cache } from "react";
import { createClient, getSessionUser } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { getActivePizzeriaRow } from "./active-pizzeria";
import { isPlatformAdminEmail } from "./platform-admin";
import { listMemberPizzeriaIds } from "./staff";
import { isAiImageStyle, type AiBackgroundConfig, type AiImageStyleId } from "./ai-image-styles";
import { PUBLIC_BUCKET } from "./integrations/ai-image-generate";
import { mapMenuItem, mapNewsPost, mapOrder, mapPizzeria, mapReservation, mapRoomCombo, mapRoomFixture, mapRoomTable, mapRoomTicket, mapRoomZone, mapSiteRequest, mapTeam } from "./mappers";
import type { SiteRequest } from "./custom-site";
import type { BookedLookup } from "./availability";
import { loadSeatingPlan } from "./salle/seating-store";
import type { SeatPlan, SeatingRow } from "./salle/seating";
import { dateKeyDiffDays, dateKeyInTz } from "./time";
import type { VatRateRow } from "./caisse/vat";
import type { InsightOrder, ReservationContact } from "./customers";
import type { PhotoPreset } from "./photo-slots";
import { mapPlatformDrinkRow, type PlatformDrink } from "./platform-drinks";
import { mapPlatformSupplementRow, type PlatformSupplement } from "./platform-supplements";
import type { CommentStatus, DeviceSession, GooglePhotoFetch, MenuImport, MenuItem, NewsPost, Order, PizzeriaConfig, Reservation, RoomGroup, RoomPlan, RoomTicket, TeamMember } from "./types";
import type { Cuisine } from "./cuisines";

/**
 * Catalogue plateforme de photos de pages, groupé par emplacement et trié
 * par sort_order (lecture publique). cache() déduplique layout + page.
 */
export const getPhotoPresets = cache(async (cuisine: Cuisine): Promise<Record<string, PhotoPreset[]>> => {
  const supabase = await createClient();
  const { data } = await supabase
    .from("platform_photo_preset")
    .select("id, slot, url, sort_order")
    .eq("cuisine", cuisine)
    .order("slot", { ascending: true })
    .order("sort_order", { ascending: true });
  const grouped: Record<string, PhotoPreset[]> = {};
  for (const row of data || []) {
    (grouped[row.slot] ??= []).push({ id: row.id, slot: row.slot, url: row.url, sortOrder: row.sort_order });
  }
  return grouped;
});

/**
 * Bibliothèque plateforme de boissons, triée, avec variantes par style
 * (lecture publique). Partagée entre toutes les cuisines — les marques sont
 * les mêmes quel que soit le concept. Le chemin de la photo source privée
 * n'est pas exposé — seul hasSource dit si « Régénérer » est possible.
 * cache() déduplique.
 */
export const getPlatformDrinks = cache(async (): Promise<PlatformDrink[]> => {
  const supabase = await createClient();
  const { data } = await supabase
    .from("platform_drink")
    .select("id, name, sort_order, source_image_path, platform_drink_image (style, status, url, error)")
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: true });
  return (data ?? []).map(mapPlatformDrinkRow);
});

/** Catalogue plateforme de suppléments, trié, avec variantes IA par style
 * (lecture publique). cache() déduplique. */
export const getPlatformSupplements = cache(async (cuisine: Cuisine): Promise<PlatformSupplement[]> => {
  const supabase = await createClient();
  const { data } = await supabase
    .from("platform_supplement")
    .select("id, name, sort_order, image_url, focus_x, focus_y, source_image_path, platform_supplement_image (style, status, url, error)")
    .eq("cuisine", cuisine)
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: true });
  return (data ?? []).map(mapPlatformSupplementRow);
});

/** Première photo du catalogue par emplacement — les défauts appliqués à la vitrine. */
async function getDefaultPhotos(cuisine: Cuisine): Promise<Record<string, string>> {
  const presets = await getPhotoPresets(cuisine);
  const defaults: Record<string, string> = {};
  for (const [slot, list] of Object.entries(presets)) if (list[0]) defaults[slot] = list[0].url;
  return defaults;
}

/** Vitrine publique : pizzeria par slug (RLS = publiée ou propriétaire). */
export async function getPizzeriaBySlug(slug: string): Promise<PizzeriaConfig | null> {
  const supabase = await createClient();
  const { data } = await supabase.from("pizzeria").select("*").eq("slug", slug).maybeSingle();
  if (!data) return null;
  const config = mapPizzeria(data);
  // Fallback catalogue : les emplacements vides héritent de la photo par défaut
  // de la plateforme. Uniquement ici (vitrine) — l'éditeur (getOwnedPizzeria)
  // doit voir le jsonb brut, sinon l'autosave figerait les fallbacks chez le tenant.
  config.photos = { ...(await getDefaultPhotos(config.cuisine)), ...config.photos };
  return config;
}

/** Pizzeria active du pizzaiolo connecté (1 par compte, sauf admin plateforme). */
export async function getOwnedPizzeria(): Promise<PizzeriaConfig | null> {
  const active = await getActivePizzeriaRow();
  return active ? mapPizzeria(active.row) : null;
}

/** Toutes les pizzerias du compte connecté (switcher admin), triées par
 * création. Les sites fermés (published = false, prospect perdu) n'y
 * apparaissent pas — ils se rouvrent depuis la carte CRM du prospect. */
export async function listOwnedPizzerias(): Promise<{ id: string; name: string; slug: string }[]> {
  const supabase = await createClient();
  const user = await getSessionUser();
  if (!user) return [];
  const { data } = await supabase
    .from("pizzeria")
    .select("id, name, slug")
    .eq("owner_id", user.id)
    .eq("published", true)
    .order("created_at", { ascending: true });
  return data || [];
}

/** Pizzerias du switcher du menu compte : sites owned publiés pour tout le
 * monde, + les démos publiées pour l'admin plateforme (quel que soit leur
 * owner — l'annuaire complet, sites clients compris, vit sur
 * /dashboard/sites).
 *
 * `viewAsOwner` : l'admin déguisé en pizzaiolo ne doit pas voir les autres
 * démos dans son menu compte (un tenant n'a qu'un site). On rend la liste vide
 * plutôt que de la filtrer — DashShell masque alors la section « Mes
 * pizzerias » entière (showSwitcher tombe à faux) et y met le retour en admin.
 * Note : ce filtre est cosmétique, comme tout le déguisement — la résolution
 * de la pizzeria active (active-pizzeria.ts) est délibérément épargnée, sans
 * quoi une démo orpheline deviendrait inaccessible. */
export async function listSwitcherPizzerias(viewAsOwner = false): Promise<{ id: string; name: string; slug: string }[]> {
  const supabase = await createClient();
  const user = await getSessionUser();
  if (!user) return [];
  if (viewAsOwner) return [];
  if (!isPlatformAdminEmail(user.email)) {
    // Un salarié peut tourner sur plusieurs adresses du même patron : le
    // switcher lui sert alors à changer de comptoir. Il ne s'affiche qu'à
    // partir de deux entrées, donc rien ne change pour le cas courant.
    const [owned, memberIds] = await Promise.all([listOwnedPizzerias(), listMemberPizzeriaIds()]);
    if (memberIds.length === 0) return owned;
    const { data: joined } = await supabase
      .from("pizzeria")
      .select("id, name, slug")
      .in("id", memberIds)
      .order("created_at", { ascending: true });
    const seen = new Set(owned.map((p) => p.id));
    return [...owned, ...(joined ?? []).filter((p) => !seen.has(p.id))];
  }
  const { data } = await supabase
    .from("pizzeria")
    .select("id, name, slug")
    .or(`owner_id.eq.${user.id},is_demo.eq.true`)
    .eq("published", true)
    .order("created_at", { ascending: true });
  return data || [];
}

/**
 * Les sites CLIENTS, pour la seconde liste du switcher de l'admin plateforme :
 * une démo récupérée par son patron quitte « Mes pizzerias », et l'admin doit
 * pouvoir y revenir (activer le standard, dépanner) sans passer par la page
 * Sites. Publiés ou non : un client qui monte son site a besoin d'aide aussi.
 * À part de listSwitcherPizzerias, que la Prospection lit comme « les démos
 * rattachables à une carte ». Vide pour un tenant et pendant la vue pizzaiolo.
 */
export async function listClientSitesForAdmin(viewAsOwner = false): Promise<{ id: string; name: string; slug: string }[]> {
  if (viewAsOwner) return [];
  const user = await getSessionUser();
  if (!user || !isPlatformAdminEmail(user.email)) return [];
  const supabase = await createClient();
  const { data } = await supabase
    .from("pizzeria")
    .select("id, name, slug")
    .eq("is_demo", false)
    .or(`owner_id.is.null,owner_id.neq.${user.id}`)
    .order("name", { ascending: true });
  return data || [];
}

export async function getMenu(pizzeriaId: string): Promise<MenuItem[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("menu_item")
    // Variantes IA embarquées : la RLS (owner only) rend la liste vide côté vitrine.
    .select("*, menu_item_ai_image(*)")
    .eq("pizzeria_id", pizzeriaId)
    .order("position", { ascending: true });
  return (data || []).map(mapMenuItem);
}

/**
 * Import de carte IA à afficher sur la page Menu : la ligne en cours
 * (pending/processing) ou en échec, null si terminé ou jamais importé.
 */
export async function getActiveMenuImport(pizzeriaId: string): Promise<MenuImport | null> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("menu_import")
    .select("id, pizzeria_id, status, source_filename, source_files, error, items_count, updated_at")
    .eq("pizzeria_id", pizzeriaId)
    .neq("status", "done")
    .maybeSingle();
  return (data as MenuImport | null) ?? null;
}

export type GooglePhotosOverview = { fetch: GooglePhotoFetch | null; pendingCount: number; skippedCount: number };

/**
 * État des photos Google Maps pour la page Menu : le dernier fetch (bandeau
 * récupération/échec), le nombre de photos restant à trier et le nombre de
 * photos passées (récupérables via « Revoir les photos passées »).
 */
export async function getGooglePhotosOverview(pizzeriaId: string): Promise<GooglePhotosOverview> {
  const supabase = await createClient();
  const [{ data: fetchRow }, { count: pending }, { count: skipped }] = await Promise.all([
    supabase
      .from("google_photo_fetch")
      .select("id, status, error, photos_count, updated_at")
      .eq("pizzeria_id", pizzeriaId)
      .maybeSingle(),
    supabase
      .from("google_photo")
      .select("id", { count: "exact", head: true })
      .eq("pizzeria_id", pizzeriaId)
      .eq("status", "pending"),
    supabase
      .from("google_photo")
      .select("id", { count: "exact", head: true })
      .eq("pizzeria_id", pizzeriaId)
      .eq("status", "skipped"),
  ]);
  return {
    fetch: (fetchRow as GooglePhotoFetch | null) ?? null,
    pendingCount: pending ?? 0,
    skippedCount: skipped ?? 0,
  };
}

export async function getTeam(pizzeriaId: string): Promise<TeamMember[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("team_member")
    .select("*")
    .eq("pizzeria_id", pizzeriaId)
    .order("position", { ascending: true });
  return (data || []).map(mapTeam);
}

/** Vitrine publique : actus publiées (posts Instagram synchronisés + manuelles). */
export async function getNews(pizzeriaId: string): Promise<NewsPost[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("news_post")
    .select("*")
    .eq("pizzeria_id", pizzeriaId)
    .eq("published", true)
    .order("posted_at", { ascending: false });
  return (data || []).map(mapNewsPost);
}

/** Dashboard (propriétaire) : toutes les actus, brouillons/masquées incluses. */
export async function getAllNews(pizzeriaId: string): Promise<NewsPost[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("news_post")
    .select("*")
    .eq("pizzeria_id", pizzeriaId)
    .order("posted_at", { ascending: false });
  return (data || []).map(mapNewsPost);
}

export async function getOrders(pizzeriaId: string): Promise<Order[]> {
  const supabase = await createClient();
  // On exclut les paiements en ligne en attente/échoués : ils n'entrent dans le
  // flux cuisine qu'une fois réglés (payment_status = paid) ou réglés sur place (unpaid).
  const { data } = await supabase
    .from("pizza_order")
    .select("*")
    .eq("pizzeria_id", pizzeriaId)
    .not("payment_status", "in", "(pending,failed)")
    .order("created_at", { ascending: false })
    .limit(200);
  return (data || []).map(mapOrder);
}

/**
 * Historique COMPLET des commandes pour le carnet clients et les statistiques,
 * colonnes réduites. Paginé par tranches de 1000 : PostgREST plafonne chaque
 * réponse à 1000 lignes, retirer le limit ne suffirait pas. Même filtre
 * paiement que getOrders (les paniers en ligne jamais réglés n'existent pas).
 */
export async function getOrdersForInsights(pizzeriaId: string): Promise<InsightOrder[]> {
  const supabase = await createClient();
  const PAGE = 1000;
  const out: InsightOrder[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data } = await supabase
      .from("pizza_order")
      .select("id, public_ref, client_name, first_name, last_name, phone, email, items, total, mode, status, source, marketing_consent, created_at")
      .eq("pizzeria_id", pizzeriaId)
      .not("payment_status", "in", "(pending,failed)")
      .order("created_at", { ascending: false })
      .range(from, from + PAGE - 1);
    const rows = data || [];
    for (const r of rows) {
      out.push({
        id: r.id,
        public_ref: r.public_ref,
        client_name: r.client_name,
        first_name: r.first_name,
        last_name: r.last_name,
        phone: r.phone,
        email: r.email,
        items: (r.items as InsightOrder["items"]) || [],
        total: Number(r.total),
        mode: r.mode as InsightOrder["mode"],
        status: r.status as InsightOrder["status"],
        source: r.source,
        marketing_consent: r.marketing_consent,
        created_at: r.created_at,
      });
    }
    if (rows.length < PAGE) break;
  }
  return out;
}

/** Contacts des réservations (enrichissement du carnet clients), même pagination. */
export async function getReservationContacts(pizzeriaId: string): Promise<ReservationContact[]> {
  const supabase = await createClient();
  const PAGE = 1000;
  const out: ReservationContact[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data } = await supabase
      .from("reservation")
      .select("name, phone, email, created_at")
      .eq("pizzeria_id", pizzeriaId)
      .order("created_at", { ascending: false })
      .range(from, from + PAGE - 1);
    const rows = data || [];
    out.push(...rows);
    if (rows.length < PAGE) break;
  }
  return out;
}

export async function getReservations(pizzeriaId: string): Promise<Reservation[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("reservation")
    .select("*, reservation_table(table_id)")
    .eq("pizzeria_id", pizzeriaId)
    .order("created_at", { ascending: false })
    .limit(200);
  return (data || []).map(mapReservation);
}

/** Les réservations confirmées d'un jour, tables comprises — ce que le poste de salle affiche sur le plan. */
export async function getDayReservations(pizzeriaId: string, dateKey: string): Promise<Reservation[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("reservation")
    .select("*, reservation_table(table_id)")
    .eq("pizzeria_id", pizzeriaId)
    .eq("date", dateKey)
    .eq("status", "confirmee")
    .order("mins");
  return (data || []).map(mapReservation);
}

/** Commentaire d'avis approuvé, sérialisable côté vitrine (sans PII). */
export type PublicReviewComment = {
  id: string;
  rating: number | null;
  comment: string;
  author: string;
  submittedAt: string;
};

/**
 * Commentaires approuvés pour la vitrine (service client : la table review
 * n'a volontairement pas de SELECT public, email + token y vivent).
 * Projection stricte : prénom seul, jamais d'email ni de token.
 */
export async function getApprovedComments(pizzeriaId: string, limit = 12): Promise<PublicReviewComment[]> {
  const svc = createServiceClient();
  const { data } = await svc
    .from("review")
    .select("id, rating, comment, submitted_at, pizza_order(client_name), reservation(name)")
    .eq("pizzeria_id", pizzeriaId)
    .eq("comment_status", "approved")
    .not("comment", "is", null)
    .not("submitted_at", "is", null)
    .order("submitted_at", { ascending: false })
    .limit(limit);
  return (data || [])
    .filter((r) => (r.comment || "").trim())
    .map((r) => {
      const fullName = r.pizza_order?.client_name || r.reservation?.name || "";
      return {
        id: r.id,
        rating: r.rating,
        comment: (r.comment as string).trim(),
        author: fullName.trim().split(/\s+/)[0] || "Un client",
        submittedAt: r.submitted_at as string,
      };
    });
}

/** Avis soumis, vus par le pizzaiolo (RLS owner) — pour la page de modération. */
export type OwnerReview = {
  id: string;
  rating: number | null;
  comment: string | null;
  commentStatus: CommentStatus;
  submittedAt: string;
  ref: string;
  clientName: string;
  items: { name: string; rating: number | null }[];
};

export async function getOwnerReviews(pizzeriaId: string): Promise<OwnerReview[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("review")
    .select(
      "id, rating, comment, comment_status, submitted_at, pizza_order(public_ref, client_name), reservation(public_ref, name), review_item(rating, menu_item(name))"
    )
    .eq("pizzeria_id", pizzeriaId)
    .not("submitted_at", "is", null)
    .order("submitted_at", { ascending: false })
    .limit(200);
  return (data || []).map((r) => ({
    id: r.id,
    rating: r.rating,
    comment: r.comment,
    commentStatus: (r.comment_status as CommentStatus) || "pending",
    submittedAt: r.submitted_at as string,
    ref: r.pizza_order?.public_ref || r.reservation?.public_ref || "",
    clientName: r.pizza_order?.client_name || r.reservation?.name || "Client",
    items: (r.review_item || []).map((ri) => ({
      name: ri.menu_item?.name || "Produit supprimé",
      rating: ri.rating,
    })),
  }));
}

/** Map des pizzas déjà réservées par créneau (service client : vitrine anonyme). */
export async function getPickupBooked(pizzeriaId: string): Promise<BookedLookup> {
  const svc = createServiceClient();
  const { data } = await svc
    .from("pizza_order")
    .select("slot_date, slot_mins, pizza_count, status")
    .eq("pizzeria_id", pizzeriaId)
    .neq("status", "annulee")
    .not("payment_status", "in", "(pending,failed)");
  const m = new Map<string, number>();
  for (const o of data || []) {
    if (!o.slot_date || o.slot_mins == null) continue;
    const k = `${o.slot_date}_${o.slot_mins}`;
    m.set(k, (m.get(k) || 0) + (o.pizza_count || 0));
  }
  return (dateKey, mins) => m.get(`${dateKey}_${mins}`) || 0;
}

/** Lignes sérialisables (sans PII) des pizzas réservées par créneau — pour le client. */
export async function getPickupBookedRows(pizzeriaId: string): Promise<{ date: string; mins: number; pizzas: number }[]> {
  const svc = createServiceClient();
  const { data } = await svc
    .from("pizza_order")
    .select("slot_date, slot_mins, pizza_count, status")
    .eq("pizzeria_id", pizzeriaId)
    .neq("status", "annulee")
    .not("payment_status", "in", "(pending,failed)");
  return (data || [])
    .filter((o) => o.slot_date && o.slot_mins != null)
    .map((o) => ({ date: o.slot_date as string, mins: o.slot_mins as number, pizzas: o.pizza_count || 0 }));
}

/**
 * Lignes sérialisables des réservations à venir — pour que le navigateur
 * dessine la grille de créneaux. Sans nom ni téléphone. La clé est un simple
 * rang sur la vitrine ; le carnet, lui, reçoit l'id pour pouvoir exclure la
 * réservation qu'il est en train de déplacer.
 */
export async function getReservationRows(pizzeriaId: string, opts: { withIds?: boolean } = {}): Promise<SeatingRow[]> {
  const svc = createServiceClient();
  const { data } = await svc
    .from("reservation")
    .select("id, date, mins, party, status, zone_id, pinned, reservation_table(table_id)")
    .eq("pizzeria_id", pizzeriaId)
    .neq("status", "annulee");
  const todayKey = dateKeyInTz(new Date(), "Europe/Paris");
  return (data || [])
    .filter((r) => dateKeyDiffDays(todayKey, r.date) >= -1)
    .map((r, i) => ({
      key: opts.withIds ? r.id : String(i),
      date: r.date,
      mins: r.mins,
      party: r.party,
      zoneId: r.zone_id,
      tableIds: (r.reservation_table ?? []).map((x) => x.table_id),
      pinned: r.pinned,
    }));
}

/** Le plan de salle tel que la vitrine le lit : anonyme, donc via le service role, et sans rien de plus que les tables. */
export async function getPublicSeatingPlan(pizzeriaId: string): Promise<SeatPlan> {
  return loadSeatingPlan(createServiceClient(), pizzeriaId);
}

/** Map des couverts déjà réservés par créneau (± durée table). */
export async function getReservationBooked(pizzeriaId: string, durationMin = 90): Promise<BookedLookup> {
  const svc = createServiceClient();
  const { data } = await svc
    .from("reservation")
    .select("date, mins, party, status")
    .eq("pizzeria_id", pizzeriaId)
    .neq("status", "annulee");
  const rows = data || [];
  return (dateKey, mins) =>
    rows
      .filter((r) => r.date === dateKey && Math.abs((r.mins || 0) - mins) < durationMin)
      .reduce((s, r) => s + (r.party || 0), 0);
}

/** Sessions actives + connexions récentes du compte connecté (RPC security definer, voir migration device_sessions). */
/** Dossier d'onboarding Stancer (API Partenaire) de la pizzeria, s'il existe. */
export async function getStancerOnboarding(
  pizzeriaId: string,
): Promise<{ status: string; subscriptionLink: string | null } | null> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("stancer_onboarding")
    .select("status, subscription_link")
    .eq("pizzeria_id", pizzeriaId)
    .maybeSingle();
  if (!data) return null;
  return { status: data.status, subscriptionLink: data.subscription_link };
}

/**
 * Fonds de référence globaux des visuels IA, par style → URL publique.
 * Lecture publique (policy select) ; l'écriture est réservée au super admin
 * (actions/ai-backgrounds.ts, service role).
 */
export async function getAiBackgrounds(cuisine: Cuisine): Promise<Partial<Record<AiImageStyleId, AiBackgroundConfig>>> {
  const supabase = await createClient();
  const { data } = await supabase.from("platform_ai_background").select("style, path, focus_x, focus_y").eq("cuisine", cuisine);
  const backgrounds: Partial<Record<AiImageStyleId, AiBackgroundConfig>> = {};
  for (const row of data || []) {
    if (!isAiImageStyle(row.style)) continue;
    backgrounds[row.style] = {
      url: supabase.storage.from(PUBLIC_BUCKET).getPublicUrl(row.path).data.publicUrl,
      focusX: row.focus_x,
      focusY: row.focus_y,
    };
  }
  return backgrounds;
}

export async function getDeviceSessions(): Promise<DeviceSession[]> {
  const supabase = await createClient();
  const { data } = await supabase.rpc("list_device_sessions");
  return (data ?? []).map((r) => ({
    id: r.id,
    userAgent: r.user_agent,
    ip: r.ip,
    city: r.city,
    region: r.region,
    country: r.country,
    createdAt: r.created_at,
    lastSeenAt: r.last_seen_at,
    revokedAt: r.revoked_at,
    isActive: r.is_active,
    isCurrent: r.is_current,
  }));
}

/**
 * Dernière demande de site sur-mesure du tenant (toutes issues confondues) :
 * le bloc de « Mes pages » affiche son état, ou rouvre le formulaire si elle
 * est close. RLS : le pizzaiolo ne voit que les siennes (owns_pizzeria).
 */
export async function getLastSiteRequest(pizzeriaId: string): Promise<SiteRequest | null> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("site_request")
    .select("*")
    .eq("pizzeria_id", pizzeriaId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return data ? mapSiteRequest(data) : null;
}

/* -------------------------------------------------------------------------- */
/* La salle                                                                    */
/* -------------------------------------------------------------------------- */

/**
 * Le plan complet d'un établissement. Les groupes ne sont pas une table à
 * lire : ils se recomposent depuis `room_table.group_id`, ce qui évite de
 * maintenir deux vérités sur qui est collé à qui.
 */
export const getRoomPlan = cache(async (pizzeriaId: string): Promise<RoomPlan> => {
  const supabase = await createClient();
  const [zones, tables, fixtures, combos] = await Promise.all([
    supabase.from("room_zone").select("*").eq("pizzeria_id", pizzeriaId).order("position").order("created_at"),
    supabase.from("room_table").select("*").eq("pizzeria_id", pizzeriaId).order("created_at"),
    supabase.from("room_fixture").select("*").eq("pizzeria_id", pizzeriaId).order("created_at"),
    supabase.from("room_combo").select("*").eq("pizzeria_id", pizzeriaId).order("position").order("created_at"),
  ]);

  const mappedTables = (tables.data || []).map(mapRoomTable);
  const groups: RoomGroup[] = [];
  for (const t of mappedTables) {
    if (!t.groupId) continue;
    const g = groups.find((x) => x.id === t.groupId);
    if (g) g.tableIds.push(t.id);
    else groups.push({ id: t.groupId, tableIds: [t.id] });
  }

  return {
    zones: (zones.data || []).map(mapRoomZone),
    tables: mappedTables,
    fixtures: (fixtures.data || []).map(mapRoomFixture),
    // Un « groupe » d'une seule table n'en est pas un : il reste de la table
    // détachée avant que la ligne room_group ne soit ramassée.
    groups: groups.filter((g) => g.tableIds.length > 1),
    combos: (combos.data || []).map(mapRoomCombo),
  };
});

/** Les tickets encore ouverts, avec leurs lignes et leurs règlements. */
export const getOpenRoomTickets = cache(async (pizzeriaId: string): Promise<RoomTicket[]> => {
  const supabase = await createClient();
  const { data: tickets } = await supabase
    .from("room_ticket")
    .select("*")
    .eq("pizzeria_id", pizzeriaId)
    .neq("status", "paye")
    .order("opened_at", { ascending: false });
  if (!tickets?.length) return [];

  const ids = tickets.map((t) => t.id);
  const [lines, payments] = await Promise.all([
    supabase.from("room_ticket_line").select("*").in("ticket_id", ids).order("created_at"),
    supabase.from("room_ticket_payment").select("*").in("ticket_id", ids).order("created_at"),
  ]);

  return tickets.map((t) =>
    mapRoomTicket(
      t,
      (lines.data || []).filter((l) => l.ticket_id === t.id),
      (payments.data || []).filter((p) => p.ticket_id === t.id),
    ),
  );
});

/**
 * La grille de TVA en vigueur. Le référentiel est national et lu publiquement :
 * l'écran de caisse en a besoin pour afficher la ventilation d'une addition
 * avant qu'elle ne soit scellée.
 */
export const getVatRates = cache(async (): Promise<VatRateRow[]> => {
  const supabase = await createClient();
  const { data } = await supabase.from("vat_rate").select("category, mode, rate_bp").is("valid_to", null);
  return (data ?? []) as VatRateRow[];
});
