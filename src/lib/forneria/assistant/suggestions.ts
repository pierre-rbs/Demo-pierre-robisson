/**
 * Forneria — les suggestions en un tap du panneau de l'assistant : ce qu'on a
 * le plus de chances de vouloir faire depuis la page ouverte. Module pur.
 *
 * Chaque suggestion est une vraie phrase de pizzaiolo, envoyée telle quelle :
 * elle montre aussi, par l'exemple, qu'on peut parler à l'assistant comme à
 * quelqu'un.
 */
import type { Section } from "../sections";

type Suggestion = { text: string; section: Section | null };

const BY_PAGE: { prefix: string; items: Suggestion[] }[] = [
  {
    prefix: "/dashboard/menu",
    items: [
      { text: "Passe la margherita à 11 €", section: "menu" },
      { text: "Mets une pizza en rupture", section: "menu" },
      { text: "Crée une pizza du moment pour la semaine", section: "menu" },
      { text: "Ajoute un dessert à ma carte", section: "menu" },
    ],
  },
  {
    prefix: "/dashboard/reglages",
    items: [
      { text: "Change mes horaires", section: "reglages" },
      { text: "Je ferme ce soir", section: "commandes" },
      { text: "Active la livraison", section: "reglages" },
      { text: "Mon numéro de téléphone a changé", section: "reglages" },
    ],
  },
  {
    prefix: "/dashboard/pages",
    items: [
      { text: "Écris-moi un texte sur ma pâte pour la page Concept", section: "pages" },
      { text: "Change la couleur principale de mon site", section: "pages" },
      { text: "Ajoute quelqu'un à l'équipe", section: "pages" },
    ],
  },
  {
    prefix: "/dashboard/commandes",
    items: [
      { text: "Combien j'ai fait aujourd'hui ?", section: "commandes" },
      { text: "Comment je fais avancer une commande ?", section: "commandes" },
      { text: "Je ferme ce soir", section: "commandes" },
    ],
  },
  {
    prefix: "/dashboard/reservations",
    items: [
      { text: "Note une réservation pour 4 demain à 20h", section: "reservations" },
      { text: "Qui vient ce soir ?", section: "reservations" },
      { text: "Active la réservation en ligne", section: "reglages" },
    ],
  },
  {
    prefix: "/dashboard/avis",
    items: [
      { text: "Montre-moi les derniers avis", section: "avis" },
      { text: "Affiche les bons avis sur mon site", section: "avis" },
    ],
  },
  {
    prefix: "/dashboard/actualites",
    items: [
      { text: "Publie une actualité pour annoncer une nouveauté", section: "actualites" },
      { text: "Préviens mes clients d'une fermeture", section: "actualites" },
    ],
  },
  {
    prefix: "/dashboard/standard",
    items: [
      { text: "Comment marche le standard téléphonique ?", section: null },
      { text: "Dis au standard qu'on ne livre pas le lundi", section: "standard" },
    ],
  },
  {
    prefix: "/dashboard/stats",
    items: [
      { text: "Qu'est-ce qui se vend le mieux ?", section: "stats" },
      { text: "Comment vendre plus en ligne ?", section: null },
    ],
  },
];

const GENERAL: Suggestion[] = [
  { text: "Change un prix", section: "menu" },
  { text: "Change mes horaires", section: "reglages" },
  { text: "Comment je reçois les commandes ?", section: null },
  { text: "Je ferme ce soir", section: "commandes" },
];

const START = "Qu'est-ce qu'il me reste à faire ?";

/** Trois ou quatre suggestions pour la page ouverte, parmi celles que ce compte peut suivre. */
export function suggestionsFor(input: { pathname: string; sections: readonly Section[]; setupInProgress: boolean }): string[] {
  const page = BY_PAGE.find((p) => input.pathname.startsWith(p.prefix))?.items ?? [];
  const allowed = (s: Suggestion) => s.section === null || input.sections.includes(s.section);
  const out = [...(input.setupInProgress ? [START] : []), ...page.filter(allowed).map((s) => s.text), ...GENERAL.filter(allowed).map((s) => s.text)];
  return [...new Set(out)].slice(0, 4);
}
