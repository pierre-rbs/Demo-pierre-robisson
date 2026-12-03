import "server-only";
/**
 * Forneria — cœur de création d'une pizzeria, partagé entre l'onboarding
 * (inscription) et le CRM de prospection (« Créer le site démo » sur une
 * carte). Extrait d'actions/onboarding.ts : un fichier "use server" ne peut
 * exporter que des server actions, pas un helper.
 */
import type { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { DEFAULT_SCHEDULE } from "./defaults";
import { CUISINE_META, normalizeCuisine, type Cuisine } from "./cuisines";
import { CUISINE_CONTENT } from "./cuisines-content";
import { detectAllergens } from "./allergens";
import { PRIVATE_BUCKET } from "./integrations/ai-image-generate";
import { MENU_IMPORT_MAX_BYTES, MENU_IMPORT_MAX_FILES, MENU_IMPORT_MIMES } from "./integrations/menu-import";
import { startMenuImport } from "./actions/menu-import";
import { fetchGooglePlaceHours } from "./integrations/google-place";
import { serpApiCostEur } from "./api-pricing";
import { recordPlatformCost } from "./platform-cost";
import { RESERVED_SLUGS, slugify } from "./slug";
import type { Json } from "@/types/supabase";
import type { WeekSchedule } from "./types";

type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>;

export type CreatePizzeriaCoreInput = {
  ownerId: string;
  name: string;
  slug?: string | null;
  googleMapsUrl?: string | null;
  /** Fiche Google déjà retrouvée : la récupération des photos n'aura pas à la chercher. */
  googleDataId?: string | null;
  phone?: string | null;
  address?: string | null;
  email?: string | null;
  /** Horaires constatés du prospect (CRM) — absents/null : DEFAULT_SCHEDULE. */
  schedule?: WeekSchedule | null;
  /** Type de resto : pilote identité, menu et équipe de démo (défaut pizzeria). */
  cuisine?: Cuisine | null;
  /** Site de démo (création par un admin plateforme) — toggleable ensuite sur /dashboard/sites. */
  isDemo?: boolean;
  /** L'onboarding seed la carte lui-même (import IA éventuel) ; le CRM la veut direct. */
  seedDefaultMenu: boolean;
};

/**
 * Slug unique + insert `pizzeria` (défauts de démo) + équipe de départ
 * (+ carte de démo si demandé). Client RLS passé par l'appelant : l'owner
 * insère sa propre ligne (policy pizzeria_insert).
 */
export async function createPizzeriaCore(
  supabase: SupabaseServerClient,
  input: CreatePizzeriaCoreInput,
): Promise<{ id: string; slug: string } | null> {
  let slug = slugify(input.slug || input.name);
  if (!slug || RESERVED_SLUGS.has(slug)) slug = `${slug || "resto"}-${Math.floor(Date.now() / 1000)}`;

  // Unicité : suffixe incrémental si déjà pris.
  let candidate = slug;
  for (let i = 2; i < 50; i++) {
    const { data: existing } = await supabase.from("pizzeria").select("id").eq("slug", candidate).maybeSingle();
    if (!existing) break;
    candidate = `${slug}-${i}`;
  }

  // Identité de démo de la cuisine (tagline/intro éditables ensuite).
  const cuisine = normalizeCuisine(input.cuisine);
  const identity = CUISINE_META[cuisine].identity;
  const { data: pz, error } = await supabase
    .from("pizzeria")
    .insert({
      owner_id: input.ownerId,
      slug: candidate,
      name: input.name,
      cuisine,
      tagline: identity.tagline,
      intro: identity.intro,
      schedule: (input.schedule ?? DEFAULT_SCHEDULE) as unknown as Json,
      google_maps_url: input.googleMapsUrl ?? null,
      google_data_id: input.googleDataId ?? null,
      // NOT NULL DEFAULT '' en base : jamais de null ici.
      phone: input.phone ?? "",
      address: input.address ?? "",
      email: input.email ?? "",
      published: true,
      is_demo: input.isDemo ?? false,
    })
    .select("id, slug")
    .single();
  if (error || !pz) return null;

  if (input.seedDefaultMenu) await seedDefaultMenu(supabase, pz.id, cuisine);
  await supabase.from("team_member").insert(
    CUISINE_CONTENT[cuisine].team.map((t, i) => ({
      pizzeria_id: pz.id,
      name: t.name,
      role: t.role,
      bio: t.bio,
      position: i + 1,
    })),
  );

  return pz;
}

/**
 * Flux complet de création depuis un formulaire (onboarding ET « Créer le
 * site démo » du CRM) : mêmes champs, mêmes automatisations — parse
 * name/slug/google_maps_url, reprend les horaires de la fiche Google, crée la
 * pizzeria, uploade la carte (menu_file) et lance la lecture IA en
 * arrière-plan, sinon seed la carte de démo.
 * Ne touche ni au cookie de pizzeria active ni à la navigation.
 * `googleSchedule` : les horaires lus sur la fiche, quand ils ont servi.
 */
export async function createPizzeriaFromForm(
  supabase: SupabaseServerClient,
  ownerId: string,
  formData: FormData,
  contact?: { name?: string | null; phone?: string | null; address?: string | null; email?: string | null; schedule?: WeekSchedule | null; cuisine?: Cuisine | null; isDemo?: boolean; prospectId?: string | null },
): Promise<{ id: string; slug: string; googleSchedule: WeekSchedule | null } | null> {
  const name = String(formData.get("name") || "").trim() || contact?.name?.trim() || "Ma pizzeria";
  // Lien de fiche Google Maps (optionnel) : validation silencieuse — un lien
  // invalide ne doit jamais bloquer la création, il est juste ignoré.
  const googleMapsUrl = (() => {
    const raw = String(formData.get("google_maps_url") ?? "").trim();
    if (!raw || raw.length > 600) return null;
    try {
      const u = new URL(raw);
      return u.protocol === "https:" || u.protocol === "http:" ? raw : null;
    } catch {
      return null;
    }
  })();

  // Cuisine : celle du prospect (CRM) prioritaire, sinon le champ du formulaire.
  const cuisine = normalizeCuisine(contact?.cuisine ?? String(formData.get("cuisine") || ""));

  // Horaires : ceux saisis sur la carte prospect font foi ; sinon ceux de la
  // fiche Google quand le lien est donné ; sinon DEFAULT_SCHEDULE. Une fiche
  // lente ou illisible ne bloque rien, on retombe simplement sur les défauts.
  const google =
    googleMapsUrl && !contact?.schedule ? await fetchGooglePlaceHours(googleMapsUrl, { name, address: contact?.address }) : null;

  const pz = await createPizzeriaCore(supabase, {
    ownerId,
    name,
    slug: String(formData.get("slug") || ""),
    googleMapsUrl,
    googleDataId: google?.dataId,
    cuisine,
    phone: contact?.phone,
    address: contact?.address,
    email: contact?.email,
    schedule: contact?.schedule ?? google?.schedule,
    isDemo: contact?.isDemo,
    seedDefaultMenu: false,
  });
  // Facturé dès que SerpAPI a été interrogé, création réussie ou non.
  if (google?.searches) {
    await recordPlatformCost(createServiceClient(), {
      provider: "serpapi",
      kind: "google-place",
      amountEur: serpApiCostEur(google.searches),
      pizzeriaId: pz?.id ?? null,
      prospectId: contact?.prospectId ?? null,
      detail: { searches: google.searches, hours: Boolean(google.schedule) },
    });
  }
  if (!pz) return null;

  // Carte uploadée (une ou plusieurs photos/pages) : les fichiers partent dans
  // le bucket privé et un job d'import IA crée les articles en arrière-plan
  // (bandeau « lecture en cours » sur la page carte). Dans ce cas, pas de
  // carte de démo.
  let importStarted = false;
  let total = 0;
  const menuFiles = formData
    .getAll("menu_file")
    .filter((f): f is File => f instanceof File && f.size > 0)
    .filter((f) => {
      if (!MENU_IMPORT_MIMES.includes(f.type) || f.size > MENU_IMPORT_MAX_BYTES) return false;
      total += f.size;
      return total <= MENU_IMPORT_MAX_BYTES;
    })
    .slice(0, MENU_IMPORT_MAX_FILES);
  const sources: { path: string; mime: string; filename: string | null }[] = [];
  for (const [i, file] of menuFiles.entries()) {
    const ext = file.type === "application/pdf" ? "pdf" : file.type.split("/")[1]?.split("+")[0] || "jpg";
    const sourcePath = `menu-imports/${pz.id}/${Date.now()}-${i}-${Math.floor(Math.random() * 1e6)}.${ext}`;
    const buffer = Buffer.from(await file.arrayBuffer());
    const up = await supabase.storage.from(PRIVATE_BUCKET).upload(sourcePath, buffer, {
      contentType: file.type,
      upsert: false,
    });
    // Upload KO → on continue avec les fichiers qui passent (mieux vaut une
    // carte partielle que la démo).
    if (!up.error) sources.push({ path: sourcePath, mime: file.type, filename: file.name || null });
  }
  // Aucun upload OK → on retombe sur la carte de démo (rien à relancer sans
  // fichier stocké). Uploads OK mais enqueue KO → ligne `failed`, le bandeau
  // propose « Relancer » : on ne seed pas la démo par-dessus.
  if (sources.length) {
    await startMenuImport({ pizzeriaId: pz.id, sources, replaceMenu: false });
    importStarted = true;
  }
  if (!importStarted) {
    await seedDefaultMenu(supabase, pz.id, cuisine);
  }

  return { ...pz, googleSchedule: google?.schedule ?? null };
}

/** Carte de démo de la cuisine (insérée seulement si l'import IA n'a pas démarré). */
export async function seedDefaultMenu(supabase: SupabaseServerClient, pizzeriaId: string, cuisine: Cuisine = "pizzeria"): Promise<void> {
  await supabase.from("menu_item").insert(
    CUISINE_CONTENT[cuisine].menu.map((m, i) => ({
      pizzeria_id: pizzeriaId,
      name: m.name,
      type: m.type,
      ingredients: m.ingredients,
      price: m.price,
      was: m.was ?? null,
      badges: (m.badges ?? []) as unknown as Json,
      dispo: true,
      position: i + 1,
      // Détection posée, jamais confirmée d'office : la carte de démo est un
      // point de départ, pas une déclaration du pizzaiolo.
      allergens: detectAllergens(`${m.name}, ${m.ingredients}`, { type: m.type, cuisine }),
      allergens_confirmed_at: null,
    })),
  );
}
