import "server-only";

/**
 * Forneria — client Stancer (paiement en ligne par pizzeria).
 *
 * Chaque pizzeria utilise SES propres clés API Stancer : les fonds vont
 * directement sur son compte, Forneria n'encaisse rien.
 *
 * Modèle (API v1 « checkout », flux page de paiement hébergée) :
 *  1. POST /v1/checkout  → crée un paiement, renvoie son id (paym_xxx).
 *  2. On redirige le client vers https://payment.stancer.com/{cléPublique}/{id}.
 *  3. Stancer encaisse sur le compte de la pizzeria puis redirige vers return_url.
 *  4. GET /v1/checkout/{id} → on relit le statut réel ("paid" = succès).
 *
 * Auth : HTTP Basic, clé secrète en username, mot de passe vide.
 * Montants : en centimes (entier), devise "eur". Minimum Stancer : 50 centimes.
 *
 * 3-D Secure : il faut le DEMANDER à la création (`auth: { status: "request" }`),
 * la page hébergée s'occupe ensuite du passage par la banque. Sans lui, les
 * banques françaises refusent le paiement (DSP2, code réponse A1) — ce qui a
 * fait échouer les premières vraies commandes de Pizzeria Pilote le 04/11/2026,
 * sur deux cartes différentes. Les cartes de test, elles, passent sans.
 *
 * Tout le spécifique Stancer est isolé ici : un éventuel passage à l'API v2
 * (/v2/payment_intents) ne touche que ce fichier.
 */

const API_BASE = "https://api.stancer.com/v1";
const PAGE_BASE = "https://payment.stancer.com";

/**
 * Les clés de test (ptest_… / stest_…) ne s'acceptent qu'en développement
 * (`next dev`, tests). Partout ailleurs — prod, previews Vercel, `next start` —
 * une pizzeria ne connecte que ses clés de production : avec des clés de test,
 * n'importe qui passerait une commande « payée » avec une carte de test.
 */
export function stancerTestKeysAllowed(env: { NODE_ENV?: string } = process.env): boolean {
  return env.NODE_ENV === "development" || env.NODE_ENV === "test";
}

/** Statut renvoyé par Stancer. "paid" = paiement réussi (fonds en route). */
export type StancerStatus =
  | "paid"
  | "authorized"
  | "to_capture"
  | "capture_sent"
  | "captured"
  | "canceled"
  | "expired"
  | "failed"
  | "refused"
  | "disputed"
  | (string & {});

export type StancerPayment = {
  id: string;
  amount: number;
  currency: string;
  status?: StancerStatus;
  /** Code réponse de la banque : "00" = accepté, "A1" = 3-D Secure exigé, "05" = refus de l'émetteur, "51" = provision… */
  response?: string | null;
  /** Suivi du 3-D Secure : requested, attempted, success, declined, failed, unavailable… */
  auth?: { status?: string } | null;
  order_id?: string;
  return_url?: string;
  description?: string;
};

function authHeader(secretKey: string): string {
  // Basic <base64("secretKey:")>
  return "Basic " + Buffer.from(`${secretKey}:`).toString("base64");
}

async function call(
  secretKey: string,
  path: string,
  init?: { method?: string; body?: unknown },
): Promise<{ ok: true; data: StancerPayment } | { ok: false; status: number; error: string }> {
  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      method: init?.method || "GET",
      headers: {
        Authorization: authHeader(secretKey),
        "Content-Type": "application/json",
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
    const msg =
      (json as { error?: { message?: string } } | null)?.error?.message ||
      (res.status === 401 ? "Clé Stancer invalide." : `Erreur Stancer (${res.status}).`);
    return { ok: false, status: res.status, error: msg };
  }
  return { ok: true, data: (json || {}) as StancerPayment };
}

/** Valide une clé secrète par un appel authentifié léger (liste des paiements). */
export async function verifyKeys(secretKey: string): Promise<{ ok: boolean; error?: string }> {
  const res = await call(secretKey, "/checkout?limit=1");
  if (res.ok) return { ok: true };
  // 401 = clé invalide ; tout autre code = clé acceptée mais autre souci (on n'en bloque pas la connexion).
  if (res.status === 401) return { ok: false, error: res.error };
  return { ok: true };
}

/** Crée un paiement et renvoie son id Stancer. amountCents en centimes (≥ 50). */
export async function createCheckout(args: {
  secretKey: string;
  amountCents: number;
  description: string;
  orderId: string;
  returnUrl: string;
}): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  const res = await call(args.secretKey, "/checkout", {
    method: "POST",
    body: {
      amount: Math.round(args.amountCents),
      currency: "eur",
      description: args.description.slice(0, 64),
      order_id: args.orderId.slice(0, 36),
      return_url: args.returnUrl,
      // 3-D Secure demandé : avec la page hébergée, pas d'objet `device` à fournir.
      auth: { status: "request" },
    },
  });
  if (!res.ok) return { ok: false, error: res.error };
  if (!res.data.id) return { ok: false, error: "Réponse Stancer inattendue." };
  return { ok: true, id: res.data.id };
}

/** Relit le statut réel d'un paiement (source de vérité au retour du client). */
export async function getCheckout(args: {
  secretKey: string;
  id: string;
}): Promise<{ ok: true; payment: StancerPayment } | { ok: false; error: string }> {
  const res = await call(args.secretKey, `/checkout/${encodeURIComponent(args.id)}`);
  if (!res.ok) return { ok: false, error: res.error };
  return { ok: true, payment: res.data };
}

/** Le paiement est-il abouti ? */
export function isPaid(p: StancerPayment): boolean {
  return p.status === "paid" || p.status === "captured" || p.status === "to_capture" || p.status === "capture_sent";
}

/** URL de la page de paiement hébergée à laquelle rediriger le client. */
export function paymentPageUrl(publicKey: string, id: string): string {
  return `${PAGE_BASE}/${publicKey}/${id}?lang=fr`;
}
