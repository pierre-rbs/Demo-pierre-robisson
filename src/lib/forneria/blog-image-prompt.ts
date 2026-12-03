/**
 * Forneria — les visuels d'un article de blog : la grammaire figée, et les
 * prompts qui en proposent le sujet.
 *
 * UNE SEULE GRAMMAIRE, DEUX CADRAGES. Tout ce qui s'affiche dans un article est
 * une ILLUSTRATION SÉRIGRAPHIÉE aux encres Forneria — la couverture comme les
 * images posées dans le corps. Ce qui distingue encore les deux rôles tient en
 * une chose : la couverture réserve le haut et le bas du cadre parce qu'elle
 * sera recadrée en 2:1, une image de corps s'affiche à sa hauteur naturelle et
 * occupe donc tout le sien.
 *
 * POURQUOI LE PARTAGE « COUVERTURE DESSINÉE, PHOTOS À L'INTÉRIEUR » A CESSÉ :
 * il venait de la presse et il se défendait — une illustration en aplats ne
 * montre pas un camion aménagé précis. Mais un article n'est pas un magazine
 * qu'on feuillette : sa vignette de /blog et l'image de son troisième
 * paragraphe se voient dans la même page, à quelques secondes l'une de l'autre,
 * et deux techniques y lisent comme deux mains. La parenté par la seule palette
 * ne suffisait pas à faire une maison.
 *
 * POURQUOI LA COUVERTURE A CESSÉ D'ÊTRE UNE PHOTO : la première version était
 * une nature morte photographique, trois à cinq objets posés à plat sur fond
 * crème. Trois défauts, et le même remède. L'image était vide — des petits
 * objets perdus dans du fond nu. Elle lisait comme une image de stock — le
 * flat-lay sur fond neutre est le cliché même de la banque d'images générée. Et
 * la vue de dessus n'est pas un point de vue. Le dessin règle les trois d'un
 * coup, et rend possible ce que la photo ne savait pas illustrer : une marge,
 * une TVA, un délai.
 *
 * LES GUILLEMETS FONT LOI, et c'est la seule exception à l'interdit du texte.
 * Quand on refait une image déjà en place (un schéma légendé, le plus souvent),
 * Claude en relit la construction et transcrit chaque inscription entre « » ;
 * extractLabels() les retrouve ici, et le prompt ordonne alors de les réécrire
 * mot pour mot. Effacer les guillemets d'une description, c'est rendre l'image
 * muette — l'interrupteur est dans le texte, pas dans une case à cocher. Sans
 * cela, refaire un schéma revenait à perdre ce que ses repères portaient.
 *
 * POURQUOI EN CODE ET PAS EN BASE, contrairement à la doctrine éditoriale
 * (`blog_guideline`, éditable depuis l'onglet Règles) : une règle d'écriture
 * gagne à s'ajuster article après article, un style graphique meurt de la même
 * chose. Figé ici, il ne bouge que par une revue de code.
 *
 * POURQUOI UN MODULE PUR (ni "use client" ni server-only) : même posture que
 * content-assistant.ts — le prompt doit être testable sans appeler un modèle,
 * et l'éditeur admin réutilise côté navigateur les bornes de saisie ET
 * extractLabels(), pour dire à l'admin quels mots seront écrits dans l'image
 * avant qu'il ne paie la génération.
 *
 * CE QUI RELIE ENCORE LE BLOG AUX PHOTOS DE CARTE (ai-image-prompt.ts) : plus
 * la technique, puisque tout est dessiné, mais les couleurs. Le crème, la
 * tomate, le basilic et l'ambre sont les mêmes d'un bout à l'autre — un lecteur
 * qui passe de la carte d'une pizzeria au blog doit reconnaître la même maison,
 * à défaut de la même main.
 */
import { stripHtml } from "./blog-content";

/** La scène d'une couverture tient en une phrase : au-delà, le modèle d'image
 *  décroche et se met à inventer des plans qui débordent du cadre. */
export const SCENE_MAX = 320;

/** Une image de corps, elle, peut partir d'une CONSTRUCTION relevée sur un
 *  schéma : dix puces, des libellés, des liens entre les éléments. Une phrase
 *  n'y suffirait pas, et tronquer à 320 signes couperait au milieu d'un
 *  guillemet — donc au milieu d'un libellé. */
export const DESCRIPTION_MAX = 1400;

