import "server-only";
/**
 * Forneria — client isolé de l'« Instagram API with Instagram Login ».
 *
 * Affichage des posts Instagram d'une pizzeria sur sa page « Actualités » :
 * chaque pizzeria autorise l'app Meta de Forneria (OAuth direct sur
 * instagram.com, sans compte Facebook), on conserve son token long-lived
 * (60 j, auto-rafraîchissable — pas de refresh_token séparé) et on lit son
 * feed via graph.instagram.com.
 *
 * Contraintes Meta : compte Instagram professionnel (Business/Créateur)
 * obligatoire ; tant que l'App Review (Advanced Access) n'est pas validée,
 * seuls les comptes testeurs déclarés dans le dashboard Meta peuvent se
 * connecter. Les media_url pointent vers le CDN Instagram avec des URLs
 * signées qui expirent → les images sont réhébergées (rehostImage).
 */
import type { SupabaseClient } from "@supabase/supabase-js";

const OAUTH_AUTHORIZE = "https://www.instagram.com/oauth/authorize";
const OAUTH_TOKEN = "https://api.instagram.com/oauth/access_token";
const GRAPH_BASE = "https://graph.instagram.com";

/**
 * Deux scopes, deux usages. Les PIZZERIAS n'autorisent que la lecture (leur
 * feed sur la page « Actualités ») — ne jamais élargir ce scope-là : toutes
 * les pizzerias déjà connectées devraient réautoriser. Le compte de la
 * PLATEFORME (@forneria), lui, publie.
 */
export const SCOPES_READ = "instagram_business_basic";
export const SCOPES_PUBLISH = "instagram_business_basic,instagram_business_content_publish";

const MEDIA_BUCKET = "pizzeria-media";

type Ok<T> = ({ ok: true } & T) | { ok: false; error: string; revoked?: boolean };

export type InstaMediaType = "IMAGE" | "VIDEO" | "CAROUSEL_ALBUM";

export type InstaMedia = {
  id: string;
  caption: string;
  mediaType: InstaMediaType;
  mediaUrl: string | null;
  thumbnailUrl: string | null;
  permalink: string;
  timestamp: string;
  children: { mediaUrl: string | null; thumbnailUrl: string | null; mediaType: string }[];
};

function appId(): string {
  const v = process.env.INSTAGRAM_APP_ID;
  if (!v) throw new Error("INSTAGRAM_APP_ID manquant.");
  return v;
}
function appSecret(): string {
  const v = process.env.INSTAGRAM_APP_SECRET;
  if (!v) throw new Error("INSTAGRAM_APP_SECRET manquant.");
  return v;
}

/** True si l'app Meta est configurée (sinon l'onglet Instagram reste inerte). */
export function instagramConfigured(): boolean {
  return !!process.env.INSTAGRAM_APP_ID && !!process.env.INSTAGRAM_APP_SECRET;
}

/** URL vers laquelle rediriger pour autoriser Forneria (lecture par défaut). */
export function buildAuthorizeUrl(redirectUri: string, state: string, scope: string = SCOPES_READ): string {
  const p = new URLSearchParams({
    client_id: appId(),
    redirect_uri: redirectUri,
    response_type: "code",
    scope,
    state,
  });
  return `${OAUTH_AUTHORIZE}?${p.toString()}`;
}

/**
 * Erreur d'auth Graph (token expiré/révoqué, autorisation retirée) vs erreur
 * passagère : seuls les 4xx déclenchent la déconnexion côté appelant.
 */
function isAuthStatus(status: number): boolean {
  return status === 400 || status === 401 || status === 403;
}

/** Échange le code d'autorisation contre un token court (~1 h) + l'id du compte. */
export async function exchangeCodeForShortToken(
  code: string,
  redirectUri: string,
): Promise<Ok<{ accessToken: string; userId: string }>> {
  try {
    const res = await fetch(OAUTH_TOKEN, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      // Meta suffixe parfois le code de « #_ » au retour du redirect.
      body: new URLSearchParams({
        client_id: appId(),
        client_secret: appSecret(),
        grant_type: "authorization_code",
        redirect_uri: redirectUri,
        code: code.replace(/#_$/, ""),
      }).toString(),
    });
    if (!res.ok) return { ok: false, error: `Instagram token ${res.status}` };
    const j = (await res.json()) as { access_token?: string; user_id?: string | number };
    if (!j.access_token || j.user_id == null) return { ok: false, error: "Réponse token Instagram invalide." };
    return { ok: true, accessToken: j.access_token, userId: String(j.user_id) };
  } catch {
    return { ok: false, error: "Instagram injoignable (token)." };
  }
}

/** Échange le token court contre un long-lived (~60 jours). */
export async function exchangeForLongLivedToken(
  shortToken: string,
): Promise<Ok<{ accessToken: string; expiresInSec: number }>> {
  return longLivedRequest(
    `${GRAPH_BASE}/access_token?${new URLSearchParams({
      grant_type: "ig_exchange_token",
      client_secret: appSecret(),
      access_token: shortToken,
    })}`,
  );
}

/**
 * Rafraîchit un token long-lived (repart pour ~60 jours). Possible dès que le
 * token a plus de 24 h — garanti par la cadence du cron de synchro.
 */
export async function refreshLongLivedToken(
  token: string,
): Promise<Ok<{ accessToken: string; expiresInSec: number }>> {
  return longLivedRequest(
    `${GRAPH_BASE}/refresh_access_token?${new URLSearchParams({
      grant_type: "ig_refresh_token",
      access_token: token,
    })}`,
  );
}

