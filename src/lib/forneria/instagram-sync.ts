import "server-only";
/**
 * Forneria — synchronisation du feed Instagram d'une pizzeria vers news_post.
 *
 * Partagée par le cron, le callback OAuth (premier sync) et l'action
 * « Synchroniser maintenant ». Miroir des MAX_POSTS derniers posts du compte :
 * diff explicite (insert nouveaux / update captions / delete disparus) plutôt
 * qu'un upsert ON CONFLICT — l'index unique (pizzeria_id, instagram_media_id)
 * est partiel et PostgREST ne sait pas fournir son prédicat d'arbitrage.
 * Les images sont réhébergées une seule fois (URLs CDN Instagram expirantes),
 * uniquement pour les nouveaux posts : les runs suivants ne téléchargent rien.
 */
import { createServiceClient } from "@/lib/supabase/service";
import { getInstagramToken, markInstagramDisconnected } from "./instagram-keys";
import { fetchMedia, pickImageUrl, rehostImage, removeRehostedImages } from "./integrations/instagram";

// 24 posts conservés : assez pour une vitrine, ~2 requêtes API par sync.
const MAX_POSTS = 24;

// Budget de téléchargement par sync : le callback OAuth et le cron (batch de
// pizzerias) tournent sous maxDuration 60 s ; le reste part au prochain run.
const DOWNLOAD_BUDGET_MS = 40_000;

export type SyncResult = { ok: true; upserted: number; removed: number } | { ok: false; error: string };

export async function syncInstagramPosts(pizzeriaId: string): Promise<SyncResult> {
  const started = Date.now();
  const token = await getInstagramToken(pizzeriaId);
  if (!token) return { ok: false, error: "Compte Instagram non relié." };

  const feed = await fetchMedia(token, MAX_POSTS);
  if (!feed.ok) {
    if (feed.revoked) await markInstagramDisconnected(pizzeriaId, "Autorisation Instagram expirée ou révoquée.");
    return { ok: false, error: feed.error };
  }

  const svc = createServiceClient();
  const { data: existingRows, error: readErr } = await svc
    .from("news_post")
    .select("id, instagram_media_id, image_path, body")
    .eq("pizzeria_id", pizzeriaId)
    .eq("source", "instagram");
  if (readErr) return { ok: false, error: readErr.message };

  const existing = new Map((existingRows || []).map((r) => [r.instagram_media_id as string, r]));
  const feedIds = new Set(feed.media.map((m) => m.id));
  let upserted = 0;

  for (const m of feed.media) {
    const row = existing.get(m.id);
    if (row) {
      // Seule la caption peut changer après publication.
      if (row.body !== m.caption) {
        await svc.from("news_post").update({ body: m.caption }).eq("id", row.id);
        upserted += 1;
      }
      continue;
    }
    if (Date.now() - started > DOWNLOAD_BUDGET_MS) break; // le prochain run complètera
    const sourceUrl = pickImageUrl(m);
    if (!sourceUrl) continue; // média inexploitable (rare)
    const hosted = await rehostImage(svc, pizzeriaId, m.id, sourceUrl);
    if (!hosted.ok) continue; // CDN capricieux : retenté au prochain run
    const { error: insErr } = await svc.from("news_post").insert({
      pizzeria_id: pizzeriaId,
      source: "instagram",
      body: m.caption,
      image_url: hosted.publicUrl,
      image_path: hosted.path,
      posted_at: m.timestamp,
      instagram_media_id: m.id,
      instagram_permalink: m.permalink,
      instagram_media_type: m.mediaType,
    });
    if (!insErr) upserted += 1;
  }

  // Posts disparus du feed (supprimés/archivés sur Instagram, ou au-delà du
  // cap) : image orpheline et permalink mort → on retire.
  const gone = (existingRows || []).filter((r) => !feedIds.has(r.instagram_media_id as string));
  if (gone.length > 0) {
    await svc.from("news_post").delete().in("id", gone.map((r) => r.id));
    await removeRehostedImages(svc, gone.map((r) => r.image_path).filter((p): p is string => !!p));
  }

  await svc.from("pizzeria").update({ instagram_last_sync_at: new Date().toISOString() }).eq("id", pizzeriaId);
  return { ok: true, upserted, removed: gone.length };
}
