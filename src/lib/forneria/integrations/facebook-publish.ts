import "server-only";
/**
 * Forneria — la PUBLICATION sur la Page Facebook de la plateforme.
 *
 * Beaucoup plus simple que le côté Instagram : pas de conteneur à faire mûrir,
 * la Page publie en un appel. Trois formes, selon ce que porte le post :
 *  - un visuel     → /{page-id}/photos, la légende en `caption`
 *  - plusieurs     → chaque PHOTO envoyée non publiée, puis un post de fil qui
 *                    les rassemble en `attached_media` (l'équivalent Facebook
 *                    d'un carrousel).
 *  - une animation → /{page-id}/videos, la légende en `description`
 *
 * Un album ne mêle PAS photos et vidéos, contrairement à ce que ce fichier a
 * longtemps prétendu : `attached_media` n'accepte que des ids de photos, et
 * une vidéo envoyée non publiée est un média de PUBLICITÉ : Meta la réserve
 * à la permission `pages_manage_ads` et à la tâche ADVERTISE sur la Page,
 * qu'une liaison de publication n'a pas. D'où le « (#10) Application does not
 * have permission for this action » du 1er septembre 2026, là où le code
 * croyait composer un carrousel — un album de photos, lui, passe très bien.
 * Le cas est refusé ici et sauté par le cron : le post part sur Instagram seul.
 *
 * Facebook sait publier en différé nativement (`scheduled_publish_time`), et on
 * ne s'en sert PAS : Instagram, lui, ne sait pas. Deux horloges, ce serait un
 * post qui part d'un côté et pas de l'autre. Le cron Forneria envoie les deux
 * au même instant.
 *
 * Les visuels passent par la même conversion JPEG que pour Instagram : Facebook
 * refuse le WebP, que l'upload du dashboard produit pour les photos.
 */
import { toJpegUrl } from "./meta-media";
import { facebookSkipReason } from "../content-publish";
import type { MediaPayload } from "../content-publish";

const GRAPH_BASE = "https://graph.facebook.com/v23.0";

type Ok<T> = ({ ok: true } & T) | { ok: false; error: string; revoked?: boolean };

export type FacebookContext = { pageToken: string; pageId: string; postId: string };

function isAuthStatus(status: number): boolean {
  return status === 400 || status === 401 || status === 403;
}

async function graphPost(url: string, body: Record<string, string>): Promise<Ok<{ id: string; postId?: string }>> {
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams(body).toString(),
    });
    const j = (await res.json().catch(() => null)) as
      | { id?: string; post_id?: string; error?: { message?: string } }
      | null;
    if (!res.ok || !j?.id) {
      const detail = j?.error?.message || `HTTP ${res.status}`;
      return { ok: false, error: `Facebook a refusé : ${detail}`, revoked: isAuthStatus(res.status) };
    }
    return { ok: true, id: j.id, postId: j.post_id };
  } catch {
    return { ok: false, error: "Facebook injoignable." };
  }
}

/**
 * Publie sur la Page et rend l'id du post. Contrairement à Instagram, tout se
 * joue dans cet appel : il n'y a rien à attendre ensuite.
 */
export async function publishToPage(payload: MediaPayload, ctx: FacebookContext): Promise<Ok<{ id: string }>> {
  const base = `${GRAPH_BASE}/${ctx.pageId}`;

  if (payload.kind === "reel") {
    // La vidéo est téléchargée par Facebook depuis son URL : elle doit être
    // publiquement accessible au moment de l'appel.
    return graphPost(`${base}/videos`, {
      file_url: payload.url,
      description: payload.caption,
      access_token: ctx.pageToken,
    });
  }

  if (payload.kind === "image") {
    const jpeg = await toJpegUrl(ctx.postId, 0, payload.url);
    if (!jpeg.ok) return jpeg;
    const res = await graphPost(`${base}/photos`, {
      url: jpeg.url,
      caption: payload.caption,
      published: "true",
      access_token: ctx.pageToken,
    });
    // `post_id` est l'entrée du fil, `id` la photo : c'est le post qu'on veut
    // pouvoir rouvrir plus tard.
    return res.ok ? { ok: true, id: res.postId || res.id } : res;
  }

  // Le cron ne devrait pas arriver ici avec une vidéo dans l'album ; s'il le
  // fait, mieux vaut la vraie raison qu'un (#10) venu de chez Meta.
  const skip = facebookSkipReason(payload);
  if (skip) return { ok: false, error: skip };

  // Plusieurs photos : chacune part NON publiée, puis un post de fil les
  // rassemble. Sans `published=false`, chaque photo ferait son propre post.
  const mediaIds: string[] = [];
  for (let i = 0; i < payload.items.length; i++) {
    const jpeg = await toJpegUrl(ctx.postId, i, payload.items[i].url);
    if (!jpeg.ok) return jpeg;
    const media = await graphPost(`${base}/photos`, {
      url: jpeg.url,
      published: "false",
      access_token: ctx.pageToken,
    });
    if (!media.ok) return media;
    mediaIds.push(media.id);
  }

  const body: Record<string, string> = { message: payload.caption, access_token: ctx.pageToken };
  mediaIds.forEach((id, i) => {
    body[`attached_media[${i}]`] = JSON.stringify({ media_fbid: id });
  });
  return graphPost(`${base}/feed`, body);
}

/**
 * Retire un post de la Page. Le pendant de deleteMedia() côté Facebook, et
 * pour la même raison : une légende publiée ne se corrige pas, elle se
 * republie. `pages_manage_posts` suffit — c'est déjà la permission qui a servi
 * à le publier.
 *
 * Un album de photos disparaît avec son post de fil : les photos jointes n'ont
 * pas d'existence propre dans le fil, il n'y a rien à retirer de plus.
 */
export async function deletePagePost(postId: string, pageToken: string): Promise<Ok<unknown>> {
  try {
    const res = await fetch(`${GRAPH_BASE}/${postId}?${new URLSearchParams({ access_token: pageToken })}`, {
      method: "DELETE",
    });
    const j = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
    if (!res.ok) {
      const detail = j?.error?.message || `HTTP ${res.status}`;
      return { ok: false, error: `Facebook a refusé de retirer le post : ${detail}`, revoked: isAuthStatus(res.status) };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: "Facebook injoignable (retrait du post)." };
  }
}

/** Le permalien du post publié — best effort : son absence ne fait pas échouer. */
export async function fetchPagePermalink(postId: string, pageToken: string): Promise<string> {
  try {
    const res = await fetch(
      `${GRAPH_BASE}/${postId}?${new URLSearchParams({ fields: "permalink_url", access_token: pageToken })}`,
    );
    if (!res.ok) return "";
    const j = (await res.json()) as { permalink_url?: string };
    return j.permalink_url || "";
  } catch {
    return "";
  }
}
