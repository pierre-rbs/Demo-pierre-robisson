import "server-only";
/**
 * Forneria — la PUBLICATION sur le compte Instagram de la plateforme.
 *
 * Le modèle de Meta est en deux temps : on crée un « conteneur » (l'image ou
 * la vidéo est alors téléchargée par Instagram depuis une URL publique), on
 * attend qu'il soit FINISHED, puis on le publie. Il n'y a AUCUNE programmation
 * native : l'horloge est tenue par notre cron (content_post.publish_at).
 *
 * L'API est celle de graph.facebook.com et le jeton est celui de la PAGE : le
 * compte de la plateforme est relié par Facebook Login for Business, qui rend
 * la Page et le compte Instagram qui lui est rattaché sous une seule
 * autorisation. graph.instagram.com reste réservé aux pizzerias, dont le jeton
 * ne voit que leur propre compte.
 *
 * Le piège qui reste, et qui ne se devine pas : un conteneur de vidéo peut
 * mettre plusieurs minutes à être prêt, bien au-delà des 60 s d'une fonction.
 * D'où la séparation création / attente / publication : le cron garde l'id du
 * conteneur et reprend au tick suivant.
 *
 * Un carrousel se monte lui aussi en deux temps — les enfants, puis l'album —
 * et depuis qu'un enfant peut être une vidéo, l'album doit attendre que TOUS
 * soient prêts. Les deux étapes sont donc deux fonctions, que le cron appelle
 * l'une après l'autre en gardant les ids entre les ticks.
 *
 * Limites Meta à connaître : 10 éléments par carrousel, 100 publications par
 * 24 h glissantes, un conteneur expire au bout de 24 h.
 */
import { toJpegUrl } from "./meta-media";
import type { MediaItem, MediaPayload } from "../content-publish";

const GRAPH_BASE = "https://graph.facebook.com/v23.0";

type Ok<T> = ({ ok: true } & T) | { ok: false; error: string; revoked?: boolean };

export type ContainerStatus = "FINISHED" | "IN_PROGRESS" | "ERROR" | "EXPIRED" | "PUBLISHED" | "UNKNOWN";

export type PublishContext = { token: string; igUserId: string; postId: string };

function isAuthStatus(status: number): boolean {
  return status === 400 || status === 401 || status === 403;
}

/** Appel Graph POST, avec le message d'erreur de Meta remonté tel quel. */
async function graphPost(url: string, body: Record<string, string>): Promise<Ok<{ id: string }>> {
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams(body).toString(),
    });
    const j = (await res.json().catch(() => null)) as
      | { id?: string; error?: { message?: string } }
      | null;
    if (!res.ok || !j?.id) {
      const detail = j?.error?.message || `HTTP ${res.status}`;
      return { ok: false, error: `Instagram a refusé : ${detail}`, revoked: isAuthStatus(res.status) };
    }
    return { ok: true, id: j.id };
  } catch {
    return { ok: false, error: "Instagram injoignable." };
  }
}

/* ------------------------------------------------------------ Conteneur */

/** Un post qui tient dans un seul conteneur — tout sauf le carrousel. */
export type SimplePayload = Extract<MediaPayload, { kind: "image" } | { kind: "reel" }>;

/** Crée le conteneur d'une image ou d'un Reel et rend son id. */
export async function createContainer(payload: SimplePayload, ctx: PublishContext): Promise<Ok<{ id: string }>> {
  const base = `${GRAPH_BASE}/${ctx.igUserId}/media`;

  if (payload.kind === "reel") {
    return graphPost(base, {
      media_type: "REELS",
      video_url: payload.url,
      caption: payload.caption,
      access_token: ctx.token,
    });
  }

  const jpeg = await toJpegUrl(ctx.postId, 0, payload.url);
  if (!jpeg.ok) return jpeg;
  return graphPost(base, { image_url: jpeg.url, caption: payload.caption, access_token: ctx.token });
}

/**
 * Les conteneurs enfants d'un carrousel, dans l'ordre — l'ordre EST la
 * publication. Une image est reconvertie en JPEG (Instagram ne prend que ça) ;
 * une vidéo part telle quelle, en `VIDEO` et non en `REELS` : dans un album,
 * une vidéo est un élément, pas un Reel.
 *
 * Les ids rendus ne sont pas encore publiables : ils doivent d'abord être
 * FINISHED, ce qui prend le temps de l'encodage dès qu'il y a une vidéo.
 */