/** Ce qu'on lit du corps pour proposer un sujet. Le début d'un article porte
 *  déjà son thème ; charger les 12 000 signes d'un article long ne changerait
 *  pas la proposition et se paierait à chaque appel. */
const BODY_EXCERPT_MAX = 1500;

/* ------------------------------------------- Les blocs partagés du prompt */

/**
 * Le format est celui des prompts d'articles : sections capitales, français,
 * interdits en fin de prompt et vérification finale — gpt-image-1 retient mieux
 * ce qui est répété en question à la fin.
 */
const REGLE_ABSOLUE_MUETTE = `RÈGLE ABSOLUE, AVANT TOUT LE RESTE :
- Aucun texte, aucun mot, aucun chiffre, aucune lettre, aucun symbole écrit
  nulle part dans l'image.
- Aucun logo, aucune marque, aucune enseigne.
- Aucune personne, aucun visage, aucune main, aucun bras.
- C'est une ILLUSTRATION IMPRIMÉE — jamais une photographie, jamais un rendu 3D.`;

const TECHNIQUE = `TECHNIQUE :
- Sérigraphie à quatre encres sur papier épais : aplats pleins et opaques, sans
  le moindre dégradé, sans lissage, sans modelé.
- Le volume se dit par des aplats juxtaposés, jamais par une ombre douce. Là où
  deux encres se superposent, une trame de points régulière.
- Léger décalage de repérage entre les encres — un ou deux millimètres visibles
  sur les bords, comme une impression risographie.
- Grain du papier apparent dans les aplats clairs.
- Contours : aucun, ou un trait d'encre foncé d'épaisseur constante.`;

const PALETTE = `PALETTE — EXACTEMENT CES ENCRES, AUCUNE AUTRE :
- Papier crème #f8f1e2 : c'est le fond, laissé nu sur une grande partie du cadre.
- Rouge tomate #c63d26, vert basilic #2f5d3a, ambre #e0a23a, encre noire #141210.
- Aucune autre couleur : ni bleu, ni violet, ni rose, ni gris froid, ni pastel.
- Les nuances naissent de la superposition de ces encres, jamais d'une teinte
  nouvelle.`;

const DESSIN_TRAIT = `- Formes géométriques simples et assumées — cercles, arcs, rectangles, obliques
  nettes — construites à la règle et au compas.
- Perspective aplatie : de face, ou axonométrie légère. Pas de point de fuite,
  pas de perspective réaliste, et surtout pas de vue de dessus.`;

/** La composition ne se dicte QUE lorsqu'on invente. Refaire une image dont on
 *  vient d'ordonner de garder la construction, tout en lui demandant une grande
 *  forme dominante et du vide organisé, c'est donner deux ordres contraires —
 *  et le modèle obéit alors au dernier. */
const DESSIN_COMPOSITION = `- Composition affirmée et décentrée : une grande forme domine, le vide autour
  est organisé. Le cadre est occupé, jamais éparpillé.`;

const DESSIN_COMMUN = `${DESSIN_TRAIT}\n${DESSIN_COMPOSITION}`;

const REGISTRE = `REGISTRE :
- Affiche éditoriale des années 1960-70, couverture de revue professionnelle,
  école suisse. Sobre, adulte, adressé à un artisan qui travaille.
- Jamais mignon, jamais publicitaire, jamais décoratif.`;

const EXCLURE_COMMUN = `- Personne, visage, main, bras, personnage stylisé.
- Le style « flat design » d'entreprise : silhouettes aux longs membres,
  couleurs pastel, dégradés vectoriels, icônes arrondies, formes molles
  décoratives.
- Photographie, rendu 3D, aquarelle, crayon, peinture numérique, coup de pinceau.
- Dégradés, lueurs, ombres portées douces, reflets, matières brillantes.`;

const EXCLURE_CADRE = `- Cadre, bordure, vignettage, fond sombre, fond chargé.`;

const VERIF_ENCRES = `- N'y a-t-il que du crème, du tomate, du basilic, de l'ambre et de l'encre ?
- Les aplats sont-ils pleins, sans le moindre dégradé ?`;

/* ------------------------------------------------------- La couverture */

