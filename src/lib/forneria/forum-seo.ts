/**
 * Forneria — JSON-LD et sitemap du forum et de sa section Emploi. Module pur :
 * il reçoit le domaine en paramètre (`siteUrl`, l'apex sans slash final) et
 * des objets minimaux, jamais Supabase, pour que les pages serveur l'appellent
 * et que les tests lui passent des littéraux.
 *
 * POURQUOI un module dédié : les schémas d'un forum sont ceux que Google lit
 * pour afficher un fil de discussion dans les résultats (DiscussionForumPosting,
 * QAPage quand une réponse est acceptée) et une annonce dans « Offres
 * d'emploi » (JobPosting). Ce sont des contrats précis ; les tenir dans un
 * seul fichier testé vaut mieux que quatre pages qui les réinventent.
 */
import type { MetadataRoute } from "next";
import type { Database } from "@/types/supabase";
import {
  FORUM_DESCRIPTION,
  FORUM_TITLE,
  categoryPath,
  forumPath,
  memberPath,
  topicPath,
} from "./forum-content";
import {
  JOBS_DESCRIPTION,
  JOBS_TITLE,
  departmentPath,
  employmentTypeFor,
  jobsPath,
  offerPath,
  salaryUnitText,
} from "./forum-jobs-content";

/* ------------------------------------------------------------------------- */
/* Rendu                                                                      */
/* ------------------------------------------------------------------------- */

/**
 * Le JSON à poser dans <script type="application/ld+json">. Le forum est du
 * contenu écrit par les membres : un « </script> » dans le texte d'un message
 * fermerait la balise et exécuterait ce qui suit. Échapper « < » en <
 * reste du JSON valide (les parseurs le décodent) et n'a plus aucun sens pour
 * le parseur HTML. Le blog, écrit par Forneria, se passe de ce garde-fou ;
 * ici il est obligatoire.
 */
export function jsonLdScript(obj: unknown): string {
  return JSON.stringify(obj).replace(/</g, "\\u003c");
}

const SCHEMA = "https://schema.org";

function absolute(siteUrl: string, path: string): string {
  return `${siteUrl.replace(/\/$/, "")}${path}`;
}

/* ------------------------------------------------------------------------- */
/* Fil d'Ariane                                                               */
/* ------------------------------------------------------------------------- */

/**
 * BreadcrumbList avec « Accueil » toujours en tête, comme sur le blog : le
 * fil d'Ariane est ce que Google affiche à la place de l'URL, et un fil qui
 * ne remonte pas à la racine présente le forum comme un site à part.
 * L'accueil pointe sur l'apex nu (pas de slash final) : c'est la canonique.
 */
export function breadcrumbJsonLd(siteUrl: string, items: { name: string; path: string }[]) {
  const base = siteUrl.replace(/\/$/, "");
  const all = [{ name: "Accueil", item: base }, ...items.map((i) => ({ name: i.name, item: absolute(base, i.path) }))];
  return {
    "@context": SCHEMA,
    "@type": "BreadcrumbList",
    itemListElement: all.map((entry, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: entry.name,
      item: entry.item,
    })),
  };
}

/* ------------------------------------------------------------------------- */
/* Forum                                                                      */
/* ------------------------------------------------------------------------- */

function website(siteUrl: string) {
  return { "@type": "WebSite", name: "Forneria", url: siteUrl.replace(/\/$/, "") };
}

export function forumHubJsonLd(siteUrl: string) {
  return {
    "@context": SCHEMA,
    "@type": "CollectionPage",
    name: FORUM_TITLE,
    description: FORUM_DESCRIPTION,
    url: absolute(siteUrl, forumPath()),
    inLanguage: "fr-FR",
    isPartOf: website(siteUrl),
  };
}

