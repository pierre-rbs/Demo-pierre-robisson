import "server-only";
/**
 * Forneria — import de carte par IA (exécuté en arrière-plan).
 *
 * Appelé par le consommateur Vercel Queue (`/api/queues/menu-import`). Lit le
 * menu uploadé (onboarding ou dashboard — PDF ou photos, bucket privé), le fait
 * lire par OpenAI (vision + structured outputs) et crée les articles
 * `menu_item` de la pizzeria ; en mode remplacement, la carte existante est
 * supprimée juste avant l'insert (jamais avant une extraction réussie).
 * Tout passe par le client service (hors RLS) car le job tourne sans
 * session utilisateur. Pilote lui-même le statut de `menu_import`
 * (`pending → processing → done/failed`) et n'émet jamais d'exception : pas de
 * retry automatique (pas de double appel OpenAI facturé, pas d'articles en
 * double), la relance est manuelle depuis le bandeau du dashboard.
 */
import OpenAI from "openai";
import { createServiceClient } from "@/lib/supabase/service";
import { PRIVATE_BUCKET, PUBLIC_BUCKET } from "./ai-image-generate";
import { dispatchMenuPhotosJob, enqueueGooglePhotosFetch } from "./menu-photos";
import { isPlatformAdminEmail } from "../platform-admin";
import { DRINK_BACKGROUND_CUISINE, findPlatformDrinkForName, mapPlatformDrinkRow, pickDrinkVariant } from "../platform-drinks";
import { normalizeCuisine, type Cuisine } from "../cuisines";
import { detectAllergens } from "../allergens";
import { findPlatformSupplementForName, mapPlatformSupplementRow, pickSupplementVisual } from "../platform-supplements";
import { isAiImageStyle, styleUsesBackgroundRef } from "../ai-image-styles";
import { MENU_IMPORT_MODEL, menuImportCostEur } from "../api-pricing";
import { recordPlatformCost } from "../platform-cost";
import type { MenuSize, MenuType } from "../types";

export const MENU_IMPORT_TOPIC = "forneria-menu-import";
/** Marge sous le bodySizeLimit de 10mb des server actions (taille totale, tous fichiers). */
export const MENU_IMPORT_MAX_BYTES = 8 * 1024 * 1024;
export const MENU_IMPORT_MIMES = ["application/pdf", "image/jpeg", "image/png", "image/webp"];
/** Une carte peut être fournie en plusieurs photos/pages. */
export const MENU_IMPORT_MAX_FILES = 6;

/** Garde-fou : une carte de pizzeria ne dépasse jamais raisonnablement ce cap. */
const MAX_ITEMS = 200;

/** Un fichier de carte dans le bucket privé. */
export type MenuImportSource = { path: string; mime: string };

/** Message déposé dans la queue par `enqueueMenuImport`. */
export type MenuImportJob = {
  importId: string;
  pizzeriaId: string;
  /** Fichiers de la carte dans le bucket privé (une photo par page possible). */
  sources: MenuImportSource[];
  /** true = supprimer toute la carte existante (articles + images) avant l'insert. */
  replaceMenu: boolean;
  /** Jeton de la demande : s'il ne correspond plus à la ligne, le job est obsolète. */
  jobToken: string;
  /** Rétrocompat : payload mono-fichier d'un déploiement antérieur encore en queue. */
  sourcePath?: string;
  sourceMime?: string;
};

const MENU_TYPES: MenuType[] = ["pizza", "plat", "entree", "side", "dessert", "boisson", "supplement"];

/** Forme demandée à OpenAI (structured outputs strict). */
type ExtractedMenu = {
  items: {
    name: string;
    type: string;
    ingredients: string;
    prices: { label: string | null; price: number }[];
  }[];
};