/**
 * La grammaire appliquée à toutes les couvertures quelle que soit la porte
 * d'entrée (éditeur admin ou serveur MCP).
 *
 * LE TEXTE EST DIT TROIS FOIS — règle absolue, à exclure, vérification — et ce
 * n'est pas de la redondance paresseuse : c'est le risque propre à ce style-ci.
 * Une affiche sérigraphiée porte du lettrage dans neuf exemples sur dix, et un
 * modèle d'image qui écrit produit du charabia. Le registre appelle donc
 * exactement ce qu'on lui interdit. Une couverture n'a, elle, aucune raison de
 * porter le moindre mot : l'interdit y est sans exception, contrairement aux
 * images de corps qui refont un schéma légendé.
 *
 * LA LIGNE « recadrée en 2:1 » informe le modèle du crop que cropToCover
 * appliquera (COVER_WIDTH / COVER_HEIGHT, blog-media.ts). Rien ne lie les deux
 * en code : changer le format là-bas rendrait ce prompt menteur.
 */
export function buildBlogCoverPrompt(scene: string): string {
  return `${REGLE_ABSOLUE_MUETTE}

SCÈNE :
- ${scene.trim()}
- Une ou deux formes principales, grandes, qui occupent franchement le cadre.

${TECHNIQUE}

${PALETTE}

DESSIN ET COMPOSITION :
${DESSIN_COMMUN}
- Format horizontal. Les formes vivent dans la bande centrale : le tiers
  supérieur et le tiers inférieur restent en papier nu, car l'image sera
  recadrée en 2:1 et ne doit rien perdre d'essentiel.

${REGISTRE}

À EXCLURE :
- Texte, chiffres, lettres, logo, enseigne, étiquette.
${EXCLURE_COMMUN}
- Une pizza entière en gros plan comme sujet unique — c'est une photo de carte,
  pas une couverture d'article.
${EXCLURE_CADRE}

VÉRIFICATION FINALE :
- Aucun caractère écrit nulle part ?
- Le papier crème est-il nu en haut et en bas du cadre ?
${VERIF_ENCRES}`;
}

/* --------------------------------------------- Les images DANS l'article */

/** Un libellé plus long qu'une étiquette n'est plus un libellé : c'est une
 *  phrase citée, et gpt-image-1 la calligraphierait en charabia. */
const LABEL_MAX_CHARS = 40;

/** Au-delà, l'image devient une page de texte. Un schéma qui explique vaut
 *  souvent mieux qu'une illustration qui en recopie huit repères. */
const LABEL_MAX_COUNT = 8;

/**
 * Les mots que l'image devra écrire, relevés dans la description.
 *
 * C'EST L'INTERRUPTEUR DU TEXTE, et il est dans le texte lui-même : ce que
 * l'admin laisse entre guillemets sera écrit, ce qu'il en sort disparaît. Aucun
 * état à part, aucune case à cocher — donc rien qui puisse se désynchroniser de
 * ce qu'il lit dans le champ.
 *
 * Les trois familles de guillemets sont acceptées parce que Claude écrit des
 * chevrons français, mais qu'un humain qui corrige tape ce que son clavier
 * donne.
 */
export function extractLabels(text: string): string[] {
  if (typeof text !== "string") return [];
  const found: string[] = [];
  const seen = new Set<string>();
  for (const m of text.matchAll(/«\s*([^»\n]+?)\s*»|"([^"\n]+?)"|“\s*([^”\n]+?)\s*”/g)) {
    const label = (m[1] ?? m[2] ?? m[3] ?? "").trim();
    if (!label || label.length > LABEL_MAX_CHARS) continue;
    const key = label.toLocaleLowerCase("fr");
    if (seen.has(key)) continue;
    seen.add(key);
    found.push(label);
    if (found.length >= LABEL_MAX_COUNT) break;
  }
  return found;
}

/**
 * La description entre dans le prompt comme le reste : en puces. Une relecture
 * d'image en écrit déjà ; un brief d'une phrase n'en a pas, et une ligne nue
 * posée sous un titre de section se lit mal — le modèle la rattache à la puce
 * qui suit.
 */
function asBullets(text: string): string {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => `- ${line.replace(/^[-•*]\s*/, "")}`)
    .join("\n");
}