export function forumCategoryJsonLd(siteUrl: string, category: { slug: string; name: string; intro: string }) {
  return {
    "@context": SCHEMA,
    "@type": "CollectionPage",
    name: categoryTitle(category.name),
    description: category.intro,
    url: absolute(siteUrl, categoryPath(category.slug)),
    inLanguage: "fr-FR",
    isPartOf: website(siteUrl),
  };
}

export type ForumLdAuthor = { username: string; display_name: string };

export type ForumLdReply = {
  id: string;
  body_text: string;
  created_at: string;
  likes_count: number;
  author: ForumLdAuthor;
};

export type ForumTopicLdInput = {
  siteUrl: string;
  category: { slug: string; name: string };
  topic: {
    slug: string;
    title: string;
    created_at: string;
    updated_at: string;
    last_post_at: string;
    replies_count: number;
    views_count: number;
    accepted_post_id: string | null;
  };
  author: ForumLdAuthor;
  opening: { body_text: string; body_html: string; likes_count: number; created_at: string };
  replies: ForumLdReply[];
  acceptedReply?: ForumLdReply | null;
};

/** Le nom affiché prime, le pseudo sert de repli : un membre qui n'a pas
 *  renseigné de nom reste identifiable, et l'URL est toujours sa page. */
function person(siteUrl: string, author: ForumLdAuthor) {
  return {
    "@type": "Person",
    name: author.display_name || author.username,
    url: absolute(siteUrl, memberPath(author.username)),
  };
}

/**
 * Le schéma d'un sujet. Deux formes, et c'est la réponse acceptée qui tranche :
 *
 * - QAPage quand l'auteur a marqué une réponse comme LA réponse : Google peut
 *   alors afficher l'extrait de la réponse acceptée directement dans les
 *   résultats, ce qu'un DiscussionForumPosting ne permet pas ;
 * - DiscussionForumPosting sinon : le fil tel quel, avec ses commentaires et
 *   ses compteurs, la forme que Google demande pour un forum depuis 2023.
 *
 * Les réponses passées sont celles de la page affichée ; les compteurs
 * (answerCount, CommentAction) viennent du sujet, donc du total.
 */
export function forumTopicJsonLd(input: ForumTopicLdInput) {
  const { siteUrl, category, topic, author, opening, replies, acceptedReply } = input;
  const url = absolute(siteUrl, topicPath(category.slug, topic.slug));
  const answer = (reply: ForumLdReply) => ({
    "@type": "Answer",
    text: reply.body_text,
    dateCreated: reply.created_at,
    upvoteCount: reply.likes_count,
    url: absolute(siteUrl, topicPath(category.slug, topic.slug, undefined, reply.id)),
    author: person(siteUrl, reply.author),
  });

  if (acceptedReply) {
    return {
      "@context": SCHEMA,
      // Littéral (pas string) : l'appelant peut discriminer les deux formes.
      "@type": "QAPage" as const,
      url,
      inLanguage: "fr-FR",
      mainEntity: {
        "@type": "Question",
        name: topic.title,
        text: opening.body_text,
        answerCount: topic.replies_count,
        upvoteCount: opening.likes_count,
        dateCreated: topic.created_at,
        author: person(siteUrl, author),
        acceptedAnswer: answer(acceptedReply),
        suggestedAnswer: replies.filter((r) => r.id !== acceptedReply.id).map(answer),
      },
    };
  }

  return {
    "@context": SCHEMA,
    "@type": "DiscussionForumPosting" as const,
    headline: topic.title,
    text: opening.body_text,
    url,
    inLanguage: "fr-FR",
    datePublished: opening.created_at,
    dateModified: topic.last_post_at || topic.updated_at,
    author: person(siteUrl, author),
    interactionStatistic: [
      {
        "@type": "InteractionCounter",
        interactionType: `${SCHEMA}/CommentAction`,
        userInteractionCount: topic.replies_count,
      },
      {
        "@type": "InteractionCounter",
        interactionType: `${SCHEMA}/LikeAction`,
        userInteractionCount: opening.likes_count,
      },
    ],
    comment: replies.map((reply) => ({
      "@type": "Comment",
      text: reply.body_text,
      dateCreated: reply.created_at,
      upvoteCount: reply.likes_count,
      url: absolute(siteUrl, topicPath(category.slug, topic.slug, undefined, reply.id)),
      author: person(siteUrl, reply.author),
    })),
  };
}

