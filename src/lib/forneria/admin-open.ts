/**
 * Forneria — le lien d'ouverture admin d'un site : /dashboard/ouvrir/<id>,
 * qui bascule le dashboard de l'admin plateforme sur ce site puis ouvre la
 * page demandée (`vers`). C'est le lien à mettre dans un email interne qui
 * parle d'UNE pizzeria : un simple /dashboard/standard s'ouvrirait sur le
 * site actif de l'admin, pas sur celui qui a écrit — et un site client
 * n'apparaît pas dans ses démos.
 *
 * Sans dépendance serveur : la page Sites (client) s'en sert aussi.
 */

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const isPizzeriaId = (value: string): boolean => UUID_RE.test(value);

/**
 * La page où atterrir après la bascule : un chemin du dashboard et rien
 * d'autre (ni autre domaine, ni autre zone du site), le dashboard sinon.
 */
export function adminOpenTarget(raw: string | null | undefined): string {
  if (!raw || raw.length > 300) return "/dashboard";
  if (!/^\/dashboard(?:[/?#]|$)/.test(raw)) return "/dashboard";
  if (raw.includes("//") || raw.includes("\\") || /[\s\u0000-\u001f]/.test(raw)) return "/dashboard";
  return raw;
}

/** Chemin relatif du lien d'ouverture : préfixer de platformBaseUrl() dans un email. */
export function adminOpenPath(pizzeriaId: string, vers = "/dashboard"): string {
  const target = adminOpenTarget(vers);
  return `/dashboard/ouvrir/${pizzeriaId}${target === "/dashboard" ? "" : `?vers=${encodeURIComponent(target)}`}`;
}
