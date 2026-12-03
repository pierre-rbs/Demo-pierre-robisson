/**
 * Forneria — le HTML d'un message du forum des pizzaiolos.
 *
 * POURQUOI CE MODULE EXISTE : sur le blog, seul l'admin plateforme écrit, et
 * blog-html.ts REFUSE ce qui sort du vocabulaire pour qu'il corrige. Ici,
 * c'est n'importe quel pizzaiolo inscrit qui écrit, et son message est rendu
 * tel quel dans la page publique de tous les autres. La question n'est plus
 * la fidélité mais la sécurité : rien de ce qui entre ne doit pouvoir exécuter
 * du script, charger une ressource étrangère ou casser la page.
 *
 * Le parti pris est le mode STRIP : on ne refuse jamais un message pour ce
 * qu'il contient (seulement trop long ou vide), on garde le texte et on laisse
 * tomber ce qu'on ne sait pas rendre. Un pizzaiolo qui colle un morceau de
 * Word ou d'une page web ne doit pas se voir opposer une erreur sur une balise
 * dont il ignore l'existence : son texte passe, la mise en page étrangère
 * tombe. La liste blanche est la seule règle qui compte : une balise hors
 * FORUM_TAGS n'est JAMAIS émise, quelle que soit la forme qu'elle prend en
 * entrée — le retrait préalable des <script>, <style>… ne fait qu'en effacer
 * le contenu, ce n'est pas lui qui protège.
 *
 * Deux garanties portent tout le reste :
 * — ce qui sort est idempotent : sanitize(sanitize(x)) === sanitize(x). On
 *   peut donc repasser un message enregistré par la même porte (édition,
 *   citation, migration) sans qu'il dérive à chaque passage ;
 * — ce qui sort est du HTML bien formé : balises fermées dans l'ordre, jamais
 *   un bloc dans un paragraphe, le texte libre toujours dans un <p>. La page
 *   publique n'a plus rien à deviner.
 *
 * Module pur, ni "use client" ni server-only : l'aperçu dans le navigateur et
 * l'action serveur passent par le même code, donc voient la même chose.
 */

import { escapeHtmlAttr, isForneriaMedia, isSafeHref } from "./blog-html";

/** Ce que le forum sait rendre : de la prose, des listes, une citation, un
 *  lien, une image, du code. Pas de titre — un message n'est pas un article —,
 *  pas de tableau, pas de figure. */
export const FORUM_TAGS = [
  "p",
  "br",
  "strong",
  "em",
  "s",
  "u",
  "code",
  "pre",
  "ul",
  "ol",
  "li",
  "blockquote",
  "a",
  "img",
  "hr",
] as const;

export type ForumTag = (typeof FORUM_TAGS)[number];

/** Au-delà, ce n'est plus un message ; et la forme enregistrée doit passer la
 *  même porte que l'entrée, donc la limite s'applique aussi à la sortie. */
export const FORUM_HTML_MAX = 40_000;

/** Six photos, c'est déjà un reportage. Au-delà, c'est du poids pour rien. */
export const FORUM_MAX_IMAGES = 6;

export type ForumHtmlResult = { html: string; text: string } | { error: string };

const TOO_LONG = "Message trop long (40 000 caractères au maximum).";
const EMPTY = "Le message est vide.";

/** Une description d'image plus longue que ça n'en est plus une. */
const ALT_MAX = 200;

/** Au-delà, l'imbrication n'est plus de la mise en forme mais une attaque
 *  contre la pile d'appels du rendu. */
const MAX_DEPTH = 32;

/** Retirées AVEC leur contenu : ce qu'elles renferment n'est pas du texte pour
 *  un lecteur (du code, une feuille de style, un formulaire, un dessin). */
const DROP_WITH_CONTENT = [
  "script",
  "style",
  "iframe",
  "object",
  "embed",
  "svg",
  "math",
  "form",
  "input",
  "button",
  "textarea",
  "select",
  "link",
  "meta",
  "base",
  "template",
  "noscript",
  "title",
  "head",
];

/** Les vieilles graphies que les éditeurs produisent encore, ramenées à une
 *  seule forme : la comparaison de deux messages ne doit pas dépendre de
 *  l'éditeur qui les a écrits. */