/* ------------------------------------------------------------------------- */
/* Titres                                                                     */
/* ------------------------------------------------------------------------- */

/** « — page n » à partir de la page 2 : deux pages d'un même sujet avec le
 *  même <title> sont deux doublons pour Google. */
export function topicTitle(topic: { title: string }, page?: number): string {
  return page && page >= 2 ? `${topic.title} — page ${page}` : topic.title;
}

/** Le <title> complet d'un sujet, à passer en `title: { absolute }` : le
 *  template « %s | Forneria » du layout racine ferait un titre trop long pour
 *  un sujet de 160 caractères, on impose le nôtre. */
export function topicAbsoluteTitle(topic: { title: string }, page?: number): string {
  return `${topicTitle(topic, page)} · Forum Forneria`;
}

export function categoryTitle(name: string): string {
  return `${name} : le forum des pizzaiolos`;
}

/* ------------------------------------------------------------------------- */
/* Sitemap du forum                                                           */
/* ------------------------------------------------------------------------- */

/**
 * Le hub et les catégories bougent tous les jours (daily), un sujet une fois
 * refroidi ne bouge plus (weekly) ; sa date est celle du dernier message,
 * updated_at n'étant qu'un repli pour un sujet qui n'en a jamais reçu.
 * Les pages 2+ et les profils de membres ne sont pas listés : ils sont
 * atteignables depuis les pages listées, et un sitemap sert à annoncer ce
 * qui vaut d'être indexé en premier.
 */
export function buildForumSitemapEntries(
  siteUrl: string,
  categories: { slug: string; last_post_at: string | null }[],
  topics: { slug: string; category_slug: string; last_post_at: string | null; updated_at: string }[],
  now: Date,
): MetadataRoute.Sitemap {
  const entries: MetadataRoute.Sitemap = [
    { url: absolute(siteUrl, forumPath()), lastModified: now, changeFrequency: "daily", priority: 0.8 },
  ];
  for (const category of categories) {
    entries.push({
      url: absolute(siteUrl, categoryPath(category.slug)),
      lastModified: category.last_post_at ? new Date(category.last_post_at) : now,
      changeFrequency: "daily",
      priority: 0.7,
    });
  }
  for (const topic of topics) {
    entries.push({
      url: absolute(siteUrl, topicPath(topic.category_slug, topic.slug)),
      lastModified: new Date(topic.last_post_at ?? topic.updated_at),
      changeFrequency: "weekly",
      priority: 0.6,
    });
  }
  return entries;
}

/* ------------------------------------------------------------------------- */
/* Emploi                                                                     */
/* ------------------------------------------------------------------------- */

type JobOfferRow = Database["public"]["Tables"]["forum_job_offer"]["Row"];

export type JobPostingInput = Pick<
  JobOfferRow,
  | "id"
  | "slug"
  | "title"
  | "description_html"
  | "published_at"
  | "valid_through"
  | "contract"
  | "work_time"
  | "pizzeria_name"
  | "pizzeria_website"
  | "logo_url"
  | "address_line"
  | "city"
  | "postal_code"
  | "salary_min"
  | "salary_max"
  | "salary_period"
  | "contact_mode"
  | "starts_at"
>;

