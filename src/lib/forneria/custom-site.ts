/**
 * Forneria — l'offre « site sur-mesure » : le pizzaiolo demande une refonte
 * profonde de SA vitrine depuis « Mes pages », Forneria la dessine et l'applique
 * via `pizzeria.site_theme` (site-theme.ts). Prestation ponctuelle, facturée
 * hors produit (devis/facture à la main, comme l'abonnement).
 *
 * Client-safe : le bloc du dashboard et l'annuaire admin lisent les libellés.
 */

/** Prix public de la prestation, en euros hors taxes. */
export const CUSTOM_SITE_PRICE_HT = 499;

export const SITE_REQUEST_STATUSES = [
  "nouvelle",
  "en_discussion",
  "acceptee",
  "en_cours",
  "livree",
  "refusee",
] as const;

export type SiteRequestStatus = (typeof SITE_REQUEST_STATUSES)[number];

export function isSiteRequestStatus(v: unknown): v is SiteRequestStatus {
  return typeof v === "string" && (SITE_REQUEST_STATUSES as readonly string[]).includes(v);
}

/** Une demande close ne bloque plus l'envoi d'une nouvelle. */
export function isOpenRequest(status: SiteRequestStatus): boolean {
  return status !== "livree" && status !== "refusee";
}

/** Libellés côté pizzaiolo — ce qu'il lit dans son dashboard. */
export const SITE_REQUEST_OWNER_LABEL: Record<SiteRequestStatus, string> = {
  nouvelle: "Demande reçue — on te rappelle sous 48 h",
  en_discussion: "On en discute ensemble",
  acceptee: "C'est parti — devis validé",
  en_cours: "Ton site est en cours de dessin",
  livree: "Ton site sur-mesure est en ligne",
  refusee: "Demande close",
};

/** Libellés courts côté admin (annuaire des sites). */
export const SITE_REQUEST_ADMIN_LABEL: Record<SiteRequestStatus, string> = {
  nouvelle: "Nouvelle",
  en_discussion: "En discussion",
  acceptee: "Acceptée",
  en_cours: "En cours",
  livree: "Livrée",
  refusee: "Refusée",
};

export type SiteRequest = {
  id: string;
  pizzeriaId: string;
  status: SiteRequestStatus;
  brief: string;
  refs: string;
  phone: string;
  priceHt: number;
  quotedAt: string | null;
  paidAt: string | null;
  deliveredAt: string | null;
  createdAt: string;
};

/** Vitrine démo qui illustre l'offre (seedée, sans propriétaire). */
export const CUSTOM_SITE_DEMO_SLUG = "la-planque";
/** Capture de cette vitrine, montrée dans le bloc de « Mes pages ». */
export const CUSTOM_SITE_DEMO_IMAGE = "/landing/sur-mesure-apercu.webp";