const EXTRACTION_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["items"],
  properties: {
    items: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["name", "type", "ingredients", "prices"],
        properties: {
          name: { type: "string", description: "Nom de l'article tel qu'écrit sur la carte" },
          type: {
            type: "string",
            enum: ["pizza", "plat", "entree", "side", "dessert", "boisson", "supplement"],
            description:
              "plat = burgers, pâtes, salades repas, et tout article qui ne rentre nulle part ailleurs ; side = accompagnement vendu à côté (frites, potatoes, onion rings, riz…) ; supplement = extra à prix fixe à ajouter sur un autre article (extra mozzarella, œuf…)",
          },
          ingredients: {
            type: "string",
            description: "Ingrédients/description recopiés tels qu'écrits sur la carte, chaîne vide si absents",
          },
          prices: {
            type: "array",
            description: "Un élément par taille/format proposé (au moins un)",
            items: {
              type: "object",
              additionalProperties: false,
              required: ["label", "price"],
              properties: {
                label: {
                  type: ["string", "null"],
                  description: "Taille/format tel qu'écrit (ex : 26 cm, Senior, 50 cl), null si prix unique",
                },
                price: { type: "number", description: "Prix en euros" },
              },
            },
          },
        },
      },
    },
  },
} as const;

/**
 * Prompt d'extraction, décliné par cuisine : le produit principal du concept
 * (pizzas, burgers, tacos, bowls, plats signature) doit être typé avec la
 * VALEUR TECHNIQUE "pizza" — c'est elle qui pilote sections de carte,
 * capacité par créneau et visuels IA. Les values du schéma JSON ne changent
 * jamais.
 */
