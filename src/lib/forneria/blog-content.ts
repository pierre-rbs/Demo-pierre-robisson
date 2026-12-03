/**
 * Forneria — helpers purs du blog plateforme (catégories, métriques SEO,
 * entrées sitemap). Module sans "use client" ni server-only : importé à la
 * fois par le formulaire admin (analyse SEO live) et par les pages publiques
 * serveur (word count du JSON-LD, sitemap) — même posture que marketing.ts.
 * Les entrées sitemap du blog vivent ici et PAS dans seo.ts pour garder ce
 * dernier stable (chantier SEO mené en parallèle).
 */
import type { MetadataRoute } from "next";
import { parseChartInput, type ChartInput } from "./blog-chart";
import { decodeHtmlAttr } from "./blog-html";

/** Titre et description de l'index du blog. Ici plutôt que dans la page :
 *  le flux RSS annonce le même canal, et deux libellés qui divergent, c'est
 *  deux fois le même blog aux yeux d'un agrégateur. */
export const BLOG_INDEX_TITLE = "Blog — conseils concrets pour faire tourner ta pizzeria";
export const BLOG_INDEX_DESCRIPTION =
  "Commande en ligne, marketing local, rentabilité, réglementation : des conseils concrets écrits pour les pizzaiolos indépendants, par l'équipe Forneria.";

/**
 * Les catégories du blog. `intro` sert la page /blog/categorie/[categorie] :
 * une page de liste sans texte propre n'a rien à dire à Google que l'index ne
 * dise déjà, et deux pages qui disent la même chose se cannibalisent.
 */
export const BLOG_CATEGORIES = [
  {
    value: "gestion",
    label: "Gestion & rentabilité",
    intro:
      "Coût matière, marge par pizza, point mort, charges : les chiffres qui décident si le mois est bon, et comment les tenir sans y passer les dimanches.",
  },
  {
    value: "marketing",
    label: "Marketing local",
    intro:
      "Se faire connaître dans un rayon de trois kilomètres : fiche Google, avis clients, réseaux sociaux, cartes de fidélité et opérations qui remplissent un mardi soir.",
  },
  {
    value: "digital",
    label: "Commande en ligne & site web",
    intro:
      "Prendre des commandes sans intermédiaire : site, carte en ligne, paiement, livraison, plateformes de livraison et ce qu'elles coûtent vraiment.",
  },
  {
    value: "reglementation",
    label: "Réglementation & hygiène",
    intro:
      "Allergènes, HACCP, affichage des prix, statut juridique, contrôles : les obligations d'une pizzeria, expliquées sans jargon et à jour.",
  },
  {
    value: "metier",
    label: "Métier de pizzaiolo",
    intro:
      "Le métier tel qu'il se vit : s'installer, recruter, tenir le rythme du coup de feu, choisir son matériel et transmettre son savoir-faire.",
  },
  {
    value: "produit",
    label: "Nouveautés Forneria",
    intro: "Ce qui change dans Forneria : nouvelles fonctions, améliorations et façons de s'en servir au quotidien.",
  },
] as const;

export type BlogCategory = (typeof BLOG_CATEGORIES)[number]["value"];

export function blogCategoryLabel(value: string): string {
  return BLOG_CATEGORIES.find((c) => c.value === value)?.label ?? value;
}

/** L'entrée du catalogue, ou undefined si la catégorie n'existe pas — ce que
 *  la page de catégorie interroge avant de rendre un 404. */
export function blogCategory(value: string): (typeof BLOG_CATEGORIES)[number] | undefined {
  return BLOG_CATEGORIES.find((c) => c.value === value);
}

/** Les trois états d'un article, dans l'ordre du cycle de vie. Catalogue
 *  partagé : les enums du serveur MCP s'en dérivent, jamais écrits en dur. */
export const BLOG_STATUSES = [
  { value: "draft", label: "Brouillon" },
  { value: "scheduled", label: "Programmé" },
  { value: "published", label: "Publié" },
] as const;
export type BlogStatus = (typeof BLOG_STATUSES)[number]["value"];

export function blogStatusLabel(value: string): string {
  return BLOG_STATUSES.find((s) => s.value === value)?.label ?? value;
}

