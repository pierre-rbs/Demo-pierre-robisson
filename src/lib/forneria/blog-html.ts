/**
 * Forneria — le vocabulaire HTML d'un article de blog.
 *
 * POURQUOI CE MODULE EXISTE : le corps d'un article est écrit dans TipTap
 * (StarterKit, titres limités à H2/H3, plus l'extension Image), et TipTap ne
 * garde à la relecture QUE ce que ses extensions savent reparser. Une balise
 * hors vocabulaire — un tableau, une section, une iframe — ne fait pas
 * d'erreur : elle disparaît silencieusement la première fois que l'admin
 * rouvre l'article dans l'éditeur. Tant que le seul rédacteur était le
 * navigateur, le problème n'existait pas ; depuis que le serveur MCP écrit,
 * il faut une porte.
 *
 * La sécurité n'est PAS l'argument : seul l'admin plateforme écrit ici (gate
 * session côté dashboard, jeton côté MCP). L'argument est la fidélité — ce
 * qui entre doit ressortir intact de l'éditeur.
 *
 * Deux traitements, et la distinction est tout le module :
 * — on NETTOIE en silence ce qui ne porte pas de sens (attributs de style,
 *   classes, commentaires) : personne ne perd rien ;
 * — on REFUSE, en disant quoi corriger, ce qui porte du sens (balise hors
 *   vocabulaire, second H1, lien javascript:, image non hébergée). Nettoyer un
 *   tableau de chiffres en silence, ce serait le faire disparaître sans que
 *   personne ne le sache ; le refus fait corriger du premier coup.
 *
 * Module pur, ni "use client" ni server-only : le formulaire admin peut s'en
 * servir pour prévenir avant d'enregistrer, comme blog-content.ts.
 */

import { parseChartInput } from "./blog-chart";

/** Ce que StarterKit v3 (heading [2,3] + link) et extension-image reparsent. */
export const BLOG_TAGS = [
  "p",
  "h2",
  "h3",
  "strong",
  "b",
  "em",
  "i",
  "s",
  "del",
  "u",
  "code",
  "pre",
  "ul",
  "ol",
  "li",
  "blockquote",
  "hr",
  "br",
  "a",
  "img",
  // Une image et sa source : rendues par l'extension CaptionedImage, donc
  // relues sans perte par l'éditeur.
  "figure",
  "figcaption",
  // Pour des chiffres, souvent plus lisible et mieux référencé qu'un
  // graphique — et le rendu public les fait défiler sur mobile.
  "table",
  "thead",
  "tbody",
  "tfoot",
  "tr",
  "th",
  "td",
] as const;

/** Les seuls attributs qui survivent, par balise. Le reste part en silence. */
const KEPT_ATTRS: Record<string, readonly string[]> = {
  a: ["href", "target", "rel"],
  img: ["src", "alt", "title"],
  // Les données d'un graphique, posées par blog_graphique : c'est ce que la
  // page publique relit pour le redessiner vivant au lieu d'afficher l'image.
  // L'extension ChartFigure de l'éditeur les reparse, donc elles survivent.
  figure: ["data-forneria-chart"],
  // colspan / rowspan sont les seuls attributs de cellule que TipTap rende ;
  // colwidth n'apparaît qu'avec le redimensionnement, désactivé côté éditeur.
  th: ["colspan", "rowspan"],
  td: ["colspan", "rowspan"],
};

const TAG_SET = new Set<string>(BLOG_TAGS);
const VOID_TAGS = new Set(["br", "hr", "img"]);

/** La prose du vocabulaire, écrite une fois : blog_doctrine la sert telle
 *  quelle, et personne ne réécrit la liste des balises à la main ailleurs. */
