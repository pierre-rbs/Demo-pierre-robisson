import "server-only";
/**
 * Forneria — prévenir Google quand une offre d'emploi change de visibilité.
 * Fin module à part : forum-store (bannissement) et forum-jobs-store
 * (publication, statut) l'appellent tous deux, sans s'importer l'un l'autre.
 *
 * La notification part APRÈS la réponse (after()) : publier une offre ne
 * doit ni attendre Google ni échouer à cause de lui. Hors contexte de requête
 * (script), elle part en tâche détachée.
 */
import { after } from "next/server";
import { createServiceClient } from "@/lib/supabase/service";
import { notifyGoogleIndexing, type IndexingType } from "./integrations/google-indexing";
import { offerPath } from "./forum-jobs-content";
import { platformBaseUrl } from "./public-url";

export function offerUrl(slug: string): string {
  return `${platformBaseUrl()}${offerPath(slug)}`;
}

export function queueJobIndexing(slugs: string | string[], type: IndexingType) {
  const list = (Array.isArray(slugs) ? slugs : [slugs]).filter(Boolean);
  if (!list.length) return;
  const run = async () => {
    for (const slug of list) await notifyGoogleIndexing(offerUrl(slug), type);
  };
  try {
    after(run);
  } catch {
    void run();
  }
}

/**
 * Renvoie toutes les offres ouvertes à Google : utile une fois, juste après
 * avoir posé GOOGLE_INDEXING_CREDENTIALS (les offres publiées avant n'ont
 * jamais été signalées). Quota Google par défaut : 200 notifications par jour.
 */
export async function reindexOpenOffers(): Promise<{ sent: number; failed: number; skipped: number; errors: string[] }> {
  const service = createServiceClient();
  const { data } = await service
    .from("forum_job_offer")
    .select("slug")
    .eq("status", "open")
    .gte("valid_through", new Date().toISOString())
    .order("published_at", { ascending: false })
    .limit(150);
  let sent = 0;
  let failed = 0;
  let skipped = 0;
  const errors: string[] = [];
  for (const { slug } of data ?? []) {
    const res = await notifyGoogleIndexing(offerUrl(slug), "URL_UPDATED");
    if (res.ok) sent++;
    else if (res.skipped) skipped++;
    else {
      failed++;
      if (errors.length < 5) errors.push(`${slug} : ${res.error}`);
    }
  }
  return { sent, failed, skipped, errors };
}
