/**
 * Forneria — l'assistant de rédaction des posts Instagram : tout ce qui se
 * calcule sans réseau. Module PUR (ni `server-only` ni `"use client"`), pour
 * que le prompt soit testable sans appeler Anthropic — même posture que
 * content-schedule.ts.
 *
 * Le contexte de l'assistant n'est PAS écrit ici : il est composé à partir de
 * la doctrine telle qu'elle vit en base (content_post_type et
 * content_guideline). Éditer une règle rouge depuis l'onglet Règles change ce
 * que l'assistant s'interdit, sans redéploiement.
 */
import { stripHtml } from "./blog-content";
import { CAPTION_MAX, type ContentGuidelineRow, type ContentPostTypeRow, type ContentSlide } from "./content-types";

/** Ce que l'assistant renvoie : sa réponse, et trois propositions facultatives. */
export type AssistantReply = {
  reply: string;
  /** null = rien à corriger sur ce champ (jamais une chaîne vide). */
  headline: string | null;
  caption: string | null;
  /**
   * Le découpage COMPLET proposé, renuméroté — il remplace la liste entière,
   * c'est ainsi qu'une slide s'ajoute, se réécrit, se déplace ou disparaît.
   * null = l'assistant ne touche pas au découpage ; `[]` = il propose de
   * repasser le post en visuel unique.
   */
  slides: ContentSlide[] | null;
};

/** Le message que déclenche le bouton « Relire et corriger ». */
export const CORRECTION_PROMPT =
  "Relis la phrase du visuel, le découpage en slides et la légende de ce post. " +
  "Corrige ce qui cloche : orthographe, grammaire, ponctuation française, longueur, " +
  "et respect des règles du type de post. Propose une version corrigée de chaque " +
  "champ qui en a besoin, et laisse les autres à null. Dis en une ou deux phrases " +
  "ce que tu as changé et pourquoi.";

/**
 * Sortie structurée (output_config.format). Schéma littéral plutôt que zod :
 * le projet n'a pas zod, et menu-import.ts fait déjà pareil côté OpenAI.
 */
export const ASSISTANT_SCHEMA = {
  type: "object",
  properties: {
    reply: {
      type: "string",
      description: "Ta réponse à l'auteur, en français, deux à quatre phrases maximum.",
    },
    headline: {
      type: ["string", "null"],
      description:
        "La phrase du visuel corrigée ou réécrite. null s'il n'y a rien à changer ou si la demande ne portait pas dessus.",
    },
    caption: {
      type: ["string", "null"],
      description:
        "La légende corrigée ou réécrite, prête à coller dans Instagram. null s'il n'y a rien à changer ou si la demande ne portait pas dessus.",
    },
    slides: {
      type: ["array", "null"],
      description:
        "Le découpage COMPLET du carrousel, dans l'ordre : ta liste REMPLACE l'existante, " +
        "c'est ainsi qu'on ajoute, réécrit, réordonne ou retire une slide — reprends donc " +
        "aussi celles que tu ne changes pas. null quand tu ne touches pas au découpage. " +
        "Une liste vide signifie explicitement : retirer toutes les slides, le post repart " +
        "en visuel unique.",
      items: {
        type: "object",
        properties: {
          label: {
            type: "string",
            description: "Ce que porte la slide — son texte, ou ce qu'elle montre. Jamais vide.",
          },
          note: {
            type: ["string", "null"],
            description: "L'annotation de mise en page (fond, cadrage, taille de corps). null s'il n'y en a pas.",
          },
        },
        required: ["label", "note"],
        additionalProperties: false,
      },
    },
  },
  required: ["reply", "headline", "caption", "slides"],
  additionalProperties: false,
} as const;

/** HTML de l'éditeur → lignes à puces. La sentinelle est nécessaire :
 * stripHtml normalise TOUS les blancs (\s+ → espace) et écraserait des \n
 * posés avant lui, agglutinant la liste en une seule ligne. */
const NL = "\u0001";

