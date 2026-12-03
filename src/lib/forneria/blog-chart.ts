/**
 * Forneria — les graphiques d'article : un modèle, deux rendus.
 *
 * POURQUOI UN GÉNÉRATEUR plutôt que de laisser Claude dessiner : un blog qui
 * publie vingt articles publie vingt graphiques, et s'ils ne se ressemblent
 * pas, c'est le blog qui a l'air bricolé. Ici Claude ne fournit que des
 * chiffres et un titre ; la palette, la typographie, les axes et les marges
 * sont tenus à un seul endroit. Pour tout ce qui n'est pas une série de
 * données — un flux, un comparatif, une anatomie — c'est blog_schema et le
 * SVG libre qui prennent le relais.
 *
 * POURQUOI UN MODÈLE, ET PAS SEULEMENT UNE CHAÎNE : le même graphique se rend
 * maintenant deux fois. En SVG texte pour le stockage (la couverture, le repli,
 * l'export) ; en JSX pour la page publique, où il réagit au survol et s'installe
 * en arrivant à l'écran. Une image dans une <img> est inerte par construction :
 * l'interactivité demandait un second rendu, et deux rendus demandaient une
 * seule vérité géométrique. buildChartModel calcule, buildChartSvg sérialise,
 * BlogChart dessine — et personne ne recalcule une position dans son coin.
 *
 * Aucune dépendance : quatre types de graphiques ne valent pas une librairie de
 * rendu, et une librairie de charts est écrite pour le navigateur.
 *
 * Les polices sont nommées avec un repli générique : un SVG chargé en <img>
 * n'hérite pas des polices de la page, il ne voit que celles du système.
 * Oswald et Hanken Grotesk sont donc citées, puis on retombe proprement.
 *
 * Module pur, ni "use client" ni server-only : le serveur MCP le sérialise, le
 * composant public le dessine.
 */

/** La palette de la marque, dans l'ordre où les séries se servent. */
export const CHART_COLORS = [
  "#c63d26", // tomate
  "#2f5d3a", // basilic
  "#e0a23a", // ambre
  "#4a433b", // encre
  "#db5238", // tomate claire
  "#1b3922", // basilic sombre
] as const;

/**
 * Une série de chiffres se trace d'UNE couleur : la couleur doit porter du
 * sens, pas décorer. La palette ne sort que pour le camembert, où chaque part
 * est une catégorie distincte que la légende nomme.
 */
const SERIES = CHART_COLORS[0];

export const CHART_INK = "#141210";
export const CHART_MUTED = "#6b6259";
export const CHART_HAIR = "#ded7cd";
export const CHART_DISPLAY_FONT = "Oswald, 'Arial Narrow', Impact, sans-serif";
export const CHART_TEXT_FONT = "'Hanken Grotesk', 'Helvetica Neue', Arial, sans-serif";

const INK = CHART_INK;
const MUTED = CHART_MUTED;
const HAIR = CHART_HAIR;
const DISPLAY = CHART_DISPLAY_FONT;
const TEXT = CHART_TEXT_FONT;

export const CHART_TYPES = [
  { value: "barres", label: "Barres verticales — comparer des catégories" },
  { value: "barres_horizontales", label: "Barres horizontales — comparer des libellés longs" },
  { value: "lignes", label: "Courbe — une évolution dans le temps" },
  { value: "camembert", label: "Camembert — une répartition (5 parts au plus)" },
] as const;
export type ChartType = (typeof CHART_TYPES)[number]["value"];

export type ChartPoint = { label: string; valeur: number };

export type ChartInput = {
  type: ChartType;
  titre: string;
  points: ChartPoint[];
  /** Suffixe collé aux valeurs : « € », « % », « min ». */
  unite?: string;
  /** La ligne sous le graphique : d'où viennent les chiffres. */
  source?: string;
};

/* --------------------------------------------------------------------------
 * Le modèle : ce qu'il y a à dessiner, sans dire dans quel langage.
 * ------------------------------------------------------------------------ */

