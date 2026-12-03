/**
 * Forneria — les pages où l'assistant peut emmener le pizzaiolo (« Y aller »).
 * Module pur.
 *
 * L'outil ouvrir_page ne prend qu'une CLÉ de cette liste : l'URL se construit
 * ici, jamais à partir de ce que le modèle écrit. La liste est la même pour
 * tout le monde (le schéma de l'outil reste identique, donc en cache) ; les
 * droits se vérifient au moment de l'appel.
 */
import { SECTION_LABELS, type Section } from "../sections";

export type NavTarget = {
  key: string;
  label: string;
  /** Chemin, ou "vitrine" : le site public de la pizzeria (nouvel onglet). */
  href: string;
  /** Section exigée — null : tout compte du tableau de bord. */
  section: Section | null;
  /** Onglet réservé au propriétaire (paiement, domaine…). */
  ownerOnly?: boolean;
  external?: boolean;
};

const settings = (tab: string, label: string, ownerOnly = false): NavTarget => ({
  key: `reglages_${tab}`,
  label: `Réglages › ${label}`,
  href: `/dashboard/reglages?tab=${tab}`,
  section: "reglages",
  ownerOnly,
});

export const NAV_TARGETS: NavTarget[] = [
  { key: "commandes", label: SECTION_LABELS.commandes, href: "/dashboard/commandes", section: "commandes" },
  { key: "salle", label: SECTION_LABELS.salle, href: "/dashboard/salle", section: "salle" },
  { key: "reservations", label: SECTION_LABELS.reservations, href: "/dashboard/reservations", section: "reservations" },
  { key: "standard", label: SECTION_LABELS.standard, href: "/dashboard/standard", section: "standard" },
  { key: "standard_reglages", label: "Standard › réglages", href: "/dashboard/standard?setup=1", section: "standard" },
  { key: "carte", label: SECTION_LABELS.menu, href: "/dashboard/menu", section: "menu" },
  { key: "carte_ajouter", label: "Ma carte › nouvel article", href: "/dashboard/menu?tour=add", section: "menu" },
  { key: "stats", label: SECTION_LABELS.stats, href: "/dashboard/stats", section: "stats" },
  { key: "compta", label: SECTION_LABELS.compta, href: "/dashboard/compta", section: "compta" },
  { key: "clients", label: SECTION_LABELS.clients, href: "/dashboard/clients", section: "clients" },
  { key: "avis", label: SECTION_LABELS.avis, href: "/dashboard/avis", section: "avis" },
  { key: "actualites", label: SECTION_LABELS.actualites, href: "/dashboard/actualites", section: "actualites" },
  { key: "pages", label: SECTION_LABELS.pages, href: "/dashboard/pages", section: "pages" },
  { key: "pages_qr", label: "Mes pages › QR code", href: "/dashboard/pages?tab=qr", section: "pages" },
  { key: "recruter", label: SECTION_LABELS.recruter, href: "/dashboard/recruter", section: "recruter" },
  settings("infos", "Infos & horaires"),
  settings("service", "Retrait & livraison"),
  settings("reservation", "Réservation"),
  settings("salle", "Plan de salle"),
  settings("paiement", "Paiement", true),
  settings("caisse", "Caisse & cuisine", true),
  settings("instagram", "Instagram", true),
  settings("appareils", "Appareils", true),
  settings("equipe", "Collaborateurs", true),
  settings("domaine", "Domaine perso", true),
  settings("abo", "Abonnement", true),
  { key: "ecran_cuisine", label: SECTION_LABELS.kds, href: "/kds", section: "kds", external: true },
  { key: "vitrine", label: "Ta vitrine", href: "vitrine", section: null, external: true },
];

export const NAV_TARGET_KEYS = NAV_TARGETS.map((t) => t.key);

export function navTarget(key: string): NavTarget | null {
  return NAV_TARGETS.find((t) => t.key === key) ?? null;
}

/** Ce compte peut-il ouvrir cette cible ? */
export function canOpen(target: NavTarget, access: { sections: readonly Section[]; role: "owner" | "member" }): boolean {
  if (target.ownerOnly && access.role !== "owner") return false;
  return target.section === null || access.sections.includes(target.section);
}

/** L'URL réelle : la vitrine est le site public de la pizzeria. */
export function resolveHref(target: NavTarget, slug: string): string {
  return target.href === "vitrine" ? `/${slug}` : target.href;
}

/** Le nom de la page ouverte, pour le <contexte> du modèle (« Ma carte », « Réglages › Paiement »). */
export function pageLabel(pathname: string, search = ""): string {
  const path = pathname.replace(/\/+$/, "");
  if (path === "/dashboard/reglages") {
    const tab = new URLSearchParams(search).get("tab");
    return (tab && navTarget(`reglages_${tab}`)?.label) || SECTION_LABELS.reglages;
  }
  const exact = NAV_TARGETS.find((t) => t.href === path);
  if (exact) return exact.label;
  const section = path.startsWith("/dashboard/") ? path.split("/")[2] : "";
  if (section && section in SECTION_LABELS) return SECTION_LABELS[section as Section];
  return path.startsWith("/dashboard") ? "Tableau de bord" : path || "Tableau de bord";
}