/** Les quatre rayons de la doctrine (table blog_guideline), dans l'ordre où
 *  on les lit avant d'écrire : à qui l'on parle, quelle forme, quelles cibles
 *  chiffrées, et ce qui ne se négocie pas. */
export const BLOG_GUIDELINE_SECTIONS = [
  { value: "cadrage", label: "Cadrage" },
  { value: "structure", label: "Structure d'un article" },
  { value: "seo", label: "Cibles SEO" },
  { value: "regle_rouge", label: "Règles rouges" },
] as const;
export type BlogGuidelineSection = (typeof BLOG_GUIDELINE_SECTIONS)[number]["value"];

export function blogSectionLabel(value: string): string {
  return BLOG_GUIDELINE_SECTIONS.find((s) => s.value === value)?.label ?? value;
}

/** Texte visible d'un HTML : balises retirées, entités usuelles décodées. */
export function stripHtml(html: string): string {
  return html
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

export function blogWordCount(html: string): number {
  const text = stripHtml(html);
  return text ? text.split(" ").length : 0;
}

/** true si le HTML contient au moins un <h2> (balise entière, pas <h20…>). */
export function hasH2(html: string): boolean {
  return /<h2[\s>]/i.test(html);
}

/** Temps de lecture affiché : 200 mots/minute, minimum 1 minute. */
export function readingTimeMinutes(html: string): number {
  return Math.max(1, Math.ceil(blogWordCount(html) / 200));
}

/** Extrait texte pour les cards : tronqué au dernier mot entier + ellipse. */
export function excerptFromHtml(html: string, max = 160): string {
  const text = stripHtml(html);
  if (text.length <= max) return text;
  const cut = text.slice(0, max + 1);
  const lastSpace = cut.lastIndexOf(" ");
  return `${cut.slice(0, lastSpace > 0 ? lastSpace : max).trimEnd()}…`;
}

/**
 * Enveloppe les tableaux dans un conteneur qui défile, POUR L'AFFICHAGE
 * seulement. Un tableau de cinq colonnes ne rentre pas sur un téléphone, et
 * sans conteneur c'est la page entière qui déborde.
 *
 * La transformation ne touche pas ce qui est stocké : TipTap ne connaît pas ce
 * <div> et l'aplatirait à la relecture. C'est la contrepartie du principe —
 * le HTML en base reste exactement ce que l'éditeur sait relire, et la page
 * publique l'habille au dernier moment.
 */
export function wrapTablesForDisplay(html: string): string {
  return html.replace(/<table[\s>][\s\S]*?<\/table>/g, (t) => `<div class="forn-table-scroll">${t}</div>`);
}

/**
 * Le corps découpé pour l'affichage : du HTML, et les graphiques à redessiner.
 *
 * POURQUOI DÉCOUPER : un graphique n'est plus une image mais des données posées
 * sur son <figure> (data-forneria-chart, écrit par blog_graphique). La page
 * publique remplace donc la figure par le composant BlogChart, qui rend le même
 * dessin — en SVG vivant. Ce qui est stocké ne bouge pas : c'est l'affichage
 * qui habille au dernier moment, comme wrapTablesForDisplay juste au-dessus.
 *
 * Un attribut illisible n'interrompt rien : le segment reste du HTML, et
 * l'<img> que la figure a toujours portée s'affiche comme avant.
 */
export type ArticleSegment =
  | { kind: "html"; html: string }
  | { kind: "chart"; input: ChartInput; legende?: string };

const CHART_FIGURE =
  /<figure\b[^>]*\sdata-forneria-chart\s*=\s*(?:"([^"]*)"|'([^']*)')[^>]*>([\s\S]*?)<\/figure>/gi;

