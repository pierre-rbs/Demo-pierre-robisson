import "server-only";

/**
 * Forneria — client isolé de l'API Partenaire Stancer.
 *
 * Onboarding « transparent » du compte Stancer d'une pizzeria : Forneria (en
 * tant que partenaire non-IOBSP) crée le compte marchand pré-rempli, transmet
 * au gérant le lien de complétion Stancer (signature du contrat + pièces KYC —
 * seule étape réglementaire incompressible), suit le dossier, puis récupère
 * les clés API du marchand une fois le compte « available ». Le modèle métier
 * ne change pas : les fonds vont sur le compte de la pizzeria, jamais Forneria.
 *
 * Flux (doc : https://docs.stancer.com/api-partner/) :
 *  1. POST /company               → crée le dossier (comp_…), statut notComplete.
 *  2. GET  /subscription-link     → lien de complétion à donner au gérant.
 *  3. GET  /registration-progress → suivi ; statuts :
 *     notComplete → pendingActivation → validated → available
 *     (+ pendingDeactivation, deactivate). « available » = clés API activées.
 *  4. Récupération des clés du marchand → stockage chiffré (pizzeria_secrets).
 *
 * NOTE — à finaliser avec l'accès partenaire (comme sumup.ts en son temps) :
 * le mécanisme d'auth exact, les noms de paramètres et l'endpoint de
 * récupération des clés marchand sont dans le Swagger partenaire (accessible
 * avec le compte partenaire). Tout le spécifique est isolé ici — constantes,
 * auth, parsing — pour n'avoir qu'un seul fichier à ajuster à la réception
 * des identifiants. Sans STANCER_PARTNER_SECRET, isPartnerConfigured() est
 * faux et le parcours n'apparaît pas dans le back-office.
 */

// Base des endpoints partenaire. Sandbox surchargable par env le temps de
// confirmer l'URL exacte avec l'accès partenaire.
const API_BASE =
  process.env.STANCER_PARTNER_API_BASE ||
  (process.env.STANCER_PARTNER_SANDBOX === "1"
    ? "https://api-partners.sandbox.stancer.com/api/partners"
    : "https://api-partners.stancer.com/api/partners");

/** Statut d'un dossier marchand côté Stancer (+ "failed" côté Forneria). */
export type StancerOnboardingStatus =
  | "notComplete"
  | "pendingActivation"
  | "validated"
  | "available"
  | "pendingDeactivation"
  | "deactivate"
  | "failed";

export const ONBOARDING_TERMINAL_STATUSES: StancerOnboardingStatus[] = ["available", "deactivate", "failed"];

/** Le parcours « compte créé par Forneria » est-il activable ? */
export function isPartnerConfigured(): boolean {
  return Boolean(process.env.STANCER_PARTNER_SECRET);
}

function authHeader(): string {
  const secret = process.env.STANCER_PARTNER_SECRET;
  if (!secret) throw new Error("STANCER_PARTNER_SECRET manquant.");
  // Même convention que l'API paiement Stancer (Basic, clé en username).
  // NOTE : à confirmer au Swagger partenaire.
  return "Basic " + Buffer.from(`${secret}:`).toString("base64");
}

type CallResult =
  | { ok: true; data: Record<string, unknown> }
  | { ok: false; status: number; error: string };

async function call(path: string, init?: { method?: string; body?: unknown }): Promise<CallResult> {
  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      method: init?.method || "GET",
      headers: {
        Authorization: authHeader(),
        "Content-Type": "application/json",
      },
      body: init?.body ? JSON.stringify(init.body) : undefined,
      cache: "no-store",
    });
  } catch {
    return { ok: false, status: 0, error: "API Partenaire Stancer injoignable." };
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
      (res.status === 401 ? "Identifiants partenaire Stancer invalides." : `Erreur Stancer (${res.status}).`);
    return { ok: false, status: res.status, error: msg };
  }
  return { ok: true, data: (json || {}) as Record<string, unknown> };
}