/**
 * La grammaire des images de corps : la même que la couverture, sans la réserve
 * du haut et du bas — elles ne sont pas recadrées.
 *
 * `fromSource` change le régime : l'image actuelle est fournie en PREMIÈRE
 * image à images.edit, et le prompt cesse d'inventer pour refaire. C'est le
 * geste qui permet de partir d'un schéma déjà dessiné, ou d'une illustration
 * qu'on veut simplement remettre aux encres de la marque.
 *
 * LES LIBELLÉS NE SONT AUTORISÉS QUE DANS CE RÉGIME : ils viennent de ce que
 * Claude a lu SUR l'image de départ. En « partir de zéro », un guillemet dans
 * la description ne donne aucun droit — l'interdit du texte y reste entier,
 * comme sur une couverture.
 */
export function buildBlogInlinePrompt(
  description: string,
  opts: { fromSource?: boolean } = {},
): string {
  const labels = opts.fromSource ? extractLabels(description) : [];
  const body = asBullets(description);

  const regle = labels.length
    ? `RÈGLE ABSOLUE, AVANT TOUT LE RESTE :
- Aucun texte, aucun mot, aucun chiffre écrit nulle part dans l'image, SAUF les
  libellés listés plus bas, à reproduire mot pour mot. Rien d'autre ne s'écrit.
- Aucun logo, aucune marque, aucune enseigne.
- Aucune personne, aucun visage, aucune main, aucun bras.
- C'est une ILLUSTRATION IMPRIMÉE — jamais une photographie, jamais un rendu 3D.`
    : REGLE_ABSOLUE_MUETTE;

  const reference = opts.fromSource
    ? `IMAGE DE RÉFÉRENCE, AVANT LE RESTE :
- L'image fournie est la référence : garde SA construction — les mêmes éléments,
  aux mêmes places, dans les mêmes proportions, reliés de la même façon. Tu ne
  fais pas une autre image, tu refais celle-là.
- Ce que tu changes, et rien d'autre : la technique. Elle devient l'illustration
  sérigraphiée décrite plus bas, aux encres imposées.
- N'ajoute aucun élément absent de la référence, n'en retire aucun.${
        labels.length
          ? ""
          : `
- Si la référence porte du texte, des chiffres, des repères numérotés ou des
  légendes, ils DISPARAISSENT : ne les recopie pas, ne les remplace pas par des
  caractères inventés, ne laisse aucune inscription derrière eux.`
      }

CE QU'ON DOIT VOIR :
${body}`
    : `SUJET :
${body}
- Le sujet est montré en entier, reconnaissable au premier coup d'œil, sans
  rien qui vienne le disputer au regard.`;

  const libelles = labels.length
    ? `

LIBELLÉS À REPRODUIRE — LA SEULE EXCEPTION À LA RÈGLE DU TEXTE :
${labels.map((l) => `- « ${l} » — écrit exactement ainsi, sans rien y changer.`).join("\n")}
- Chacun à la place que la description lui donne, en capitales sans empattement,
  en encre noire #141210, petits et discrets : ce sont des repères, pas un titre.
- Aucun autre caractère nulle part : ni titre ajouté, ni légende, ni unité, ni
  chiffre inventé, ni signature.`
    : "";

  const excluTexte = labels.length
    ? `- Tout texte autre que les libellés ci-dessus : titre, légende, unité, chiffre
  inventé, logo, enseigne, étiquette.`
    : `- Texte, chiffres, lettres, logo, enseigne, étiquette.`;

  const verifTexte = labels.length
    ? `- Les seuls caractères écrits sont-ils exactement les libellés listés ?`
    : `- Aucun caractère écrit nulle part ?`;

  return `${regle}

${reference}${libelles}

${TECHNIQUE}

${PALETTE}

DESSIN ET COMPOSITION :
${DESSIN_TRAIT}
${
  opts.fromSource
    ? `- La composition est celle de la référence : ne redistribue rien, ne recentre
  rien, ne simplifie pas ce qu'elle organise.`
    : DESSIN_COMPOSITION
}
- Format horizontal, le sujet entier dans le cadre, jamais coupé par un bord.

${REGISTRE}

À EXCLURE :
${excluTexte}
${EXCLURE_COMMUN}
${EXCLURE_CADRE}

VÉRIFICATION FINALE :
${verifTexte}
${VERIF_ENCRES}
- Le sujet est-il entier et reconnaissable au premier coup d'œil ?`;
}

/* ------------------------------------------------- Proposition du sujet */

/**
 * Sortie structurée du brief. Schéma littéral plutôt que zod : le projet n'a
 * pas zod, ASSISTANT_SCHEMA (content-assistant.ts) et menu-import.ts font déjà
 * ainsi.
 */