export type ChartFont = "display" | "text";

export type ChartText = {
  text: string;
  x: number;
  y: number;
  /** Absent = ancré au début, comme en SVG. */
  anchor?: "middle" | "end";
  size: number;
  weight?: number;
  fill: string;
  font: ChartFont;
};

export type ChartShape =
  | { kind: "rect"; x: number; y: number; width: number; height: number; rx: number }
  | { kind: "dot"; cx: number; cy: number; r: number }
  | { kind: "slice"; d: string };

/**
 * Une marque = un point de données rendu visible. C'est l'unité du survol :
 * elle porte sa forme, ses textes, sa zone sensible et le point où l'infobulle
 * se pose.
 */
export type ChartMark = {
  index: number;
  label: string;
  valeur: number;
  valueText: string;
  color: string;
  shape: ChartShape;
  texts: ChartText[];
  /** La zone qui capte le pointeur, plus généreuse que la forme. Absente
   *  quand la forme elle-même suffit à viser (les parts d'un camembert). */
  hit?: { x: number; y: number; width: number; height: number };
  /** Où se pose l'infobulle, en coordonnées du dessin. */
  anchor: { x: number; y: number };
  /** Camembert seulement : la part en pourcentage, déjà arrondie. */
  share?: number;
};

export type ChartGridline = { x1: number; x2: number; y: number; text: ChartText };
export type ChartPath = { d: string; kind: "area" | "line" };
export type ChartLegendItem = {
  /** La marque que cette entrée nomme : survoler l'une met l'autre en avant. */
  index: number;
  x: number;
  y: number;
  size: number;
  color: string;
  texts: ChartText[];
};

export type ChartModel = {
  width: number;
  height: number;
  type: ChartType;
  titre: string;
  unite?: string;
  source?: string;
  header: ChartText;
  footer?: ChartText;
  gridlines: ChartGridline[];
  paths: ChartPath[];
  marks: ChartMark[];
  legend: ChartLegendItem[];
};

const W = 800;
const H = 450;

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Un nombre lisible : pas de 2.4000000001, pas de décimale inutile. */
function fmt(n: number, unite?: string): string {
  const rounded = Math.abs(n) >= 100 ? Math.round(n) : Math.round(n * 100) / 100;
  const s = String(rounded).replace(".", ",");
  return unite ? `${s} ${unite}` : s;
}

/**
 * Une échelle dont les graduations tombent juste. On choisit d'abord un PAS
 * rond (1, 2, 2,5, 5 ou 10 fois une puissance de dix), puis on en déduit le
 * maximum : l'inverse — arrondir le maximum puis le diviser en quatre — donne
 * des axes gradués « 0,88 € · 1,75 € · 2,63 € », que personne ne lit.
 */
function niceScale(value: number, targetSteps = 4): { max: number; step: number } {
  if (!(value > 0)) return { max: 1, step: 0.25 };
  const rough = value / targetSteps;
  const mag = 10 ** Math.floor(Math.log10(rough));
  const norm = rough / mag;
  const step = (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10) * mag;
  return { max: Math.ceil(value / step) * step, step };
}

/** Le cadre de tracé, laissant la place au titre et à la source. */
function plotBox(hasSource: boolean) {
  return { left: 70, right: W - 30, top: 76, bottom: H - (hasSource ? 56 : 34) };
}

type PlotBox = ReturnType<typeof plotBox>;
type Body = Pick<ChartModel, "gridlines" | "paths" | "marks" | "legend">;

const empty: Body = { gridlines: [], paths: [], marks: [], legend: [] };

