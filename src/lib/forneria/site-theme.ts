/**
 * Forneria — thème sur-mesure de la vitrine (colonne `pizzeria.site_theme`).
 *
 * Le sur-mesure est une PRESTATION : Forneria écrit ce JSON à la main après
 * avoir dessiné le site du client. Il ne vit que dans la couche de rendu de la
 * vitrine — aucune requête métier, aucune action, aucune route API ne le lit.
 * Le backend reste donc strictement commun à tous les tenants.
 *
 * Trois leviers, par ordre de puissance réelle :
 *
 * 1. `tokens` — surcharges de variables CSS posées sur le wrapper <Page>.
 *    C'est LE levier : la vitrine est écrite en styles inline consommant des
 *    var(--…), donc tout le sous-arbre suit immédiatement.
 * 2. `sections` — variante de mise en page par zone, dans un registre fermé.
 *    La première valeur de chaque liste est l'existant, rendu à l'identique.
 * 3. `css` — échappatoire scopée. Attention : un style inline gagne toujours
 *    sur une règle de feuille de style, donc l'essentiel du CSS libre doit
 *    viser les pseudo-éléments, les fonds décoratifs, les media queries et les
 *    rares blocs à className (fr-upsell-card, forn-nudge…), ou porter
 *    `!important`.
 *
 * Invariant : `{}` (le défaut de la colonne) rend la vitrine à l'octet près
 * comme avant l'introduction du thème — même discipline que `cuisine`.
 *
 * Règle d'écriture : un thème HABILLE les données du site, il ne les remplace
 * jamais. Tout ce que le pizzaiolo règle dans son dashboard (photos de Mes
 * pages, logo, textes, couleurs, police) doit continuer d'agir sur la vitrine :
 * aucune de ces données en dur dans `css` ou `tokens` — la photo d'accueil
 * reste le fond inline du hero (pour la cadrer : masquer ce fond, la reprendre
 * dans un pseudo-élément par `background-image: inherit` + `cover`, jamais une
 * taille forcée sur les deux axes), les couleurs passent par --tomato-* /
 * --amber-* / --basil-*, la police par la colonne `font` plutôt que `font` du
 * thème.
 *
 * Client-safe : la vitrine, PagesClient et l'éditeur admin en ont tous besoin.
 */

/** Zones de la vitrine qui savent se rendre autrement. */
export const SECTION_VARIANTS = {
  topbar: ["classique", "centree"],
  hero: ["classique", "plein-ecran"],
  menu: ["cartes", "liste"],
  footer: ["classique", "minimal"],
} as const;

export type SectionKey = keyof typeof SECTION_VARIANTS;

export const SECTION_KEYS = Object.keys(SECTION_VARIANTS) as SectionKey[];

export type SiteTheme = {
  /** Surcharges de variables CSS, appliquées après les couleurs du tenant. */
  tokens?: Record<string, string>;
  /** Variante de mise en page par zone (registre ci-dessus). */
  sections?: Partial<Record<SectionKey, string>>;
  /** Clé d'une paire de polices de FONTS (theme.ts) — validée à l'usage. */
  font?: string;
  /** CSS libre, scopé au wrapper de la vitrine par scopeCss(). */
  css?: string;
};

/** Nom d'une variable CSS : `--` suivi de lettres, chiffres et tirets. */
const TOKEN_KEY = /^--[a-z0-9-]+$/i;
/** Un dégradé complet tient largement dedans ; au-delà, c'est une erreur. */
const MAX_TOKEN_VALUE = 600;
/** Garde-fou de taille : le CSS libre reste une retouche, pas une feuille. */
const MAX_CSS = 20_000;

/**
 * Lit le jsonb sans jamais throw : une donnée absente, abîmée ou d'une
 * ancienne forme retombe sur `{}` — la vitrine ne casse pas pour un thème.
 */
export function parseSiteTheme(raw: unknown): SiteTheme {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const o = raw as Record<string, unknown>;
  const theme: SiteTheme = {};

  if (o.tokens && typeof o.tokens === "object" && !Array.isArray(o.tokens)) {
    theme.tokens = o.tokens as Record<string, string>;
  }

  if (o.sections && typeof o.sections === "object" && !Array.isArray(o.sections)) {
    const src = o.sections as Record<string, unknown>;
    const sections: Partial<Record<SectionKey, string>> = {};
    for (const key of SECTION_KEYS) {
      const v = src[key];
      if (typeof v === "string" && (SECTION_VARIANTS[key] as readonly string[]).includes(v)) sections[key] = v;
    }
    if (Object.keys(sections).length > 0) theme.sections = sections;
  }

  if (typeof o.font === "string" && o.font.trim()) theme.font = o.font.trim();
  if (typeof o.css === "string" && o.css.trim()) theme.css = o.css;

  return theme;
}

