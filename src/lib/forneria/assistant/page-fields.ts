/**
 * Forneria — les textes et sections de la vitrine que l'assistant peut réécrire
 * ou masquer : une liste blanche, calquée sur les champs de « Mes pages »
 * (PagesClient). Module pur.
 *
 * Chaque champ a une clé lisible par le modèle (« concept.titre »), son
 * emplacement réel (pages.concept.title, ou tagline / intro qui vivent à la
 * racine de la config), son libellé tel que l'écran l'affiche et une longueur
 * maximale. Un champ ajouté à Mes pages n'est modifiable par l'assistant
 * qu'une fois déclaré ici.
 */
import { getPage } from "../format";
import type { PizzeriaConfig } from "../types";

export type PageFieldSpec = {
  key: string;
  /** Libellé affiché sur la carte (« Concept — titre »). */
  label: string;
  kind: "text" | "toggle";
  /** "root" : champ à la racine de la config (tagline, intro). */
  page: "root" | "global" | "accueil" | "concept" | "equipe" | "actualites" | "infos";
  field: string;
  max: number;
  /** Texte qui peut rester vide (la pastille vide = pastille automatique). */
  allowEmpty?: boolean;
};

const t = (key: string, label: string, page: PageFieldSpec["page"], field: string, max: number, allowEmpty = false): PageFieldSpec => ({ key, label, kind: "text", page, field, max, allowEmpty });
const toggle = (key: string, label: string, page: PageFieldSpec["page"], field: string): PageFieldSpec => ({ key, label, kind: "toggle", page, field, max: 0 });

export const PAGE_FIELDS: PageFieldSpec[] = [
  t("accueil.accroche", "Accueil — accroche", "root", "tagline", 120),
  t("accueil.intro", "Accueil — texte d'intro", "root", "intro", 500),
  t("accueil.bouton", "Accueil — bouton", "accueil", "heroCta", 40),
  t("accueil.pastille", "Accueil — pastille", "accueil", "heroNote", 80, true),
  t("accueil.carte_surtitre", "Accueil — petit titre de la carte", "accueil", "menuEyebrow", 40),
  t("accueil.carte_titre", "Accueil — titre de la carte", "accueil", "menuTitle", 80),
  t("concept.surtitre", "Concept — petit titre", "concept", "eyebrow", 40),
  t("concept.titre", "Concept — titre", "concept", "title", 100),
  t("concept.intro", "Concept — intro", "concept", "intro", 500),
  t("concept.histoire_surtitre", "Concept — histoire, petit titre", "concept", "s1Eyebrow", 40),
  t("concept.histoire_titre", "Concept — histoire, titre", "concept", "s1Title", 100),
  t("concept.histoire_paragraphe_1", "Concept — histoire, paragraphe 1", "concept", "s1p1", 800),
  t("concept.histoire_paragraphe_2", "Concept — histoire, paragraphe 2", "concept", "s1p2", 800),
  t("concept.etapes_surtitre", "Concept — étapes, petit titre", "concept", "stepsEyebrow", 40),
  t("concept.etapes_titre", "Concept — étapes, titre", "concept", "stepsTitle", 100),
  t("concept.marche_surtitre", "Concept — marché, petit titre", "concept", "s2Eyebrow", 40),
  t("concept.marche_titre", "Concept — marché, titre", "concept", "s2Title", 100),
  t("concept.marche_texte", "Concept — marché, texte", "concept", "s2p", 800),
  t("concept.marche_badges", "Concept — marché, badges (séparés par des virgules)", "concept", "s2Badges", 160, true),
  t("concept.cta_titre", "Concept — appel à l'action, titre", "concept", "ctaTitle", 80),
  t("concept.cta_texte", "Concept — appel à l'action, texte", "concept", "ctaText", 300),
  t("equipe.surtitre", "Équipe — petit titre", "equipe", "eyebrow", 40),
  t("equipe.titre", "Équipe — titre", "equipe", "title", 100),
  t("equipe.intro", "Équipe — intro", "equipe", "intro", 500),
  t("equipe.recrutement_surtitre", "Équipe — recrutement, petit titre", "equipe", "recruitEyebrow", 40),
  t("equipe.recrutement_titre", "Équipe — recrutement, titre", "equipe", "recruitTitle", 100),
  t("equipe.recrutement_texte", "Équipe — recrutement, texte", "equipe", "recruitText", 500),
  t("actualites.surtitre", "Actualités — petit titre", "actualites", "eyebrow", 40),
  t("actualites.titre", "Actualités — titre", "actualites", "title", 100),
  t("actualites.intro", "Actualités — intro", "actualites", "intro", 500),
  t("infos.surtitre", "Nous trouver — petit titre", "infos", "eyebrow", 40),
  t("infos.titre", "Nous trouver — titre", "infos", "title", 100),
  t("infos.intro", "Nous trouver — intro", "infos", "intro", 500),
  t("infos.cta_titre", "Nous trouver — appel à l'action, titre", "infos", "ctaTitle", 80),
  t("infos.cta_texte", "Nous trouver — appel à l'action, texte", "infos", "ctaText", 300),
  t("bas_de_page", "Bas de page (toutes les pages)", "global", "footerText", 160, true),
  toggle("page_concept", "Page Concept", "concept", "enabled"),
  toggle("concept.histoire", "Concept — section « Histoire »", "concept", "showStory"),
  toggle("concept.etapes", "Concept — section « Étapes »", "concept", "showSteps"),
  toggle("concept.marche", "Concept — section « Marché »", "concept", "showMarche"),
  toggle("concept.appel_action", "Concept — section « Appel à l'action »", "concept", "showCta"),
  toggle("page_equipe", "Page Équipe", "equipe", "enabled"),
  toggle("equipe.recrutement", "Équipe — section « Recrutement »", "equipe", "showRecruit"),
];

export const PAGE_FIELD_BY_KEY: ReadonlyMap<string, PageFieldSpec> = new Map(PAGE_FIELDS.map((f) => [f.key, f]));

export const PAGE_FIELD_KEYS = {
  text: PAGE_FIELDS.filter((f) => f.kind === "text").map((f) => f.key),
  toggle: PAGE_FIELDS.filter((f) => f.kind === "toggle").map((f) => f.key),
};

/** La valeur affichée aujourd'hui (défauts du type de restaurant compris). */
export function currentFieldValue(config: Pick<PizzeriaConfig, "pages" | "cuisine" | "tagline" | "intro">, spec: PageFieldSpec): string | boolean {
  if (spec.page === "root") return String(config[spec.field as "tagline" | "intro"] ?? "");
  const value = (getPage(config, spec.page) as Record<string, unknown>)[spec.field];
  if (spec.kind === "toggle") return value !== false; // absent = affiché, comme l'écran
  return typeof value === "string" ? value : "";
}

/** Les étapes actuelles de la page Concept. */
export function currentConceptSteps(config: Pick<PizzeriaConfig, "pages" | "cuisine">): { title: string; body: string }[] {
  const steps = (getPage(config, "concept") as Record<string, unknown>).steps;
  return Array.isArray(steps) ? steps.map((s) => ({ title: String((s as { title?: unknown })?.title ?? ""), body: String((s as { body?: unknown })?.body ?? "") })) : [];
}
