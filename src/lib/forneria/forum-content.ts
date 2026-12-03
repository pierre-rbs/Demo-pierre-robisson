/**
 * Forneria — helpers purs du forum public des pizzaiolos (forneria.fr/forum) :
 * libellés, catalogue des catégories, chemins, pagination, dates relatives et
 * avatars. Module sans "use client" ni server-only : importé par les pages
 * serveur (métadonnées, JSON-LD, sitemap) comme par les composants clients
 * (liens, dates, avatars) — même posture que blog-content.ts.
 *
 * Rien ici ne touche à Supabase : les fonctions acceptent des objets minimaux
 * (Pick<> ou formes structurelles) pour que les tests passent des littéraux.
 */
import type { BlogCategory } from "./blog-content";

/** Titre, description et H1 du hub /forum. Ici plutôt que dans la page : le
 *  JSON-LD du hub (forum-seo.ts) et le sitemap annoncent le même canal, et
 *  deux libellés qui divergent, c'est deux forums aux yeux de Google. */
export const FORUM_TITLE = "Forum pizzaiolo : l'entraide des pizzerias de France";
export const FORUM_DESCRIPTION =
  "Pose ta question, partage ton expérience : des pizzaiolos qui vivent le même métier te répondent. Gratuit, sans pub, ouvert à tous, tenu par Forneria.";
export const FORUM_H1 = "Le forum des pizzaiolos de France";

/** Tailles de page. 25 sujets tiennent sur un écran de portable sans que la
 *  liste paraisse interminable ; 20 messages parce qu'un sujet vivant se lit
 *  d'une traite jusque-là, au-delà on cherche la réponse acceptée. */
export const TOPICS_PER_PAGE = 25;
export const POSTS_PER_PAGE = 20;
export const SEARCH_PER_PAGE = 20;

/**
 * Les quatre sections qui regroupent les catégories sur le hub, dans l'ordre
 * de la vie d'un pizzaiolo : on démarre, on apprend le métier, on fait tourner
 * la boutique, et on traîne avec les autres. Le check SQL de forum_category
 * (section in (...)) énumère les mêmes valeurs.
 */
export const FORUM_SECTIONS = [
  { value: "demarrer", label: "Démarrer" },
  { value: "metier", label: "Le métier" },
  { value: "boutique", label: "Faire tourner la boutique" },
  { value: "communaute", label: "La communauté" },
] as const;

export type ForumSection = (typeof FORUM_SECTIONS)[number]["value"];

export function forumSectionLabel(value: string): string {
  return FORUM_SECTIONS.find((s) => s.value === value)?.label ?? value;
}

/**
 * L'icône de chaque catégorie, par NOM lucide-react et non par composant :
 * ce module est pur et ne doit pas tirer lucide côté serveur (sitemap, JSON-LD)
 * juste pour connaître un nom. Le composant qui rend la liste résout le nom.
 *
 * Les quinze slugs sont ceux semés par la migration forneria_forum ; une
 * catégorie ajoutée en base sans icône ici retombe sur l'icône par défaut du
 * composant, elle ne casse rien.
 */
export const FORUM_CATEGORY_ICONS: Record<string, string> = {
  presentations: "Hand",
  "ouvrir-une-pizzeria": "Store",
  "camion-pizza": "Truck",
  "pate-farines-empatement": "Wheat",
  "fours-et-materiel": "Flame",
  "recettes-et-carte": "Pizza",
  "formation-et-reconversion": "GraduationCap",
  "gestion-et-rentabilite": "Calculator",
  "reglementation-et-hygiene": "ScrollText",
  "commande-en-ligne-et-livraison": "Smartphone",
  "communication-et-clients": "Megaphone",
  "fournisseurs-et-bons-plans": "Package",
  "petites-annonces": "Tag",
  "le-blog-en-discussion": "Newspaper",
  "la-pause": "Coffee",
};

/**
 * La catégorie du blog dont une catégorie du forum se nourrit : la page de
 * catégorie affiche « À lire sur le blog » avec les derniers articles de la
 * rubrique voisine. Tout ce qui n'a pas de rubrique jumelle tombe sur
 * « Métier de pizzaiolo », la plus large.
 */