const ALIASES: Record<string, string> = { b: "strong", i: "em", del: "s", strike: "s" };

const INLINE = new Set(["strong", "em", "s", "u", "code", "a"]);
/** Les blocs qui ne contiennent que de l'inline : un bloc qui s'ouvre dedans
 *  les ferme d'abord, comme le fait le navigateur avec un <p>. */
const PARAGRAPHS = new Set(["p", "pre"]);
const LISTS = new Set(["ul", "ol"]);
const BLOCKS = new Set(["p", "pre", "ul", "ol", "blockquote"]);

/** Les blocs qu'on ne rend pas mais qui SÉPARAIENT quelque chose : deux <div>
 *  collés à la suite sont deux lignes, pas un mot. La balise tombe, la
 *  rupture reste. */
const BREAKS = new Set([
  "div",
  "section",
  "article",
  "aside",
  "header",
  "footer",
  "nav",
  "main",
  "address",
  "center",
  "table",
  "thead",
  "tbody",
  "tfoot",
  "tr",
  "td",
  "th",
  "caption",
  "colgroup",
  "col",
  "dl",
  "dt",
  "dd",
  "figure",
  "figcaption",
  "details",
  "summary",
  "fieldset",
  "legend",
  "hgroup",
  "body",
  "html",
]);

/** Le motif des attributs d'une balise, guillemets compris : un « > » entre
 *  guillemets ne ferme pas la balise, ni pour nous ni pour le navigateur. */
const ATTRS = `(?:[^>"']|"[^"]*"|'[^']*')*`;

const DANGEROUS = DROP_WITH_CONTENT.map((tag) => ({
  // Un <script> jamais fermé avale la fin du document chez le navigateur :
  // on fait pareil pour script et style, dont le contenu n'est jamais de la
  // prose. Pour les autres, une balise orpheline tombe seule et son contenu
  // — qui peut être du texte — reste.
  withContent: new RegExp(
    tag === "script" || tag === "style"
      ? `<${tag}(?=[\\s/>])${ATTRS}>[\\s\\S]*?(?:</${tag}\\s*>|$)`
      : `<${tag}(?=[\\s/>])${ATTRS}>[\\s\\S]*?</${tag}\\s*>`,
    "gi",
  ),
  orphan: new RegExp(`</?${tag}(?=[\\s/>])${ATTRS}>`, "gi"),
}));

// ---------------------------------------------------------------------------
// Les entités : ce qu'un texte DIT, et comment on le réécrit.
// ---------------------------------------------------------------------------

const fromCodePoint = (n: number) =>
  n > 0 && n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : "�";

/** Ce qu'un attribut ou un texte dit vraiment. On décode plus que
 *  decodeHtmlAttr (entités numériques, &nbsp;) parce que la vérification d'un
 *  href doit porter sur ce que le navigateur verra : « &#106;avascript: » est
 *  « javascript: ». Le « &amp; » se décode en dernier, sinon « &amp;lt; »
 *  deviendrait « < » alors qu'il dit « &lt; ». */
