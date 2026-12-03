/**
 * Forneria — helpers purs de génération SEO (sitemaps plateforme et vitrine).
 * Aucune lecture réseau ici : les routes appelantes fournissent les données,
 * ce qui garde ces fonctions testables en vitest.
 */
import type { MetadataRoute } from "next";
import { navFor } from "./format";
import { LANDING_SLUGS } from "./marketing";
import { publicBaseUrl } from "./public-url";
import type { PizzeriaConfig } from "./types";

export type SitemapPizzeriaRow = {
  slug: string;
  custom_domain: string | null;
  domain_status: string | null;
};

/** Entrées du sitemap plateforme : landing, simulateur, vitrines publiées. */
export function buildSitemapEntries(
  siteUrl: string,
  pizzerias: SitemapPizzeriaRow[],
  now: Date,
): MetadataRoute.Sitemap {
  const base = siteUrl.replace(/\/$/, "");
  const entries: MetadataRoute.Sitemap = [
    { url: base, lastModified: now, changeFrequency: "weekly", priority: 1 },
    // Landings verticales (/burger, /tacos, /asiatique, /healthy).
    ...Object.values(LANDING_SLUGS).map((slug) => ({
      url: `${base}/${slug}`,
      lastModified: now,
      changeFrequency: "weekly" as const,
      priority: 0.8,
    })),
    { url: `${base}/simulateur`, lastModified: now, changeFrequency: "monthly", priority: 0.6 },
  ];
  for (const pz of pizzerias) {
    // Domaine perso actif : la vitrine canonique vit sur son domaine (avec son
    // propre sitemap) — le /{slug} plateforme serait un doublon.
    if (pz.custom_domain && pz.domain_status === "active") continue;
    entries.push({ url: `${base}/${pz.slug}`, lastModified: now, changeFrequency: "weekly", priority: 0.5 });
  }
  return entries;
}

/**
 * URLs absolues du sitemap d'une vitrine : accueil, commande, puis les pages
 * activées de la nav (concept, équipe, actus, réservation, infos).
 */
export function tenantSitemapUrls(config: PizzeriaConfig): string[] {
  const base = publicBaseUrl({
    slug: config.slug,
    custom_domain: config.customDomain,
    domain_status: config.domainStatus,
  });
  const pages = navFor(config)
    .map((l) => l.href)
    .filter((href) => !href.includes("#"));
  // La page allergènes est indexable : son contenu est propre à chaque
  // restaurant (« pizza sans gluten + ville » est une vraie recherche).
  return [base, `${base}/commande`, `${base}/allergenes`, ...pages.map((p) => `${base}${p}`)];
}

/** Sérialisation XML minimale d'un sitemap (routes handlers vitrine). */
export function sitemapXml(urls: string[]): string {
  const items = urls.map((u) => `  <url><loc>${u}</loc></url>`).join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${items}
</urlset>
`;
}