export const COVER_BRIEF_SCHEMA = {
  type: "object",
  properties: {
    scene: {
      type: "string",
      description:
        "Le sujet de l'illustration, en UNE phrase française : une ou deux formes principales, " +
        "ce qu'on voit et comment c'est disposé. Jamais la technique, la palette ni le " +
        "cadrage : ils sont imposés ailleurs et ne se négocient pas.",
    },
  },
  required: ["scene"],
  additionalProperties: false,
} as const;

/**
 * Le système du brief. Il ne décrit PAS une image : il choisit un sujet. Tout ce
 * qui touche au rendu (technique, palette, cadrage) est déjà dans
 * buildBlogCoverPrompt — le laisser proposer ces choses-là, c'est rouvrir la
 * porte à la dérive qu'on vient de fermer.
 */
export const COVER_BRIEF_SYSTEM = [
  "Tu choisis le sujet de l'illustration de couverture d'un article du blog Forneria, un SaaS " +
    "qui fait le site et la commande en ligne des pizzerias. L'article s'adresse à des gérants " +
    "de pizzeria, jamais à des mangeurs de pizza.",
  "",
  "L'image est une ILLUSTRATION IMPRIMÉE en aplats de couleur — pas une photo.",
  "Tu ne décris QUE ce qu'on voit et comment c'est disposé. La technique, la palette, le " +
    "cadrage et le rendu sont imposés par la charte Forneria et ajoutés après toi — n'en " +
    "parle jamais.",
  "",
  "Comment choisir le sujet :",
  "- UNE ou DEUX formes principales, grandes, pas une collection d'objets. Une image qui dit " +
    "une seule chose se lit en vignette ; une image qui en dit cinq ne se lit pas.",
  "- Des choses du quotidien d'un gérant : four, pelle à pizza, carnet de commandes, " +
    "calculatrice, ardoise, ticket de caisse, tablette, téléphone, carton de livraison, " +
    "minuteur, balance, chambre froide, comptoir, devanture, cahier de traçabilité.",
  "- Le dessin permet ce que la photo interdit : un objet démesuré, une coupe, une répétition " +
    "en série, un cadrage impossible. Sers-t'en pour dire le thème d'un coup.",
  "- Le sujet doit évoquer le THÈME de l'article, sans le raconter : un article sur les marges " +
    "montre de quoi compter, un article sur l'hygiène de quoi consigner.",
  "- Un objet peut porter une couleur, jamais un message : rien à lire dessus.",
  "- La nourriture est un motif comme un autre (un pâton, un disque de pâte, quelques olives), " +
    "jamais le sujet seul en gros plan : ça, c'est une photo de carte, pas une couverture.",
  "- Dis la disposition en quelques mots : de face, en coupe, de trois quarts, l'un devant " +
    "l'autre, répété en rangée.",
  "",
  "Interdits :",
  "- Aucune personne, aucun visage, aucune main.",
  "- Aucun texte, aucun chiffre, aucun logo, aucune marque, aucune étiquette lisible.",
  "- Aucun objet hors du métier (ordinateur portable de bureau, plante verte de salon, mug de start-up).",
  "- Aucune métaphore abstraite (une balance de la justice, une ampoule qui s'allume, une " +
    "flèche qui monte).",
].join("\n");

/** L'article tel qu'on le donne au brief. Le corps arrive en HTML de l'éditeur. */
export type CoverBriefInput = {
  title: string;
  description?: string | null;
  categoryLabel?: string | null;
  contentHtml?: string | null;
};

/** Le message utilisateur : ce que l'article raconte, en clair. */
export function buildCoverBriefUser(post: CoverBriefInput): string {
  const body = stripHtml(post.contentHtml ?? "").trim();
  return [
    `Titre : ${post.title.trim()}`,
    post.categoryLabel?.trim() ? `Catégorie : ${post.categoryLabel.trim()}` : "",
    post.description?.trim() ? `Résumé : ${post.description.trim()}` : "",
    body ? `\nDébut de l'article :\n${body.slice(0, BODY_EXCERPT_MAX)}` : "",
    "\nPropose le sujet de la couverture.",
  ]
    .filter(Boolean)
    .join("\n");
}