function decodeEntities(raw: string): string {
  return raw
    .replace(/&nbsp;|&#160;|&#xa0;/gi, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d{1,7});/g, (_, d: string) => fromCodePoint(Number(d)))
    .replace(/&#x([0-9a-f]{1,6});/gi, (_, h: string) => fromCodePoint(parseInt(h, 16)))
    .replace(/&amp;/g, "&");
}

/** Un texte tel qu'il s'écrit dans le HTML rendu. Les entités déjà écrites
 *  restent des entités (sinon « &amp; » redoublerait à chaque passage) ; un
 *  « & » nu, un « < » ou un « > » perdus deviennent des entités — c'est ce qui
 *  garantit qu'aucun morceau de texte ne redevient une balise. */
function escapeText(raw: string): string {
  return raw
    .replace(/&(?!(?:[a-zA-Z][a-zA-Z0-9]{0,31}|#\d{1,7}|#x[0-9a-f]{1,6});)/gi, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

/** Du blanc, y compris les espaces insécables que Word sème partout. */
const isBlank = (raw: string) => raw.replace(/&nbsp;|&#160;|&#xa0;/gi, " ").trim() === "";

/** Coupe à n caractères SANS casser une paire de substitution : un emoji
 *  tronché en son milieu est un texte que Postgres refuse d'enregistrer. */
function clip(value: string, max: number): string {
  const chars = Array.from(value);
  return chars.length <= max ? value : chars.slice(0, max).join("");
}

/** Les attributs d'une balise ouvrante, dans l'ordre : le navigateur ne
 *  retient que la première occurrence d'un nom, nous aussi. */
function parseAttrs(raw: string): { name: string; value: string }[] {
  const out: { name: string; value: string }[] = [];
  const re = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*("([^"]*)"|'([^']*)'|([^\s"'>]+))/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(raw))) {
    out.push({ name: m[1].toLowerCase(), value: m[3] ?? m[4] ?? m[5] ?? "" });
  }
  return out;
}

/** Les attributs rendus d'un <a>, ou null si le lien doit tomber (le texte
 *  reste). La sûreté se juge sur la valeur DÉCODÉE, et c'est cette même
 *  valeur, ré-échappée, qui est émise : le navigateur verra exactement ce
 *  qui a été vérifié. */
function linkAttrs(raw: string): string | null {
  const href = parseAttrs(raw).find((a) => a.name === "href");
  if (!href) return null;
  const value = decodeEntities(href.value).trim();
  if (!isSafeHref(value)) return null;
  // Un lien interne (/forum/…, #ancre) ne mérite ni nofollow ni noopener.
  // « //hôte » et « /\hôte » sont des liens externes déguisés : le navigateur
  // y lit un autre domaine.
  const internal = /^(#|\/(?![/\\]))/.test(value);
  return ` href="${escapeHtmlAttr(value)}"${internal ? "" : ' rel="nofollow ugc noopener"'}`;
}

/** Les attributs rendus d'une <img>, ou null si elle doit tomber. Seul le
 *  stockage Forneria est accepté : une image étrangère, c'est un pixel qui
 *  trace les lecteurs et une page qui casse quand l'hôte disparaît. */
function imgAttrs(raw: string): string | null {
  const attrs = parseAttrs(raw);
  const src = attrs.find((a) => a.name === "src");
  if (!src) return null;
  const url = decodeEntities(src.value).trim();
  if (!isForneriaMedia(url)) return null;
  const alt = clip(decodeEntities(attrs.find((a) => a.name === "alt")?.value ?? "").replace(/\s+/g, " ").trim(), ALT_MAX);
  return ` src="${escapeHtmlAttr(url)}" alt="${escapeHtmlAttr(alt)}" loading="lazy"`;
}

// ---------------------------------------------------------------------------
// L'arbre : on ne réécrit pas le HTML au fil de l'eau, on le reconstruit.
// C'est ce qui permet de fermer proprement, d'envelopper le texte libre et
// de juger un bloc vide APRÈS avoir vu tout ce qu'il contient.
// ---------------------------------------------------------------------------

type TextNode = { kind: "text"; value: string };
type VoidNode = { kind: "void"; tag: "br" | "hr" | "img"; attrs: string };
type ElNode = { kind: "el"; tag: string; name: string; attrs: string; children: Node[] };
type Node = TextNode | VoidNode | ElNode;

/** Ce qui précède l'analyse : commentaires, déclarations et éléments dont le
 *  contenu n'est pas du texte. Répété jusqu'au point fixe parce que retirer
 *  « <script></script> » de « <scr<script></script>ipt> » en fabrique un
 *  nouveau — et même si l'analyse le ferait tomber ensuite, autant que son
 *  contenu ne ressorte pas comme du texte. */
function stripDangerous(input: string): string {
  let html = input
    .replace(/\r\n?/g, "\n")
    .replace(/\0/g, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    // Un commentaire jamais fermé avale la fin du document chez le navigateur.
    .replace(/<!--[\s\S]*$/, "")
    // <!DOCTYPE>, <![CDATA[, <?xml ?>, </> : le navigateur en fait un « faux
    // commentaire » jusqu'au premier « > » ; on ne laisse pas traîner un texte
    // que lui n'afficherait pas.
    .replace(/<[!?][^>]*>/g, "")
    .replace(/<\/(?![a-zA-Z])[^>]*>/g, "");
  // Les orphelines ne tombent qu'une fois qu'aucun retrait avec contenu ne
  // change plus rien : retirer « <input> » de « <scr<input>ipt> » fabrique
  // un <script> qu'il faut revoir AVEC son contenu, pas balise par balise.
  for (;;) {
    const start = html;
    for (const { withContent } of DANGEROUS) html = html.replace(withContent, "");
    if (html !== start) continue;
    for (const { orphan } of DANGEROUS) html = html.replace(orphan, "");
    if (html === start) return html;
  }
}

function parse(html: string): ElNode {
  const root: ElNode = { kind: "el", tag: "#root", name: "#root", attrs: "", children: [] };
  const stack: ElNode[] = [root];
  let images = 0;

  const top = () => stack[stack.length - 1];
  const make = (tag: string, name = tag, attrs = ""): ElNode => ({ kind: "el", tag, name, attrs, children: [] });
  const push = (node: ElNode): boolean => {
    if (stack.length > MAX_DEPTH) return false;
    top().children.push(node);
    stack.push(node);
    return true;
  };
  const append = (node: TextNode | VoidNode) => {
    const kids = top().children;
    const last = kids[kids.length - 1];
    if (node.kind === "text" && last?.kind === "text") last.value += node.value;
    else kids.push(node);
  };

  // Le <strong> d'un ancien titre porte un nom que le HTML source ne peut pas
  // écrire (« \0h2 ») : ni un </strong> ni une réouverture ne le concernent.
  const isReopenable = (e: ElNode) => INLINE.has(e.tag) && e.name === e.tag;

  /** Les balises en ligne ouvertes au sommet de la pile — celles qu'un bloc
   *  qui s'ouvre ou se ferme doit rouvrir de l'autre côté, comme le fait le
   *  navigateur avec ses « active formatting elements » : dans
   *  <strong>a<p>b</p>c</strong>, b et c sont en gras. */
  const trailingInlines = (): ElNode[] => {
    let i = stack.length;
    while (i > 1 && isReopenable(stack[i - 1])) i--;
    return stack.slice(i);
  };

  /** Le texte libre a toujours un bloc : un <p> à la racine, un <li> dans
   *  une liste. C'est ce qui rend le HTML enregistré prévisible. */
  const ensureInlineContext = () => {
    const t = top();
    if (t.tag === "#root") push(make("p"));
    else if (LISTS.has(t.tag)) push(make("li"));
  };
  const ensureListItem = () => {
    if (LISTS.has(top().tag)) push(make("li"));
  };
  const reopen = (list: ElNode[]) => {
    if (list.length === 0) return;
    ensureInlineContext();
    for (const e of list) push(make(e.tag, e.name, e.attrs));
  };

  /** Ferme le paragraphe courant (et l'inline qu'il contient) parce qu'un
   *  bloc va s'ouvrir ; rend l'inline à rouvrir dedans. */
  const leaveParagraph = (): ElNode[] => {
    const run = trailingInlines();
    while (stack.length > 1 && INLINE.has(top().tag)) stack.pop();
    if (stack.length > 1 && PARAGRAPHS.has(top().tag)) stack.pop();
    return run;
  };

  /** Ferme tout jusqu'à la liste la plus proche parce qu'un <li> s'ouvre —
   *  y compris un <li> ou une citation restés ouverts — ; null s'il n'y a pas
   *  de liste, auquel cas ce <li> n'en est pas un. */
  const leaveListItem = (): ElNode[] | null => {
    let listIdx = -1;
    for (let i = stack.length - 1; i > 0; i--) {
      if (LISTS.has(stack[i].tag)) {
        listIdx = i;
        break;
      }
    }
    if (listIdx === -1) return null;
    const run = trailingInlines();
    stack.length = listIdx + 1;
    return run;
  };

  /** La rupture d'un bloc qu'on ne rend pas (div, td, li orphelin…) : à la
   *  racine, le prochain texte ouvrira son propre <p> ; dans une citation ou
   *  un item, un <br> garde les deux morceaux sur deux lignes. */
  const softBreak = () => {
    const run = leaveParagraph();
    const t = top();
    if (t.tag !== "#root" && !LISTS.has(t.tag)) {
      const last = t.children[t.children.length - 1];
      const inlineBefore =
        last !== undefined &&
        (last.kind === "el" ? INLINE.has(last.tag) : last.kind === "text" ? !isBlank(last.value) : last.tag === "img");
      if (inlineBefore) append({ kind: "void", tag: "br", attrs: "" });
    }
    reopen(run);
  };

  const openTag = (raw: string, attrsRaw: string) => {
    const tag = ALIASES[raw] ?? raw;

    // Un titre dans un message, c'est un paragraphe en gras : lisible, sans
    // casser la hiérarchie de la page qui a déjà son <h1> et ses <h2>.
    if (/^h[1-6]$/.test(tag)) {
      const run = leaveParagraph();
      ensureListItem();
      if (!push(make("p", tag))) return;
      push(make("strong", "\0" + tag));
      reopen(run);
      return;
    }
    if (tag === "li") {
      const run = leaveListItem();
      if (run === null) {
        softBreak();
        return;
      }
      if (push(make("li"))) reopen(run);
      return;
    }
    if (tag === "hr") {
      const run = leaveParagraph();
      ensureListItem();
      append({ kind: "void", tag: "hr", attrs: "" });
      reopen(run);
      return;
    }
    if (tag === "br") {
      ensureInlineContext();
      append({ kind: "void", tag: "br", attrs: "" });
      return;
    }
    if (tag === "img") {
      const attrs = imgAttrs(attrsRaw);
      if (attrs === null || images >= FORUM_MAX_IMAGES) return;
      images++;
      ensureInlineContext();
      append({ kind: "void", tag: "img", attrs });
      return;
    }
    if (tag === "a") {
      const attrs = linkAttrs(attrsRaw);
      if (attrs === null) return;
      ensureInlineContext();
      // Un lien ne s'imbrique pas dans un lien : le nouveau ferme l'ancien,
      // comme le ferait le navigateur.
      const run = trailingInlines();
      const previous = run.findIndex((e) => e.tag === "a");
      if (previous !== -1) {
        stack.length -= run.length - previous;
        reopen(run.slice(previous + 1));
      }
      push(make("a", "a", attrs));
      return;
    }
    if (INLINE.has(tag)) {
      ensureInlineContext();
      push(make(tag));
      return;
    }
    if (BLOCKS.has(tag)) {
      const run = leaveParagraph();
      ensureListItem();
      // Dans une liste, l'inline ne rouvre pas : il n'y a pas de texte
      // entre <ul> et son premier <li>.
      if (push(make(tag)) && !LISTS.has(tag)) reopen(run);
      return;
    }
    if (BREAKS.has(tag)) softBreak();
    // Le reste (span, font, sub…) : la balise tombe, son texte reste.
  };

  const closeTag = (raw: string) => {
    const name = ALIASES[raw] ?? raw;
    let idx = -1;
    for (let i = stack.length - 1; i > 0; i--) {
      if (stack[i].name === name) {
        idx = i;
        break;
      }
    }
    if (idx === -1) {
      // Une fermeture orpheline d'un bloc de mise en page sépare autant que
      // son ouverture ; les autres tombent.
      if (BREAKS.has(name) || name === "li") softBreak();
      return;
    }
    const run = trailingInlines();
    const base = stack.length - run.length;
    const above = run.filter((_, i) => base + i > idx);
    stack.length = idx;
    reopen(above);
  };

  const text = (raw: string) => {
    if (raw === "") return;
    const t = top();
    if (t.tag === "#root" || LISTS.has(t.tag)) {
      // Le blanc entre deux blocs ne dit rien ; un texte, lui, ouvre son bloc.
      if (isBlank(raw)) return;
      ensureInlineContext();
    }
    append({ kind: "text", value: raw });
  };

  const tagRe = /<\/?([a-zA-Z][a-zA-Z0-9]*)((?:[^>"']|"[^"]*"|'[^']*')*)>/g;
  let cursor = 0;
  let m: RegExpExecArray | null;
  while ((m = tagRe.exec(html))) {
    text(html.slice(cursor, m.index));
    cursor = m.index + m[0].length;
    const tag = m[1].toLowerCase();
    if (m[0].startsWith("</")) closeTag(tag);
    else openTag(tag, m[2]);
  }
  text(html.slice(cursor));

  return root;
}

// ---------------------------------------------------------------------------
// Le nettoyage : ce qui ne se voit pas ne s'enregistre pas.
// ---------------------------------------------------------------------------

/** Un nœud qui montre quelque chose : du texte, une image, un filet. Un <br>
 *  seul ou du blanc, non. */
function hasContent(n: Node): boolean {
  if (n.kind === "text") return !isBlank(n.value);
  if (n.kind === "void") return n.tag !== "br";
  return n.children.some(hasContent);
}

/** Normalise un élément et sa descendance, en place : blanc replié (sauf
 *  dans <pre>), texte adjacent fusionné, éléments vides retirés — un bloc
 *  vide tombe, une balise en ligne vide s'efface autour de ce qu'elle
 *  contenait (des <br>, du blanc), que le bloc jugera à son tour. */
function clean(node: ElNode, inheritedPre: boolean): void {
  const pre = inheritedPre || node.tag === "pre";
  const kept: Node[] = [];
  const keep = (n: Node) => {
    const last = kept[kept.length - 1];
    if (n.kind === "text" && last?.kind === "text") last.value += n.value;
    else kept.push(n);
  };
  for (const child of node.children) {
    if (child.kind !== "el") {
      keep(child);
      continue;
    }
    clean(child, pre);
    if (hasContent(child)) keep(child);
    else if (INLINE.has(child.tag)) child.children.forEach(keep);
  }
  node.children = kept;
  if (pre) return;
  for (const c of kept) if (c.kind === "text") c.value = c.value.replace(/\s+/g, " ");
  if (!INLINE.has(node.tag)) trimBlock(node);
}

/** Le bord d'un bloc : le blanc collé à une frontière tombe, un <br> n'y
 *  survit pas, et une rafale de <br> se limite à deux — une ligne vide,
 *  jamais dix. Les frontières sont le début et la fin du bloc, un bloc
 *  enfant, un <hr> et un <br> ; l'inline (strong, a…) est transparent. */
function trimBlock(block: ElNode): void {
  const seq: (TextNode | VoidNode | null)[] = [];
  const walk = (el: ElNode) => {
    for (const c of el.children) {
      if (c.kind === "el") {
        if (INLINE.has(c.tag)) walk(c);
        else seq.push(null);
      } else seq.push(c.kind === "void" && c.tag === "hr" ? null : c);
    }
  };
  walk(block);

  // À l'aller : le blanc en tête tombe au bord d'une frontière, et aussi
  // quand le texte précédent finit déjà par un blanc — « a </strong> b »
  // n'a qu'un espace, même s'il enjambe une balise.
  let edge = true;
  let afterSpace = false;
  for (const x of seq) {
    if (x === null || (x.kind === "void" && x.tag === "br")) {
      edge = true;
      afterSpace = false;
      continue;
    }
    if (x.kind === "text") {
      if (edge || afterSpace) x.value = x.value.replace(/^\s+/, "");
      if (x.value !== "") {
        edge = false;
        afterSpace = /\s$/.test(x.value);
      }
    } else {
      edge = false;
      afterSpace = false;
    }
  }
  edge = true;
  for (let i = seq.length - 1; i >= 0; i--) {
    const x = seq[i];
    if (x === null || (x.kind === "void" && x.tag === "br")) {
      edge = true;
      continue;
    }
    if (x.kind === "text") {
      if (edge) x.value = x.value.replace(/\s+$/, "");
      if (x.value !== "") edge = false;
    } else edge = false;
  }

  const dead = new Set<Node>();
  const live = seq.filter((x) => x === null || x.kind !== "text" || x.value !== "");
  let before = false;
  let run = 0;
  for (const x of live) {
    if (x === null) {
      before = false;
      run = 0;
      continue;
    }
    if (x.kind === "void" && x.tag === "br") {
      run++;
      if (!before || run > 2) dead.add(x);
      continue;
    }
    before = true;
    run = 0;
  }
  let after = false;
  for (let i = live.length - 1; i >= 0; i--) {
    const x = live[i];
    if (x === null) {
      after = false;
      continue;
    }
    if (x.kind === "void" && x.tag === "br") {
      if (!after) dead.add(x);
      continue;
    }
    after = true;
  }
  sweep(block, dead);
}

function sweep(el: ElNode, dead: Set<Node>): void {
  el.children = el.children.filter((c) => !dead.has(c) && !(c.kind === "text" && c.value === ""));
  for (const c of el.children) if (c.kind === "el" && INLINE.has(c.tag)) sweep(c, dead);
}

// ---------------------------------------------------------------------------
// Le rendu : le HTML enregistré, et le texte nu qui sert aux extraits.
// ---------------------------------------------------------------------------

function render(n: Node): string {
  if (n.kind === "text") return escapeText(n.value);
  if (n.kind === "void") return `<${n.tag}${n.attrs}>`;
  const inner = n.children.map(render).join("");
  return n.tag === "#root" ? inner : `<${n.tag}${n.attrs}>${inner}</${n.tag}>`;
}

/** Le texte nu, avec un espace là où un bloc ou un saut séparait deux mots :
 *  « <p>a</p><p>b</p> » dit « a b », pas « ab ». */
function plainText(n: Node): string {
  if (n.kind === "text") return decodeEntities(n.value);
  if (n.kind === "void") return n.tag === "img" ? "" : " ";
  const inner = n.children.map(plainText).join("");
  return INLINE.has(n.tag) || n.tag === "#root" ? inner : ` ${inner} `;
}

function countImages(n: Node): number {
  if (n.kind === "void") return n.tag === "img" ? 1 : 0;
  if (n.kind === "text") return 0;
  return n.children.reduce((sum, c) => sum + countImages(c), 0);
}

/**
 * Rend un message du forum sûr et normalisé. Ne refuse que ce qui est trop
 * long ou vide ; tout le reste passe, débarrassé de ce que le forum ne rend
 * pas. Le `html` rendu est stable — le repasser ici le rend à l'identique —
 * et le `text` est ce qu'un lecteur lirait, pour l'extrait et la recherche.
 */
export function sanitizeForumHtml(input: string): ForumHtmlResult {
  if (input.length > FORUM_HTML_MAX) return { error: TOO_LONG };

  const root = parse(stripDangerous(input));
  clean(root, false);
  const html = render(root);

  // La forme enregistrée doit repasser la même porte : un message dont la
  // normalisation gonfle au-delà de la limite (des milliers de liens, chacun
  // avec son rel) ne serait plus rééditable.
  if (html.length > FORUM_HTML_MAX) return { error: TOO_LONG };

  const text = plainText(root).replace(/\s+/g, " ").trim();
  if (text.length < 2 && countImages(root) === 0) return { error: EMPTY };

  return { html, text };
}

/**
 * Un extrait de texte nu coupé sur un mot, avec « … » s'il a été tronqué.
 * Compte en caractères, pas en unités UTF-16 : un emoji ne se coupe pas.
 */
export function forumExcerpt(text: string, max = 160): string {
  const chars = Array.from(text);
  if (chars.length <= max) return text;
  let cut = chars.slice(0, max).join("");
  // Si la coupe tombe déjà sur la fin d'un mot, on la garde ; sinon on
  // recule au dernier espace — sauf s'il est dans la première moitié, où
  // mieux vaut un mot tronqué qu'un extrait de trois lettres.
  if (!/[\s,;:.!?…–—-]/.test(chars[max])) {
    const space = cut.lastIndexOf(" ");
    if (space > max / 2) cut = cut.slice(0, space);
  }
  return cut.replace(/[\s,;:–—-]+$/, "") + "…";
}

/**
 * Le bloc de citation qu'on place en tête d'une réponse : l'auteur cité en
 * lien, puis son texte tronqué. Tout est échappé, et le lien n'est jamais
 * qu'un chemin interne — un href étranger retombe sur « # » plutôt que de
 * laisser passer une erreur d'appel. Le résultat repasse tel quel par
 * sanitizeForumHtml.
 */
export function quoteHtml(q: { username: string; href: string; text: string }): string {
  const href = /^\/(?![/\\])/.test(q.href) ? q.href : "#";
  const text = forumExcerpt(q.text.replace(/\s+/g, " ").trim(), 280);
  return `<blockquote><p><a href="${escapeHtmlAttr(href)}">@${escapeHtmlAttr(q.username)}</a> : ${escapeHtmlAttr(text)}</p></blockquote>`;
}