/**
 * Tokens retenus pour l'objet `style` de <Page>. Le filtrage n'est pas une
 * frontière de sécurité (seule la plateforme écrit la colonne) mais un
 * garde-fou : une clé qui n'est pas une variable CSS ou une valeur qui
 * ressemble à autre chose qu'une valeur est écartée, pas rendue.
 */
export function themeTokens(theme: SiteTheme): Record<string, string> {
  const src = theme.tokens;
  if (!src) return {};
  const out: Record<string, string> = {};
  for (const [key, raw] of Object.entries(src)) {
    if (!TOKEN_KEY.test(key)) continue;
    if (typeof raw !== "string") continue;
    const value = raw.trim();
    if (!value || value.length > MAX_TOKEN_VALUE) continue;
    if (/[<>{};]/.test(value)) continue;
    out[key] = value;
  }
  return out;
}

/** Variante d'une zone ; la première du registre (= l'existant) fait défaut. */
export function sectionVariant<K extends SectionKey>(
  theme: SiteTheme | null | undefined,
  key: K,
): (typeof SECTION_VARIANTS)[K][number] {
  const allowed = SECTION_VARIANTS[key] as readonly string[];
  const v = theme?.sections?.[key];
  return (v && allowed.includes(v) ? v : allowed[0]) as (typeof SECTION_VARIANTS)[K][number];
}

/** Le thème change-t-il quelque chose ? Pilote l'attribut de scope. */
export function hasCustomTheme(theme: SiteTheme | null | undefined): boolean {
  if (!theme) return false;
  return Boolean(
    theme.css ||
      theme.font ||
      (theme.sections && Object.keys(theme.sections).length > 0) ||
      Object.keys(themeTokens(theme)).length > 0,
  );
}

/** Sélecteur de scope posé sur le wrapper <Page> quand un thème est actif. */
export const THEME_SCOPE = "[data-forn-theme]";

/**
 * Confine le CSS libre à la vitrine : chaque sélecteur est préfixé par
 * THEME_SCOPE, `:root` / `html` / `body` et `&` deviennent le scope lui-même.
 * @media / @supports / @layer / @container sont traversés, @keyframes et
 * @font-face passent tels quels (aucun sélecteur à scoper), @import et tout
 * le reste sont écartés.
 *
 * Le `<` est supprimé d'entrée : le résultat est injecté dans un <style> via
 * dangerouslySetInnerHTML, et un `</style>` glissé dedans sortirait du bloc.
 */
export function scopeCss(css: string): string {
  if (typeof css !== "string" || !css.trim()) return "";
  const clean = css
    .replace(/</g, "")
    // Les commentaires partent AVANT le découpage : sans ça, celui qui précède
    // une règle est happé par son sélecteur (`/* … */ h1 { }`) et la règle ne
    // s'applique plus. Le thème est écrit à la main, il en porte toujours.
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .slice(0, MAX_CSS);
  return scopeRules(clean);
}

/** Index de l'accolade fermante correspondant à celle en `open`, ou -1. */
function matchBrace(css: string, open: number): number {
  let depth = 0;
  for (let i = open; i < css.length; i++) {
    if (css[i] === "{") depth++;
    else if (css[i] === "}") {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function scopeRules(css: string): string {
  const out: string[] = [];
  let i = 0;
  while (i < css.length) {
    const open = css.indexOf("{", i);
    if (open === -1) break; // reste sans bloc : rien à rendre
    const prelude = css.slice(i, open).trim();
    const close = matchBrace(css, open);
    if (close === -1) break; // accolade jamais fermée : on s'arrête là
    const body = css.slice(open + 1, close);
    i = close + 1;
    if (!prelude) continue;

    if (prelude.startsWith("@")) {
      const at = prelude.slice(1).split(/[\s({]/, 1)[0].toLowerCase();
      if (at === "media" || at === "supports" || at === "layer" || at === "container") {
        const inner = scopeRules(body);
        if (inner) out.push(`${prelude}{${inner}}`);
      } else if (at === "keyframes" || at === "font-face" || at === "counter-style" || at === "property") {
        out.push(`${prelude}{${body}}`);
      }
      // @import (et tout at-rule inconnu) : écarté.
      continue;
    }

    out.push(`${scopeSelectors(prelude)}{${body}}`);
  }
  return out.join("");
}

/** Découpe sur les virgules de premier niveau (pas celles de :is(), :not()…). */
function splitSelectors(prelude: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < prelude.length; i++) {
    const c = prelude[i];
    if (c === "(" || c === "[") depth++;
    else if (c === ")" || c === "]") depth--;
    else if (c === "," && depth === 0) {
      parts.push(prelude.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(prelude.slice(start));
  return parts.map((p) => p.trim()).filter(Boolean);
}

function scopeSelectors(prelude: string): string {
  return splitSelectors(prelude)
    .map((sel) => {
      if (sel.includes("&")) return sel.replace(/&/g, THEME_SCOPE);
      if (/^(:root|html|body)$/i.test(sel)) return THEME_SCOPE;
      return `${THEME_SCOPE} ${sel}`;
    })
    .join(",");
}