/** Les graduations et leurs étiquettes, communes aux barres et à la courbe. */
function gridlines(box: PlotBox, scale: { max: number; step: number }, unite?: string): ChartGridline[] {
  const out: ChartGridline[] = [];
  const count = Math.round(scale.max / scale.step);
  for (let i = 0; i <= count; i++) {
    const v = scale.step * i;
    const y = box.bottom - ((box.bottom - box.top) * v) / scale.max;
    out.push({
      x1: box.left,
      x2: box.right,
      y,
      text: { text: fmt(v, unite), x: box.left - 10, y: y + 4, anchor: "end", size: 12, fill: MUTED, font: "text" },
    });
  }
  return out;
}

function bars(input: ChartInput): Body {
  const box = plotBox(Boolean(input.source));
  const scale = niceScale(Math.max(...input.points.map((p) => p.valeur), 0));
  const slot = (box.right - box.left) / input.points.length;
  const width = Math.min(slot * 0.6, 90);

  const marks = input.points.map((p, i): ChartMark => {
    const h = ((box.bottom - box.top) * Math.max(p.valeur, 0)) / scale.max;
    const x = box.left + slot * i + (slot - width) / 2;
    const y = box.bottom - h;
    const cx = x + width / 2;
    const valueText = fmt(p.valeur, input.unite);
    return {
      index: i,
      label: p.label,
      valeur: p.valeur,
      valueText,
      color: SERIES,
      shape: { kind: "rect", x, y, width, height: h, rx: 2 },
      texts: [
        { text: valueText, x: cx, y: y - 8, anchor: "middle", size: 13, weight: 600, fill: INK, font: "text" },
        { text: p.label, x: cx, y: box.bottom + 20, anchor: "middle", size: 13, fill: MUTED, font: "text" },
      ],
      // La colonne entière capte le pointeur : viser une barre fine au doigt
      // est un exercice que personne ne devrait avoir à réussir.
      hit: { x: box.left + slot * i, y: box.top, width: slot, height: box.bottom - box.top },
      anchor: { x: cx, y },
    };
  });

  return { ...empty, gridlines: gridlines(box, scale, input.unite), marks };
}

function barsH(input: ChartInput): Body {
  // 90 px gardés à droite : la barre la plus longue doit laisser tenir sa
  // valeur, sinon elle sort du cadre.
  const full = plotBox(Boolean(input.source));
  const box = { ...full, left: 190, right: full.right - 90 };
  const max = niceScale(Math.max(...input.points.map((p) => p.valeur), 0)).max;
  const slot = (box.bottom - box.top) / input.points.length;
  const height = Math.min(slot * 0.6, 42);

  const marks = input.points.map((p, i): ChartMark => {
    const w = ((box.right - box.left) * Math.max(p.valeur, 0)) / max;
    const y = box.top + slot * i + (slot - height) / 2;
    const middle = y + height / 2;
    const valueText = fmt(p.valeur, input.unite);
    return {
      index: i,
      label: p.label,
      valeur: p.valeur,
      valueText,
      color: SERIES,
      shape: { kind: "rect", x: box.left, y, width: w, height, rx: 2 },
      texts: [
        { text: p.label, x: box.left - 12, y: middle + 5, anchor: "end", size: 13, fill: MUTED, font: "text" },
        { text: valueText, x: box.left + w + 10, y: middle + 5, size: 13, weight: 600, fill: INK, font: "text" },
      ],
      // La bande entière, libellé compris : c'est une ligne qu'on lit, pas une
      // barre qu'on vise.
      hit: { x: 30, y: box.top + slot * i, width: W - 60, height: slot },
      anchor: { x: box.left + w, y: middle },
    };
  });

  return { ...empty, marks };
}

