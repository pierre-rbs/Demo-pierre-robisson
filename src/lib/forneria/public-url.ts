/**
 * Forneria — URLs publiques de la vitrine construites hors requête.
 *
 * Contrairement à buildReturnUrl (actions/public.ts) qui lit le host de la
 * requête entrante, ces helpers ne dépendent que des colonnes de la pizzeria :
 * indispensables depuis un cron où il n'y a pas de `headers()`.
 */

type PizzeriaUrlSource = {
  slug: string;
  custom_domain?: string | null;
  domain_status?: string | null;
};

/** Base absolue de la vitrine, sans slash final. */
export function publicBaseUrl(pz: PizzeriaUrlSource): string {
  // Domaine perso actif : le middleware réécrit host → slug, pas de préfixe.
  if (pz.custom_domain && pz.domain_status === "active") {
    return `https://${pz.custom_domain}`;
  }
  const root = process.env.NEXT_PUBLIC_ROOT_DOMAIN;
  if (root) return `https://${root}/${pz.slug}`;
  const site = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3100";
  return `${site.replace(/\/$/, "")}/${pz.slug}`;
}

/** URL du formulaire de dépôt d'avis lié à un token. */
export function reviewUrl(pz: PizzeriaUrlSource, token: string): string {
  return `${publicBaseUrl(pz)}/avis/${token}`;
}

/** Base absolue de la plateforme (forneria.fr), sans slash final. */
export function platformBaseUrl(): string {
  const site = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3100";
  return site.replace(/\/$/, "");
}

/** Lien de désinscription des emails de prospection d'un prospect. */
export function prospectUnsubscribeUrl(token: string): string {
  return `${platformBaseUrl()}/api/prospect/unsubscribe?token=${token}`;
}
