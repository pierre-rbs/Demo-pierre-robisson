/**
 * Forneria — conversion des lignes DB (snake_case) vers les types métier.
 */
import { parseClosures } from "./closures";
import type { Database } from "@/types/supabase";
import { AI_IMAGE_STYLES } from "./ai-image-styles";
import { DEFAULT_CONFIG } from "./defaults";
import { normalizeCuisine } from "./cuisines";
import { parseSiteTheme } from "./site-theme";
import { isSiteRequestStatus, type SiteRequest } from "./custom-site";
import { normalizeAllergens, parseMeatOrigins } from "./allergens";
import type {
  AiImageVariant,
  MenuItem,
  NewsPost,
  OnboardingTour,
  Order,
  PizzeriaConfig,
  Reservation,
  RoomCombo,
  RoomFixture,
  RoomTable,
  RoomTicket,
  RoomTicketLine,
  RoomPayment,
  RoomZone,
  TeamMember,
} from "./types";

type PizzeriaRow = Database["public"]["Tables"]["pizzeria"]["Row"];
type MenuRow = Database["public"]["Tables"]["menu_item"]["Row"];
type AiImageRow = Database["public"]["Tables"]["menu_item_ai_image"]["Row"];
type TeamRow = Database["public"]["Tables"]["team_member"]["Row"];
type OrderRow = Database["public"]["Tables"]["pizza_order"]["Row"];
type ReservationRow = Database["public"]["Tables"]["reservation"]["Row"];
type NewsRow = Database["public"]["Tables"]["news_post"]["Row"];

export function mapPizzeria(row: PizzeriaRow): PizzeriaConfig {
  return {
    id: row.id,
    slug: row.slug,
    cuisine: normalizeCuisine(row.cuisine),
    name: row.name || DEFAULT_CONFIG.name,
    tagline: row.tagline ?? DEFAULT_CONFIG.tagline,
    intro: row.intro ?? DEFAULT_CONFIG.intro,
    address: row.address ?? "",
    phone: row.phone ?? "",
    email: row.email ?? "",
    legalName: row.legal_name ?? "",
    siret: row.siret ?? "",
    vatNumber: row.vat_number ?? "",
    meatOrigins: parseMeatOrigins(row.meat_origins),
    allergenNotice: row.allergen_notice ?? "",
    brandColor: row.brand_color,
    secondaryColor: row.secondary_color,
    accentColor: row.accent_color,
    heroFrom: row.hero_from,
    heroMid: row.hero_mid,
    heroTo: row.hero_to,
    font: row.font,
    roundness: row.roundness,
    siteTheme: parseSiteTheme(row.site_theme),
    logo: row.logo_url,
    logoLight: row.logo_light_url,
    showLogo: row.show_logo ?? true,
    photos: (row.photos as Record<string, string>) || {},
    schedule: (row.schedule as PizzeriaConfig["schedule"]) ?? DEFAULT_CONFIG.schedule,
    forceClosed: row.force_closed,
    locationOverride: (row.location_override as PizzeriaConfig["locationOverride"]) ?? null,
    closures: parseClosures(row.closures),
    modes: (row.modes as PizzeriaConfig["modes"]) || DEFAULT_CONFIG.modes,
    deliveryFee: Number(row.delivery_fee),
    minOrder: Number(row.min_order),
    deliveryRadius: Number(row.delivery_radius),
    deliveryZones: row.delivery_zones ?? "",
    payments: (row.payments as PizzeriaConfig["payments"]) || DEFAULT_CONFIG.payments,
    slots: (row.slots as PizzeriaConfig["slots"]) || DEFAULT_CONFIG.slots,
    // Fusion clé à clé : un réglage ajouté après coup (le gel du plan) prend sa
    // valeur par défaut sur les établissements qui n'ont jamais rouvert l'écran.
    reservation: { ...DEFAULT_CONFIG.reservation, ...((row.reservation as Partial<PizzeriaConfig["reservation"]>) || {}) },
    pages: (row.pages as PizzeriaConfig["pages"]) || {},
    plan: row.plan || "pro",
    published: row.published,
    isDemo: row.is_demo ?? false,
    rating: row.rating != null ? Number(row.rating) : null,
    ratingCount: row.rating_count ?? 0,
    timezone: row.timezone || "Europe/Paris",
    customDomain: row.custom_domain,
    domainStatus: (row.domain_status as PizzeriaConfig["domainStatus"]) || "none",
    onlinePayment: row.online_payment ?? false,
    stancerConnected: row.stancer_connected ?? false,
    stancerMode: (row.stancer_mode as PizzeriaConfig["stancerMode"]) || "test",
    posPrint: row.pos_print ?? false,
    kitchenPaperMode: row.kitchen_paper_mode ?? false,
    printerSeenAt: row.printer_seen_at ?? null,
    printerSeenVia: (row.printer_seen_via as PizzeriaConfig["printerSeenVia"]) ?? null,
    sumupConnected: row.sumup_connected ?? false,
    instagramConnected: row.instagram_connected ?? false,
    instagramUsername: row.instagram_username,
    instagramLastSyncAt: row.instagram_last_sync_at,
    hasNews: row.has_news ?? false,
    googleMapsUrl: row.google_maps_url,
    onboardingTour: (row.onboarding_tour as OnboardingTour | null) ?? null,
    growthChecklist: (row.growth_checklist as Record<string, boolean> | null) ?? {},
    orderHorizonDays: row.order_horizon_days ?? DEFAULT_CONFIG.orderHorizonDays,
    standardEnabled: row.standard_enabled ?? false,
    standardNumber: row.standard_number ?? null,
    standardVoice: row.standard_voice || DEFAULT_CONFIG.standardVoice,
    standardInstructions: row.standard_instructions ?? "",
    standardOrderValidation: row.standard_order_validation ?? false,
    standardSmsRecap: row.standard_sms_recap ?? true,
    standardRequestedAt: row.standard_requested_at ?? null,
    standardActivatedAt: row.standard_activated_at ?? null,
  };
}

