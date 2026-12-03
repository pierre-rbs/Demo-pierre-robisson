import "server-only";
/**
 * Forneria — récupération des photos Google Maps pour le tri manuel.
 *
 * Lancé après un import de carte réussi (chaînage dans `runMenuImportJob`) ou
 * depuis le bouton « Photos Google » du dashboard : récupère via SerpAPI les
 * photos publiées sur la fiche Google Maps de la pizzeria (catégorie « Plats
 * et boissons » en priorité) et les persiste dans `google_photo` pour un tri
 * manuel photo par photo — le job n'écrit JAMAIS sur `menu_item`,
 * l'attribution est une décision humaine (`assignGooglePhoto`).
 *
 * Même contrat que menu-import : ne throw jamais, pilote le statut de
 * `google_photo_fetch` (pending → processing → done/failed), chaque écriture
 * conditionnée à `job_token` (une relance rend l'ancien job muet), pas de
 * retry automatique.
 */
import { send } from "@vercel/queue";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createServiceClient } from "@/lib/supabase/service";
import { serpApiCostEur } from "../api-pricing";
import { recordPlatformCost } from "../platform-cost";
import { resolveGoogleDataId } from "./google-place";
import type { Database } from "@/types/supabase";

export const MENU_PHOTOS_TOPIC = "forneria-menu-photos";

export type GooglePhotosJob = {
  fetchId: string;
  pizzeriaId: string;
  /** Jeton de la demande : s'il ne correspond plus à la ligne, le job est obsolète. */
  jobToken: string;
};

/** Cap de pagination SerpAPI : au-delà, le tri manuel devient interminable. */
const MAX_PHOTOS = 120;
const SERPAPI_TIMEOUT_MS = 30_000;
/** Types d'articles illustrables — pas de photo vitrine pour boissons/suppléments. */
export const PHOTO_ELIGIBLE_TYPES = ["pizza", "plat", "entree", "side", "dessert"];

type SerpPhoto = { image?: string; thumbnail?: string };
type SerpPhotosPage = {
  error?: string;
  photos?: SerpPhoto[];
  categories?: { id?: string; title?: string }[];
  serpapi_pagination?: { next_page_token?: string };
};

/** GET SerpAPI avec timeout ; jette avec un message actionnable en cas d'erreur. */
async function serpApi(params: Record<string, string>): Promise<SerpPhotosPage & Record<string, unknown>> {
  const qs = new URLSearchParams({ ...params, api_key: process.env.SERPAPI_KEY! }).toString();
  const res = await fetch(`https://serpapi.com/search.json?${qs}`, {
    signal: AbortSignal.timeout(SERPAPI_TIMEOUT_MS),
  });
  const body = (await res.json().catch(() => null)) as (SerpPhotosPage & Record<string, unknown>) | null;
  if (!res.ok || !body || typeof body.error === "string") {
    // Le détail (quota, clé invalide…) part dans les logs, pas chez l'utilisateur.
    console.error(`[menu-photos] SerpAPI ${params.engine} KO : ${res.status} ${body?.error ?? ""}`);
    throw new Error("Service de photos Google momentanément indisponible — réessaie plus tard.");
  }
  return body;
}

/**
 * Pose (ou relance) la ligne `google_photo_fetch` en `pending` avec un jeton
 * neuf et renvoie le job à dispatcher — le caller choisit son dispatch
 * (server action : send/after ; job d'import : exécution directe). Utilisable
 * avec le client RLS (owner) comme avec le client service.
 */
export async function enqueueGooglePhotosFetch(
  client: SupabaseClient<Database>,
  pizzeriaId: string,
): Promise<{ ok: true; job: GooglePhotosJob } | { ok: false; error: string }> {
  const jobToken = crypto.randomUUID();
  const { data: row, error } = await client
    .from("google_photo_fetch")
    .upsert(
      { pizzeria_id: pizzeriaId, status: "pending", error: null, photos_count: null, job_token: jobToken },
      { onConflict: "pizzeria_id" },
    )
    .select("id")
    .single();
  if (error || !row) return { ok: false, error: error?.message || "Récupération impossible." };
  return { ok: true, job: { fetchId: row.id, pizzeriaId, jobToken } };
}

/**
 * Exécute la récupération de bout en bout : résolution de la fiche →
 * photos SerpAPI → persistance `google_photo`.
 */