export const FORUM_CATEGORY_TO_BLOG: Record<string, BlogCategory> = {
  presentations: "metier",
  "ouvrir-une-pizzeria": "metier",
  "camion-pizza": "metier",
  "pate-farines-empatement": "metier",
  "fours-et-materiel": "metier",
  "recettes-et-carte": "metier",
  "formation-et-reconversion": "metier",
  "gestion-et-rentabilite": "gestion",
  "reglementation-et-hygiene": "reglementation",
  "commande-en-ligne-et-livraison": "digital",
  "communication-et-clients": "marketing",
  "fournisseurs-et-bons-plans": "metier",
  "petites-annonces": "metier",
  "le-blog-en-discussion": "metier",
  "la-pause": "metier",
};

/* ------------------------------------------------------------------------- */
/* Chemins                                                                    */
/* ------------------------------------------------------------------------- */

/**
 * Tous les chemins du forum passent par ici, jamais par des template strings
 * dispersées : le jour où la page 2 change de forme, c'est un seul endroit.
 * Les chemins sont RELATIFS (« /forum/… ») ; le JSON-LD et le sitemap les
 * préfixent du domaine, ce qui garde ce module ignorant de l'environnement.
 */
export function forumPath(): string {
  return "/forum";
}

/** La page 1 n'a pas de suffixe : « /forum/la-pause/page/1 » serait un
 *  doublon de « /forum/la-pause » que Google devrait dédupliquer. */
export function categoryPath(slug: string, page?: number): string {
  const base = `/forum/${slug}`;
  return page && page > 1 ? `${base}/page/${page}` : base;
}

/** L'ancre « #post-<id> » mène au message précis (réponse acceptée, lien
 *  de notification) ; elle se combine à la page où il se trouve. */
export function topicPath(categorySlug: string, topicSlug: string, page?: number, postId?: string): string {
  const base = `/forum/${categorySlug}/${topicSlug}`;
  const paged = page && page > 1 ? `${base}/page/${page}` : base;
  return postId ? `${paged}#post-${postId}` : paged;
}

export function memberPath(username: string): string {
  return `/forum/membres/${username}`;
}

/** La recherche ne prend pas de page dans le chemin : c'est une page de
 *  résultats à ne pas indexer, la pagination vit dans la query string. */
export function searchPath(q: string): string {
  const trimmed = q.trim();
  return trimmed ? `/forum/recherche?q=${encodeURIComponent(trimmed)}` : "/forum/recherche";
}

/* ------------------------------------------------------------------------- */
/* Pagination                                                                 */
/* ------------------------------------------------------------------------- */

/** Nombre de pages, jamais 0 : une catégorie vide a quand même une page 1 à
 *  rendre (avec son texte d'intro), pas un 404. */
export function pageCount(total: number, perPage: number): number {
  if (perPage <= 0) return 1;
  return Math.max(1, Math.ceil(Math.max(0, total) / perPage));
}

/**
 * La page qui contient une position donnée (0 = message d'ouverture). Le
 * message d'ouverture est en position 0 et compte dans la page 1, donc la
 * page 1 montre les positions 0..perPage-1 : c'est ce qui permet de relier
 * une notification « réponse en position 23 » à « page 2 ».
 */
export function pageOf(position: number, perPage: number): number {
  if (perPage <= 0 || position <= 0) return 1;
  return Math.floor(position / perPage) + 1;
}

/**
 * Le segment [n] d'une route de pagination : un entier strictement positif
 * sans zéro de tête, sinon null et la page répond 404. « 007 » ou « 2a »
 * seraient autant d'URLs doublons d'une même page ; refuser, c'est n'avoir
 * qu'une URL par page. Sept chiffres suffisent : au-delà ce n'est pas un
 * lecteur, c'est un robot qui explore.
 */
export function parsePage(raw: string | undefined): number | null {
  if (raw === undefined || !/^[1-9]\d{0,6}$/.test(raw)) return null;
  return Number(raw);
}

