/**
 * Forneria — le nettoyage des SVG d'article (schémas, diagrammes, graphiques).
 *
 * POURQUOI DU SVG : Claude Desktop ne sait pas produire un binaire, mais il
 * écrit du SVG en texte, et très bien. C'est donc le format naturel pour
 * qu'un schéma naisse dans une conversation et finisse dans un article. Il a
 * en prime les qualités qu'une capture n'a pas : net à tout zoom, quelques
 * kilo-octets, et son texte reste du texte.
 *
 * POURQUOI IL EST NETTOYÉ : le corps de l'article est injecté tel quel dans la
 * page publique. Un SVG chargé via <img src> s'exécute déjà en mode restreint
 * (ni script, ni requête sortante) — mais le même fichier ouvert directement
 * dans un onglet, lui, n'a pas ce garde-fou. On ne stocke donc que du SVG dont
 * on a vérifié le vocabulaire, plutôt que de compter sur le mode de chargement.
 *
 * Comme blog-html.ts, deux registres : on retire en silence ce qui ne porte
 * pas de sens, et on refuse en nommant le fautif ce qui en porte. Module pur,
 * ni "use client" ni server-only.
 */

/** Le vocabulaire de dessin. Tout ce qui anime, navigue ou charge est dehors. */
const SVG_TAGS = new Set([
  "svg",
  "g",
  "defs",
  "title",
  "desc",
  "style",
  "path",
  "rect",
  "circle",
  "ellipse",
  "line",
  "polyline",
  "polygon",
  "text",
  "tspan",
  "use",
  "symbol",
  "marker",
  "linearGradient",
  "radialGradient",
  "stop",
  "clipPath",
  "mask",
  "pattern",
]);

/** Nommées pour que le message d'erreur explique, au lieu de lister. */
const REFUSED: Record<string, string> = {
  script: "du JavaScript n'a rien à faire dans un schéma",
  foreignobject: "<foreignObject> réintroduit du HTML arbitraire dans l'image",
  image: "une image imbriquée pointerait hors du stockage Forneria",
  a: "un lien dans un SVG ne fonctionne pas quand il est chargé en <img>",
  iframe: "une iframe n'a rien à faire dans un schéma",
  object: "un <object> n'a rien à faire dans un schéma",
  embed: "un <embed> n'a rien à faire dans un schéma",
  animate: "les animations SMIL ne sont pas rendues partout — préfère un schéma fixe",
  animatetransform: "les animations SMIL ne sont pas rendues partout — préfère un schéma fixe",
  animatemotion: "les animations SMIL ne sont pas rendues partout — préfère un schéma fixe",
  set: "les animations SMIL ne sont pas rendues partout — préfère un schéma fixe",
};

const SVG_NS = "http://www.w3.org/2000/svg";

export type BlogSvgResult = { svg: string } | { error: string };

/** Les dimensions déclarées, pour dimensionner un rendu raster. */
export function svgViewport(svg: string): { width: number; height: number } | null {
  const box = /viewBox\s*=\s*["']\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)\s*["']/i.exec(svg);
  if (box) {
    const width = Number(box[1]);
    const height = Number(box[2]);
    if (width > 0 && height > 0) return { width, height };
  }
  const w = /\bwidth\s*=\s*["']\s*([\d.]+)/i.exec(svg);
  const h = /\bheight\s*=\s*["']\s*([\d.]+)/i.exec(svg);
  if (w && h && Number(w[1]) > 0 && Number(h[1]) > 0) return { width: Number(w[1]), height: Number(h[1]) };
  return null;
}

/**
 * Valide et normalise un SVG écrit à la main. Renvoie `{ error }` avec un
 * message qui dit quoi corriger dès qu'une balise ou un attribut porteur de
 * sens sort du vocabulaire.
 */
export function normalizeBlogSvg(input: string): BlogSvgResult {
  const raw = input.trim().replace(/<!--[\s\S]*?-->/g, "");
  if (!raw) return { error: "Le SVG est vide." };

  // Prologue XML et doctype : légitimes dans un fichier, inutiles ici.
  const body = raw.replace(/<\?xml[^>]*\?>/gi, "").replace(/<!DOCTYPE[^>]*>/gi, "").trim();
  if (!/^<svg[\s>]/i.test(body)) return { error: "Le contenu doit commencer par une balise <svg>." };

  let out = "";
  let cursor = 0;
  const tagRe = /<\/?([a-zA-Z][a-zA-Z0-9:-]*)((?:[^>"']|"[^"]*"|'[^']*')*?)(\/?)>/g;
  let m: RegExpExecArray | null;

  while ((m = tagRe.exec(body))) {
    out += body.slice(cursor, m.index);
    cursor = m.index + m[0].length;

    const rawName = m[1];
    const lower = rawName.toLowerCase();
    const closing = m[0].startsWith("</");
    const selfClosing = m[3] === "/";

    const refusal = REFUSED[lower];
    if (refusal) return { error: `<${rawName}> est refusé : ${refusal}.` };

    // La casse compte en SVG (linearGradient, clipPath) : on cherche le nom
    // canonique plutôt que d'imposer le minuscule.
    const canonical = [...SVG_TAGS].find((t) => t.toLowerCase() === lower);
    if (!canonical) {
      return {
        error: `<${rawName}> ne fait pas partie du vocabulaire de dessin accepté. Utilise les formes de base (path, rect, circle, line, polygon, text, g) et les dégradés.`,
      };
    }

    if (closing) {
      out += `</${canonical}>`;
      continue;
    }

    const attrs: string[] = [];
    const attrRe = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*("([^"]*)"|'([^']*)'|([^\s"'>/]+))/g;
    let a: RegExpExecArray | null;
    while ((a = attrRe.exec(m[2]))) {
      const name = a[1];
      const value = a[3] ?? a[4] ?? a[5] ?? "";
      const low = name.toLowerCase();

      if (low.startsWith("on")) {
        return { error: `L'attribut ${name} exécuterait du code : retire-le.` };
      }
      if (low === "href" || low === "xlink:href") {
        // Seule la référence interne (<use href="#id">) a un sens ici.
        if (!value.trim().startsWith("#")) {
          return { error: `${name}="${value}" pointe hors du fichier : seules les références internes (#identifiant) sont acceptées.` };
        }
      }
      if (/javascript:/i.test(value)) {
        return { error: `L'attribut ${name} contient « javascript: » : retire-le.` };
      }
      attrs.push(`${name}="${value.replace(/"/g, "&quot;")}"`);
    }

    if (canonical === "style" || lower === "style") {
      // <style> est du CSS, inoffensif dans une image — mais il ne doit rien
      // aller chercher au-dehors.
      const close = body.indexOf("</style", cursor);
      const css = close === -1 ? body.slice(cursor) : body.slice(cursor, close);
      if (/@import|url\s*\(\s*['"]?https?:/i.test(css)) {
        return { error: "Le <style> du SVG charge une ressource externe : mets les couleurs et les polices en clair." };
      }
    }

    out += `<${canonical}${attrs.length ? ` ${attrs.join(" ")}` : ""}${selfClosing ? "/" : ""}>`;
  }
  out += body.slice(cursor);

  if (!/<svg[^>]*\bxmlns\s*=/i.test(out)) {
    out = out.replace(/<svg/i, `<svg xmlns="${SVG_NS}"`);
  }
  if (!svgViewport(out)) {
    return { error: "Le <svg> doit porter un viewBox (ou width et height) : sans dimensions, il ne s'affiche pas." };
  }
  return { svg: out };
}