export function splitArticleForDisplay(html: string): ArticleSegment[] {
  const segments: ArticleSegment[] = [];
  let cursor = 0;
  let m: RegExpExecArray | null;
  CHART_FIGURE.lastIndex = 0;

  while ((m = CHART_FIGURE.exec(html))) {
    const parsed = parseChartInput(decodeHtmlAttr(m[1] ?? m[2] ?? ""));
    if ("error" in parsed) continue; // la figure reste une image, sans bruit

    if (m.index > cursor) segments.push({ kind: "html", html: html.slice(cursor, m.index) });
    const caption = /<figcaption[^>]*>([\s\S]*?)<\/figcaption>/i.exec(m[3]);
    segments.push({
      kind: "chart",
      input: parsed.input,
      ...(caption ? { legende: stripHtml(caption[1]) } : {}),
    });
    cursor = m.index + m[0].length;
  }

  if (cursor < html.length) segments.push({ kind: "html", html: html.slice(cursor) });
  return segments;
}

/**
 * Compte les liens internes posés DANS le corps de l'article.
 *
 * Ce sont ceux qui manquaient : « À lire aussi » relie deux articles en pied de
 * page, mais un lecteur arrivé de Google sur un paragraphe précis ne descend
 * jamais jusque-là. Un lien au fil du texte est ce qui l'emmène ailleurs sur le
 * site, et ce qui distribue l'autorité entre les pages.
 *
 * Un lien interne commence par « / » : c'est la forme que le vocabulaire HTML
 * impose (une URL absolue vers forneria.fr casserait à la première bascule de
 * domaine). Les ancres « # » ne comptent pas — elles ne mènent nulle part.
 */
export function countInternalLinks(html: string): number {
  const re = /<a\b[^>]*\shref\s*=\s*(?:"([^"]*)"|'([^']*)')/gi;
  let count = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    if ((m[1] ?? m[2] ?? "").trim().startsWith("/")) count++;
  }
  return count;
}

export type SeoCriterion = { id: string; label: string; ok: boolean; detail: string };

export type BlogSeoInput = {
  title: string;
  description: string;
  slug: string;
  coverImageUrl: string | null;
  contentHtml: string;
  relatedSlugs: string[];
};

/**
 * Score SEO indicatif d'un article (8 critères) : chaque critère vaut 1 point,
 * score = pourcentage de critères remplis. Les sept premiers viennent de
 * l'éditeur qworo ; le huitième — les liens dans le corps — a été ajouté après
 * avoir constaté qu'un article publié pouvait remplir les sept autres sans
 * offrir au lecteur une seule porte de sortie vers le reste du site.
 */
export function blogSeoAnalysis(input: BlogSeoInput): { criteria: SeoCriterion[]; score: number } {
  const words = blogWordCount(input.contentHtml);
  const links = countInternalLinks(input.contentHtml);
  const criteria: SeoCriterion[] = [
    {
      id: "title",
      label: "Titre entre 50 et 60 caractères",
      ok: input.title.length >= 50 && input.title.length <= 60,
      detail: `${input.title.length} caractère${input.title.length > 1 ? "s" : ""}`,
    },
    {
      id: "description",
      label: "Méta-description entre 140 et 160 caractères",
      ok: input.description.length >= 140 && input.description.length <= 160,
      detail: `${input.description.length} caractère${input.description.length > 1 ? "s" : ""}`,
    },
    {
      id: "slug",
      label: "Slug de 60 caractères maximum",
      ok: input.slug.length > 0 && input.slug.length <= 60,
      detail: input.slug ? `${input.slug.length} caractères` : "slug vide",
    },
    {
      id: "cover",
      label: "Image de couverture présente",
      ok: Boolean(input.coverImageUrl),
      detail: input.coverImageUrl ? "présente" : "absente",
    },
    {
      id: "h2",
      label: "Au moins un sous-titre (H2)",
      ok: hasH2(input.contentHtml),
      detail: hasH2(input.contentHtml) ? "présent" : "aucun",
    },
    {
      id: "length",
      label: "Contenu de 800 mots ou plus",
      ok: words >= 800,
      detail: `${words} mot${words > 1 ? "s" : ""}`,
    },
    {
      id: "internal-links",
      label: "Au moins 2 liens internes dans le corps",
      ok: links >= 2,
      detail: `${links} lien${links > 1 ? "s" : ""}`,
    },
    {
      id: "related",
      label: "Au moins 2 articles liés",
      ok: input.relatedSlugs.length >= 2,
      detail: `${input.relatedSlugs.length} lié${input.relatedSlugs.length > 1 ? "s" : ""}`,
    },
  ];
  const score = Math.round((criteria.filter((c) => c.ok).length / criteria.length) * 100);
  return { criteria, score };
}

