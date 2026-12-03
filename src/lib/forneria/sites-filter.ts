/**
 * Forneria — filtre de l'annuaire admin des sites (/dashboard/sites).
 * Module pur (pas de server-only) : utilisé par le composant client et testé
 * unitairement.
 */

export type SiteFilter = "all" | "demo" | "client";

export type FilterableSite = {
  name: string;
  slug: string;
  ownerEmail: string | null;
  isDemo: boolean;
};

/**
 * Recherche insensible à la casse sur nom, slug et email du propriétaire,
 * combinée au pill démo/client. `q` vide = pas de restriction texte.
 */
export function filterSites<T extends FilterableSite>(sites: T[], q: string, filter: SiteFilter): T[] {
  const needle = q.trim().toLowerCase();
  return sites.filter((s) => {
    if (filter === "demo" && !s.isDemo) return false;
    if (filter === "client" && s.isDemo) return false;
    if (!needle) return true;
    return [s.name, s.slug, s.ownerEmail ?? ""].some((v) => v.toLowerCase().includes(needle));
  });
}