async function longLivedRequest(url: string): Promise<Ok<{ accessToken: string; expiresInSec: number }>> {
  try {
    const res = await fetch(url);
    if (!res.ok) return { ok: false, error: `Instagram token ${res.status}`, revoked: isAuthStatus(res.status) };
    const j = (await res.json()) as { access_token?: string; expires_in?: number };
    if (!j.access_token) return { ok: false, error: "Réponse token Instagram invalide." };
    return { ok: true, accessToken: j.access_token, expiresInSec: j.expires_in || 60 * 24 * 3600 };
  } catch {
    return { ok: false, error: "Instagram injoignable (token)." };
  }
}

/** Profil du compte connecté (l'@handle affiché dans le dashboard). */
export async function fetchProfile(token: string): Promise<Ok<{ userId: string; username: string }>> {
  try {
    const res = await fetch(`${GRAPH_BASE}/me?${new URLSearchParams({ fields: "user_id,username", access_token: token })}`);
    if (!res.ok) return { ok: false, error: `Instagram profil ${res.status}`, revoked: isAuthStatus(res.status) };
    const j = (await res.json()) as { user_id?: string | number; id?: string; username?: string };
    if (!j.username) return { ok: false, error: "Réponse profil Instagram invalide." };
    return { ok: true, userId: String(j.user_id ?? j.id ?? ""), username: j.username };
  } catch {
    return { ok: false, error: "Instagram injoignable (profil)." };
  }
}

type RawMedia = {
  id: string;
  caption?: string;
  media_type: InstaMediaType;
  media_url?: string;
  thumbnail_url?: string;
  permalink: string;
  timestamp: string;
  children?: { data?: { media_url?: string; thumbnail_url?: string; media_type?: string }[] };
};

/** Derniers médias publiés du compte (une page suffit : cap bien < 100). */
export async function fetchMedia(token: string, limit: number): Promise<Ok<{ media: InstaMedia[] }>> {
  try {
    const p = new URLSearchParams({
      fields:
        "id,caption,media_type,media_url,permalink,thumbnail_url,timestamp,children{media_url,media_type,thumbnail_url}",
      limit: String(limit),
      access_token: token,
    });
    const res = await fetch(`${GRAPH_BASE}/me/media?${p.toString()}`);
    if (!res.ok) return { ok: false, error: `Instagram médias ${res.status}`, revoked: isAuthStatus(res.status) };
    const j = (await res.json()) as { data?: RawMedia[] };
    const media = (j.data || []).map((m) => ({
      id: m.id,
      caption: m.caption || "",
      mediaType: m.media_type,
      mediaUrl: m.media_url || null,
      thumbnailUrl: m.thumbnail_url || null,
      permalink: m.permalink,
      timestamp: m.timestamp,
      children: (m.children?.data || []).map((c) => ({
        mediaUrl: c.media_url || null,
        thumbnailUrl: c.thumbnail_url || null,
        mediaType: c.media_type || "IMAGE",
      })),
    }));
    return { ok: true, media };
  } catch {
    return { ok: false, error: "Instagram injoignable (médias)." };
  }
}

/**
 * URL de l'image à afficher pour un média : les vidéos passent par leur
 * vignette, les carrousels par leur premier enfant exploitable. Null = média
 * inexploitable (ignoré par la synchro).
 */
export function pickImageUrl(m: InstaMedia): string | null {
  if (m.mediaType === "IMAGE") return m.mediaUrl;
  if (m.mediaType === "VIDEO") return m.thumbnailUrl;
  // CAROUSEL_ALBUM : media_url de l'album quand présent, sinon 1er enfant.
  if (m.mediaUrl) return m.mediaUrl;
  for (const c of m.children) {
    const url = c.mediaType === "VIDEO" ? c.thumbnailUrl : c.mediaUrl;
    if (url) return url;
  }
  return m.thumbnailUrl;
}

/**
 * Réhéberge l'image d'un média dans le bucket public (les URLs CDN Instagram
 * sont signées et expirent — ne jamais persister media_url brut). Chemin
 * déterministe + upsert : idempotent.
 */
export async function rehostImage(
  svc: SupabaseClient,
  pizzeriaId: string,
  mediaId: string,
  url: string,
): Promise<Ok<{ publicUrl: string; path: string }>> {
  try {
    const res = await fetch(url);
    if (!res.ok) return { ok: false, error: `Téléchargement média ${res.status}` };
    const buf = Buffer.from(await res.arrayBuffer());
    const path = `instagram/${pizzeriaId}/${mediaId}.jpg`;
    const up = await svc.storage.from(MEDIA_BUCKET).upload(path, buf, {
      contentType: res.headers.get("content-type") || "image/jpeg",
      upsert: true,
    });
    if (up.error) return { ok: false, error: `Upload média : ${up.error.message}` };
    const { data: pub } = svc.storage.from(MEDIA_BUCKET).getPublicUrl(path);
    return { ok: true, publicUrl: pub.publicUrl, path };
  } catch {
    return { ok: false, error: "Téléchargement du média impossible." };
  }
}

/** Supprime des images réhébergées (posts disparus d'Instagram, déliaison). */
export async function removeRehostedImages(svc: SupabaseClient, paths: string[]): Promise<void> {
  if (paths.length === 0) return;
  try {
    await svc.storage.from(MEDIA_BUCKET).remove(paths);
  } catch {
    // Orphelin toléré : le chemin déterministe sera écrasé si le post revient.
  }
}
