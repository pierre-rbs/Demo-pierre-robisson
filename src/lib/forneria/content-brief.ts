/**
 * Forneria — le brief à coller dans Claude Design pour faire la planche d'un
 * post. Module PUR : c'est du texte, il se teste sans réseau.
 *
 * Pourquoi un presse-papier et pas un appel : un canvas Claude Design est une
 * surface de l'app claude.ai, pas un endpoint programmable — aucune API ne
 * permet à Forneria d'y poster un message. Le bouton compose donc le message
 * complet et ouvre le canvas ; il ne reste qu'à coller.
 *
 * Le brief dit explicitement ce qui NE VA PAS sur le visuel (la légende), sans
 * quoi elle finirait imprimée dans la planche.
 */
import { stripHtml } from "./blog-content";
import type { ContentPostTypeRow, ContentSlide } from "./content-types";

export type BriefPost = {
  headline: string;
  visualNote: string;
  caption: string;
  slides: ContentSlide[] | null;
};

/** HTML de l'éditeur → lignes à puces. La sentinelle est nécessaire :
 * stripHtml normalise TOUS les blancs (\s+ → espace) et écraserait des \n
 * posés avant lui, agglutinant la liste en une seule ligne. */
const NL = "\u0001";

/** HTML de l'éditeur → lignes à puces lisibles (brief, doctrine servie au MCP). */
export function htmlToBullets(html: string): string {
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

/**
 * Ce que « mockup » veut dire sur une planche Forneria (Pierre, 25/09) : la
 * fonctionnalité REDESSINÉE en simplifié, à plat, dans le style de la marque —
 * le tableau des commandes en trois colonnes, la charge du four en barres. Ni
 * capture d'écran, ni téléphone : « mockup » évoque d'abord un appareil, et
 * c'est précisément ce qu'il ne faut pas. D'où une définition en toutes
 * lettres, qui prime aussi sur les « capture » et « téléphone » qu'écrivent
 * encore les posts déjà planifiés et la planche de référence.
 */
export const MOCKUP_RULES = [
  "MOCKUP — CE QUE ÇA VEUT DIRE ICI",
  "- La fonctionnalité redessinée en version simplifiée, dans le style Forneria : les cartes, colonnes, barres, pastilles et boutons qui la font comprendre d'un coup d'œil. Pas l'écran réel.",
  "- Jamais de capture d'écran, jamais de téléphone, d'ordinateur, de navigateur ni de main : aucun appareil autour, le mockup est posé à plat sur la planche. Là où ce brief ou la planche de référence parlent de capture ou de téléphone, c'est un mockup qu'il faut — la seule entorse permise à la mise en page.",
  "- Seulement ce qui porte le bénéfice : trois à six éléments, des libellés courts, lisible en vignette sans zoom.",
  "- Le vocabulaire Forneria : cartes blanches en rayon 14 px sur fond crème, ombre chaude ; tomate, ambre et basilic pour les états ; Oswald pour les titres, les numéros et les chiffres, Hanken Grotesk pour le reste.",
  "- Des données de démo vraisemblables — prénoms courants, pizzas de la carte, prix en euros, créneaux du soir —, jamais celles d'un vrai client.",
  "- Le ton juste : le tableau des commandes en trois colonnes (À accepter, En préparation, Prêtes), deux ou trois cartes chacune avec numéro, heure, prénom, lignes de la commande, total et bouton d'action ; la charge du four en barres par créneau de 15 min, colorées ok / tendu / complet.",
].join("\n");

/**
 * Le type montre-t-il le produit ? C'est son anatomie qui le dit, en parlant
 * de mockup (P2, la preuve du P4 en carrousel, P5). Pas la note du post : un
 * P1 y écrit « aucune capture », et n'a rien à redessiner.
 */
export function showsProduct(anatomyHtml: string): boolean {
  return /mockup/i.test(anatomyHtml);
}

/** Le message prêt à coller dans Claude Design. */
export function buildTemplateBrief(type: ContentPostTypeRow, post: BriefPost): string {
  const slides = post.slides ?? [];
  // C'est le POST qui décide du format, pas le type : un P1 découpé en slides
  // part en carrousel, et le brief doit le dire. Le format du type ne sert que
  // de repli quand aucune slide n'est encore décrite.
  const isCarousel = slides.length > 0 || type.format === "carrousel";
  // Un type déclaré statique dont le post part en carrousel n'a PAS de planche
  // à mise en page multiple : il n'y a rien à « garder », il faut décliner.
  const isDeclension = isCarousel && type.format !== "carrousel";

  // La mise en page d'une planche est figée, mais la LONGUEUR d'un carrousel
  // ne l'est pas : le nombre de slides suit le propos, pas l'inverse.
  const parts: string[] = [
    isDeclension
      ? `Décline la planche ${type.id} · ${type.label} en carrousel avec le texte ci-dessous : garde son vocabulaire visuel (fond, typographie, signature) et répartis le propos sur les slides ci-dessous, dont tu peux ajuster le nombre.`
      : isCarousel
        ? `Édite la planche ${type.id} · ${type.label} avec le texte ci-dessous. Garde la mise en page de chaque slide, mais ajuste librement le NOMBRE de slides : ajoutes-en ou retires-en si le propos le demande.`
        : `Édite la planche ${type.id} · ${type.label} avec le texte ci-dessous, sans changer la mise en page.`,
    "",
    `Fond : ${type.background} ${type.backgroundHex}`,
    `Format : ${isCarousel ? `carrousel — ${slides.length || "plusieurs"} slides prévues, à ajuster` : "statique, 1080 × 1350"}`,
  ];

  if (post.visualNote) parts.push(`Consigne de mise en page : ${post.visualNote}`);

  // En carrousel, la phrase du visuel EST la slide 1, elle ne s'ajoute pas en
  // couverture : sans le dire, la planche revient avec une slide de plus que
  // le post n'en compte — et la galerie, qui attend une vignette par slide,
  // décale ses libellés.
  parts.push(
    "",
    isCarousel ? "TEXTE DE LA SLIDE 1 — la couverture, celle qui arrête le pouce" : "TEXTE DU VISUEL",
    post.headline || "(à écrire)",
  );

  if (isCarousel) {
    parts.push(
      "",
      slides.length ? "SLIDES PRÉVUES — un découpage de départ, pas un plafond" : "SLIDES",
      ...(slides.length
        ? [
            ...slides.map((s) => `${s.n}. ${s.label}${s.note ? ` — ${s.note}` : ""}`),
            "",
            "La slide 1 porte le texte ci-dessus : n'ajoute pas de couverture en plus.",
            "Fusionne, découpe ou ajoute des slides si le propos respire mieux autrement.",
          ]
        : ["Découpe le propos en autant de slides qu'il en faut, la première portant le texte ci-dessus."]),
    );
  }

  // L'anatomie suit le format RÉEL du post : un type qui a décrit sa
  // déclinaison carrousel ne doit pas rappeler sa mise en page statique.
  const anatomyHtml = isCarousel && type.carouselStructure ? type.carouselStructure : type.structure;
  const anatomy = htmlToBullets(anatomyHtml);
  if (anatomy) parts.push("", "ANATOMIE DE LA PLANCHE (rappel)", anatomy);
  if (showsProduct(anatomyHtml)) parts.push("", MOCKUP_RULES);

  if (post.caption) {
    parts.push(
      "",
      "LÉGENDE — POUR CONTEXTE SEULEMENT, ELLE NE VA PAS SUR LE VISUEL",
      post.caption,
    );
  }

  return parts.join("\n");
}
