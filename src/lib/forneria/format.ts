/**
 * Forneria — helpers de formatage (format français).
 */
import type { OrderItem, PizzeriaConfig } from "./types";
import { defaultPages } from "./cuisines";

/** "12,50 €" (virgule décimale, espace fine insécable avant €). */
export const fmtPrice = (n: number) =>
  n.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " €";

/** "18:30" → "18h30" */
export const fmtTime = (t: string) => (t || "").replace(":", "h");

/** minutes depuis minuit → "18h30" */
export const minToLabel = (m: number) =>
  String(Math.floor(m / 60)).padStart(2, "0") + "h" + String(m % 60).padStart(2, "0");

/** "HH:MM" → minutes depuis minuit */
export const toMin = (t: string) => {
  const [h, m] = (t || "0:0").split(":").map(Number);
  return h * 60 + m;
};

/** Lien Google Maps de recherche par adresse texte. */
export const mapsUrl = (address: string) => `https://maps.google.com/?q=${encodeURIComponent(address)}`;

/** Carte Google Maps embarquée (iframe) par adresse texte — sans clé API. */
export const mapsEmbedUrl = (address: string) =>
  `https://maps.google.com/maps?q=${encodeURIComponent(address)}&z=15&hl=fr&output=embed`;

/** Ligne de commande en une ligne : "2× Margherita (33 cm) + Œuf + Jambon". */
export const formatOrderItemLabel = (it: OrderItem) =>
  `${it.qty}× ${it.name}${it.size ? ` (${it.size})` : ""}${
    it.supplements?.length ? " + " + it.supplements.map((s) => s.name).join(" + ") : ""
  }`;

/** Contenu d'une page (concept/equipe/infos/accueil) avec fallback des
 * défauts de la CUISINE de l'établissement (cuisines.ts). */
export const getPage = (config: Pick<PizzeriaConfig, "pages" | "cuisine">, k: string) => ({
  ...(defaultPages(config?.cuisine)[k] || {}),
  ...(((config && config.pages) || {})[k] || {}),
});

export const pageEnabled = (config: Pick<PizzeriaConfig, "pages" | "cuisine">, k: string) =>
  (getPage(config, k) as { enabled?: boolean }).enabled !== false;

export type NavLink = { label: string; href: string; key: string };

/** Liens de navigation de la vitrine, filtrés selon les pages activées. */
export function navFor(config: PizzeriaConfig, base = ""): NavLink[] {
  const NAV: NavLink[] = [
    { label: "La carte", href: `${base}#carte`, key: "accueil" },
    { label: "Le concept", href: `${base}/concept`, key: "concept" },
    { label: "L'équipe", href: `${base}/equipe`, key: "equipe" },
    { label: "Actualités", href: `${base}/actualites`, key: "actualites" },
    { label: "Réserver", href: `${base}/reserver`, key: "reservation" },
    { label: "Nous trouver", href: `${base}/infos`, key: "infos" },
  ];
  return NAV.filter((l) => {
    if (l.key === "concept" || l.key === "equipe") return pageEnabled(config, l.key);
    // Apparaît dès qu'au moins une actu est publiée (post Instagram synchronisé
    // ou actu manuelle) — has_news est maintenu par trigger SQL sur news_post.
    if (l.key === "actualites") return config.hasNews;
    if (l.key === "reservation") return (config.reservation || {}).enabled !== false;
    return true;
  });
}
