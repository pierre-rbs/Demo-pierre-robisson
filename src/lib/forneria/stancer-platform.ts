import "server-only";

/**
 * Forneria — client Stancer du compte de la PLATEFORME (abonnements).
 *
 * À ne pas confondre avec stancer.ts : là-bas, chaque pizzeria encaisse ses
 * clients sur SON compte Stancer (Forneria ne touche pas les fonds). Ici, c'est
 * Forneria qui encaisse ses abonnés, sur son propre compte, avec ses propres
 * clés (STANCER_PLATFORM_PUBLIC_KEY / STANCER_PLATFORM_SECRET_KEY).
 *
 * API v2, en deux temps :
 *  1. Enregistrer la carte : POST /v2/payment_intents → Stancer rend l'URL de
 *     sa page de paiement hébergée (3-D Secure inclus). Le pizzaiolo y saisit
 *     sa carte ; au retour, GET /v2/payment_intents/{id} donne le paiement et
 *     la carte tokenisée (card_xxx), qu'on garde sur la ligne subscription.
 *     capture=false pour une simple empreinte (pendant l'essai), capture=true
 *     quand le premier mois est dû.
 *  2. Prélever chaque mois : POST /v2/payments avec la carte enregistrée —
 *     serveur à serveur, sans le pizzaiolo (« card on file »). Une banque peut
 *     refuser ; le cron réessaie, puis le mur demande une nouvelle carte.
 *
 * Auth : HTTP Basic, clé secrète en username, mot de passe vide. Montants en
 * centimes. Tout le spécifique v2 est isolé ici.
 */

const API_BASE = "https://api.stancer.com/v2";

export type PlatformMode = "test" | "live";
export type PlatformKeys = { publicKey: string; secretKey: string; mode: PlatformMode };

/** Les clés de la plateforme, ou null si la facturation n'est pas configurée. */
export function platformKeys(): PlatformKeys | null {
  const publicKey = (process.env.STANCER_PLATFORM_PUBLIC_KEY || "").trim();
  const secretKey = (process.env.STANCER_PLATFORM_SECRET_KEY || "").trim();
  if (!/^p(test|prod)_[A-Za-z0-9]+$/.test(publicKey) || !/^s(test|prod)_[A-Za-z0-9]+$/.test(secretKey)) return null;
  return { publicKey, secretKey, mode: secretKey.startsWith("sprod_") ? "live" : "test" };
}

export function billingConfigured(): boolean {
  return platformKeys() !== null;
}

export function billingMode(): PlatformMode | null {
  return platformKeys()?.mode ?? null;
}

export type ApiFail = { ok: false; status: number; error: string };
export type ApiResult<T> = { ok: true; data: T } | ApiFail;

async function call<T>(path: string, init?: { method?: string; body?: unknown }): Promise<ApiResult<T>> {
  const keys = platformKeys();
  if (!keys) return { ok: false, status: 0, error: "Facturation non configurée." };
  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      method: init?.method || "GET",
      headers: {
        Authorization: "Basic " + Buffer.from(`${keys.secretKey}:`).toString("base64"),
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: init?.body ? JSON.stringify(init.body) : undefined,
      cache: "no-store",
    });
  } catch {
    return { ok: false, status: 0, error: "Stancer injoignable." };
  }
  const text = await res.text();
  let json: unknown = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    /* réponse non-JSON */
  }
  if (!res.ok) {
    return { ok: false, status: res.status, error: apiErrorMessage(json, res.status) };
  }
  return { ok: true, data: (json || {}) as T };
}

function apiErrorMessage(json: unknown, status: number): string {
  const j = json as { error?: { message?: string | { error?: string } }; detail?: unknown; message?: string } | null;
  const msg = j?.error?.message;
  if (typeof msg === "string" && msg) return msg;
  if (msg && typeof msg === "object" && typeof msg.error === "string") return msg.error;
  if (typeof j?.message === "string" && j.message) return j.message;
  if (j?.detail) return typeof j.detail === "string" ? j.detail : JSON.stringify(j.detail).slice(0, 200);
  if (status === 401) return "Clés Stancer de la plateforme invalides.";
  return `Erreur Stancer (${status}).`;
}

// ----------------------------------------------------------------------------
// Objets
// ----------------------------------------------------------------------------

/** Statut d'un payment intent (page hébergée). */
export type IntentStatus =
  | "require_payment_method"
  | "require_authentication"
  | "require_authorization"
  | "authorized"
  | "processing"
  | "captured"
  | "canceled"
  | "unpaid"
  | (string & {});

export type PaymentIntent = {
  id: string;
  status: IntentStatus;
  /** URL de la page de paiement hébergée. */
  url?: string | null;
  amount: number;
  currency?: string;
  capture?: boolean;
  /** Carte tokenisée (card_xxx) une fois le payeur passé. */
  card?: string | null;
  /** Paiement (paym_xxx) une fois le payeur passé. */
  payment?: string | null;
  customer?: string | null;
};

/** Statut d'un paiement. */
export type PaymentStatus =
  | "refused"
  | "authorized"
  | "expired"
  | "to_capture"
  | "capture_sent"
  | "captured"
  | "disputed"
  | "canceled"
  | "failed"
  | (string & {});

export type CardInfo = {
  id: string;
  brand?: string | null;
  last4?: string | null;
  exp_month?: number | null;
  exp_year?: number | null;
  deleted?: boolean;
};

