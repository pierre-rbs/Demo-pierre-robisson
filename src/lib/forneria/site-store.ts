import "server-only";
/**
 * Forneria — les écritures d'une vitrine HORS SESSION : c'est le noyau du
 * serveur MCP de l'admin plateforme (mcp/site-tools.ts).
 *
 * Le dashboard écrit au nom du pizzaiolo connecté (getOwnerContext, RLS) ; le
 * MCP n'a pas de session — son jeton EST l'admin — et passe donc par le client
 * service. Ce qui ne doit pas diverger entre les deux portes vit dans des
 * modules partagés, appelés des deux côtés :
 * — config-row.ts : un patch de réglages → une ligne `pizzeria` assainie ;
 * — menu-conventions.ts : tailles, suppléments, pizza du moment, vue 3D, allergènes ;
 * — site-theme.ts : la forme normalisée du thème sur-mesure ;
 * — create-pizzeria.ts : la création d'une vitrine, celle du bouton « Créer le
 *   site démo » de la carte prospect.
 *
 * Les images ne viennent jamais d'ailleurs : toute URL qui n'est pas déjà dans
 * le stockage Forneria est téléchargée, vérifiée, redimensionnée et réhébergée
 * (blog-media.ts) — une photo restée chez le prestataire du pizzaiolo meurt à
 * la première refonte de son site.
 *
 * Garde-fou : un site CLIENT (is_demo = false) ne s'écrit qu'avec une
 * confirmation explicite (guardWrite) — l'outil sert d'abord à monter des démos.
 */
import { revalidatePath } from "next/cache";
import { createServiceClient } from "@/lib/supabase/service";
import type { Json } from "@/types/supabase";
import { createPizzeriaCore } from "./create-pizzeria";
import { fetchGooglePlaceHours } from "./integrations/google-place";
import { serpApiCostEur } from "./api-pricing";
import { recordPlatformCost } from "./platform-cost";
import { platformInbox } from "./platform-admin";
import { configPatchToRow, type ConfigPatch } from "./config-row";
import { applyAllergensConvention, applyMenuConventions, defaultView3d, type MenuItemInput } from "./menu-conventions";
import { detectAllergens } from "./allergens";
import { mergePages, type MenuItemFields, type SiteSettingsInput, type TeamMemberFields } from "./site-input";
import { parseSiteTheme, type SiteTheme } from "./site-theme";
import { IMAGE_MAX_BYTES, IMAGE_MIMES, PUBLIC_BUCKET, fetchSource, uploadToBucket } from "./blog-media";
import { mapMenuItem, mapPizzeria, mapTeam } from "./mappers";
import { normalizeCuisine } from "./cuisines";
import { DEFAULT_SCHEDULE } from "./defaults";
import { publicBaseUrl } from "./public-url";
import type { MenuItem, PizzeriaConfig, TeamMember, WeekSchedule } from "./types";

export type SiteResult<T = object> = ({ ok: true } & T) | { ok: false; error: string };