/**
 * JobPosting selon la spec Google (offres d'emploi enrichies). Les champs
 * obligatoires sont title, description, datePosted, hiringOrganization et
 * jobLocation ; validThrough est ce qui fait disparaître l'annonce des
 * résultats sans qu'on ait à la dépublier.
 *
 * - datePosted est une DATE (YYYY-MM-DD), validThrough un instant ISO : c'est
 *   ce que la doc montre, et ce que l'outil de test des résultats enrichis
 *   accepte sans avertissement ;
 * - description est le HTML de l'annonce : Google veut le texte formaté ;
 * - directApply dit si le candidat postule sur la page même (formulaire) ou
 *   doit appeler / écrire ailleurs ;
 * - identifier relie l'annonce à la pizzeria : c'est ainsi que Google
 *   dédoublonne une annonce republiée.
 */
export function jobPostingJsonLd(offer: JobPostingInput, siteUrl: string) {
  const address = {
    "@type": "PostalAddress",
    ...(offer.address_line ? { streetAddress: offer.address_line } : {}),
    addressLocality: offer.city,
    postalCode: offer.postal_code,
    addressCountry: "FR",
  };

  const hasSalary = offer.salary_min != null || offer.salary_max != null;
  const baseSalary = hasSalary
    ? {
        "@type": "MonetaryAmount",
        currency: "EUR",
        value: {
          "@type": "QuantitativeValue",
          ...(offer.salary_min != null ? { minValue: offer.salary_min } : {}),
          ...(offer.salary_max != null ? { maxValue: offer.salary_max } : {}),
          unitText: salaryUnitText(offer.salary_period),
        },
      }
    : undefined;

  return {
    "@context": SCHEMA,
    "@type": "JobPosting",
    title: offer.title,
    description: offer.description_html,
    datePosted: offer.published_at.slice(0, 10),
    validThrough: offer.valid_through,
    employmentType: employmentTypeFor(offer.contract, offer.work_time),
    hiringOrganization: {
      "@type": "Organization",
      name: offer.pizzeria_name,
      ...(offer.pizzeria_website ? { sameAs: offer.pizzeria_website } : {}),
      ...(offer.logo_url ? { logo: offer.logo_url } : {}),
    },
    jobLocation: { "@type": "Place", address },
    ...(baseSalary ? { baseSalary } : {}),
    directApply: offer.contact_mode === "form" || offer.contact_mode === "both",
    identifier: { "@type": "PropertyValue", name: offer.pizzeria_name, value: offer.id },
    url: absolute(siteUrl, offerPath(offer.slug)),
    ...(offer.starts_at ? { jobStartDate: offer.starts_at } : {}),
  };
}

export function jobsHubJsonLd(siteUrl: string) {
  return {
    "@context": SCHEMA,
    "@type": "CollectionPage",
    name: JOBS_TITLE,
    description: JOBS_DESCRIPTION,
    url: absolute(siteUrl, jobsPath()),
    inLanguage: "fr-FR",
    isPartOf: website(siteUrl),
  };
}

/**
 * Sitemap de l'emploi : le hub et les pages de département changent chaque
 * jour au gré des annonces ; une annonce, une fois publiée, ne change plus
 * (weekly) mais pèse plus qu'une page de liste (0.7) parce que c'est elle
 * que le candidat cherche. Seuls les départements qui ont une annonce
 * ouverte sont passés par l'appelant : une page de département vide n'a
 * rien à dire à Google.
 */
export function buildJobSitemapEntries(
  siteUrl: string,
  offers: { slug: string; updated_at: string }[],
  departmentSlugs: string[],
  now: Date,
): MetadataRoute.Sitemap {
  const entries: MetadataRoute.Sitemap = [
    { url: absolute(siteUrl, jobsPath()), lastModified: now, changeFrequency: "daily", priority: 0.8 },
  ];
  for (const slug of departmentSlugs) {
    entries.push({
      url: absolute(siteUrl, departmentPath(slug)),
      lastModified: now,
      changeFrequency: "daily",
      priority: 0.6,
    });
  }
  for (const offer of offers) {
    entries.push({
      url: absolute(siteUrl, offerPath(offer.slug)),
      lastModified: new Date(offer.updated_at),
      changeFrequency: "weekly",
      priority: 0.7,
    });
  }
  return entries;
}