/**
 * Le brief d'une image de corps ne lit PAS l'article entier : il lit ce qui
 * entoure l'image. Un article de 1 500 mots parle de dix choses ; l'image
 * posée après le troisième paragraphe illustre celle-là, pas les neuf autres.
 */
export const INLINE_BRIEF_SCHEMA = {
  type: "object",
  properties: {
    scene: {
      type: "string",
      description:
        "Le sujet de l'illustration, en UNE phrase française : une ou deux formes principales, " +
        "ce qu'on voit et comment c'est disposé. Jamais la technique, la palette ni le " +
        "cadrage — ils sont imposés ailleurs.",
    },
  },
  required: ["scene"],
  additionalProperties: false,
} as const;

export const INLINE_BRIEF_SYSTEM = [
  "Tu choisis le sujet d'une illustration qui accompagne un passage précis d'un article du blog " +
    "Forneria, un SaaS qui fait le site et la commande en ligne des pizzerias. L'article " +
    "s'adresse à des gérants de pizzeria.",
  "",
  "L'image est une ILLUSTRATION IMPRIMÉE en aplats de couleur — pas une photo.",
  "Tu ne décris QUE ce qu'on voit et comment c'est disposé. La technique, la palette, le " +
    "cadrage et le rendu sont imposés par la charte Forneria et ajoutés après toi — n'en " +
    "parle jamais.",
  "",
  "Comment choisir le sujet :",
  "- L'image illustre le passage qu'on te montre, pas l'article entier.",
  "- UNE ou DEUX formes principales, grandes, pas une collection d'objets.",
  "- Des choses du quotidien d'un gérant : four, pelle à pizza, camion aménagé, comptoir de " +
    "service, plan de travail, caisse, carton de livraison, chambre froide, devanture, " +
    "carnet de commandes, ardoise.",
  "- Le dessin permet ce que la photo interdit : un objet démesuré, une coupe, une répétition " +
    "en série, un cadrage impossible. Sers-t'en pour dire le passage d'un coup.",
  "- Si le passage parle d'une idée sans objet (une marge, un délai, une obligation), prends " +
    "l'objet par lequel cette idée se voit dans une pizzeria.",
  "- Dis la disposition en quelques mots : de face, en coupe, de trois quarts, l'un devant " +
    "l'autre, répété en rangée.",
  "",
  "Interdits :",
  "- Aucune personne, aucun visage, aucune main.",
  "- Aucun texte, aucun chiffre, aucun logo, aucune marque, aucune étiquette lisible.",
  "- Aucune métaphore abstraite (une balance de la justice, une ampoule qui s'allume).",
].join("\n");

/** Le passage autour de l'image, tel que l'éditeur le prélève. */
export type InlineBriefInput = {
  /** Le titre de l'article, pour le cadrage général. */
  title?: string | null;
  /** La légende de la figure, quand elle en a une : c'est la meilleure indication. */
  caption?: string | null;
  /** Le texte alternatif actuel. */
  alt?: string | null;
  /** Le texte qui précède immédiatement l'image dans l'article. */
  before?: string | null;
};

/** Ce qu'on lit de part et d'autre de l'image. Court exprès : c'est le voisinage
 *  immédiat qui dit ce que l'image doit montrer. */
const NEIGHBOUR_MAX = 700;

/** Le voisinage seul, sans consigne finale : les deux appels qui s'en servent
 *  (proposer un sujet, relire une image) ne demandent pas la même chose. */
function neighbourhood(ctx: InlineBriefInput): string[] {
  const before = (ctx.before ?? "").replace(/\s+/g, " ").trim();
  return [
    ctx.title?.trim() ? `Article : ${ctx.title.trim()}` : "",
    ctx.caption?.trim() ? `Légende de l'image : ${ctx.caption.trim()}` : "",
    ctx.alt?.trim() ? `Texte alternatif actuel : ${ctx.alt.trim()}` : "",
    before ? `\nLe passage qui précède l'image :\n${before.slice(-NEIGHBOUR_MAX)}` : "",
  ];
}

export function buildInlineBriefUser(ctx: InlineBriefInput): string {
  return [...neighbourhood(ctx), "\nPropose le sujet de l'illustration."].filter(Boolean).join("\n");
}

/* -------------------------------------- Relire l'image qu'on va refaire */

/**
 * Ce que Claude rend après avoir REGARDÉ l'image de départ. Une seule clé, comme
 * les briefs : c'est un texte que l'admin va relire et corriger, pas une
 * structure que le code exploite.
 */