export type Payment = {
  id: string;
  status?: PaymentStatus | null;
  /** Code réponse du réseau (« 00 » = accepté). À ne jamais montrer au payeur. */
  response?: string | null;
  amount?: number;
  card?: CardInfo | null;
  customer?: { id?: string } | string | null;
  payment_intent?: string | null;
};

// ----------------------------------------------------------------------------
// Appels
// ----------------------------------------------------------------------------

/** Un client Stancer par établissement : rattache ses cartes et ses paiements. */
export async function createCustomer(input: { name: string; email?: string | null; externalId: string }): Promise<ApiResult<{ id: string }>> {
  const res = await call<{ id?: string }>("/customers/", {
    method: "POST",
    body: {
      name: input.name.slice(0, 64),
      email: input.email || undefined,
      external_id: input.externalId,
    },
  });
  if (!res.ok) return res;
  if (!res.data.id) return { ok: false, status: 0, error: "Réponse Stancer inattendue (client)." };
  return { ok: true, data: { id: res.data.id } };
}

/**
 * Ouvre la page de paiement hébergée. `capture: false` = empreinte carte
 * (autorisation non débitée, annulée juste après pour libérer le montant).
 */
export async function createPaymentIntent(input: {
  amountCents: number;
  description: string;
  orderId: string;
  customerId?: string | null;
  returnUrl: string;
  capture: boolean;
}): Promise<ApiResult<PaymentIntent & { url: string }>> {
  const res = await call<PaymentIntent>("/payment_intents/", {
    method: "POST",
    body: {
      amount: Math.round(input.amountCents),
      currency: "eur",
      description: input.description.slice(0, 64),
      order_id: input.orderId.slice(0, 36),
      customer: input.customerId || undefined,
      methods_allowed: ["card"],
      return_url: input.returnUrl,
      threeds: "required",
      capture: input.capture,
    },
  });
  if (!res.ok) return res;
  if (!res.data.id || !res.data.url) return { ok: false, status: 0, error: "Réponse Stancer inattendue (intent)." };
  return { ok: true, data: { ...res.data, url: res.data.url } };
}

export async function getPaymentIntent(id: string): Promise<ApiResult<PaymentIntent>> {
  return call<PaymentIntent>(`/payment_intents/${encodeURIComponent(id)}`);
}

/** Annule un intent (libère l'empreinte). Best-effort : un échec ne bloque rien. */
export async function deletePaymentIntent(id: string): Promise<boolean> {
  const res = await call<unknown>(`/payment_intents/${encodeURIComponent(id)}`, { method: "DELETE" });
  return res.ok;
}

export async function getPayment(id: string): Promise<ApiResult<Payment>> {
  return call<Payment>(`/payments/${encodeURIComponent(id)}`);
}

export async function getCard(id: string): Promise<ApiResult<CardInfo>> {
  return call<CardInfo>(`/cards/${encodeURIComponent(id)}`);
}

/**
 * Prélève une carte enregistrée, sans le payeur (paiement récurrent).
 * `uniqueId` : Stancer refuse un doublon (409) — on lui passe l'id de la
 * ligne subscription_payment, de sorte qu'une même tentative ne débite jamais
 * deux fois.
 */
export async function chargeStoredCard(input: {
  amountCents: number;
  cardId: string;
  customerId?: string | null;
  description: string;
  orderId: string;
  uniqueId: string;
}): Promise<{ ok: true; payment: Payment } | { ok: false; error: string; declined: boolean }> {
  const res = await call<Payment>("/payments/", {
    method: "POST",
    body: {
      amount: Math.round(input.amountCents),
      currency: "eur",
      card: input.cardId,
      customer: input.customerId || undefined,
      description: input.description.slice(0, 64),
      order_id: input.orderId.slice(0, 36),
      unique_id: input.uniqueId.slice(0, 36),
      capture: true,
    },
  });
  if (!res.ok) {
    // Un 4xx parle de la carte (refus bancaire, carte supprimée ou expirée,
    // requête refusée) ; 401/409/429, les 5xx et le réseau, non — ce n'est
    // pas au pizzaiolo de changer de carte pour ça.
    const declined = res.status >= 400 && res.status < 500 && ![401, 409, 429].includes(res.status);
    return { ok: false, error: res.error, declined };
  }
  if (!res.data.id) return { ok: false, error: "Réponse Stancer inattendue (paiement).", declined: false };
  if (!paymentSucceeded(res.data)) {
    return { ok: false, error: `Paiement ${res.data.status ?? "sans statut"} (code ${res.data.response ?? "?"})`, declined: true };
  }
  return { ok: true, payment: res.data };
}

// ----------------------------------------------------------------------------
// Lecture des statuts
// ----------------------------------------------------------------------------

/** Le paiement a-t-il abouti (fonds en route) ? */
export function paymentSucceeded(p: Payment): boolean {
  return p.status === "to_capture" || p.status === "capture_sent" || p.status === "captured";
}

/** Une autorisation non capturée (empreinte) a-t-elle abouti ? */
export function paymentAuthorized(p: Payment): boolean {
  return p.status === "authorized" || paymentSucceeded(p);
}

/** Où en est l'intent : le payeur est passé (succès), a renoncé (échec), ou pas encore. */
export function intentOutcome(intent: PaymentIntent): "success" | "failed" | "pending" {
  switch (intent.status) {
    case "authorized":
    case "processing":
    case "captured":
      return "success";
    case "canceled":
    case "unpaid":
      return "failed";
    default:
      return "pending";
  }
}