export async function createCarouselChildren(
  items: MediaItem[],
  ctx: PublishContext,
): Promise<Ok<{ ids: string[] }>> {
  const base = `${GRAPH_BASE}/${ctx.igUserId}/media`;
  const ids: string[] = [];

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    let child: Ok<{ id: string }>;
    if (item.video) {
      child = await graphPost(base, {
        media_type: "VIDEO",
        video_url: item.url,
        is_carousel_item: "true",
        access_token: ctx.token,
      });
    } else {
      const jpeg = await toJpegUrl(ctx.postId, i, item.url);
      if (!jpeg.ok) return jpeg;
      child = await graphPost(base, {
        image_url: jpeg.url,
        is_carousel_item: "true",
        access_token: ctx.token,
      });
    }
    if (!child.ok) return child;
    ids.push(child.id);
  }
  return { ok: true, ids };
}

/** L'album qui rassemble des enfants tous prêts, et porte la légende. */
export async function createCarouselParent(
  childIds: string[],
  caption: string,
  ctx: PublishContext,
): Promise<Ok<{ id: string }>> {
  return graphPost(`${GRAPH_BASE}/${ctx.igUserId}/media`, {
    media_type: "CAROUSEL",
    children: childIds.join(","),
    caption,
    access_token: ctx.token,
  });
}

/**
 * Où en est le conteneur. Meta recommande d'interroger au plus une fois/minute.
 *
 * Un ERROR n'est pas un échec de l'APPEL : la réponse est lisible, c'est le
 * conteneur qui est mort. Il remonte donc comme un statut, avec sa raison
 * (`detail`), pour que le cron puisse le jeter et en recréer un — alors qu'un
 * appel qui échoue ne dit rien de l'état du conteneur.
 */
export async function containerStatus(
  containerId: string,
  token: string,
): Promise<Ok<{ status: ContainerStatus; detail?: string }>> {
  try {
    const res = await fetch(
      `${GRAPH_BASE}/${containerId}?${new URLSearchParams({ fields: "status_code,status", access_token: token })}`,
    );
    if (!res.ok) {
      return { ok: false, error: `Instagram statut ${res.status}`, revoked: isAuthStatus(res.status) };
    }
    const j = (await res.json()) as { status_code?: string; status?: string };
    if (j.status_code === "ERROR") {
      return { ok: true, status: "ERROR", detail: `Instagram a rejeté le média : ${j.status || "raison non précisée"}` };
    }
    return { ok: true, status: (j.status_code as ContainerStatus) || "UNKNOWN" };
  } catch {
    return { ok: false, error: "Instagram injoignable (statut du média)." };
  }
}

/** Publie un conteneur prêt et rend l'id du média créé. */
export async function publishContainer(containerId: string, ctx: PublishContext): Promise<Ok<{ id: string }>> {
  return graphPost(`${GRAPH_BASE}/${ctx.igUserId}/media_publish`, {
    creation_id: containerId,
    access_token: ctx.token,
  });
}

/* ------------------------------------------------------------- Retrait */

/**
 * Retire une publication déjà en ligne. C'est ce qui rend une REPROGRAMMATION
 * possible : Instagram ne sait pas modifier une légende publiée, la seule
 * façon de corriger une faute est de dépublier et de renvoyer.
 *
 * Le retrait n'existe QUE sur le chemin « Instagram API with Facebook Login »
 * — celui de Forneria, jeton de Page. Un compte relié par graph.instagram.com
 * (les pizzerias) ne l'a pas. Meta accepte un post, une story, un reel et un
 * album entier ; un enfant d'album, non — mais on n'a jamais que l'id de
 * l'album à retirer.
 */
export async function deleteMedia(mediaId: string, token: string): Promise<Ok<unknown>> {
  try {
    const res = await fetch(`${GRAPH_BASE}/${mediaId}?${new URLSearchParams({ access_token: token })}`, {
      method: "DELETE",
    });
    const j = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
    if (!res.ok) {
      const detail = j?.error?.message || `HTTP ${res.status}`;
      return { ok: false, error: `Instagram a refusé de retirer le post : ${detail}`, revoked: isAuthStatus(res.status) };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: "Instagram injoignable (retrait du post)." };
  }
}

/** Le permalien du post publié — best effort : son absence ne fait pas échouer. */
export async function fetchPermalink(mediaId: string, token: string): Promise<string> {
  try {
    const res = await fetch(
      `${GRAPH_BASE}/${mediaId}?${new URLSearchParams({ fields: "permalink", access_token: token })}`,
    );
    if (!res.ok) return "";
    const j = (await res.json()) as { permalink?: string };
    return j.permalink || "";
  } catch {
    return "";
  }
}