export type BlogSitemapRow = {
  slug: string;
  published_at: string | null;
  updated_at: string;
  category: string;
};

/**
 * Entrées sitemap du blog : l'index /blog, chaque article publié, puis les
 * pages de catégorie.
 *
 * Seules les catégories qui ont au moins un article publié y entrent : une
 * page de catégorie vide est une page sans contenu, et en soumettre une à
 * Google coûte plus que ça ne rapporte.
 */
export function buildBlogSitemapEntries(
  siteUrl: string,
  posts: BlogSitemapRow[],
  now: Date,
): MetadataRoute.Sitemap {
  const base = siteUrl.replace(/\/$/, "");
  const entries: MetadataRoute.Sitemap = [
    { url: `${base}/blog`, lastModified: now, changeFrequency: "weekly", priority: 0.7 },
  ];
  for (const post of posts) {
    entries.push({
      url: `${base}/blog/${post.slug}`,
      lastModified: new Date(post.updated_at),
      changeFrequency: "monthly",
      priority: 0.6,
    });
  }
  // L'ordre du catalogue, pas celui des articles : le sitemap doit être stable
  // d'une génération à l'autre.
  for (const category of BLOG_CATEGORIES) {
    const inCategory = posts.filter((p) => p.category === category.value);
    if (inCategory.length === 0) continue;
    const lastModified = inCategory
      .map((p) => new Date(p.updated_at))
      .reduce((a, b) => (b > a ? b : a));
    entries.push({
      url: `${base}/blog/categorie/${category.value}`,
      lastModified,
      changeFrequency: "weekly",
      priority: 0.5,
    });
  }
  return entries;
}

/** Échappe le texte d'un nœud XML (le flux n'est pas du HTML : pas d'entités
 *  nommées au-delà des cinq de base). */
function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export type BlogFeedRow = {
  slug: string;
  title: string;
  description: string;
  category: string;
  published_at: string | null;
  updated_at: string;
};

/**
 * Le flux RSS du blog. Il ne pèse rien et ouvre une porte que le sitemap
 * n'ouvre pas : les agrégateurs et les lecteurs qui suivent un sujet plutôt
 * qu'un site. C'est aussi, pour un blog jeune, un signal de fraîcheur de plus.
 *
 * RSS 2.0 : pubDate est au format RFC 822 (toUTCString), et le lien « self »
 * en namespace Atom est ce que les validateurs réclament.
 */
export function buildBlogFeedXml(
  siteUrl: string,
  posts: BlogFeedRow[],
  now: Date,
  meta: { title: string; description: string },
): string {
  const base = siteUrl.replace(/\/$/, "");
  const items = posts
    .map((post) => {
      const date = post.published_at ?? post.updated_at;
      return [
        "    <item>",
        `      <title>${escapeXml(post.title)}</title>`,
        `      <link>${escapeXml(`${base}/blog/${post.slug}`)}</link>`,
        `      <guid isPermaLink="true">${escapeXml(`${base}/blog/${post.slug}`)}</guid>`,
        `      <pubDate>${new Date(date).toUTCString()}</pubDate>`,
        `      <category>${escapeXml(blogCategoryLabel(post.category))}</category>`,
        `      <description>${escapeXml(post.description)}</description>`,
        "    </item>",
      ].join("\n");
    })
    .join("\n");

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">',
    "  <channel>",
    `    <title>${escapeXml(meta.title)}</title>`,
    `    <link>${escapeXml(`${base}/blog`)}</link>`,
    `    <description>${escapeXml(meta.description)}</description>`,
    "    <language>fr-FR</language>",
    `    <lastBuildDate>${now.toUTCString()}</lastBuildDate>`,
    `    <atom:link href="${escapeXml(`${base}/blog/feed.xml`)}" rel="self" type="application/rss+xml"/>`,
    items, // vide tant qu'aucun article n'est publié : un flux sans item reste valide
    "  </channel>",
    "</rss>",
  ]
    .filter((line) => line !== "")
    .join("\n")
    .concat("\n");
}
