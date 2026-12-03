/**
 * Forneria — tuto « Bien démarrer » : helpers purs sur la progression
 * (colonne jsonb `pizzeria.onboarding_tour`). Les étapes forment un set coché
 * par les actions réelles, pas un wizard : la photo peut être posée avant
 * l'enregistrement de l'article, l'ordre ne sert qu'à l'affichage.
 * Écritures côté serveur : onboarding-tour-server.ts.
 */
import type { OnboardingTour, OnboardingTourStep } from "./types";

export type TourChapter = {
  id: "carte" | "pages" | "reglages" | "commandes";
  title: string;
  steps: { id: OnboardingTourStep; label: string }[];
};

/** Les chapitres du guide, dans l'ordre d'affichage — le chapitre courant est le premier incomplet. */
export const TOUR_CHAPTERS: TourChapter[] = [
  {
    id: "carte",
    title: "Ma carte",
    steps: [
      { id: "menu_seen", label: "Découvrir ma carte" },
      { id: "item_created", label: "Ajouter un article" },
      { id: "photo_uploaded", label: "Ajouter une photo" },
      { id: "ai_selected", label: "Lancer ta version IA" },
    ],
  },
  {
    id: "pages",
    title: "Mes pages",
    steps: [
      { id: "pages_seen", label: "Découvrir Mes pages" },
      { id: "pages_saved", label: "Personnaliser ta vitrine" },
    ],
  },
  {
    id: "reglages",
    title: "Réglages",
    steps: [
      { id: "settings_seen", label: "Découvrir tes réglages" },
      { id: "settings_saved", label: "Vérifier coordonnées & horaires" },
    ],
  },
  {
    id: "commandes",
    title: "Commandes",
    steps: [
      { id: "order_test", label: "Passe-toi une commande de test" },
      { id: "order_accepted", label: "Accepter la commande" },
      { id: "order_completed", label: "Prête, puis remise" },
    ],
  },
];

/** Sous-texte + CTA de chaque tâche quand elle est la prochaine à faire.
 * `external` = la cible s'ouvre dans un nouvel onglet (vitrine). Partagé avec
 * l'assistant du tableau de bord, qui s'en sert pour dire ce qu'il reste à faire. */
export const TOUR_STEP_DETAILS: Record<OnboardingTourStep, { sub: string; cta: string; href: string; external?: boolean }> = {
  menu_seen: {
    sub: "Tes articles, tes prix, tes photos — tout est synchronisé avec ta vitrine.",
    cta: "Voir ma carte",
    href: "/dashboard/menu",
  },
  item_created: {
    sub: "Un nom, un prix, et il est en ligne.",
    cta: "Ajouter un article",
    href: "/dashboard/menu?tour=add",
  },
  photo_uploaded: {
    sub: "Ouvre la fiche d'un article et ajoute une photo de ton plat — même prise au téléphone.",
    cta: "Ouvrir ma carte",
    href: "/dashboard/menu",
  },
  ai_selected: {
    sub: "Lance une version IA de ta photo (≈ 1 min) — elle part sur ta vitrine dès qu'elle est prête, tu peux en changer à tout moment.",
    cta: "Ouvrir ma carte",
    href: "/dashboard/menu",
  },
  pages_seen: {
    sub: "Ta vitrine se pilote depuis là : textes, photos, couleurs, pages.",
    cta: "Ouvrir Mes pages",
    href: "/dashboard/pages",
  },
  pages_saved: {
    sub: "Change une photo, une couleur ou un texte — tout s'enregistre tout seul.",
    cta: "Ouvrir Mes pages",
    href: "/dashboard/pages",
  },
  settings_seen: {
    sub: "Coordonnées, horaires, livraison, paiement — tout est là.",
    cta: "Ouvrir les réglages",
    href: "/dashboard/reglages",
  },
  settings_saved: {
    sub: "Vérifie tes coordonnées et tes horaires : ta vitrine ouvre et ferme toute seule selon eux.",
    cta: "Ouvrir les réglages",
    href: "/dashboard/reglages",
  },
  order_test: {
    sub: "Commande sur ta vitrine comme un client (paiement sur place) — tu vas la voir arriver ici.",
    cta: "Commander sur ma vitrine",
    href: "/commande", // préfixé par le slug au rendu
    external: true,
  },
  order_accepted: {
    sub: "Depuis la page Commandes, touche « Accepter » sur ta commande de test.",
    cta: "Voir mes commandes",
    href: "/dashboard/commandes",
  },
  order_completed: {
    sub: "Marque-la « Prête » puis « Remettre » — le cycle complet d'une vraie commande.",
    cta: "Voir mes commandes",
    href: "/dashboard/commandes",
  },
};

/** Toutes les tâches à plat, dans l'ordre d'affichage. */
export const TOUR_STEPS: { id: OnboardingTourStep; label: string }[] = TOUR_CHAPTERS.flatMap((c) => c.steps);

/** Chapitre courant : le premier avec une tâche restante (null si tout est fait). */
export function currentTourChapter(tour: OnboardingTour): TourChapter | null {
  return TOUR_CHAPTERS.find((c) => c.steps.some((s) => !tour.steps[s.id])) ?? null;
}

/** Tuto démarré, ni masqué ni terminé : la checklist et les hints s'affichent. */
export function isTourActive(tour: OnboardingTour | null | undefined): tour is OnboardingTour {
  return !!tour && !tour.dismissed_at && !tour.completed_at;
}

export function countDoneSteps(tour: OnboardingTour): number {
  return TOUR_STEPS.filter((s) => !!tour.steps[s.id]).length;
}

/** Première tâche non cochée dans l'ordre d'affichage, null si tout est fait. */
export function nextTourStep(tour: OnboardingTour): OnboardingTourStep | null {
  return TOUR_STEPS.find((s) => !tour.steps[s.id])?.id ?? null;
}

/**
 * Progression avec le step coché (idempotent : un step déjà coché garde son
 * timestamp d'origine) ; `completed_at` est posé quand les 4 le sont.
 */
export function withStepDone(tour: OnboardingTour, step: OnboardingTourStep, nowIso: string): OnboardingTour {
  if (tour.steps[step]) return tour;
  const steps = { ...tour.steps, [step]: nowIso };
  const completed = TOUR_STEPS.every((s) => !!steps[s.id]);
  return { ...tour, steps, completed_at: completed ? nowIso : tour.completed_at };
}