function str(v: unknown): string | null {
  return typeof v === "string" && v ? v : null;
}

/**
 * Crée le compte marchand (dossier minimum non-IOBSP : identité du gérant +
 * raison sociale ; le reste est complété par le gérant via le lien Stancer).
 */
export async function createCompany(args: {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  legalName: string;
  /** ISO alpha-3, ex. "FRA". */
  country?: string;
}): Promise<{ ok: true; companyId: string; accountId: string | null; status: StancerOnboardingStatus } | { ok: false; error: string }> {
  const res = await call("/company", {
    method: "POST",
    body: {
      user: {
        first_name: args.firstName,
        last_name: args.lastName,
        email: args.email,
        phone: args.phone,
      },
      company: {
        legal_name: args.legalName,
        country: args.country || "FRA",
      },
    },
  });
  if (!res.ok) return { ok: false, error: res.error };
  const companyId = str(res.data.id);
  if (!companyId) return { ok: false, error: "Réponse Stancer inattendue (pas d'identifiant de dossier)." };
  return {
    ok: true,
    companyId,
    accountId: str(res.data.account) ?? str(res.data.account_id),
    status: (str(res.data.status) as StancerOnboardingStatus) || "notComplete",
  };
}

/** Lien de complétion Stancer (signature du contrat + pièces) à donner au gérant. */
export async function getSubscriptionLink(companyId: string): Promise<{ ok: true; url: string } | { ok: false; error: string }> {
  const res = await call(`/subscription-link?id=${encodeURIComponent(companyId)}`);
  if (!res.ok) return { ok: false, error: res.error };
  const url = str(res.data.url) ?? str(res.data.link);
  if (!url) return { ok: false, error: "Réponse Stancer inattendue (pas de lien de complétion)." };
  return { ok: true, url };
}

/** Progression du dossier — renvoie au minimum le statut courant. */
export async function getRegistrationProgress(
  companyId: string,
): Promise<{ ok: true; status: StancerOnboardingStatus } | { ok: false; error: string }> {
  const res = await call(`/registration-progress?id=${encodeURIComponent(companyId)}`);
  if (!res.ok) return { ok: false, error: res.error };
  const status = str(res.data.status) as StancerOnboardingStatus | null;
  if (!status) return { ok: false, error: "Réponse Stancer inattendue (pas de statut)." };
  return { ok: true, status };
}

/**
 * Clés API du marchand, disponibles une fois le dossier « available ».
 * NOTE : endpoint exact au Swagger partenaire — en attendant on lit le dossier
 * (GET /company) et on cherche les clés aux emplacements plausibles.
 */
export async function getMerchantKeys(
  companyId: string,
): Promise<{ ok: true; publicKey: string; secretKey: string } | { ok: false; error: string }> {
  const res = await call(`/company?id=${encodeURIComponent(companyId)}`);
  if (!res.ok) return { ok: false, error: res.error };
  const keys = (res.data.api_keys ?? res.data.keys ?? res.data) as Record<string, unknown>;
  const list = Array.isArray(keys) ? (keys as unknown[]) : null;
  let publicKey: string | null = null;
  let secretKey: string | null = null;
  if (list) {
    for (const k of list) {
      const v = str((k as Record<string, unknown>).key) ?? str(k);
      if (v?.startsWith("p")) publicKey ||= v;
      if (v?.startsWith("s")) secretKey ||= v;
    }
  } else {
    publicKey = str(keys.public_key) ?? str(keys.pprod) ?? str(keys.ptest);
    secretKey = str(keys.secret_key) ?? str(keys.sprod) ?? str(keys.stest);
  }
  if (!publicKey || !secretKey) {
    return { ok: false, error: "Clés API du marchand introuvables dans la réponse Stancer." };
  }
  return { ok: true, publicKey, secretKey };
}