export function mapNewsPost(row: NewsRow): NewsPost {
  return {
    id: row.id,
    source: row.source as NewsPost["source"],
    title: row.title,
    body: row.body,
    imageUrl: row.image_url,
    published: row.published,
    postedAt: row.posted_at,
    instagramPermalink: row.instagram_permalink,
    instagramMediaType: row.instagram_media_type as NewsPost["instagramMediaType"],
  };
}

export function mapAiImageVariant(row: AiImageRow): AiImageVariant {
  return {
    id: row.id,
    menu_item_id: row.menu_item_id,
    style: row.style,
    status: row.status as AiImageVariant["status"],
    url: row.url,
    error: row.error,
    seen_at: row.seen_at,
    updated_at: row.updated_at,
  };
}

// Ordre d'affichage des variantes = ordre du registre (styles inconnus en fin).
const STYLE_ORDER = new Map(AI_IMAGE_STYLES.map((s, i) => [s.id as string, i]));
const styleRank = (style: string) => STYLE_ORDER.get(style) ?? AI_IMAGE_STYLES.length;

export function mapMenuItem(row: MenuRow & { menu_item_ai_image?: AiImageRow[] }): MenuItem {
  return {
    id: row.id,
    pizzeria_id: row.pizzeria_id,
    name: row.name,
    type: row.type as MenuItem["type"],
    ingredients: row.ingredients ?? "",
    price: Number(row.price),
    was: row.was != null ? Number(row.was) : null,
    sizes: (row.sizes as MenuItem["sizes"]) || [],
    applies_to: (row.applies_to as MenuItem["applies_to"]) ?? null,
    vat_category: (row.vat_category as MenuItem["vat_category"]) || "immediat",
    rating: row.rating != null ? Number(row.rating) : null,
    rating_count: row.rating_count,
    badges: (row.badges as MenuItem["badges"]) || [],
    image_url: row.image_url,
    source_image_path: row.source_image_path,
    uploaded_image_url: row.uploaded_image_url,
    ai_images: (row.menu_item_ai_image ?? [])
      .map(mapAiImageVariant)
      .sort((a, b) => styleRank(a.style) - styleRank(b.style)),
    image_focus_x: row.image_focus_x ?? 50,
    image_focus_y: row.image_focus_y ?? 50,
    dispo: row.dispo,
    position: row.position,
    order_count: row.order_count,
    special_from: row.special_from,
    special_until: row.special_until,
    view3d_enabled: row.view3d_enabled ?? false,
    allergens: normalizeAllergens(row.allergens),
    allergens_confirmed_at: row.allergens_confirmed_at ?? null,
  };
}

export function mapTeam(row: TeamRow): TeamMember {
  return {
    id: row.id,
    pizzeria_id: row.pizzeria_id,
    name: row.name,
    role: row.role ?? "",
    bio: row.bio ?? "",
    photo_url: row.photo_url,
    position: row.position,
  };
}

export function mapOrder(row: OrderRow): Order {
  return {
    id: row.id,
    pizzeria_id: row.pizzeria_id,
    public_ref: row.public_ref,
    source: row.source as Order["source"],
    client_name: row.client_name,
    first_name: row.first_name,
    last_name: row.last_name,
    phone: row.phone ?? undefined,
    email: row.email ?? undefined,
    address: row.address ?? undefined,
    items: (row.items as Order["items"]) || [],
    pizza_count: row.pizza_count,
    total: Number(row.total),
    mode: row.mode as Order["mode"],
    slot_date: row.slot_date,
    slot_mins: row.slot_mins,
    status: row.status as Order["status"],
    payment_status: (row.payment_status as Order["payment_status"]) || "unpaid",
    payment_provider: row.payment_provider,
    payment_id: row.payment_id,
    paid_at: row.paid_at,
    marketing_consent: row.marketing_consent,
    to_confirm: row.to_confirm ?? false,
    notes: row.notes ?? undefined,
    created_at: row.created_at,
  };
}