function htmlToLines(html: string): string {
  const withBreaks = (html || "")
    .replace(/<li[^>]*>/gi, `${NL}- `)
    .replace(/<\/(p|div|h[1-6]|ul|ol|li|blockquote)>/gi, NL)
    .replace(/<br\s*\/?>/gi, NL);
  return stripHtml(withBreaks)
    .split(NL)
    .map((line) => line.trim())
    .filter(Boolean)
    .join("\n");
}

const section = (title: string, body: string) => (body.trim() ? `## ${title}\n${body.trim()}` : "");

/**
 * Le prompt système : la doctrine de la marque, la fiche du type travaillé, et
 * les interdits. Les règles rouges sont posées en dernier, en interdits fermes
 * — c'est la partie du contexte qui ne se négocie pas.
 */
export function buildAssistantSystem(type: ContentPostTypeRow, guidelines: ContentGuidelineRow[]): string {
  const bySection = (s: string) =>
    guidelines
      .filter((g) => g.section === s)
      .sort((a, b) => a.position - b.position)
      .map((g, i) => `${i + 1}. ${g.title} — ${htmlToLines(g.body).replace(/\n/g, " ")}`)
      .join("\n");

  const examples = type.examples
    .map((ex) => `- ${ex.text}${ex.note ? ` (${ex.note})` : ""}`)
    .join("\n");

  // L'anatomie du carrousel n'est pas celle du statique : sans elle,
  // l'assistant redécoupe un post en rappelant la mauvaise mise en page.
  const carousel = htmlToLines(type.carouselStructure);
  const defaultSlides = type.defaultSlides
    .map((sl) => `${sl.n}. ${sl.label}${sl.note ? ` — ${sl.note}` : ""}`)
    .join("\n");

  return [
    "Tu es l'assistant de rédaction du compte Instagram de Forneria, un SaaS qui fait le site et " +
      "la commande en ligne des pizzerias. Tu écris en français, pour des gérants de pizzeria.",
    "Tu ne publies rien : tu proposes des textes que l'auteur validera lui-même.",

    section("Le type de post travaillé", [
      `${type.id} · ${type.label} — ${type.job}`,
      `Format : ${type.format}. Fond : ${type.background}. Cadence : ${type.monthlyTarget}/mois.`,
      type.boostable ? "Utilisable en publicité." : "Jamais utilisé en publicité.",
      "",
      "Anatomie du visuel :",
      htmlToLines(type.structure),
      "",
      "Règles d'écriture de ce type :",
      htmlToLines(type.copyRules),
      examples ? `\nExemples de référence :\n${examples}` : "",
      carousel ? `\nAnatomie quand ce type part en carrousel :\n${carousel}` : "",
      defaultSlides ? `\nDécoupage de référence de ce type :\n${defaultSlides}` : "",
      `\nLa légende de ce type : ${type.captionGuidance}`,
    ].join("\n")),

    section("Cadrage du compte", bySection("cadrage")),
    section("Invariants de la marque", bySection("invariant")),
    section("Règles rouges — interdits absolus", bySection("regle_rouge")),

    section("Contraintes de forme", [
      `- La légende ne dépasse jamais ${CAPTION_MAX} signes.`,
      "- Aucun lien dans la légende : le lien est en bio.",
      "- Un prix s'écrit toujours en HT (« 79 € HT/mois »), jamais « 79 € ».",
      "- Ponctuation française : guillemets « », tiret cadratin —, pas de majuscules parasites.",
      "- Tutoiement, vocabulaire de métier (four, créneau, coup de feu, carte, pizzaiolo).",
      "- Jamais : solution, digitalisation, optimiser, révolutionner.",
    ].join("\n")),

    section("Le découpage en slides", [
      "- Un post part en visuel unique ou en carrousel : c'est le POST qui tranche, pas le type.",
      "- En carrousel, la phrase du visuel EST la slide 1 : elle ne s'ajoute pas en couverture.",
      "  Si tu réécris l'une, accorde l'autre.",
      "- Le nombre de slides suit le propos : ajoute, fusionne, retire.",
      "- `label` porte ce que dit la slide, `note` la consigne de mise en page (fond, cadrage).",
    ].join("\n")),

    section("Comment tu réponds", [
      "- `reply` : ce que tu as changé et pourquoi, deux à quatre phrases, sans flatterie.",
      "- `headline` et `caption` : le texte COMPLET du champ, prêt à coller — jamais un extrait,",
      "  jamais un commentaire. null quand tu ne proposes rien pour ce champ.",
      "- `slides` : la liste ENTIÈRE du découpage, y compris les slides inchangées — elle",
      "  remplace l'existante. null quand tu ne touches pas au découpage ; liste vide pour",
      "  proposer un retour au visuel unique.",
      "- Si le texte de l'auteur est déjà bon, dis-le et renvoie null partout.",
    ].join("\n")),
  ]
    .filter(Boolean)
    .join("\n\n");
}