/* ------------------------------------------------------------------------- */
/* Dates                                                                      */
/* ------------------------------------------------------------------------- */

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** Le fuseau est fixé à Paris : le serveur tourne en UTC chez Vercel, et sans
 *  ça un message posté à 0 h 30 heure française porterait la date de la veille
 *  côté serveur et celle du jour côté navigateur — erreur d'hydratation. */
const LONG_DATE = new Intl.DateTimeFormat("fr-FR", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "Europe/Paris",
});

/**
 * « à l'instant », « il y a 5 min », « il y a 3 h », « hier », « il y a 4 j »,
 * puis la date pleine au-delà de trente jours : un fil de forum se lit en
 * relatif tant qu'il est chaud, en absolu quand il devient une archive qu'on
 * retrouve par Google deux ans plus tard.
 *
 * `now` est un paramètre pour deux raisons : les tests, et le rendu serveur
 * qui passe le même instant à tous les messages d'une page.
 */
export function relativeDateFr(iso: string, now: Date = new Date()): string {
  const date = new Date(iso);
  const diff = now.getTime() - date.getTime();
  if (Number.isNaN(diff)) return "";
  // Une date dans le futur (horloges désaccordées) s'affiche comme « à l'instant »
  // plutôt que « il y a -2 min ».
  if (diff < MINUTE) return "à l'instant";
  if (diff < HOUR) return `il y a ${Math.floor(diff / MINUTE)} min`;
  if (diff < DAY) return `il y a ${Math.floor(diff / HOUR)} h`;
  const days = Math.floor(diff / DAY);
  if (days === 1) return "hier";
  if (days <= 30) return `il y a ${days} j`;
  return `le ${LONG_DATE.format(date)}`;
}

/* ------------------------------------------------------------------------- */
/* Avatars                                                                    */
/* ------------------------------------------------------------------------- */

/**
 * Une ou deux lettres pour l'avatar : la première de chacun des deux premiers
 * mots (« Pierre Robisson » → PR, « jean-luc » → JL), une seule pour un mot
 * isolé (« marco » → M). On prend la première LETTRE ou chiffre du mot et pas
 * son premier caractère : « (Marco) » donne M, pas une parenthèse.
 */
export function initials(name: string): string {
  const letters = name
    .split(/[\s\-_.]+/)
    .map((word) => word.match(/[\p{L}\p{N}]/u)?.[0])
    .filter((c): c is string => Boolean(c))
    .slice(0, 2);
  return letters.length ? letters.join("").toUpperCase() : "?";
}

/** Nombre de teintes d'avatar disponibles dans le CSS (forum-avatar-0..5). */
export const AVATAR_TONES = 6;

/**
 * Une teinte stable (0..5) dérivée d'une chaîne — le pseudo, qui ne change
 * pas — pour que le même membre ait toujours la même couleur d'avatar, page
 * après page et sans rien stocker. djb2 en 32 bits non signé : suffisant pour
 * répartir six couleurs, et identique côté serveur et navigateur.
 */
export function avatarTone(seed: string): number {
  let hash = 5381;
  for (let i = 0; i < seed.length; i++) {
    hash = ((hash * 33) ^ seed.charCodeAt(i)) >>> 0;
  }
  return hash % AVATAR_TONES;
}

/* ------------------------------------------------------------------------- */
/* SEO                                                                        */
/* ------------------------------------------------------------------------- */

/**
 * La méta-description d'un sujet : le début du message d'ouverture, coupé au
 * dernier mot entier et suivi d'une ellipse, sans jamais dépasser `max`.
 * Le texte vient de body_text (déjà sans HTML) ; on normalise seulement les
 * blancs, un message tapé avec trois retours à la ligne ne doit pas les
 * exposer dans la balise meta.
 */
export function topicMetaDescription(openingText: string, max = 160): string {
  const text = openingText.replace(/\s+/g, " ").trim();
  if (text.length <= max) return text;
  const limit = max - 1; // une place pour l'ellipse
  // La dernière espace À OU AVANT la limite : si le mot finit pile dessus, on le garde.
  const boundary = text.lastIndexOf(" ", limit);
  return `${text.slice(0, boundary > 0 ? boundary : limit).trimEnd()}…`;
}