export const BLOG_HTML_VOCABULARY = [
  `Balises acceptées : ${BLOG_TAGS.map((t) => `<${t}>`).join(" ")}`,
  "Attributs conservés : href, target et rel sur <a> ; src, alt et title sur <img>. Tout le reste (style, class, id) est retiré en silence.",
  "Les sous-titres commencent à <h2> : le titre de l'article est déjà le <h1> de la page.",
  "Une balise hors de cette liste est REFUSÉE, sans rien enregistrer — l'éditeur du dashboard l'effacerait à la relecture, en silence. Un tableau se réécrit en liste.",
  "Les liens acceptent https, mailto, tel, les liens internes (/blog/…) et les ancres (#…).",
  "Deux à quatre liens internes dans le corps, en relatif (/blog/un-autre-article, /simulateur) : le score les compte, et c'est la seule porte que voit un lecteur arrivé de Google en plein milieu de l'article — « À lire aussi » est en pied de page.",
  "Une <img> doit pointer sur le stockage Forneria : passe-la d'abord par blog_importer_image, blog_schema ou blog_graphique.",
  "Une image légendée s'écrit <figure><img src=\"…\" alt=\"…\"><figcaption>La légende et sa source</figcaption></figure> — la légende est du texte que Google lit, contrairement à ce qui est dessiné dans l'image.",
  "Les tableaux sont acceptés (table, thead, tbody, tr, th, td, plus colspan et rowspan). Pour des chiffres, un tableau est souvent plus lisible et mieux référencé qu'un graphique.",
  "Il n'y a pas de <svg> dans le corps : un schéma se range d'abord dans le stockage avec blog_schema, puis s'affiche comme une image.",
  "Un graphique de blog_graphique arrive avec un attribut data-forneria-chart sur son <figure> : ce sont ses données, et c'est ce qui le rend vivant sur la page (infobulle au survol, entrée animée). Colle le bloc rendu tel quel — sans l'attribut, il redevient une image fixe.",
].join("\n");

/** Une URL d'image du stockage Forneria (bucket public pizzeria-media). */
export function isForneriaMedia(url: string): boolean {
  return /^https?:\/\/[^/]+\/storage\/v1\/object\/public\/pizzeria-media\//.test(url);
}

/** Un href acceptable : http(s), un lien interne, un ancrage ou un mailto. */
export function isSafeHref(href: string): boolean {
  const v = href.trim().toLowerCase();
  if (v.startsWith("javascript:") || v.startsWith("data:") || v.startsWith("vbscript:")) return false;
  return /^(https?:\/\/|\/|#|mailto:|tel:)/.test(v);
}

/** Les attributs d'une balise ouvrante, en gardant les guillemets d'origine. */
function parseAttrs(raw: string): { name: string; value: string }[] {
  const out: { name: string; value: string }[] = [];
  const re = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*("([^"]*)"|'([^']*)'|([^\s"'>]+))/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(raw))) {
    out.push({ name: m[1].toLowerCase(), value: m[3] ?? m[4] ?? m[5] ?? "" });
  }
  return out;
}

