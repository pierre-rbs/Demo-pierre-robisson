import "server-only";
/**
 * Forneria — l'API Indexing de Google, pour les offres d'emploi.
 *
 * Pourquoi : une offre publiée n'apparaît dans l'encart emploi de Google
 * qu'une fois la page explorée, et un site jeune est exploré lentement
 * (plusieurs jours via le sitemap). Cette API prévient Google en quelques
 * minutes. Google la réserve aux pages JobPosting (et aux directs vidéo) :
 * on ne l'appelle QUE pour les offres, jamais pour le blog ni le forum.
 *
 * Deux notifications :
 *  - URL_UPDATED : l'offre est publiée, modifiée, prolongée, pourvue ou
 *    expirée. La page existe toujours ; Google la relit et voit le balisage
 *    JobPosting apparaître ou disparaître ;
 *  - URL_DELETED : l'offre est masquée (la page rend 404).
 *
 * Authentification : un compte de service Google Cloud, sans SDK. On signe
 * nous-mêmes le JWT (RS256, node:crypto) et on l'échange contre un jeton
 * d'accès d'une heure, gardé en mémoire le temps de l'instance.
 *
 * Mise en place (côté Pierre, une fois) : projet Google Cloud → activer
 * « Web Search Indexing API » → compte de service → clé JSON → dans Search
 * Console (sc-domain:forneria.fr), Paramètres → Utilisateurs et
 * autorisations → ajouter l'email du compte de service comme PROPRIÉTAIRE →
 * coller le JSON (brut ou en base64) dans GOOGLE_INDEXING_CREDENTIALS sur
 * Vercel. Sans cette variable, tout est un no-op silencieux.
 */
import { createSign } from "node:crypto";

export type IndexingType = "URL_UPDATED" | "URL_DELETED";
export type IndexingCredentials = { clientEmail: string; privateKey: string };
export type IndexingResult = { ok: true } | { ok: false; skipped?: true; status?: number; error: string };

const TOKEN_URL = "https://oauth2.googleapis.com/token";
const PUBLISH_URL = "https://indexing.googleapis.com/v3/urlNotifications:publish";
const SCOPE = "https://www.googleapis.com/auth/indexing";

/** Le JSON du compte de service, collé brut ou encodé en base64. */
export function parseIndexingCredentials(raw: string | null | undefined): IndexingCredentials | null {
  const value = (raw ?? "").trim();
  if (!value) return null;
  const candidates = [value];
  if (!value.startsWith("{")) {
    try {
      candidates.push(Buffer.from(value, "base64").toString("utf8"));
    } catch {
      /* pas du base64 */
    }
  }
  for (const text of candidates) {
    try {
      const json = JSON.parse(text) as { client_email?: unknown; private_key?: unknown };
      if (typeof json.client_email === "string" && typeof json.private_key === "string") {
        // Une clé recopiée à la main garde souvent ses « \n » littéraux.
        return { clientEmail: json.client_email, privateKey: json.private_key.replace(/\\n/g, "\n") };
      }
    } catch {
      /* candidat suivant */
    }
  }
  return null;
}

export function indexingCredentials(): IndexingCredentials | null {
  return parseIndexingCredentials(process.env.GOOGLE_INDEXING_CREDENTIALS);
}

export function indexingConfigured(): boolean {
  return indexingCredentials() !== null;
}

const b64url = (input: string | Buffer) => Buffer.from(input).toString("base64url");

/** Le JWT signé que Google échange contre un jeton d'accès (flux « JWT bearer »). */
export function buildAssertion(creds: IndexingCredentials, nowSeconds = Math.floor(Date.now() / 1000)): string {
  const header = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = b64url(
    JSON.stringify({ iss: creds.clientEmail, scope: SCOPE, aud: TOKEN_URL, iat: nowSeconds, exp: nowSeconds + 3600 }),
  );
  const signature = createSign("RSA-SHA256").update(`${header}.${claims}`).sign(creds.privateKey);
  return `${header}.${claims}.${b64url(signature)}`;
}

let cachedToken: { value: string; expiresAt: number; clientEmail: string } | null = null;

/** Réservé aux tests : oublie le jeton en cache. */
export function resetIndexingTokenCache() {
  cachedToken = null;
}

async function accessToken(creds: IndexingCredentials): Promise<string> {
  const now = Date.now();
  if (cachedToken && cachedToken.clientEmail === creds.clientEmail && cachedToken.expiresAt - 60_000 > now) {
    return cachedToken.value;
  }
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: buildAssertion(creds, Math.floor(now / 1000)),
    }),
    signal: AbortSignal.timeout(8000),
  });
  const json = (await res.json().catch(() => null)) as { access_token?: string; expires_in?: number; error_description?: string } | null;
  if (!res.ok || !json?.access_token) {
    throw new Error(`jeton refusé (${res.status}) : ${json?.error_description ?? "réponse illisible"}`);
  }
  cachedToken = { value: json.access_token, expiresAt: now + (json.expires_in ?? 3600) * 1000, clientEmail: creds.clientEmail };
  return json.access_token;
}

/**
 * Prévient Google qu'une URL a changé ou disparu. Ne lève jamais : une
 * publication d'offre ne doit pas échouer parce que Google boude. Les URL
 * non https (dev local) sont ignorées : Google ne les accepterait pas.
 */
export async function notifyGoogleIndexing(url: string, type: IndexingType): Promise<IndexingResult> {
  const creds = indexingCredentials();
  if (!creds) return { ok: false, skipped: true, error: "GOOGLE_INDEXING_CREDENTIALS absent" };
  if (!url.startsWith("https://")) return { ok: false, skipped: true, error: "URL non https ignorée" };
  try {
    const token = await accessToken(creds);
    const res = await fetch(PUBLISH_URL, {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({ url, type }),
      signal: AbortSignal.timeout(8000),
    });
    if (res.ok) return { ok: true };
    const json = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
    const error = json?.error?.message ?? `HTTP ${res.status}`;
    console.warn(`[google-indexing] ${type} ${url} : ${error}`);
    return { ok: false, status: res.status, error };
  } catch (e) {
    const error = e instanceof Error ? e.message : "échec réseau";
    console.warn(`[google-indexing] ${type} ${url} : ${error}`);
    return { ok: false, error };
  }
}