/** L'état du post, réinjecté à chaque tour (l'historique est éphémère). */
export function buildPostContext(post: {
  headline: string;
  caption: string;
  visualNote: string;
  slides: ContentSlide[] | null;
}): string {
  // L'absence de découpage se dit : sans elle, l'assistant ne sait pas s'il
  // relit un visuel unique ou un carrousel dont on aurait oublié les slides.
  const slides = post.slides?.length
    ? `\n\nDécoupage actuel — carrousel de ${post.slides.length} slides (la phrase du visuel EST la slide 1) :\n` +
      post.slides.map((s) => `${s.n}. ${s.label}${s.note ? ` — ${s.note}` : ""}`).join("\n")
    : "\n\nDécoupage actuel : aucune slide, ce post part en visuel unique.";
  return [
    "Voici l'état actuel du post.",
    `\nPhrase du visuel (${post.headline.length} signes) :\n${post.headline || "(vide)"}`,
    post.visualNote ? `\nNote de visuel :\n${post.visualNote}` : "",
    `\nLégende (${post.caption.length} signes) :\n${post.caption || "(vide)"}`,
    slides,
  ]
    .filter(Boolean)
    .join("\n");
}

/**
 * Un découpage proposé → des slides utilisables : `n` est REPOSÉ ici (le modèle
 * ne numérote pas, il ordonne), les slides sans libellé tombent.
 *
 * Trois sorties, et la nuance compte : null = pas de proposition ; `[]` =
 * retour au visuel unique, assumé ; une liste = le nouveau découpage. Une
 * liste qui ne contenait QUE des déchets redevient null — c'est une sortie
 * ratée, pas une demande de suppression.
 */
function normalizeSlides(raw: unknown): ContentSlide[] | null {
  if (!Array.isArray(raw)) return null;
  const slides = raw
    .filter((s): s is Record<string, unknown> => !!s && typeof s === "object")
    .map((s) => ({
      label: typeof s.label === "string" ? s.label.trim() : "",
      note: typeof s.note === "string" ? s.note.trim() : "",
    }))
    .filter((s) => s.label)
    .map((s, i) => ({ n: i + 1, label: s.label, ...(s.note ? { note: s.note } : {}) }));
  return raw.length && !slides.length ? null : slides;
}

/** Deux découpages identiques ? Sert à taire une proposition qui ne propose rien. */
export function slidesEqual(a: ContentSlide[] | null, b: ContentSlide[] | null): boolean {
  const x = a ?? [];
  const y = b ?? [];
  return (
    x.length === y.length &&
    x.every((s, i) => s.label === y[i].label && (s.note ?? "") === (y[i].note ?? ""))
  );
}

/** Normalise la sortie du modèle : une chaîne vide vaut « rien à proposer ». */
export function normalizeReply(raw: unknown): AssistantReply | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.reply !== "string" || !r.reply.trim()) return null;
  const field = (v: unknown) => (typeof v === "string" && v.trim() ? v : null);
  return {
    reply: r.reply.trim(),
    headline: field(r.headline),
    caption: field(r.caption),
    slides: normalizeSlides(r.slides),
  };
}