export function escapeHtmlAttr(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** Le chemin inverse : ce qu'un attribut HTML dit vraiment. Exporté parce que
 *  l'affichage doit relire les données d'un graphique telles qu'elles ont été
 *  écrites ici. */
export function decodeHtmlAttr(value: string): string {
  return value
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

export type BlogHtmlResult = { html: string } | { error: string };

/**
 * Valide le corps d'un article et le rend normalisé. Renvoie `{ error }` avec
 * un message qui dit quoi corriger dès qu'une balise porteuse de sens sort du
 * vocabulaire de l'éditeur.
 */
export function normalizeBlogHtml(input: string): BlogHtmlResult {
  // Les commentaires HTML partent d'abord : ils peuvent contenir n'importe
  // quoi, y compris de fausses balises qui fausseraient l'analyse.
  const html = input.replace(/<!--[\s\S]*?-->/g, "");

  if (/<\s*(script|style)\b/i.test(html)) {
    return { error: "Les balises <script> et <style> ne sont pas acceptées dans un article." };
  }
  if (/<\s*h1\b/i.test(html)) {
    return {
      error:
        "Pas de <h1> dans le corps : le titre de l'article est déjà le H1 de la page. Les sous-titres commencent à <h2>.",
    };
  }

  const open: string[] = [];
  let out = "";
  let cursor = 0;
  const tagRe = /<\/?([a-zA-Z][a-zA-Z0-9]*)((?:[^>"']|"[^"]*"|'[^']*')*)>/g;
  let m: RegExpExecArray | null;

  while ((m = tagRe.exec(html))) {
    out += html.slice(cursor, m.index);
    cursor = m.index + m[0].length;

    const tag = m[1].toLowerCase();
    const closing = m[0].startsWith("</");

    if (!TAG_SET.has(tag)) {
      return {
        error: `La balise <${tag}> ne fait pas partie de l'éditeur : elle disparaîtrait à la relecture de l'article. Vocabulaire accepté : ${BLOG_TAGS.join(", ")}. Pour un schéma ou un graphique, passe par blog_schema ou blog_graphique — ils rendent une image à poser en <img>.`,
      };
    }

    if (closing) {
      // Une fermeture orpheline ou croisée : on la laisse tomber plutôt que de
      // produire un HTML que le navigateur réinterprétera à sa façon.
      const last = open.lastIndexOf(tag);
      if (last === -1) continue;
      open.splice(last, 1);
      out += `</${tag}>`;
      continue;
    }

    const attrs = parseAttrs(m[2]);
    const kept = KEPT_ATTRS[tag] ?? [];
    const rendered: string[] = [];

    for (const attr of attrs) {
      if (!kept.includes(attr.name)) continue; // style, class, id… en silence

      // On raisonne sur ce que l'attribut DIT, pas sur ce qu'il montre : relire
      // puis réécrire ramène à une seule forme canonique, sinon un « &quot; »
      // déjà échappé le serait une seconde fois à chaque passage.
      const value = decodeHtmlAttr(attr.value);

      if (tag === "a" && attr.name === "href" && !isSafeHref(value)) {
        return { error: `Le lien « ${value} » n'est pas acceptable : seuls http(s), les liens internes, mailto et tel le sont.` };
      }
      if (tag === "figure" && attr.name === "data-forneria-chart") {
        // Refus plutôt que nettoyage : un graphique dont les données sont
        // illisibles retomberait en image fixe sans que personne ne le sache.
        const chart = parseChartInput(value);
        if ("error" in chart) {
          return { error: `Les données du graphique sont refusées : ${chart.error} Reprends le bloc rendu par blog_graphique sans le retoucher.` };
        }
      }
      if (tag === "img" && attr.name === "src" && !isForneriaMedia(value)) {
        return {
          error: `L'image « ${value} » n'est pas hébergée par Forneria : un lien externe casse à la première rotation du site. Passe-la d'abord par blog_importer_image, puis reprends l'URL rendue.`,
        };
      }
      rendered.push(`${attr.name}="${escapeHtmlAttr(value)}"`);
    }

    if (tag === "img" && !rendered.some((a) => a.startsWith("src="))) {
      return { error: "Une image sans src : donne l'URL rendue par blog_importer_image." };
    }

    if (VOID_TAGS.has(tag)) {
      out += `<${tag}${rendered.length ? ` ${rendered.join(" ")}` : ""}>`;
      continue;
    }
    open.push(tag);
    out += `<${tag}${rendered.length ? ` ${rendered.join(" ")}` : ""}>`;
  }
  out += html.slice(cursor);

  // Ce qui reste ouvert se ferme dans l'ordre inverse : TipTap le ferait de
  // toute façon, autant que ce soit écrit une fois pour toutes en base.
  for (let i = open.length - 1; i >= 0; i--) out += `</${open[i]}>`;

  return { html: out.replace(/[ \t]+\n/g, "\n").trim() };
}
