/**
 * Forneria — espace « Contenu » : statuts du planning, sections de règles et
 * types de lignes partagés. Pas de `server-only` : importé aussi par les
 * client components (badges du planning, onglets des règles) — même posture
 * que crm-stages.ts.
 *
 * Aucune couleur ici : le mapping statut → ton visuel vit dans le composant,
 * comme STATUS_TONE dans PlatformSalesBoard.
 */

export const CONTENT_STATUSES = [
  { value: "a_faire", label: "À faire" },
  { value: "pret", label: "Prêt" },
  { value: "publie", label: "Publié" },
  { value: "abandonne", label: "Abandonné" },
] as const;
export type ContentStatus = (typeof CONTENT_STATUSES)[number]["value"];

export const GUIDELINE_SECTIONS = [
  { value: "cadrage", label: "Cadrage" },
  { value: "invariant", label: "Invariants" },
  { value: "regle_rouge", label: "Règles rouges" },
] as const;
export type GuidelineSection = (typeof GUIDELINE_SECTIONS)[number]["value"];

export const POST_FORMATS = [
  { value: "statique", label: "Statique" },
  { value: "carrousel", label: "Carrousel" },
] as const;
export type PostFormat = (typeof POST_FORMATS)[number]["value"];

/**
 * Le format porté par le POST, qui n'est pas celui du TYPE : le type dit ce
 * qu'on raconte, le format dit comment on le montre. `null` = hérité, le
 * comportement historique (des slides → carrousel, sinon le format du type).
 * L'animation, elle, ne se devine pas — il faut la déclarer.
 */
export const POST_MEDIA_FORMATS = [
  { value: "statique", label: "Statique" },
  { value: "carrousel", label: "Carrousel" },
  { value: "animation", label: "Animation" },
] as const;
export type PostMediaFormat = (typeof POST_MEDIA_FORMATS)[number]["value"];

/**
 * L'état de l'ENVOI vers Instagram, delibérément distinct de `status` qui
 * décrit le travail éditorial : un envoi qui échoue ne dégrade pas un post
 * qui, lui, est bel et bien prêt.
 */
export const PUBLISH_STATES = [
  { value: "none", label: "Non programmé" },
  { value: "queued", label: "Programmé" },
  { value: "sending", label: "Envoi en cours" },
  { value: "sent", label: "Envoyé" },
  { value: "failed", label: "Échec" },
] as const;
export type PublishState = (typeof PUBLISH_STATES)[number]["value"];

/** Instagram plafonne un carrousel à dix éléments. */
export const CAROUSEL_MAX = 10;

/** Limite Instagram d'une légende — sert au compteur de l'éditeur. */
export const CAPTION_MAX = 2200;

/** Une slide de carrousel. `note` = l'annotation posée sur le visuel. */
export type ContentSlide = { n: number; label: string; note?: string };

/**
 * Un plan d'animation. Les clés sont celles documentées sur la colonne jsonb
 * (migration 20260902120000) — le stockage fait foi, on ne le rehabille pas.
 */
export type ContentStoryboardShot = {
  n: number;
  /** « 2 s », « 1,5 s » — une durée lisible, pas un nombre à convertir. */
  duree?: string;
  /** Ce qu'on voit : le plan, le mouvement, le fond. */
  plan: string;
  /** Le texte incrusté à l'écran, s'il y en a. */
  texte_ecran?: string;
  /** Le son ou la musique, s'il compte. */
  son?: string;
};

/** Un exemple de la fiche type : la phrase, puis pourquoi elle marche. */
export type ContentExample = { text: string; note?: string };

export type ContentPostRow = {
  id: string;
  /** Jour local 'YYYY-MM-DD' — jamais un instant. */
  scheduledFor: string;
  typeId: string;
  status: ContentStatus;
  headline: string;
  visualNote: string;
  caption: string;
  slides: ContentSlide[] | null;
  publishedAt: string | null;
  permalink: string;
  notes: string;
  /** Les médias finalisés — images ET vidéos —, dans l'ordre de publication
   * (bucket pizzeria-media). Un statique en a un, un carrousel autant que de
   * slides, une animation une seule vidéo. */
  visualUrls: string[];
  /** `null` = hérité du type et des slides — voir POST_MEDIA_FORMATS. */
  format: PostMediaFormat | null;
  /** Le découpage d'une animation. `null` hors format animation. */
  storyboard: ContentStoryboardShot[] | null;
  /** L'instant d'envoi voulu (ISO UTC), posé par la programmation. */
  publishAt: string | null;
  publishState: PublishState;
  /** La raison lisible du dernier échec d'envoi, vide sinon. */
  publishError: string;
  /** L'id du média Instagram publié — sa présence vaut « déjà parti ». */
  igMediaId: string;
  /** Le conteneur Instagram en cours de préparation (vidéos surtout). */
  igContainerId: string;
  /** Les conteneurs enfants d'un carrousel, le temps qu'ils soient prêts. */
  igChildIds: string[];
  /** L'id du post Facebook publié — sa présence vaut « déjà parti ». */
  fbPostId: string;
  fbPermalink: string;
};

export type ContentPostTypeRow = {
  id: string;
  label: string;
  job: string;
  background: string;
  backgroundHex: string;
  format: PostFormat;
  monthlyTarget: number;
  boostable: boolean;
  /** HTML (éditeur TipTap), rendu avec .forn-richtext. */
  structure: string;
  /** HTML : l'anatomie quand le post part en carrousel. Vide = pas de
   * déclinaison, `structure` fait foi. */
  carouselStructure: string;
  copyRules: string;
  examples: ContentExample[];
  captionGuidance: string;
  /** Le découpage de départ que le panneau propose en un clic. Vide = rien à
   * proposer, l'auteur ajoute ses slides une à une. */
  defaultSlides: ContentSlide[];
  templateUrl: string;
  position: number;
};

export type ContentGuidelineRow = {
  id: string;
  section: GuidelineSection;
  title: string;
  /** HTML (éditeur TipTap). */
  body: string;
  position: number;
};

export const publishStateLabel = (s: string) => PUBLISH_STATES.find((x) => x.value === s)?.label ?? s;
export const statusLabel = (s: string) => CONTENT_STATUSES.find((x) => x.value === s)?.label ?? s;
export const sectionLabel = (s: string) => GUIDELINE_SECTIONS.find((x) => x.value === s)?.label ?? s;