function extractionPrompt(cuisine: Cuisine): string {
  const BY_CUISINE: Record<Cuisine, { resto: string; main: string; mainExamples: string }> = {
    pizzeria: { resto: "d'une pizzeria", main: "les pizzas", mainExamples: "Margherita, Reine, Calzone…" },
    burger: { resto: "d'un restaurant de burgers", main: "les burgers", mainExamples: "Classic Smash, Double Cheese, Crispy Chicken…" },
    tacos: { resto: "d'une taquería / d'un restaurant mexicain", main: "les tacos", mainExamples: "Al Pastor, Carnitas, Birria…" },
    asiatique: { resto: "d'un restaurant asiatique", main: "les plats principaux", mainExamples: "Pad Thaï, Ramen, Bœuf sauté au wok, Canard laqué…" },
    sain: { resto: "d'un restaurant de cuisine saine", main: "les bowls, salades repas et assiettes principales", mainExamples: "Bowl saumon & avocat, Buddha bowl, Poke…" },
  };
  const c = BY_CUISINE[cuisine];
  return `Tu lis la carte (le menu) ${c.resto}. Extrais TOUS les articles vendus, sur toutes les pages : produits principaux, autres plats, entrées, accompagnements, desserts, boissons.

IMPORTANT — typage du produit principal : ${c.main} (ex : ${c.mainExamples}) doivent être typés avec la valeur "pizza" (c'est la valeur TECHNIQUE du produit principal de la carte, quel que soit le type de restaurant). Le type "plat" est réservé aux autres plats servis qui ne sont ni le produit principal, ni une entrée, ni un dessert.

Règles :
- N'invente aucun article, aucun prix, aucun ingrédient : recopie ce qui est écrit.
- Recopie les ingrédients/descriptions tels quels (chaîne vide si la carte n'en donne pas).
- Si un article existe en plusieurs tailles ou formats (26/33 cm, Junior/Senior, 33/50 cl…), donne un prix par format avec son label exact.
- Les accompagnements vendus à part pour aller à côté d'un plat (frites, potatoes, onion rings, riz, salade verte…) sont des articles type "side" — pas "entree" (les entrées se mangent avant, les sides se mangent avec).
- Les suppléments/extras à prix fixe (ex : "supplément fromage +1,50 €", souvent en encart ou en bas de page) sont des articles type "supplement" : recopie leur nom et leur prix, ingredients vide.
- Ignore les menus/formules combinant plusieurs articles, les suppléments au poids et les mentions légales.
- La carte peut être fournie en plusieurs photos/pages : traite-les comme UN SEUL menu, sans dupliquer les articles visibles sur plusieurs images.`;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Chemin storage d'une URL publique du bucket `pizzeria-media`, ou null. */
export function publicUrlToStoragePath(url: string | null | undefined): string | null {
  if (!url) return null;
  const marker = `/${PUBLIC_BUCKET}/`;
  const idx = url.indexOf(marker);
  if (idx < 0) return null;
  try {
    return decodeURIComponent(url.slice(idx + marker.length).split("?")[0]);
  } catch {
    return null;
  }
}

/** Valide et mappe un article extrait vers une ligne `menu_item`, ou null s'il est inutilisable. */
function toMenuItemRow(raw: ExtractedMenu["items"][number], pizzeriaId: string, position: number, cuisine: Cuisine) {
  const name = (raw.name || "").trim().slice(0, 120);
  if (!name) return null;

  const type: MenuType = MENU_TYPES.includes(raw.type as MenuType) ? (raw.type as MenuType) : "plat";
  const isSupplement = type === "supplement";

  // Prix : clampés sur numeric(7,2), les valeurs nulles/négatives sont écartées.
  const prices = (raw.prices || [])
    .filter((p) => typeof p.price === "number" && Number.isFinite(p.price) && p.price > 0)
    .map((p) => ({ label: (p.label || "").trim(), price: round2(Math.min(p.price, 9999.99)) }));
  if (!prices.length) return null;

  // Plusieurs formats → colonne sizes (labels uniques), price = prix le plus bas (« dès X € »).
  // Un supplément a toujours un prix fixe : jamais de sizes (premier prix retenu).
  let sizes: MenuSize[] = [];
  if (prices.length > 1 && !isSupplement) {
    const seen = new Set<string>();
    sizes = prices.map((p, i) => {
      let label = p.label || `Format ${i + 1}`;
      while (seen.has(label)) label = `${label} bis`;
      seen.add(label);
      return { label, price: p.price };
    });
  }

  return {
    pizzeria_id: pizzeriaId,
    name,
    type,
    ingredients: isSupplement ? "" : (raw.ingredients || "").trim(),
    price: isSupplement ? prices[0].price : Math.min(...prices.map((p) => p.price)),
    sizes,
    badges: [],
    dispo: true,
    position,
    // Ciblage configuré ensuite par le pizzaiolo (signalé « Aucun ciblage » dans l'admin).
    applies_to: null,
    // Posés par le rapprochement bibliothèque pour les boissons de marque
    // (mêmes clés sur toutes les lignes : PostgREST exige des objets homogènes).
    image_url: null as string | null,
    image_focus_x: 50,
    image_focus_y: 50,
    // Allergènes détectés depuis la lecture, NON confirmés : le pizzaiolo les
    // relit depuis le bandeau du dashboard avant qu'ils n'apparaissent en vitrine.
    allergens: detectAllergens(`${name}, ${isSupplement ? "" : raw.ingredients || ""}`, { type, cuisine }),
    allergens_confirmed_at: null as string | null,
  };
}

/**
 * Exécute l'import de bout en bout : téléchargement du fichier → lecture
 * OpenAI → création des articles → statut `done`/`failed`. Chaque écriture est
 * conditionnée au `job_token` pour qu'une relance plus récente ne soit jamais
 * écrasée par un vieux job.
 */
export async function runMenuImportJob(job: MenuImportJob): Promise<void> {
  console.log(`[menu-import] job reçu pour pizzeria ${job.pizzeriaId} (import ${job.importId})`);
  const svc = createServiceClient();

  if (!job.jobToken || !job.importId) {
    console.warn(`[menu-import] job sans importId/jobToken, abandonné`);
    return;
  }

  // Claim atomique pending → processing : neutralise les redélivrances queue
  // (le second passage ne trouve plus de ligne `pending`) et les jobs obsolètes.
  const { data: claimed } = await svc
    .from("menu_import")
    .update({ status: "processing", error: null })
    .eq("id", job.importId)
    .eq("job_token", job.jobToken)
    .eq("status", "pending")
    .select("id")
    .maybeSingle();
  if (!claimed) {
    console.warn(`[menu-import] import ${job.importId} déjà traité ou relancé, job ignoré`);
    return;
  }

  const fail = async (msg: string) => {
    console.error(`[menu-import] import ${job.importId} échoué : ${msg}`);
    const { error } = await svc
      .from("menu_import")
      .update({ status: "failed", error: msg })
      .eq("id", job.importId)
      .eq("job_token", job.jobToken);
    if (error) console.error(`[menu-import] impossible d'enregistrer l'échec : ${error.message}`);
  };

  try {
    if (!process.env.OPENAI_QWORO_API_KEY) {
      throw new Error("La lecture par IA n'est pas configurée (clé OpenAI manquante).");
    }

    // Cuisine de la pizzeria : pilote le prompt d'extraction et filtre les
    // catalogues plateforme (boissons, suppléments, fonds) au rapprochement.
    const { data: pzCuisineRow } = await svc.from("pizzeria").select("cuisine").eq("id", job.pizzeriaId).maybeSingle();
    const cuisine = normalizeCuisine(pzCuisineRow?.cuisine);

    // Rétrocompat : un message posté par un déploiement mono-fichier encore en
    // queue porte sourcePath/sourceMime au lieu de sources.
    const sources: MenuImportSource[] = job.sources?.length
      ? job.sources.slice(0, MENU_IMPORT_MAX_FILES)
      : job.sourcePath
        ? [{ path: job.sourcePath, mime: job.sourceMime || "image/jpeg" }]
        : [];
    if (!sources.length) {
      throw new Error("Aucun fichier de menu à lire — relance l'import ou ré-uploade ta carte.");
    }

    // 1. Récupère les fichiers uploadés dans le bucket privé.
    //    PDF en input_file, image en input_image (data URL).
    const fileParts = await Promise.all(
      sources.map(async (src, i) => {
        const dl = await svc.storage.from(PRIVATE_BUCKET).download(src.path);
        if (dl.error || !dl.data) {
          throw new Error("Un fichier du menu est introuvable — relance l'import ou ré-uploade ta carte.");
        }
        const base64 = Buffer.from(await dl.data.arrayBuffer()).toString("base64");
        return src.mime === "application/pdf"
          ? { type: "input_file" as const, filename: `menu-${i + 1}.pdf`, file_data: `data:application/pdf;base64,${base64}` }
          : { type: "input_image" as const, detail: "high" as const, image_url: `data:${src.mime};base64,${base64}` };
      }),
    );

    // 2. Lecture OpenAI : tous les fichiers dans un seul appel (un seul menu).
    const openai = new OpenAI({ apiKey: process.env.OPENAI_QWORO_API_KEY, timeout: 120_000 });
    const response = await openai.responses.create({
      model: MENU_IMPORT_MODEL,
      input: [{ role: "user", content: [{ type: "input_text", text: extractionPrompt(cuisine) }, ...fileParts] }],
      text: {
        format: {
          type: "json_schema",
          name: "menu_extraction",
          strict: true,
          schema: EXTRACTION_SCHEMA as unknown as Record<string, unknown>,
        },
      },
    });
    // Coût journalisé avant le parse : l'appel est facturé même si le JSON
    // renvoyé est inutilisable.
    await recordPlatformCost(svc, {
      provider: "openai-text",
      kind: "menu-import",
      amountEur: menuImportCostEur(response.usage),
      pizzeriaId: job.pizzeriaId,
      detail: { usage: response.usage, importId: job.importId, model: MENU_IMPORT_MODEL },
    });
    const parsed = JSON.parse(response.output_text || "{}") as Partial<ExtractedMenu>;
    const extracted = Array.isArray(parsed.items) ? parsed.items : [];

    if (extracted.length > MAX_ITEMS) {
      console.warn(`[menu-import] ${extracted.length} articles extraits, plafonnés à ${MAX_ITEMS}`);
    }

    // 3. Validation + mapping vers menu_item.
    const rows = extracted
      .slice(0, MAX_ITEMS)
      .map((raw, i) => toMenuItemRow(raw, job.pizzeriaId, i + 1, cuisine))
      .filter((r): r is NonNullable<typeof r> => r !== null);
    if (!rows.length) {
      throw new Error("Aucun article n'a pu être lu — le fichier est-il bien la carte du restaurant ?");
    }

    // 3 bis. Boissons : rapprochement avec la bibliothèque plateforme
    // (partagée entre toutes les cuisines). Un nom qui matche une entrée
    // (volumes ignorés — « Coca Cola » ↔ « Coca-Cola 33 cl ») reçoit
    // directement l'image générée une fois pour toutes (0 appel OpenAI) + le
    // cadrage du fond sur lequel elle a été générée (toujours le fond
    // pizzeria). Les boissons sans correspondance restent sans image, comme avant.
    const drinkRows = rows.filter((r) => r.type === "boisson");
    if (drinkRows.length) {
      const [{ data: drinkData }, { data: bgData }] = await Promise.all([
        svc
          .from("platform_drink")
          .select("id, name, sort_order, source_image_path, platform_drink_image (style, status, url, error)")
          .order("sort_order"),
        svc.from("platform_ai_background").select("style, focus_x, focus_y").eq("cuisine", DRINK_BACKGROUND_CUISINE),
      ]);
      const drinks = (drinkData ?? []).map(mapPlatformDrinkRow);
      const focusByStyle = new Map((bgData ?? []).map((b) => [b.style, { x: b.focus_x, y: b.focus_y }]));
      let matched = 0;
      for (const row of drinkRows) {
        const drink = findPlatformDrinkForName(row.name, drinks);
        const variant = drink ? pickDrinkVariant(drink, "top-down") : null;
        if (!variant?.url) continue;
        // Le « Fond clair » n'utilise pas le fond de référence : sujet centré
        // par le prompt, cadrage au centre.
        const focus =
          isAiImageStyle(variant.style) && styleUsesBackgroundRef(variant.style, "boisson")
            ? (focusByStyle.get(variant.style) ?? { x: 50, y: 50 })
            : { x: 50, y: 50 };
        row.image_url = variant.url;
        row.image_focus_x = focus.x;
        row.image_focus_y = focus.y;
        matched++;
      }
      if (matched) console.log(`[menu-import] ${matched}/${drinkRows.length} boissons illustrées via la bibliothèque plateforme`);
    }

    // 3 ter. Suppléments : même rapprochement avec le catalogue plateforme —
    // « Supplément burrata +2€ » matche l'entrée « Burrata » (préfixes et prix
    // ignorés) et reçoit sa variante IA (Fond clair de préférence, photo
    // brute en repli) + le cadrage adapté. L'image apparaît dans le sélecteur
    // de suppléments du panier.
    const supplementRows = rows.filter((r) => r.type === "supplement");
    if (supplementRows.length) {
      const [{ data: supData }, { data: supBgData }] = await Promise.all([
        svc
          .from("platform_supplement")
          .select("id, name, sort_order, image_url, focus_x, focus_y, source_image_path, platform_supplement_image (style, status, url, error)")
          .eq("cuisine", cuisine)
          .order("sort_order"),
        svc.from("platform_ai_background").select("style, focus_x, focus_y").eq("cuisine", cuisine),
      ]);
      const catalog = (supData ?? []).map(mapPlatformSupplementRow);
      const supFocusByStyle = new Map((supBgData ?? []).map((b) => [b.style, { x: b.focus_x, y: b.focus_y }]));
      let matched = 0;
      for (const row of supplementRows) {
        const sup = findPlatformSupplementForName(row.name, catalog);
        const visual = sup ? pickSupplementVisual(sup, "top-down") : null;
        if (!sup || !visual) continue;
        // Cadrage : photo brute → celui du catalogue ; variante IA → fond de
        // référence si le style l'utilise, sinon centre (sujet centré par le
        // prompt) — même logique qu'applyPlatformSupplement.
        const focus =
          visual.style === null
            ? { x: sup.focusX, y: sup.focusY }
            : isAiImageStyle(visual.style) && styleUsesBackgroundRef(visual.style, "supplement")
              ? (supFocusByStyle.get(visual.style) ?? { x: 50, y: 50 })
              : { x: 50, y: 50 };
        row.image_url = visual.url;
        row.image_focus_x = focus.x;
        row.image_focus_y = focus.y;
        matched++;
      }
      if (matched) console.log(`[menu-import] ${matched}/${supplementRows.length} suppléments illustrés via le catalogue plateforme`);
    }

    // 4. Mode remplacement (import depuis le dashboard) : la carte existante
    //    n'est supprimée qu'ICI, après extraction réussie — un échec de lecture
    //    laisse la carte intacte. Les chemins storage des photos sont collectés
    //    avant le delete pour être purgés après coup.
    const publicPaths: string[] = [];
    const privatePaths: string[] = [];
    if (job.replaceMenu) {
      const { data: existing, error: selErr } = await svc
        .from("menu_item")
        .select("image_url, uploaded_image_url, source_image_path, menu_item_ai_image(url, source_image_path)")
        .eq("pizzeria_id", job.pizzeriaId);
      if (selErr) {
        throw new Error(`Impossible de lister la carte à remplacer : ${selErr.message}`);
      }
      for (const item of existing ?? []) {
        for (const url of [item.image_url, item.uploaded_image_url]) {
          const p = publicUrlToStoragePath(url);
          // Jamais les fichiers platform/ (bibliothèque de boissons, presets) :
          // partagés entre tenants, d'autres cartes pointent dessus.
          if (p && !p.startsWith("platform/")) publicPaths.push(p);
        }
        if (item.source_image_path) privatePaths.push(item.source_image_path);
        for (const v of item.menu_item_ai_image ?? []) {
          const p = publicUrlToStoragePath(v.url);
          if (p && !p.startsWith("platform/")) publicPaths.push(p);
          if (v.source_image_path) privatePaths.push(v.source_image_path);
        }
      }
      // Fenêtre delete → insert non transactionnelle (deux appels PostgREST) :
      // acceptable, un seul job actif grâce au claim job_token. Un échec du
      // delete stoppe tout — on n'insère jamais par-dessus l'ancienne carte.
      const { error: delErr } = await svc.from("menu_item").delete().eq("pizzeria_id", job.pizzeriaId);
      if (delErr) {
        throw new Error(`Impossible de remplacer la carte existante : ${delErr.message}`);
      }
    }

    // 5. Création en une passe ; le job étant réclamé (claim atomique), il ne
    //    peut pas s'exécuter deux fois et créer des doublons.
    const { error: insertErr } = await svc.from("menu_item").insert(rows);
    if (insertErr) {
      throw new Error(`Impossible d'enregistrer les articles : ${insertErr.message}`);
    }

    await svc
      .from("menu_import")
      .update({ status: "done", error: null, items_count: rows.length })
      .eq("id", job.importId)
      .eq("job_token", job.jobToken);
    console.log(`[menu-import] ${rows.length} articles créés pour pizzeria ${job.pizzeriaId}`);

    // Photos Google Maps : si la pizzeria a un lien de fiche, on lance la
    // récupération pour le tri manuel (jeton neuf : un fetch en vol devient
    // muet). Un échec de mise en file passe le fetch en `failed` (bandeau
    // « Relancer ») sans toucher à l'import réussi. Réservé aux pizzerias
    // détenues par l'admin plateforme (outil de préparation des sites) : un
    // pizzaiolo qui importe sa carte ne doit pas consommer SerpAPI pour des
    // photos que son interface ne montre pas.
    const { data: pzPhotos } = await svc
      .from("pizzeria")
      .select("google_maps_url, owner_id")
      .eq("id", job.pizzeriaId)
      .maybeSingle();
    const ownerEmail = pzPhotos?.owner_id
      ? (await svc.auth.admin.getUserById(pzPhotos.owner_id)).data?.user?.email
      : null;
    if (pzPhotos?.google_maps_url && isPlatformAdminEmail(ownerEmail)) {
      const enq = await enqueueGooglePhotosFetch(svc, job.pizzeriaId);
      if (enq.ok) {
        try {
          await dispatchMenuPhotosJob(enq.job);
        } catch (e) {
          const msg = e instanceof Error ? e.message : "File d'attente indisponible";
          await svc
            .from("google_photo_fetch")
            .update({ status: "failed", error: `Mise en file impossible : ${msg}` })
            .eq("id", enq.job.fetchId)
            .eq("job_token", enq.job.jobToken);
        }
      }
    }

    // 6. Purge best-effort des fichiers des anciennes photos : un orphelin
    //    storage est acceptable, un import marqué failed après remplacement non.
    try {
      const buckets: [string, string[]][] = [
        [PUBLIC_BUCKET, [...new Set(publicPaths)]],
        [PRIVATE_BUCKET, [...new Set(privatePaths)]],
      ];
      for (const [bucket, paths] of buckets) {
        for (let i = 0; i < paths.length; i += 100) {
          const { error } = await svc.storage.from(bucket).remove(paths.slice(i, i + 100));
          if (error) console.warn(`[menu-import] purge ${bucket} incomplète : ${error.message}`);
        }
      }
    } catch (e) {
      console.warn(`[menu-import] purge storage échouée`, e);
    }
  } catch (e) {
    await fail(e instanceof Error ? e.message : "Erreur inconnue");
  }
}