/** Les tables attribuées arrivent par la jointure `reservation_table(table_id)` quand la requête la demande. */
export function mapReservation(row: ReservationRow & { reservation_table?: { table_id: string }[] | null }): Reservation {
  return {
    id: row.id,
    pizzeria_id: row.pizzeria_id,
    public_ref: row.public_ref,
    source: row.source,
    name: row.name,
    phone: row.phone ?? "",
    email: row.email ?? undefined,
    party: row.party,
    date: row.date,
    mins: row.mins,
    status: row.status as Reservation["status"],
    notes: row.notes ?? undefined,
    created_at: row.created_at,
    zone_id: row.zone_id ?? null,
    pinned: row.pinned ?? false,
    table_ids: (row.reservation_table ?? []).map((x) => x.table_id),
  };
}

type SiteRequestRow = Database["public"]["Tables"]["site_request"]["Row"];

/** Demande de site sur-mesure — un statut hors registre retombe sur « nouvelle ». */
export function mapSiteRequest(row: SiteRequestRow): SiteRequest {
  return {
    id: row.id,
    pizzeriaId: row.pizzeria_id,
    status: isSiteRequestStatus(row.status) ? row.status : "nouvelle",
    brief: row.brief ?? "",
    refs: row.refs ?? "",
    phone: row.phone ?? "",
    priceHt: Number(row.price_ht),
    quotedAt: row.quoted_at,
    paidAt: row.paid_at,
    deliveredAt: row.delivered_at,
    createdAt: row.created_at,
  };
}

/* -------------------------------------------------------------------------- */
/* La salle                                                                    */
/* -------------------------------------------------------------------------- */

type RoomZoneRow = Database["public"]["Tables"]["room_zone"]["Row"];
type RoomTableRow = Database["public"]["Tables"]["room_table"]["Row"];
type RoomComboRow = Database["public"]["Tables"]["room_combo"]["Row"];
type RoomFixtureRow = Database["public"]["Tables"]["room_fixture"]["Row"];
type RoomTicketRow = Database["public"]["Tables"]["room_ticket"]["Row"];
type RoomLineRow = Database["public"]["Tables"]["room_ticket_line"]["Row"];
type RoomPaymentRow = Database["public"]["Tables"]["room_ticket_payment"]["Row"];

export function mapRoomZone(row: RoomZoneRow): RoomZone {
  return { id: row.id, name: row.name, position: row.position, width: row.width_dm, height: row.height_dm, bookable: row.bookable ?? true };
}

export function mapRoomTable(row: RoomTableRow): RoomTable {
  return {
    id: row.id,
    zoneId: row.zone_id,
    name: row.name,
    shape: row.shape as RoomTable["shape"],
    seats: row.seats,
    x: row.x,
    y: row.y,
    w: row.w,
    h: row.h,
    rot: row.rot,
    groupId: row.group_id,
    dirty: row.dirty,
    bookable: row.bookable ?? true,
    comboId: row.combo_id ?? null,
    comboPos: row.combo_pos ?? 0,
  };
}

export function mapRoomCombo(row: RoomComboRow): RoomCombo {
  return { id: row.id, zoneId: row.zone_id, name: row.name, position: row.position };
}

export function mapRoomFixture(row: RoomFixtureRow): RoomFixture {
  return { id: row.id, zoneId: row.zone_id, type: row.type as RoomFixture["type"], x: row.x, y: row.y, w: row.w, h: row.h, rot: row.rot };
}

export function mapRoomLine(row: RoomLineRow): RoomTicketLine {
  return {
    id: row.id,
    menuItemId: row.menu_item_id,
    label: row.label,
    size: row.size,
    supplements: (row.supplements as RoomTicketLine["supplements"]) ?? [],
    unitCents: row.unit_cents,
    qty: row.qty,
    paidQty: row.paid_qty,
    vatCategory: row.vat_category as RoomTicketLine["vatCategory"],
    seat: row.seat,
    note: row.note,
    status: row.status as RoomTicketLine["status"],
    cancelReason: row.cancel_reason,
    sendNo: row.send_no,
    sentAt: row.sent_at,
    createdBy: row.created_by,
    createdAt: row.created_at,
  };
}

export function mapRoomPayment(row: RoomPaymentRow): RoomPayment {
  return {
    id: row.id,
    method: row.method as RoomPayment["method"],
    amountCents: row.amount_cents,
    partLabel: row.part_label,
    cashGivenCents: row.cash_given_cents,
    createdBy: row.created_by,
    createdAt: row.created_at,
  };
}

/** Les lignes et les règlements arrivent séparément : PostgREST ne joint pas trois niveaux gratuitement. */
export function mapRoomTicket(row: RoomTicketRow, lines: RoomLineRow[], payments: RoomPaymentRow[]): RoomTicket {
  return {
    id: row.id,
    publicRef: row.public_ref,
    tableId: row.table_id,
    groupId: row.group_id,
    seats: row.seats,
    status: row.status as RoomTicket["status"],
    orderId: row.order_id,
    discountCents: row.discount_cents,
    discountReason: row.discount_reason,
    tipCents: row.tip_cents,
    sendCount: row.send_count,
    openedBy: row.opened_by,
    openedAt: row.opened_at,
    closedAt: row.closed_at,
    lines: lines.map(mapRoomLine),
    payments: payments.map(mapRoomPayment),
  };
}