export type SiteRef = {
  id: string;
  slug: string;
  name: string;
  isDemo: boolean;
  published: boolean;
  cuisine: string;
  url: string;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SITE_COLS = "id, slug, name, is_demo, published, cuisine, custom_domain, domain_status";

type SiteRow = { id: string; slug: string; name: string; is_demo: boolean; published: boolean; cuisine: string; custom_domain: string | null; domain_status: string };

const toRef = (r: SiteRow): SiteRef => ({
  id: r.id,
  slug: r.slug,
  name: r.name,
  isDemo: r.is_demo,
  published: r.published,
  cuisine: r.cuisine,
  url: publicBaseUrl(r),
});

/** Un site par son id ou son slug (« loulou-pizz », « /loulou-pizz »). */
export async function findSite(ref: string): Promise<SiteRef | null> {
  const key = ref.trim().replace(/^\/+/, "");
  if (!key) return null;
  const service = createServiceClient();
  const query = service.from("pizzeria").select(SITE_COLS);
  const { data } = await (UUID.test(key) ? query.eq("id", key) : query.eq("slug", key.toLowerCase())).maybeSingle();
  return data ? toRef(data as SiteRow) : null;
}

/** Refus motivé d'écrire sur le site d'un client sans confirmation, sinon null. */
export function guardWrite(site: SiteRef, confirmed: boolean | undefined): string | null {
  if (site.isDemo || confirmed === true) return null;
  return `« ${site.name} » est le site d'un CLIENT (${site.url}), pas une démo : ses clients le voient tel quel. Relance avec confirmer_site_client: true si c'est bien voulu.`;
}

function revalidateSite(slug: string) {
  revalidatePath(`/${slug}`, "layout");
  revalidatePath("/dashboard", "layout");
}

/* ------------------------------------------------------------ Lecture */

export type SiteListRow = SiteRef & { prospect: { id: string; name: string; stage: string } | null };

export async function listSites(opts: { q?: string; demo?: boolean } = {}): Promise<SiteListRow[]> {
  const service = createServiceClient();
  let query = service.from("pizzeria").select(SITE_COLS).order("created_at", { ascending: false }).limit(100);
  if (opts.q?.trim()) query = query.ilike("name", `%${opts.q.trim()}%`);
  if (opts.demo !== undefined) query = query.eq("is_demo", opts.demo);
  const { data } = await query;
  const rows = ((data ?? []) as SiteRow[]).map(toRef);
  if (!rows.length) return [];
  const { data: prospects } = await service
    .from("prospect")
    .select("id, name, stage, pizzeria_id")
    .in("pizzeria_id", rows.map((r) => r.id));
  const byPizzeria = new Map((prospects ?? []).map((p) => [p.pizzeria_id, { id: p.id, name: p.name, stage: p.stage }]));
  return rows.map((r) => ({ ...r, prospect: byPizzeria.get(r.id) ?? null }));
}

export type SiteSheet = {
  site: SiteRef;
  config: PizzeriaConfig;
  theme: SiteTheme;
  menu: MenuItem[];
  team: TeamMember[];
  prospect: { id: string; name: string; stage: string } | null;
};

export async function readSite(site: SiteRef): Promise<SiteSheet | null> {
  const service = createServiceClient();
  const [pz, menu, team, prospect] = await Promise.all([
    service.from("pizzeria").select("*").eq("id", site.id).maybeSingle(),
    service.from("menu_item").select("*").eq("pizzeria_id", site.id).order("position"),
    service.from("team_member").select("*").eq("pizzeria_id", site.id).order("position"),
    service.from("prospect").select("id, name, stage").eq("pizzeria_id", site.id).maybeSingle(),
  ]);
  if (!pz.data) return null;
  return {
    site,
    config: mapPizzeria(pz.data),
    theme: parseSiteTheme(pz.data.site_theme),
    menu: (menu.data ?? []).map((m) => mapMenuItem(m)),
    team: (team.data ?? []).map(mapTeam),
    prospect: prospect.data ?? null,
  };
}

/* ------------------------------------------------------------ Création */

/**
 * Le compte qui possède les démos : le premier admin plateforme déclaré,
 * comme quand il clique « Créer le site démo » — c'est lui que le transfert
 * au client attend en propriétaire sortant (owner-transfer-rules.ts).
 */
async function platformOwnerId(): Promise<string | null> {
  const service = createServiceClient();
  const { data: profile } = await service.from("profiles").select("id").ilike("email", platformInbox()).limit(1).maybeSingle();
  if (profile?.id) return profile.id;
  const { data: admin } = await service.from("platform_admin").select("user_id").order("created_at").limit(1).maybeSingle();
  return admin?.user_id ?? null;
}

/**
 * Relie la vitrine démo à sa carte : la carte la montre, son journal consigne
 * la création (une démo est un geste, pas une étape de la vente : la carte
 * reste dans sa colonne), et elle reprend les horaires lus sur la fiche Google
 * quand elle n'en avait pas — plutôt que « non renseignés » à côté d'un site
 * qui les a. Partagé par le bouton de la carte (actions/crm.ts) et le MCP.
 */
export async function linkDemoToProspect(prospect: { id: string }, pizzeriaId: string, googleSchedule: WeekSchedule | null): Promise<void> {
  const service = createServiceClient();
  await service
    .from("prospect")
    .update({
      pizzeria_id: pizzeriaId,
      ...(googleSchedule ? { schedule: googleSchedule as unknown as Json } : {}),
    })
    .eq("id", prospect.id);
  const { data: pz } = await service.from("pizzeria").select("name, slug").eq("id", pizzeriaId).maybeSingle();
  if (pz) await service.from("prospect_contact").insert({ prospect_id: prospect.id, kind: "event", note: `Site démo créé : ${pz.name} (/${pz.slug}).` });
}

/**
 * Le site démo d'une carte prospect — le geste du bouton de la carte, sans
 * formulaire : vitrine en démo (carte et équipe de démo, à remplacer ensuite),
 * horaires de la carte ou de la fiche Google, carte passée en « Site démo
 * créé » si elle n'avait pas avancé.
 */
export async function createSiteForProspect(
  prospectId: string,
  opts: { name?: string; slug?: string; googleMapsUrl?: string } = {},
): Promise<SiteResult<{ site: SiteRef }>> {
  const service = createServiceClient();
  const { data: prospect } = await service
    .from("prospect")
    .select("id, name, city, address, phone, email, schedule, cuisine, pizzeria_id, stage")
    .eq("id", prospectId)
    .maybeSingle();
  if (!prospect) return { ok: false, error: "Carte prospect introuvable — l'id vient de prospection_kanban ou prospection_carte." };
  if (prospect.pizzeria_id) {
    const { data: existing } = await service.from("pizzeria").select("slug").eq("id", prospect.pizzeria_id).maybeSingle();
    return { ok: false, error: `Cette carte a déjà un site démo${existing?.slug ? ` : /${existing.slug}` : ""}. Modifie-le avec site_modifier.` };
  }
  const ownerId = await platformOwnerId();
  if (!ownerId) return { ok: false, error: "Compte admin plateforme introuvable (PLATFORM_ADMIN_EMAILS)." };

  const name = opts.name?.trim() || prospect.name;
  const address = [prospect.address, prospect.city].filter(Boolean).join(", ") || null;
  const googleMapsUrl = opts.googleMapsUrl?.trim() || null;
  // Horaires : ceux de la carte font foi ; sinon ceux de la fiche Google.
  const google = googleMapsUrl && !prospect.schedule ? await fetchGooglePlaceHours(googleMapsUrl, { name, address }) : null;

  // Le noyau attend le client de la session ; le client service a la même
  // API — et contourne la RLS, ce que le MCP (sans session) exige.
  const pz = await createPizzeriaCore(service as unknown as Parameters<typeof createPizzeriaCore>[0], {
    ownerId,
    name,
    slug: opts.slug ?? null,
    googleMapsUrl,
    googleDataId: google?.dataId,
    cuisine: normalizeCuisine(prospect.cuisine),
    phone: prospect.phone,
    address,
    email: prospect.email,
    schedule: (prospect.schedule as WeekSchedule | null) ?? google?.schedule,
    isDemo: true,
    seedDefaultMenu: true,
  });
  if (google?.searches) {
    await recordPlatformCost(service, {
      provider: "serpapi",
      kind: "google-place",
      amountEur: serpApiCostEur(google.searches),
      pizzeriaId: pz?.id ?? null,
      prospectId: prospect.id,
      detail: { searches: google.searches, hours: Boolean(google.schedule) },
    });
  }
  if (!pz) return { ok: false, error: "La création du site a échoué." };

  await linkDemoToProspect(prospect, pz.id, google?.schedule && !prospect.schedule ? google.schedule : null);
  revalidatePath("/dashboard", "layout");

  const site = await findSite(pz.id);
  if (!site) return { ok: false, error: "Site créé mais introuvable à la relecture." };
  return { ok: true, site };
}

/* ------------------------------------------------------------ Images */

type Hosted = { ok: true; url: string } | { ok: false; error: string };

const hostedPrefix = () => `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/${PUBLIC_BUCKET}/`;

/** Photos : 1600 px WebP. Logos : 1200 px, PNG s'ils ont de la transparence
 *  (le WebP alpha s'aplatit sur fond noir dans Gmail, cf. upload.ts). */
async function normalizeImage(buffer: Buffer, mime: string, ext: string, keepAlpha: boolean): Promise<{ buffer: Buffer; mime: string; ext: string }> {
  try {
    const sharp = (await import("sharp")).default;
    const img = sharp(buffer).rotate();
    const meta = await img.metadata();
    const size = keepAlpha ? 1200 : 1600;
    const resized = img.resize({ width: size, height: size, fit: "inside", withoutEnlargement: true });
    if (keepAlpha && meta.hasAlpha) return { buffer: await resized.png({ compressionLevel: 9 }).toBuffer(), mime: "image/png", ext: "png" };
    return { buffer: await resized.webp({ quality: 82 }).toBuffer(), mime: "image/webp", ext: "webp" };
  } catch (e) {
    console.warn("[site-store] normalisation impossible, envoi tel quel", e);
    return { buffer, mime, ext };
  }
}

/** Une image dans le stockage Forneria : gardée si elle y est déjà, réhébergée sinon. */
export async function ensureHostedImage(site: Pick<SiteRef, "id">, source: string, opts: { keepAlpha?: boolean } = {}): Promise<Hosted> {
  const src = source.trim();
  if (src.startsWith(hostedPrefix())) return { ok: true, url: src };
  const fetched = await fetchSource(src, { maxBytes: IMAGE_MAX_BYTES, mimes: IMAGE_MIMES });
  if ("error" in fetched) return { ok: false, error: `Image ${src.startsWith("data:") ? "(data-URL)" : src.slice(0, 120)} : ${fetched.error}` };
  const norm = await normalizeImage(fetched.buffer, fetched.mime, fetched.ext, opts.keepAlpha === true);
  const up = await uploadToBucket(norm.buffer, norm.mime, norm.ext, `${site.id}/site`);
  return up.ok ? { ok: true, url: up.url } : { ok: false, error: up.error };
}

/* ------------------------------------------------------------ Réglages */

type BlockKey = "modes" | "payments" | "slots" | "reservation";
const BLOCK_COLUMNS: Record<BlockKey, string> = { modes: "modes", payments: "payments", slots: "slots", reservation: "reservation" };

/**
 * Réglages, textes, photos : fusion avec l'existant (photos par emplacement,
 * pages champ par champ, horaires jour par jour, blocs champ par champ),
 * images réhébergées, puis la même traduction en ligne que les Réglages.
 */
export async function updateSiteSettings(site: SiteRef, input: SiteSettingsInput): Promise<SiteResult<{ changed: string[] }>> {
  const service = createServiceClient();
  const { data: current } = await service
    .from("pizzeria")
    .select("pages, photos, schedule, modes, payments, slots, reservation")
    .eq("id", site.id)
    .single();
  if (!current) return { ok: false, error: "Site introuvable." };

  const patch: ConfigPatch = { ...input.patch };
  for (const key of ["logo", "logoLight"] as const) {
    const value = patch[key];
    if (typeof value !== "string") continue;
    const hosted = await ensureHostedImage(site, value, { keepAlpha: true });
    if (!hosted.ok) return hosted;
    patch[key] = hosted.url;
  }
  if (input.photos) {
    const photos: Record<string, string> = { ...((current.photos as Record<string, string>) ?? {}) };
    for (const [slot, url] of Object.entries(input.photos)) {
      if (url === null) {
        delete photos[slot];
        continue;
      }
      const hosted = await ensureHostedImage(site, url);
      if (!hosted.ok) return hosted;
      photos[slot] = hosted.url;
    }
    patch.photos = photos;
  }
  if (input.schedule) {
    patch.schedule = { ...((current.schedule as WeekSchedule | null) ?? DEFAULT_SCHEDULE), ...input.schedule } as WeekSchedule;
  }
  if (input.pages) {
    patch.pages = mergePages((current.pages as Record<string, Record<string, unknown>>) ?? {}, input.pages) as ConfigPatch["pages"];
  }
  for (const [key, fields] of Object.entries(input.blocks ?? {}) as [BlockKey, Record<string, unknown>][]) {
    const base = (current as Record<string, unknown>)[BLOCK_COLUMNS[key]];
    (patch as Record<string, unknown>)[key] = { ...((base as Record<string, unknown>) ?? {}), ...fields };
  }

  const built = configPatchToRow(patch);
  if (!built.ok) return built;
  const row: Record<string, unknown> = { ...built.row };
  if (input.demo !== undefined) row.is_demo = input.demo;
  if (!Object.keys(row).length) return { ok: true, changed: [] };

  const { error } = await service.from("pizzeria").update(row).eq("id", site.id);
  if (error) return { ok: false, error: error.message };
  revalidateSite(site.slug);
  return { ok: true, changed: Object.keys(row) };
}

/* ------------------------------------------------------------ Thème */

/** Le thème sur-mesure, enregistré sous sa forme NORMALISÉE — ce qui est en
 *  base est exactement ce que la vitrine rendra. `{}` le retire. */
export async function writeSiteTheme(site: Pick<SiteRef, "id" | "slug">, raw: unknown): Promise<SiteResult<{ theme: SiteTheme }>> {
  const theme = parseSiteTheme(raw);
  const service = createServiceClient();
  const { error } = await service.from("pizzeria").update({ site_theme: theme as unknown as Json }).eq("id", site.id);
  if (error) return { ok: false, error: "L'enregistrement du thème a échoué." };
  revalidateSite(site.slug);
  revalidatePath("/dashboard/sites");
  return { ok: true, theme };
}

/* ------------------------------------------------------------ Carte */

export async function listSiteMenu(site: Pick<SiteRef, "id">): Promise<MenuItem[]> {
  const service = createServiceClient();
  const { data } = await service.from("menu_item").select("*").eq("pizzeria_id", site.id).order("position");
  return (data ?? []).map((m) => mapMenuItem(m));
}

type MenuRowDraft = Record<string, unknown>;

/**
 * Les champs d'un article → la ligne à écrire, conventions comprises. En
 * modification, un nom, des ingrédients ou un type qui changent relancent la
 * détection des allergènes et la remettent « à vérifier » : une liste relue
 * pour l'ancienne recette ne vaut plus pour la nouvelle.
 */
async function buildMenuRow(
  site: SiteRef,
  fields: MenuItemFields,
  opts: { create: boolean; current?: { name: string; ingredients: string; type: string } },
): Promise<SiteResult<{ row: MenuRowDraft }>> {
  const { image, image_focus_x, image_focus_y, ...rest } = fields;
  const input: Partial<MenuItemInput> = { ...rest };
  if (image !== undefined) {
    if (image === null) {
      input.image_url = null;
      input.uploaded_image_url = null;
    } else {
      const hosted = await ensureHostedImage(site, image);
      if (!hosted.ok) return hosted;
      input.image_url = hosted.url;
      input.uploaded_image_url = hosted.url;
    }
  }
  const checked = applyMenuConventions(input);
  if ("error" in checked) return { ok: false, error: checked.error };
  const row: MenuRowDraft = { ...applyAllergensConvention(checked, site.cuisine, opts.create) };
  if (image_focus_x !== undefined) row.image_focus_x = image_focus_x;
  if (image_focus_y !== undefined) row.image_focus_y = image_focus_y;

  if (opts.create) {
    const type = checked.type ?? "pizza";
    row.dispo = checked.dispo ?? true;
    row.vat_category = checked.vat_category ?? "immediat";
    row.view3d_enabled = checked.view3d_enabled ?? defaultView3d(type);
    row.sizes = checked.sizes ?? [];
    row.badges = checked.badges ?? [];
    row.ingredients = checked.ingredients ?? "";
    row.applies_to = type === "supplement" ? (checked.applies_to ?? { types: [], item_ids: [] }) : null;
  } else if (opts.current && (fields.name !== undefined || fields.ingredients !== undefined || fields.type !== undefined)) {
    const name = fields.name ?? opts.current.name;
    const ingredients = fields.ingredients ?? opts.current.ingredients;
    const type = fields.type ?? opts.current.type;
    row.allergens = detectAllergens(`${name}, ${ingredients}`, { type: type as MenuItemInput["type"], cuisine: site.cuisine });
    row.allergens_confirmed_at = null;
  }
  return { ok: true, row };
}

/**
 * Remplace toute la carte, dans l'ordre donné. Les nouveaux articles sont
 * écrits AVANT que les anciens partent : un échec en route laisse l'ancienne
 * carte en place, jamais une vitrine vide.
 */
export async function replaceSiteMenu(site: SiteRef, items: MenuItemFields[]): Promise<SiteResult<{ count: number; images: number }>> {
  const rows: MenuRowDraft[] = [];
  let images = 0;
  for (const [i, fields] of items.entries()) {
    const built = await buildMenuRow(site, fields, { create: true });
    if (!built.ok) return { ok: false, error: `Article ${i + 1} (« ${fields.name ?? "?"} ») : ${built.error}` };
    if (fields.image) images++;
    rows.push({ ...built.row, pizzeria_id: site.id, position: i + 1 });
  }
  const service = createServiceClient();
  const { data: before } = await service.from("menu_item").select("id").eq("pizzeria_id", site.id);
  const { data: inserted, error } = await service.from("menu_item").insert(rows as never).select("id");
  if (error) return { ok: false, error: `Écriture de la carte : ${error.message} — l'ancienne carte est intacte.` };
  const keep = new Set((inserted ?? []).map((r) => r.id));
  const old = (before ?? []).map((r) => r.id).filter((id) => !keep.has(id));
  if (old.length) {
    const { error: delErr } = await service.from("menu_item").delete().in("id", old);
    if (delErr) return { ok: false, error: `Nouvelle carte écrite, mais l'ancienne n'a pas pu partir : ${delErr.message}` };
  }
  revalidateSite(site.slug);
  return { ok: true, count: rows.length, images };
}

/** Sans id : ajoute l'article en fin de carte. Avec id : ne change que les champs fournis. */
export async function saveSiteMenuItem(site: SiteRef, id: string | null, fields: MenuItemFields): Promise<SiteResult<{ id: string; created: boolean }>> {
  const service = createServiceClient();
  if (!id) {
    const built = await buildMenuRow(site, fields, { create: true });
    if (!built.ok) return built;
    const { data, error } = await service
      .from("menu_item")
      .insert({ ...built.row, pizzeria_id: site.id, position: Math.floor(Date.now() / 1000) } as never)
      .select("id")
      .single();
    if (error || !data) return { ok: false, error: error?.message ?? "Création impossible." };
    revalidateSite(site.slug);
    return { ok: true, id: data.id, created: true };
  }
  const { data: current } = await service.from("menu_item").select("name, ingredients, type").eq("id", id).eq("pizzeria_id", site.id).maybeSingle();
  if (!current) return { ok: false, error: "Article introuvable sur ce site — les ids viennent de site_carte." };
  const built = await buildMenuRow(site, fields, { create: false, current });
  if (!built.ok) return built;
  if (!Object.keys(built.row).length) return { ok: true, id, created: false };
  const { error } = await service.from("menu_item").update(built.row as never).eq("id", id).eq("pizzeria_id", site.id);
  if (error) return { ok: false, error: error.message };
  revalidateSite(site.slug);
  return { ok: true, id, created: false };
}

export async function deleteSiteMenuItem(site: SiteRef, id: string): Promise<SiteResult> {
  const service = createServiceClient();
  const { data, error } = await service.from("menu_item").delete().eq("id", id).eq("pizzeria_id", site.id).select("id");
  if (error) return { ok: false, error: error.message };
  if (!data?.length) return { ok: false, error: "Article introuvable sur ce site." };
  revalidateSite(site.slug);
  return { ok: true };
}

/** Réécrit position = rang pour les ids fournis ; les positions ne se comparent qu'à l'intérieur d'un type. */
export async function reorderSiteMenu(site: SiteRef, ids: string[]): Promise<SiteResult> {
  const service = createServiceClient();
  const results = await Promise.all(ids.map((id, i) => service.from("menu_item").update({ position: i + 1 }).eq("id", id).eq("pizzeria_id", site.id)));
  const failed = results.find((r) => r.error);
  if (failed?.error) return { ok: false, error: failed.error.message };
  revalidateSite(site.slug);
  return { ok: true };
}

/* ------------------------------------------------------------ Équipe */

/** Remplace l'équipe (la page Équipe s'active ou se coupe dans les pages). Même ordre d'écriture que la carte. */
export async function replaceSiteTeam(site: SiteRef, members: TeamMemberFields[]): Promise<SiteResult<{ count: number }>> {
  const rows = [];
  for (const [i, m] of members.entries()) {
    let photo = m.photo_url;
    if (photo) {
      const hosted = await ensureHostedImage(site, photo);
      if (!hosted.ok) return { ok: false, error: `Membre ${i + 1} : ${hosted.error}` };
      photo = hosted.url;
    }
    rows.push({ pizzeria_id: site.id, name: m.name, role: m.role, bio: m.bio, photo_url: photo, position: i + 1 });
  }
  const service = createServiceClient();
  const { data: before } = await service.from("team_member").select("id").eq("pizzeria_id", site.id);
  let keep = new Set<string>();
  if (rows.length) {
    const { data: inserted, error } = await service.from("team_member").insert(rows).select("id");
    if (error) return { ok: false, error: error.message };
    keep = new Set((inserted ?? []).map((r) => r.id));
  }
  const old = (before ?? []).map((r) => r.id).filter((id) => !keep.has(id));
  if (old.length) {
    const { error } = await service.from("team_member").delete().in("id", old);
    if (error) return { ok: false, error: error.message };
  }
  revalidateSite(site.slug);
  return { ok: true, count: rows.length };
}