export async function runMenuPhotosJob(job: GooglePhotosJob): Promise<void> {
  console.log(`[menu-photos] job reçu pour pizzeria ${job.pizzeriaId} (fetch ${job.fetchId})`);
  const svc = createServiceClient();

  // Mute aussi les vieux messages queue au format {importId, photosToken}.
  if (!job.jobToken || !job.fetchId) {
    console.warn(`[menu-photos] job sans fetchId/jobToken, abandonné`);
    return;
  }

  // Claim atomique pending → processing (mêmes garanties que menu-import).
  const { data: claimed } = await svc
    .from("google_photo_fetch")
    .update({ status: "processing", error: null })
    .eq("id", job.fetchId)
    .eq("job_token", job.jobToken)
    .eq("status", "pending")
    .select("id")
    .maybeSingle();
  if (!claimed) {
    console.warn(`[menu-photos] fetch ${job.fetchId} déjà traité ou relancé, job ignoré`);
    return;
  }

  const fail = async (msg: string) => {
    console.error(`[menu-photos] fetch ${job.fetchId} échoué : ${msg}`);
    const { error } = await svc
      .from("google_photo_fetch")
      .update({ status: "failed", error: msg })
      .eq("id", job.fetchId)
      .eq("job_token", job.jobToken);
    if (error) console.error(`[menu-photos] impossible d'enregistrer l'échec : ${error.message}`);
  };

  const finish = async (count: number) => {
    await svc
      .from("google_photo_fetch")
      .update({ status: "done", error: null, photos_count: count })
      .eq("id", job.fetchId)
      .eq("job_token", job.jobToken);
    console.log(`[menu-photos] ${count} photo(s) récupérée(s) pour pizzeria ${job.pizzeriaId}`);
  };

  // Chaque recherche SerpAPI décompte le forfait : on compte celles réellement
  // émises (recherche fiche + catégories + pages) et on journalise le coût en
  // finally — un job qui échoue après plusieurs pages a quand même consommé.
  let serpCalls = 0;
  const serp: typeof serpApi = (params) => {
    serpCalls += 1;
    return serpApi(params);
  };

  try {
    if (!process.env.SERPAPI_KEY) {
      throw new Error("La récupération des photos Google n'est pas configurée (clé SerpAPI manquante).");
    }

    // 1. Résolution de la fiche (data_id), avec cache sur la pizzeria.
    const { data: pz } = await svc
      .from("pizzeria")
      .select("google_maps_url, google_data_id, name, address")
      .eq("id", job.pizzeriaId)
      .maybeSingle();
    if (!pz?.google_maps_url) {
      throw new Error("Aucun lien de fiche Google Maps — ajoute-le dans la fenêtre d'import et relance.");
    }

    let dataId = pz.google_data_id;
    if (!dataId) {
      dataId = await resolveGoogleDataId(pz.google_maps_url, { name: pz.name, address: pz.address }, serp);
      if (!dataId) {
        throw new Error("Fiche Google Maps introuvable — vérifie le lien et relance.");
      }
      await svc.from("pizzeria").update({ google_data_id: dataId }).eq("id", job.pizzeriaId);
    }

    // 2. Photos de la fiche. Catégorie préférée : « Plats et boissons »
    //    (CgIYIA) sinon « Pizza » — surtout pas « Menu » (photos de la carte
    //    papier), « Vidéos » ni « Street View ».
    const first = await serp({ engine: "google_maps_photos", data_id: dataId, hl: "fr" });
    const cats = first.categories ?? [];
    const byId = (id: string) => cats.find((c) => c.id === id);
    const byTitle = (re: RegExp) => cats.find((c) => c.title && re.test(c.title));
    const preferred = byId("CgIYIA") ?? byTitle(/plats et boissons|food & drink/i) ?? byTitle(/^pizza$/i) ?? null;

    let pages: SerpPhotosPage = preferred?.id
      ? await serp({ engine: "google_maps_photos", data_id: dataId, hl: "fr", category_id: preferred.id })
      : first;
    const photos: { image: string; thumbnail: string | null }[] = [];
    const seen = new Set<string>();
    for (;;) {
      for (const p of pages.photos ?? []) {
        const u = p.image || p.thumbnail;
        if (u && !seen.has(u)) {
          seen.add(u);
          photos.push({ image: u, thumbnail: p.thumbnail || null });
        }
      }
      const token = pages.serpapi_pagination?.next_page_token;
      if (!token || photos.length >= MAX_PHOTOS) break;
      pages = await serp({
        engine: "google_maps_photos",
        data_id: dataId,
        hl: "fr",
        next_page_token: token,
        ...(preferred?.id ? { category_id: preferred.id } : {}),
      });
    }
    photos.length = Math.min(photos.length, MAX_PHOTOS);
    if (!photos.length) {
      await svc.from("google_photo").delete().eq("pizzeria_id", job.pizzeriaId);
      await finish(0);
      return;
    }

    // 3. Persistance : un nouveau fetch remplace le stock de photos à trier.
    const { error: delErr } = await svc.from("google_photo").delete().eq("pizzeria_id", job.pizzeriaId);
    if (delErr) throw new Error(`Impossible de rafraîchir les photos : ${delErr.message}`);
    const rows = photos.map((p, i) => ({
      pizzeria_id: job.pizzeriaId,
      position: i + 1,
      image_url: p.image,
      thumbnail_url: p.thumbnail,
    }));
    for (let i = 0; i < rows.length; i += 100) {
      const { error: insErr } = await svc.from("google_photo").insert(rows.slice(i, i + 100));
      if (insErr) throw new Error(`Impossible d'enregistrer les photos : ${insErr.message}`);
    }

    await finish(rows.length);
  } catch (e) {
    await fail(e instanceof Error ? e.message : "Erreur inconnue");
  } finally {
    if (serpCalls > 0) {
      await recordPlatformCost(svc, {
        provider: "serpapi",
        kind: "google-photos",
        amountEur: serpApiCostEur(serpCalls),
        pizzeriaId: job.pizzeriaId,
        detail: { searches: serpCalls },
      });
    }
  }
}

/**
 * Dépose le job : queue en prod, exécution directe en dev local (appelé
 * depuis le after() du job d'import — pas d'after imbriqué).
 */
export async function dispatchMenuPhotosJob(job: GooglePhotosJob): Promise<void> {
  if (process.env.VERCEL) {
    await send(MENU_PHOTOS_TOPIC, job);
  } else {
    await runMenuPhotosJob(job);
  }
}
