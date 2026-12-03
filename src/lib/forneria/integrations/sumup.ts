import "server-only";
/**
 * Forneria — client isolé de l'API SumUp POS Pro V3 (ex-Tiller).
 *
 * Connecteur direct « caisse » : on pousse les commandes en ligne dans le
 * logiciel de caisse du resto via l'endpoint « Create a Purchase Request ».
 * Auth : OAuth 2.0 (authorization code) par marchand — chaque pizzeria autorise
 * l'app Forneria, on conserve ses tokens et on agit en son nom.
 *
 * Réf : https://tillersystems-v3.readme.io/  (accès partenaire requis)
 *
 * NOTE — à finaliser avec l'accès partenaire : le chemin exact des ressources
 * (SUMUP_POS_API_BASE) et le schéma précis du corps de « Create a Purchase
 * Request » sont dans la doc partenaire. Tout est isolé dans ce fichier
 * (constantes + buildPurchaseRequestBody) pour n'avoir qu'un seul endroit à
 * ajuster le jour où on reçoit les identifiants.
 */
import { formatOrderItemLabel } from "../format";
import type { Order } from "../types";

// Hosts OAuth confirmés (doc publique d'authentification SumUp POS Pro V3).
const OAUTH_LOGIN = "https://oauth.api.tiller.systems/login";
const OAUTH_TOKEN = "https://oauth.api.tiller.systems/oauth2/token";

// Base des endpoints ressources (stores/locations/purchase-request).
// Surchargée par env le temps de confirmer le host exact côté partenaire.
const API_BASE = process.env.SUMUP_POS_API_BASE || "https://api.tiller.systems";

// Scopes : « order » + « purchase request » activés par défaut côté SumUp ;
// store/location/catalog nécessitent une activation par leur support.
const SCOPES = process.env.SUMUP_SCOPES || "purchase_request order";

export type SumupTokens = { accessToken: string; refreshToken: string; expiresInSec: number };
type Ok<T> = ({ ok: true } & T) | { ok: false; error: string };

function clientId(): string {
  const v = process.env.SUMUP_CLIENT_ID;
  if (!v) throw new Error("SUMUP_CLIENT_ID manquant.");
  return v;
}
function clientSecret(): string {
  const v = process.env.SUMUP_CLIENT_SECRET;
  if (!v) throw new Error("SUMUP_CLIENT_SECRET manquant.");
  return v;
}

/** True si l'app partenaire SumUp est configurée (sinon l'onglet reste inerte). */
export function sumupConfigured(): boolean {
  return !!process.env.SUMUP_CLIENT_ID && !!process.env.SUMUP_CLIENT_SECRET;
}

/** URL vers laquelle rediriger le marchand pour autoriser Forneria. */
export function buildAuthorizeUrl(redirectUri: string, state: string): string {
  const p = new URLSearchParams({
    client_id: clientId(),
    response_type: "code",
    scope: SCOPES,
    redirect_uri: redirectUri,
    state,
  });
  return `${OAUTH_LOGIN}?${p.toString()}`;
}

async function tokenRequest(body: Record<string, string>): Promise<Ok<{ tokens: SumupTokens }>> {
  try {
    const res = await fetch(OAUTH_TOKEN, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams(body).toString(),
    });
    if (!res.ok) return { ok: false, error: `SumUp token ${res.status}` };
    const j = (await res.json()) as { access_token: string; refresh_token: string; expires_in: number };
    if (!j.access_token) return { ok: false, error: "Réponse token SumUp invalide." };
    return { ok: true, tokens: { accessToken: j.access_token, refreshToken: j.refresh_token, expiresInSec: j.expires_in || 3600 } };
  } catch {
    return { ok: false, error: "SumUp injoignable (token)." };
  }
}

/** Échange le code d'autorisation contre des tokens (callback OAuth). */
export function exchangeCodeForTokens(code: string, redirectUri: string): Promise<Ok<{ tokens: SumupTokens }>> {
  return tokenRequest({
    grant_type: "authorization_code",
    client_id: clientId(),
    client_secret: clientSecret(),
    code,
    redirect_uri: redirectUri,
  });
}

/** Régénère un access token à partir du refresh token (access valable 60 min). */
export function refreshTokens(refreshToken: string): Promise<Ok<{ tokens: SumupTokens }>> {
  return tokenRequest({
    grant_type: "refresh_token",
    client_id: clientId(),
    client_secret: clientSecret(),
    refresh_token: refreshToken,
  });
}

async function apiGet<T>(accessToken: string, path: string): Promise<Ok<{ data: T }>> {
  try {
    const res = await fetch(`${API_BASE}${path}`, { headers: { Authorization: `Bearer ${accessToken}` } });
    if (!res.ok) return { ok: false, error: `SumUp GET ${path} ${res.status}` };
    return { ok: true, data: (await res.json()) as T };
  } catch {
    return { ok: false, error: `SumUp injoignable (${path}).` };
  }
}

/** Magasins associés au marchand (pour choisir la cible d'injection). */
export function getStores(accessToken: string): Promise<Ok<{ data: unknown }>> {
  return apiGet(accessToken, "/v3/stores");
}

/** Points de vente d'un magasin. */
export function getLocations(accessToken: string, storeId: string): Promise<Ok<{ data: unknown }>> {
  return apiGet(accessToken, `/v3/stores/${storeId}/locations`);
}

/**
 * Corps de la demande d'injection. Isolé ici car c'est LE point à caler sur la
 * doc partenaire. v1 : une ligne unique au montant total + référence Forneria,
 * et le détail des articles en note (order.items ne porte pas les prix unitaires
 * — TODO : enrichir les items de leur prix pour des lignes détaillées).
 */
export function buildPurchaseRequestBody(order: Order, opts: { storeId: string; locationId?: string | null }) {
  const lines = (order.items || []).map(formatOrderItemLabel).join(", ");
  return {
    external_reference: order.public_ref || order.id,
    store_id: opts.storeId,
    location_id: opts.locationId || undefined,
    amount: Math.round(order.total * 100), // en centimes
    currency: "EUR",
    note: [`Forneria · ${order.mode}`, lines, order.notes].filter(Boolean).join(" — "),
    customer: { name: order.client_name, phone: order.phone },
    items: [
      {
        name: `Commande en ligne ${order.public_ref}`,
        quantity: 1,
        unit_price: Math.round(order.total * 100),
      },
    ],
  };
}

/** Pousse la commande dans la caisse SumUp (Create a Purchase Request). */
export async function createPurchaseRequest(
  accessToken: string,
  order: Order,
  opts: { storeId: string; locationId?: string | null },
): Promise<Ok<{ id?: string }>> {
  try {
    const res = await fetch(`${API_BASE}/v3/purchase-requests`, {
      method: "POST",
      headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
      body: JSON.stringify(buildPurchaseRequestBody(order, opts)),
    });
    if (!res.ok) return { ok: false, error: `SumUp purchase-request ${res.status}` };
    const j = (await res.json().catch(() => ({}))) as { id?: string };
    return { ok: true, id: j.id };
  } catch {
    return { ok: false, error: "SumUp injoignable (purchase-request)." };
  }
}
