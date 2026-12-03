/**
 * Forneria — résolution hostname → slug pour le middleware (edge-safe).
 *
 * Appelé à chaque requête entrante : on court-circuite immédiatement pour les
 * hôtes « plateforme » (localhost, *.vercel.app, domaine racine), et on ne fait
 * un appel réseau que pour un domaine personnalisé candidat.
 */

/** Cible un hôte « plateforme » qui NE doit PAS être réécrit vers une vitrine. */
export function isPlatformHost(host: string): boolean {
  if (!host) return true;
  if (host === "localhost" || host === "127.0.0.1" || host.endsWith(".localhost")) return true;
  if (host.endsWith(".vercel.app")) return true; // previews + déploiements
  const root = process.env.NEXT_PUBLIC_ROOT_DOMAIN?.toLowerCase();
  if (root && (host === root || host === `www.${root}`)) return true;
  return false;
}

/**
 * Chemin interne servi pour une requête reçue sur le domaine perso d'une
 * vitrine. Les liens de la vitrine s'écrivent `/{slug}/…` (les mêmes
 * composants servent forneria.fr/{slug}) : un chemin qui porte déjà le slug
 * passe tel quel, sinon `domaine.fr/{slug}/infos` deviendrait
 * `/{slug}/{slug}/infos`, une 404.
 */
export function storefrontPath(pathname: string, slug: string): string {
  const prefix = `/${slug}`;
  if (pathname === prefix || pathname.startsWith(`${prefix}/`)) return pathname;
  return pathname === "/" ? prefix : `${prefix}${pathname}`;
}

/** Interroge Supabase (RPC publique) pour obtenir le slug d'une pizzeria reliée à ce domaine. */
export async function resolveCustomDomain(host: string): Promise<string | null> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  try {
    const res = await fetch(`${url}/rest/v1/rpc/pizzeria_slug_for_domain`, {
      method: "POST",
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ d: host }),
      cache: "no-store",
    });
    if (!res.ok) return null;
    const slug = await res.json();
    return typeof slug === "string" && slug.length > 0 ? slug : null;
  } catch {
    return null;
  }
}