function lines(input: ChartInput): Body {
  const box = plotBox(Boolean(input.source));
  const scale = niceScale(Math.max(...input.points.map((p) => p.valeur), 0));
  const step = input.points.length > 1 ? (box.right - box.left) / (input.points.length - 1) : 0;
  const at = (p: ChartPoint, i: number) => ({
    x: box.left + step * i,
    y: box.bottom - ((box.bottom - box.top) * Math.max(p.valeur, 0)) / scale.max,
  });
  // Aux deux bouts, un texte centré déborde du cadre : on l'ancre vers
  // l'intérieur.
  const anchor = (i: number): ChartText["anchor"] =>
    i === 0 ? undefined : i === input.points.length - 1 ? "end" : "middle";

  const pts = input.points.map(at);
  const path = pts.map((p, i) => `${i ? "L" : "M"}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" ");
  const area = `${path} L${pts[pts.length - 1].x.toFixed(1)} ${box.bottom} L${pts[0].x.toFixed(1)} ${box.bottom} Z`;

  const half = step > 0 ? step / 2 : (box.right - box.left) / 2;
  const marks = pts.map((p, i): ChartMark => {
    const point = input.points[i];
    const valueText = fmt(point.valeur, input.unite);
    return {
      index: i,
      label: point.label,
      valeur: point.valeur,
      valueText,
      color: SERIES,
      shape: { kind: "dot", cx: p.x, cy: p.y, r: 4.5 },
      texts: [
        { text: valueText, x: p.x, y: p.y - 13, anchor: anchor(i), size: 12, weight: 600, fill: INK, font: "text" },
        { text: point.label, x: p.x, y: box.bottom + 20, anchor: anchor(i), size: 13, fill: MUTED, font: "text" },
      ],
      // Une bande verticale autour du point : un point de 4,5 px de rayon ne se
      // survole pas, et se tape encore moins.
      hit: {
        x: Math.max(box.left, p.x - half),
        y: box.top,
        width: Math.min(half * 2, box.right - Math.max(box.left, p.x - half)),
        height: box.bottom - box.top,
      },
      anchor: { x: p.x, y: p.y },
    };
  });

  return {
    ...empty,
    gridlines: gridlines(box, scale, input.unite),
    paths: [
      { d: area, kind: "area" },
      { d: path, kind: "line" },
    ],
    marks,
  };
}

function pie(input: ChartInput): Body {
  const total = input.points.reduce((s, p) => s + Math.max(p.valeur, 0), 0);
  if (total <= 0) return empty;
  const cx = 250;
  const cy = 250;
  const r = 130;

  let angle = -Math.PI / 2;
  const marks = input.points.map((p, i): ChartMark => {
    const value = Math.max(p.valeur, 0);
    const part = value / total;
    const end = angle + part * Math.PI * 2;
    const large = part > 0.5 ? 1 : 0;
    const x1 = cx + r * Math.cos(angle);
    const y1 = cy + r * Math.sin(angle);
    const x2 = cx + r * Math.cos(end);
    const y2 = cy + r * Math.sin(end);
    const middle = (angle + end) / 2;
    angle = end;
    // Une part unique ferait un arc dégénéré : on trace le disque entier.
    const d =
      part >= 0.999
        ? `M${cx} ${cy - r} A${r} ${r} 0 1 1 ${cx - 0.01} ${cy - r} Z`
        : `M${cx} ${cy} L${x1.toFixed(1)} ${y1.toFixed(1)} A${r} ${r} 0 ${large} 1 ${x2.toFixed(1)} ${y2.toFixed(1)} Z`;
    return {
      index: i,
      label: p.label,
      valeur: p.valeur,
      valueText: fmt(p.valeur, input.unite),
      color: CHART_COLORS[i % CHART_COLORS.length],
      shape: { kind: "slice", d },
      texts: [],
      // Pas de zone sensible : une part est assez grande pour se viser
      // elle-même, et un rectangle la trahirait.
      anchor: { x: cx + r * 0.6 * Math.cos(middle), y: cy + r * 0.6 * Math.sin(middle) },
      share: Math.round(part * 100),
    };
  });

  const legend = marks.map((m, i): ChartLegendItem => {
    const y = 120 + i * 34;
    return {
      index: i,
      x: 440,
      y: y - 12,
      size: 14,
      color: m.color,
      texts: [
        { text: m.label, x: 464, y, size: 14, fill: INK, font: "text" },
        { text: `${m.valueText} · ${m.share} %`, x: 464, y: y + 17, size: 12.5, fill: MUTED, font: "text" },
      ],
    };
  });

  return { ...empty, marks, legend };
}

export type ChartModelResult = { model: ChartModel } | { error: string };
export type ChartResult = { svg: string } | { error: string };

/**
 * Le graphique en données : la seule vérité géométrique. Les refus sont ici
 * plutôt que dans le sérialiseur, pour que la page publique refuse exactement
 * ce que le serveur MCP a refusé.
 */
export function buildChartModel(input: ChartInput): ChartModelResult {
  if (!input.titre.trim()) return { error: "Le graphique a besoin d'un titre : c'est ce qui le rend lisible seul." };
  if (!input.points.length) return { error: "Le graphique a besoin d'au moins un point de données." };
  if (input.points.length > 12) return { error: "Au-delà de douze points, un graphique devient illisible — regroupe, ou fais un tableau." };
  if (input.points.some((p) => !Number.isFinite(p.valeur))) return { error: "Une valeur n'est pas un nombre." };
  if (input.type === "camembert") {
    if (input.points.length > 5) return { error: "Un camembert au-delà de cinq parts ne se lit plus : passe en barres horizontales." };
    if (input.points.some((p) => p.valeur < 0)) return { error: "Un camembert n'accepte pas de valeur négative." };
  }

  const body =
    input.type === "barres"
      ? bars(input)
      : input.type === "barres_horizontales"
        ? barsH(input)
        : input.type === "lignes"
          ? lines(input)
          : pie(input);

  if (!body.marks.length) return { error: "Rien à tracer : toutes les valeurs sont nulles." };

  return {
    model: {
      width: W,
      height: H,
      type: input.type,
      titre: input.titre,
      unite: input.unite,
      source: input.source,
      header: { text: input.titre, x: 40, y: 46, size: 26, weight: 600, fill: INK, font: "display" },
      footer: input.source
        ? { text: input.source, x: 40, y: H - 14, size: 13, fill: MUTED, font: "text" }
        : undefined,
      ...body,
    },
  };
}

/* --------------------------------------------------------------------------
 * Le rendu texte : pour le stockage, la couverture et le repli.
 * ------------------------------------------------------------------------ */

/** Une coordonnée courte : au dixième de pixel, personne ne voit la différence. */
const num = (n: number) => String(Math.round(n * 10) / 10);

function textSvg(t: ChartText): string {
  const family = t.font === "display" ? DISPLAY : TEXT;
  return [
    `<text x="${num(t.x)}" y="${num(t.y)}"`,
    t.anchor ? ` text-anchor="${t.anchor}"` : "",
    ` font-family="${family}" font-size="${t.size}"`,
    t.weight ? ` font-weight="${t.weight}"` : "",
    ` fill="${t.fill}">${esc(t.text)}</text>`,
  ].join("");
}

function shapeSvg(mark: ChartMark): string {
  const s = mark.shape;
  if (s.kind === "rect") {
    return `<rect x="${num(s.x)}" y="${num(s.y)}" width="${num(s.width)}" height="${num(s.height)}" fill="${mark.color}" rx="${s.rx}"/>`;
  }
  if (s.kind === "dot") {
    return `<circle cx="${num(s.cx)}" cy="${num(s.cy)}" r="${s.r}" fill="${mark.color}"/>`;
  }
  return `<path d="${s.d}" fill="${mark.color}"/>`;
}

function pathSvg(p: ChartPath): string {
  return p.kind === "area"
    ? `<path d="${p.d}" fill="${SERIES}" fill-opacity="0.10"/>`
    : `<path d="${p.d}" fill="none" stroke="${SERIES}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>`;
}

/** Le graphique complet, prêt à passer par normalizeBlogSvg. */
export function buildChartSvg(input: ChartInput): ChartResult {
  const built = buildChartModel(input);
  if ("error" in built) return built;
  const m = built.model;

  const body = [
    ...m.gridlines.map(
      (g) => `<line x1="${num(g.x1)}" y1="${num(g.y)}" x2="${num(g.x2)}" y2="${num(g.y)}" stroke="${HAIR}" stroke-width="1"/>${textSvg(g.text)}`,
    ),
    ...m.paths.map(pathSvg),
    ...m.marks.map((mark) => shapeSvg(mark) + mark.texts.map(textSvg).join("")),
    ...m.legend.map(
      (l) => `<rect x="${num(l.x)}" y="${num(l.y)}" width="${l.size}" height="${l.size}" rx="2" fill="${l.color}"/>${l.texts.map(textSvg).join("")}`,
    ),
  ].join("");

  return {
    svg: [
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${m.width} ${m.height}" width="${m.width}" height="${m.height}" role="img">`,
      `<title>${esc(m.titre)}</title>`,
      `<rect width="${m.width}" height="${m.height}" fill="#ffffff"/>`,
      textSvg(m.header),
      body,
      m.footer ? textSvg(m.footer) : "",
      "</svg>",
    ].join(""),
  };
}

/* --------------------------------------------------------------------------
 * Le graphique en attribut : ce qui voyage dans le corps de l'article.
 * ------------------------------------------------------------------------ */

/**
 * Les données du graphique, telles qu'elles se posent sur le <figure>. On
 * n'écrit que ce qui sert à redessiner : l'attribut est relu par la page à
 * chaque affichage, autant qu'il soit court et stable.
 */
export function chartAttrValue(input: ChartInput): string {
  return JSON.stringify({
    type: input.type,
    titre: input.titre,
    points: input.points.map((p) => ({ label: p.label, valeur: p.valeur })),
    ...(input.unite ? { unite: input.unite } : {}),
    ...(input.source ? { source: input.source } : {}),
  });
}

/**
 * Le chemin inverse, et il est méfiant : ce JSON vient du corps d'un article,
 * qu'un humain a pu rouvrir dans l'éditeur entre-temps. Un attribut illisible
 * n'est pas une exception à faire remonter, c'est un graphique qui redevient
 * l'image qu'il a toujours été — sauf à l'écriture, où blog-html.ts le refuse
 * en disant quoi corriger.
 */
export function parseChartInput(raw: string): { input: ChartInput } | { error: string } {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return { error: "Les données du graphique ne sont pas du JSON lisible." };
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    return { error: "Les données du graphique doivent être un objet JSON." };
  }

  const o = data as Record<string, unknown>;
  const type = CHART_TYPES.find((t) => t.value === o.type)?.value;
  if (!type) {
    return { error: `Type de graphique inconnu : attendu ${CHART_TYPES.map((t) => t.value).join(", ")}.` };
  }
  if (typeof o.titre !== "string") return { error: "Le graphique a besoin d'un titre." };
  if (!Array.isArray(o.points)) return { error: "Le graphique a besoin d'un tableau de points." };

  const points: ChartPoint[] = [];
  for (const raw of o.points) {
    if (!raw || typeof raw !== "object") return { error: "Un point doit être un objet { label, valeur }." };
    const p = raw as Record<string, unknown>;
    if (typeof p.label !== "string" || typeof p.valeur !== "number") {
      return { error: "Chaque point porte un « label » (texte) et une « valeur » (nombre)." };
    }
    points.push({ label: p.label, valeur: p.valeur });
  }

  const input: ChartInput = {
    type,
    titre: o.titre,
    points,
    ...(typeof o.unite === "string" ? { unite: o.unite } : {}),
    ...(typeof o.source === "string" ? { source: o.source } : {}),
  };

  // Les mêmes garde-fous qu'à la création : ce qui ne se dessine pas ne se
  // range pas dans un article.
  const built = buildChartModel(input);
  if ("error" in built) return { error: built.error };
  return { input };
}
