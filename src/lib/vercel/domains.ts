import "server-only";

/**
 * Forneria — intégration de l'API Vercel Domains.
 *
 * Permet d'attacher / vérifier / détacher un domaine personnalisé au projet
 * Vercel qui héberge les vitrines. Le routage hostname → pizzeria est ensuite
 * fait par le middleware (cf. `pizzeria_slug_for_domain`).
 *
 * Variables d'environnement requises :
 *   VERCEL_TOKEN        — jeton d'accès (scope: projet)
 *   VERCEL_PROJECT_ID   — id du projet Vercel hébergeant les vitrines
 *   VERCEL_TEAM_ID      — id de l'équipe (optionnel, requis si le projet
 *                         appartient à une équipe)
 */

const API = "https://api.vercel.com";

/** IP A-record et cible CNAME standard de Vercel. */
export const VERCEL_A_RECORD = "76.76.21.21";
export const VERCEL_CNAME_TARGET = "cname.vercel-dns.com";

export type VercelVerification = {
  type: string; // ex: "TXT"
  domain: string;
  value: string;
  reason?: string;
};

/** Enregistrement DNS à créer chez le registrar du pizzaiolo. */
export type DnsRecord = {
  type: "A" | "CNAME" | "TXT";
  name: string; // "@" pour l'apex, "www" pour un sous-domaine
  value: string;
};

export type VercelDomainState = {
  /** true = DNS correctement pointé + domaine vérifié côté Vercel. */
  ready: boolean;
  /** Vercel n'arrive pas à joindre le domaine (DNS pas encore propagé/erroné). */
  misconfigured: boolean;
  /** Challenges d'appropriation à poser en TXT (rare : domaine déjà utilisé ailleurs). */
  verification: VercelVerification[];
};

export class VercelConfigError extends Error {}

function config() {
  const token = process.env.VERCEL_TOKEN;
  const projectId = process.env.VERCEL_PROJECT_ID;
  const teamId = process.env.VERCEL_TEAM_ID;
  if (!token || !projectId) {
    throw new VercelConfigError(
      "Configuration Vercel manquante (VERCEL_TOKEN et VERCEL_PROJECT_ID requis).",
    );
  }
  return { token, projectId, teamId };
}

function qs(teamId?: string) {
  return teamId ? `?teamId=${encodeURIComponent(teamId)}` : "";
}

async function vercelFetch(path: string, init: RequestInit, token: string) {
  const res = await fetch(`${API}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      ...(init.headers || {}),
    },
    cache: "no-store",
  });
  const body = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, body } as const;
}

/** Décompose `www.exemple.fr` en sous-domaine ("www") + apex ("exemple.fr"). */
export function splitDomain(domain: string): { isApex: boolean; subdomain: string; apex: string } {
  const parts = domain.split(".");
  // Heuristique simple : 2 segments = apex, plus = sous-domaine.
  // (Suffisant pour les TLD courants ; les TLD composés type .co.uk sont rares ici.)
  if (parts.length <= 2) return { isApex: true, subdomain: "", apex: domain };
  return { isApex: false, subdomain: parts[0], apex: parts.slice(1).join(".") };
}

/**
 * Le « pendant » apex ↔ www d'un domaine, à rattacher en redirection.
 *   exemple.fr      → www.exemple.fr   (apex → on ajoute le www)
 *   www.exemple.fr  → exemple.fr       (www  → on ajoute l'apex)
 *   commande.x.fr   → null             (autre sous-domaine : on n'y touche pas)
 */
export function companionDomain(domain: string): string | null {
  const { isApex, subdomain, apex } = splitDomain(domain);
  if (isApex) return `www.${domain}`;
  if (subdomain === "www") return apex;
  return null;
}

/** Les enregistrements DNS à afficher au pizzaiolo (domaine canonique + son pendant www/apex). */
export function recommendedDnsRecords(domain: string): DnsRecord[] {
  const { isApex, subdomain } = splitDomain(domain);
  const apexRecord: DnsRecord = { type: "A", name: "@", value: VERCEL_A_RECORD };
  const wwwRecord: DnsRecord = { type: "CNAME", name: "www", value: VERCEL_CNAME_TARGET };
  if (isApex) return [apexRecord, wwwRecord]; // apex sert, www redirige
  if (subdomain === "www") return [wwwRecord, apexRecord]; // www sert, apex redirige
  return [{ type: "CNAME", name: subdomain, value: VERCEL_CNAME_TARGET }];
}

/**
 * Ajoute le domaine au projet Vercel. Idempotent (un domaine déjà ajouté n'est pas une erreur).
 * Si `redirect` est fourni, le domaine est créé comme une redirection 308 vers cette cible.
 */
export async function addProjectDomain(
  domain: string,
  redirect?: string,
): Promise<{ verification: VercelVerification[] }> {
  const { token, projectId, teamId } = config();
  const payload = redirect ? { name: domain, redirect, redirectStatusCode: 308 } : { name: domain };
  const { ok, status, body } = await vercelFetch(
    `/v10/projects/${projectId}/domains${qs(teamId)}`,
    { method: "POST", body: JSON.stringify(payload) },
    token,
  );
  // 409 = déjà attaché à CE projet → on traite comme un succès.
  if (!ok && status !== 409) {
    const code = body?.error?.code;
    if (code === "domain_already_in_use") {
      throw new Error("Ce domaine est déjà utilisé par un autre projet Vercel.");
    }
    throw new Error(body?.error?.message || `Vercel a refusé l'ajout du domaine (${status}).`);
  }
  return { verification: (body?.verification as VercelVerification[]) || [] };
}

/** État courant du domaine côté Vercel : vérifié ? bien configuré (DNS) ? */
export async function getProjectDomainState(domain: string): Promise<VercelDomainState> {
  const { token, projectId, teamId } = config();

  // 1. Le domaine est-il vérifié (appropriation) côté projet ?
  const dom = await vercelFetch(
    `/v9/projects/${projectId}/domains/${domain}${qs(teamId)}`,
    { method: "GET" },
    token,
  );
  if (!dom.ok) {
    if (dom.status === 404) return { ready: false, misconfigured: true, verification: [] };
    throw new Error(dom.body?.error?.message || `Vercel: lecture du domaine impossible (${dom.status}).`);
  }
  const verified = dom.body?.verified === true;
  const verification = (dom.body?.verification as VercelVerification[]) || [];

  // 2. Le DNS pointe-t-il bien vers Vercel ?
  const cfg = await vercelFetch(`/v6/domains/${domain}/config${qs(teamId)}`, { method: "GET" }, token);
  const misconfigured = cfg.ok ? cfg.body?.misconfigured === true : true;

  return { ready: verified && !misconfigured, misconfigured, verification };
}

/** Demande à Vercel de (re)vérifier l'appropriation du domaine. */
export async function verifyProjectDomain(domain: string): Promise<void> {
  const { token, projectId, teamId } = config();
  await vercelFetch(
    `/v9/projects/${projectId}/domains/${domain}/verify${qs(teamId)}`,
    { method: "POST" },
    token,
  );
}

/** Détache le domaine du projet Vercel. Un domaine absent (404) n'est pas une erreur. */
export async function removeProjectDomain(domain: string): Promise<void> {
  const { token, projectId, teamId } = config();
  const { ok, status, body } = await vercelFetch(
    `/v9/projects/${projectId}/domains/${domain}${qs(teamId)}`,
    { method: "DELETE" },
    token,
  );
  if (!ok && status !== 404) {
    throw new Error(body?.error?.message || `Vercel: retrait du domaine impossible (${status}).`);
  }
}