export const SOURCE_ANALYSIS_SCHEMA = {
  type: "object",
  properties: {
    description: {
      type: "string",
      description:
        "La construction de l'image, en puces « - » : les éléments, leur place, leurs liens, " +
        "et chaque inscription transcrite mot pour mot entre guillemets français.",
    },
  },
  required: ["description"],
  additionalProperties: false,
} as const;

/**
 * Le système de la relecture d'image. Il ne CHOISIT rien — il relève. C'est la
 * différence avec les deux briefs : ceux-là inventent un sujet, celui-ci
 * constate une construction pour qu'on puisse la refaire sans la perdre.
 *
 * LES GUILLEMETS SONT RÉSERVÉS AUX INSCRIPTIONS, et c'est la consigne qui porte
 * tout le mécanisme : extractLabels() les relit ensuite pour décider ce que
 * l'image aura le droit d'écrire. Un guillemet posé sur autre chose ferait
 * écrire un mot qui n'a rien à faire là.
 */
export const SOURCE_ANALYSIS_SYSTEM = [
  "Tu regardes une image déjà posée dans un article du blog Forneria — souvent un schéma, un " +
    "graphique ou une illustration. Elle va être REFAITE dans le style graphique de la marque, " +
    "et tu écris ce qu'il faut en savoir pour ne rien perdre de sa construction.",
  "",
  "Tu relèves, tu n'inventes pas. Tu ne proposes pas une meilleure image : tu décris celle-là.",
  "",
  "Comment écrire :",
  "- Des puces commençant par « - », douze lignes au plus, en français.",
  "- Les éléments : combien il y en a, ce que c'est, où ils sont dans le cadre (en haut, à " +
    "gauche, au centre), quelle taille ils font les uns par rapport aux autres.",
  "- Les liens entre eux : flèches et leur sens, colonnes, empilement, alignement, encadrés, " +
    "et l'ordre dans lequel l'image se lit.",
  "- Commence par la ligne qui dit ce que l'image montre en entier, puis détaille.",
  "",
  "Les inscriptions — c'est le point qui compte le plus :",
  "- Transcris CHAQUE texte visible mot pour mot, entre guillemets français : « comme ceci ».",
  "- Jamais traduit, jamais abrégé, jamais corrigé, jamais réécrit en meilleur français.",
  "- Un texte illisible ou coupé, tu n'en parles pas — tu ne le devines jamais.",
  "- N'utilise les guillemets QUE pour cela : tout ce que tu mets entre guillemets sera écrit " +
    "dans l'image refaite.",
  "",
  "Interdits :",
  "- Ne parle jamais de technique, de style, de palette, de couleurs, de lumière ni de cadrage : " +
    "ils sont imposés par la charte Forneria et ajoutés après toi.",
  "- Ne commente pas l'image, ne dis pas si elle est réussie, ne suggère pas de la changer.",
  "- N'écris pas « l'image montre » ni « on voit » : décris directement.",
].join("\n");

/** Le message qui accompagne l'image : le voisinage dit POURQUOI elle est là,
 *  l'image dit ce qu'elle est. */
export function buildSourceAnalysisUser(ctx: InlineBriefInput): string {
  return [...neighbourhood(ctx), "\nDécris la construction de l'image fournie."]
    .filter(Boolean)
    .join("\n");
}

/* ------------------------------------------------------ Normalisations */

/**
 * La scène telle qu'elle entre dans le prompt de couverture : espaces
 * normalisés (une scène sur trois lignes casserait la puce de la section
 * SCÈNE) et longueur bornée. null quand il n'y a rien d'exploitable.
 */
export function normalizeScene(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const scene = raw.replace(/\s+/g, " ").trim();
  if (!scene) return null;
  return scene.slice(0, SCENE_MAX);
}

/**
 * La description d'une image de corps : les retours à la ligne SURVIVENT, parce
 * qu'une construction relevée sur un schéma s'écrit en puces et qu'aplatir dix
 * puces en une ligne rendrait le prompt illisible au modèle comme à l'admin.
 * Seules les lignes vides en trop sont écrasées.
 */
export function normalizeDescription(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const text = raw
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => line.trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  if (!text) return null;
  return text.slice(0, DESCRIPTION_MAX).trim();
}
