/**
 * Forneria — les formes de la vue 3D : pâte, sauce et une pièce par recette.
 *
 * Tout est construit ici, à la main, en géométries légères : pas de modèle ni
 * de texture à charger. Chaque forme rend une liste de « parts » (géométrie +
 * couleur par sommet) posées en coordonnées locales de la pièce, base à y = 0 ;
 * la scène (pizza-3d-scene.ts) les place, les fusionne par couche et les
 * dessine en aplats deux tons avec un contour encre. Les parts `outline: false`
 * sont des détails posés sur la pièce (nervure, gras, pépins) : pas de contour,
 * comme un aplat d'illustration.
 *
 * Le style prime sur la ressemblance : une burrata est une boule blanche
 * nouée, le basilic une feuille pliée sur sa nervure, la pancetta une lanière
 * rayée. Le hasard (disposition, tailles) vient d'un générateur à graine : la
 * même pizza se dessine toujours de la même façon.
 */
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { PizzaForm } from "./pizza-3d";
import type { ToppingVisual } from "./pizza-3d-toppings";
import type { View3dForm } from "./view-3d";

export type Rng = () => number;

/** mulberry32 : générateur déterministe, graine sur 32 bits. */
export function seededRng(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashSeed(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Une géométrie colorée par sommet ; `outline` : elle prend le contour encre. */
export type Part = { geo: THREE.BufferGeometry; outline: boolean };
/** Une pièce prête à poser : ses parts, son rayon d'encombrement, sa hauteur. */
export type Piece = { parts: Part[]; radius: number; height: number };

/**
 * La géométrie d'une couche : pièces contourées, détails sans contour, hauteur
 * de son plan et de son sommet. Pour un calzone, la couche de pâte porte aussi
 * sa charnière : le dessus, à faire pivoter autour de la pliure (axe x, à la
 * hauteur `pivotY` ; géométrie déjà recentrée sur l'axe). `reach` : le rayon
 * de son bord, quand il varie d'une couche à l'autre (burger, salade) — c'est
 * là que s'attache l'étiquette.
 */
export type LayerGeometry = {
  outlined: THREE.BufferGeometry | null;
  details: THREE.BufferGeometry | null;
  plane: number;
  top: number;
  reach?: number;
  hinge?: { outlined: THREE.BufferGeometry | null; details: THREE.BufferGeometry | null; pivotY: number };
};

/** Fusionne des parts en un seul maillage (null s'il n'y en a pas) ; les géométries sources sont libérées. */
export function mergeParts(bucket: Part[]): THREE.BufferGeometry | null {
  if (!bucket.length) return null;
  const merged = mergeGeometries(bucket.map((p) => p.geo));
  for (const p of bucket) p.geo.dispose();
  merged?.computeBoundingSphere();
  return merged;
}

/** Une couche prête à rendre depuis ses parts (déjà posées) : les deux maillages, son sommet et son rayon. */
export function layerOf(parts: Part[], plane: number): LayerGeometry {
  let top = plane;
  let reach = 0;
  for (const p of parts) {
    const pos = p.geo.getAttribute("position") as THREE.BufferAttribute;
    for (let k = 0; k < pos.count; k++) {
      top = Math.max(top, pos.getY(k));
      reach = Math.max(reach, Math.hypot(pos.getX(k), pos.getZ(k)));
    }
  }
  return { outlined: mergeParts(parts.filter((p) => p.outline)), details: mergeParts(parts.filter((p) => !p.outline)), plane, top, reach };
}

export const between = (rng: Rng, a: number, b: number) => a + (b - a) * rng();
export const TAU = Math.PI * 2;
const tmp = new THREE.Color();

/** Normalise une géométrie pour la fusion : normales, sans uv, non indexée, couleur par sommet. */
export function part(geo: THREE.BufferGeometry, color: string | null, outline = true): Part {
  if (!geo.getAttribute("normal")) geo.computeVertexNormals();
  for (const name of Object.keys(geo.attributes)) if (name !== "position" && name !== "normal" && name !== "color") geo.deleteAttribute(name);
  let g = geo.index ? geo.toNonIndexed() : geo;
  if (g !== geo) geo.dispose();
  if (color || !g.getAttribute("color")) {
    tmp.set(color ?? "#ffffff");
    const n = g.getAttribute("position").count;
    const arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) arr.set([tmp.r, tmp.g, tmp.b], i * 3);
    g.setAttribute("color", new THREE.BufferAttribute(arr, 3));
  }
  g = g as THREE.BufferGeometry;
  return { geo: g, outline };
}

/** Couleur éclaircie (+) ou assombrie (−) — variations d'une même matière. */
export function shade(hex: string, amount: number): string {
  const c = new THREE.Color(hex);
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  c.setHSL(hsl.h, hsl.s, Math.max(0, Math.min(1, hsl.l + amount)));
  return `#${c.getHexString()}`;
}

// ————————————————————————————————————————————————————————————————
// Briques
// ————————————————————————————————————————————————————————————————

/** Cercle irrégulier (fromage fondu, sauce, blanc d'œuf). */
export function wobblyShape(r: number, wobble: number, rng: Rng, n = 48): THREE.Shape {
  const k1 = 2 + Math.floor(rng() * 3);
  const k2 = 5 + Math.floor(rng() * 4);
  const p1 = rng() * TAU;
  const p2 = rng() * TAU;
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU;
    const rr = r * (1 + wobble * Math.sin(k1 * a + p1) + wobble * 0.5 * Math.sin(k2 * a + p2));
    pts.push(new THREE.Vector2(Math.cos(a) * rr, Math.sin(a) * rr));
  }
  return new THREE.Shape(pts);
}

/** Extrusion couchée dans le plan XZ, base à y = 0, bords arrondis. */
export function slab(shape: THREE.Shape, depth: number, bevel: number): THREE.BufferGeometry {
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 3,
    curveSegments: 8,
  });
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, bevel, 0);
  return geo;
}

export type SheetOptions = {
  length: number;
  /** Demi-largeur le long de la pièce, t ∈ [0, 1]. */
  halfWidth: (t: number) => number;
  /** Hauteur de la surface moyenne, s ∈ [−1, 1] en travers. */
  lift?: (t: number, s: number) => number;
  thickness: number;
  nT?: number;
  nS?: number;
  color?: string;
  colorAt?: (t: number, s: number) => string;
};

/**
 * Feuille épaisse paramétrée, le long de x : dessus, dessous et bord fermés
 * (un volume fin, donc un contour net). Sert aux feuilles, rubans, lanières,
 * lamelles, copeaux — tout ce qui se plie ou se drape.
 */
export function sheet(o: SheetOptions): THREE.BufferGeometry {
  const nT = o.nT ?? 18;
  const nS = o.nS ?? 6;
  const lift = o.lift ?? (() => 0);
  const row = nS + 1;
  const layer = (nT + 1) * row;
  const pos = new Float32Array(layer * 2 * 3);
  const col = new Float32Array(layer * 2 * 3);
  for (let side = 0; side < 2; side++) {
    for (let i = 0; i <= nT; i++) {
      const t = i / nT;
      const hw = o.halfWidth(t);
      for (let j = 0; j <= nS; j++) {
        const s = -1 + (2 * j) / nS;
        const k = side * layer + i * row + j;
        const y = lift(t, s) + (side === 0 ? o.thickness / 2 : -o.thickness / 2);
        pos.set([(t - 0.5) * o.length, y, s * hw], k * 3);
        tmp.set(o.colorAt ? o.colorAt(t, s) : (o.color ?? "#ffffff"));
        col.set([tmp.r, tmp.g, tmp.b], k * 3);
      }
    }
  }
  const idx: number[] = [];
  const top = (i: number, j: number) => i * row + j;
  const bot = (i: number, j: number) => layer + i * row + j;
  for (let i = 0; i < nT; i++) {
    for (let j = 0; j < nS; j++) {
      const [a, b, c, d] = [top(i, j), top(i + 1, j), top(i + 1, j + 1), top(i, j + 1)];
      idx.push(a, d, c, a, c, b);
      const [e, f, g, h] = [bot(i, j), bot(i + 1, j), bot(i + 1, j + 1), bot(i, j + 1)];
      idx.push(e, g, h, e, f, g);
    }
    // Bords longs (s = −1 puis s = +1).
    idx.push(top(i, 0), top(i + 1, 0), bot(i + 1, 0), top(i, 0), bot(i + 1, 0), bot(i, 0));
    idx.push(top(i, nS), bot(i + 1, nS), top(i + 1, nS), top(i, nS), bot(i, nS), bot(i + 1, nS));
  }
  for (let j = 0; j < nS; j++) {
    // Bouts (t = 0 puis t = 1).
    idx.push(top(0, j), bot(0, j + 1), top(0, j + 1), top(0, j), bot(0, j), bot(0, j + 1));
    idx.push(top(nT, j), top(nT, j + 1), bot(nT, j + 1), top(nT, j), bot(nT, j + 1), bot(nT, j));
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

/** Bas de la pièce ramené à y = 0 (après pliage). */
export function seat(geo: THREE.BufferGeometry, lift = 0): THREE.BufferGeometry {
  geo.computeBoundingBox();
  geo.translate(0, -(geo.boundingBox?.min.y ?? 0) + lift, 0);
  return geo;
}

/** Disque à bord arrondi (tour), légèrement bombé ou creusé. */
export function roundedDisc(r: number, h: number, cup = 0, segments = 28): THREE.BufferGeometry {
  const pts = [
    [0, 0],
    [r * 0.92, 0],
    [r, h * 0.45],
    [r * 0.95, h + cup],
    [r * 0.6, h + cup * 0.5],
    [0, h],
  ].map(([x, y]) => new THREE.Vector2(x, y));
  const geo = new THREE.LatheGeometry(pts, segments);
  geo.computeVertexNormals();
  return geo;
}

/** Aplat fin posé sur une surface (gras, pépins, chair) : un disque très plat. */
export function spot(r: number, y: number, x = 0, z = 0, sx = 1, sz = 1): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(r, r, 0.006, 14);
  geo.scale(sx, 1, sz);
  geo.translate(x, y + 0.003, z);
  return geo;
}

export function ellipsoid(r: number, sy: number, detail = 12): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(r, detail, Math.max(6, Math.round(detail * 0.66)));
  geo.scale(1, sy, 1);
  return geo;
}

/** Point au hasard dans un disque, réparti uniformément. */
export function inDisc(rng: Rng, r: number): [number, number] {
  const a = rng() * TAU;
  const d = r * Math.sqrt(rng());
  return [Math.cos(a) * d, Math.sin(a) * d];
}

// ————————————————————————————————————————————————————————————————
// Pâte et sauce
// ————————————————————————————————————————————————————————————————

/** Hauteur du dessus de la pâte au centre (sous la sauce). */
export const DOUGH_TOP = 0.11;
/** Rayon utile à l'intérieur de la corniche : les garnitures y restent. */
export const INNER_RADIUS = 2.34;
/** Rayon extérieur de la corniche. */
export const DOUGH_RADIUS = 3.08;

const CRUST = { top: "#f0cd86", rim: "#e3a444", deep: "#c98530", under: "#b8772c", char: "#8a4f22" };

/**
 * La pâte : un disque plat et sa corniche gonflée, ondulée à la main, piquée
 * de taches de cuisson (le léopard des napolitaines, en aplats).
 */
export function buildDough(rng: Rng): Part[] {
  const profile: [number, number, string][] = [
    [0, 0, CRUST.under],
    [2.95, 0, CRUST.under],
    [3.04, 0.07, CRUST.deep],
    [3.08, 0.2, CRUST.rim],
    [3.04, 0.32, CRUST.rim],
    [2.94, 0.41, CRUST.rim],
    [2.8, 0.45, CRUST.rim],
    [2.66, 0.42, CRUST.rim],
    [2.55, 0.34, CRUST.rim],
    [2.46, 0.22, CRUST.top],
    [2.36, DOUGH_TOP + 0.02, CRUST.top],
    [1.4, DOUGH_TOP, CRUST.top],
    [0, DOUGH_TOP, CRUST.top],
  ];
  const segs = 120;
  const geo = new THREE.LatheGeometry(
    profile.map(([r, y]) => new THREE.Vector2(r, y)),
    segs,
  );
  // Corniche faite main : rayon et gonflement ondulent le long du tour.
  const p1 = rng() * TAU;
  const p2 = rng() * TAU;
  const pos = geo.getAttribute("position") as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const per = profile.length;
  for (let k = 0; k < pos.count; k++) {
    const x = pos.getX(k);
    const z = pos.getZ(k);
    const y = pos.getY(k);
    const r = Math.hypot(x, z);
    const a = Math.atan2(z, x);
    if (r > 2.3) {
      const w = 1 + 0.012 * Math.sin(6 * a + p1) + 0.008 * Math.sin(11 * a + p2);
      const puff = 1 + 0.09 * Math.sin(5 * a + p2) + 0.05 * Math.sin(9 * a + p1);
      pos.setXYZ(k, x * w, y > DOUGH_TOP + 0.03 ? DOUGH_TOP + (y - DOUGH_TOP) * puff : y, z * w);
    }
    tmp.set(profile[k % per][2]);
    colors.set([tmp.r, tmp.g, tmp.b], k * 3);
  }
  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const parts: Part[] = [part(geo, null)];

  // Taches de cuisson sur le haut de la corniche.
  const spots: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 46; i++) {
    const a = rng() * TAU;
    const rr = between(rng, 2.58, 3.0);
    const puff = 1 + 0.09 * Math.sin(5 * a + p2) + 0.05 * Math.sin(9 * a + p1);
    const y = DOUGH_TOP + (0.45 - DOUGH_TOP) * Math.exp(-Math.pow((rr - 2.8) / 0.2, 2)) * puff;
    const s = between(rng, 0.05, 0.14);
    const g = ellipsoid(s, 0.3, 10);
    g.scale(1, 1, between(rng, 0.6, 1));
    g.rotateY(rng() * TAU);
    g.rotateZ((rr - 2.8) * -2.2);
    g.translate(rr * Math.cos(a), y - 0.012, rr * Math.sin(a));
    spots.push(g);
  }
  for (const g of spots) parts.push(part(g, rng() < 0.7 ? CRUST.char : CRUST.deep, false));
  return parts;
}

// ————————————————————————————————————————————————————————————————
// Où se pose la garniture : pizza ou calzone
// ————————————————————————————————————————————————————————————————

/**
 * La zone où se posent les garnitures : le disque d'une pizza, ou la moitié
 * avant (z > 0) d'un calzone, à distance de la pliure — l'autre moitié de la
 * pâte se rabat dessus.
 */
export type Region = {
  form: View3dForm;
  /** Point au hasard, réparti uniformément, à au moins `margin` du bord. */
  sample(rng: Rng, margin: number): [number, number];
  /** La place d'une pièce unique (burrata, œuf). */
  center: [number, number];
  /** Ramène un point du disque de rayon INNER_RADIUS dans la zone (tracé des filets). */
  fit(x: number, z: number): [number, number];
};

export const PIZZA_REGION: Region = {
  form: "pizza",
  sample(rng, margin) {
    const a = rng() * TAU;
    const d = Math.max(0.2, INNER_RADIUS - margin) * Math.sqrt(rng());
    return [Math.cos(a) * d, Math.sin(a) * d];
  },
  center: [0, 0],
  fit: (x, z) => [x, z],
};

/** Calzone : pliure le long de l'axe x, garniture sur z ∈ [CALZONE_FOLD, CALZONE_FILL]. */
export const CALZONE_FOLD = 0.5;
export const CALZONE_FILL = 2.12;
/** Rayon extérieur de la demi-lune, et de son bord soudé (où retombe le dessus). */
export const CALZONE_RADIUS = 2.9;
const SEAL_R = 2.62;
/** Hauteur minimale du dôme ; il se gonfle selon l'épaisseur de la garniture (buildCalzoneFlap). */
const DOME_MIN = 1.05;

export const CALZONE_REGION: Region = {
  form: "calzone",
  sample(rng, margin) {
    for (let k = 0; k < 24; k++) {
      const a = rng() * Math.PI;
      const d = Math.max(0.2, CALZONE_FILL - margin) * Math.sqrt(rng());
      const x = Math.cos(a) * d;
      const z = Math.sin(a) * d;
      if (z >= CALZONE_FOLD + margin * 0.7) return [x, z];
    }
    return [0, CALZONE_FOLD + margin];
  },
  center: [0, 1.15],
  fit(x, z) {
    // Le disque écrasé dans la demi-lune : z ∈ [−R, R] → [pliure, bord].
    const zz = CALZONE_FOLD + ((z / INNER_RADIUS + 1) / 2) * (CALZONE_FILL - CALZONE_FOLD);
    const xx = x * (CALZONE_FILL / INNER_RADIUS);
    const r = Math.hypot(xx, zz);
    const k = r > CALZONE_FILL ? CALZONE_FILL / r : 1;
    return [xx * k, Math.max(CALZONE_FOLD, zz * k)];
  },
};

export const regionFor = (form: PizzaForm): Region => (form === "calzone" ? CALZONE_REGION : PIZZA_REGION);

/**
 * Un disque de garniture de rayon `radius`, centré : le dessus d'un burger,
 * le lit d'une salade. Les filets (tracés pour le disque d'une pizza) y sont
 * ramenés à l'échelle.
 */
export function discRegion(form: View3dForm, radius: number): Region {
  return {
    form,
    sample(rng, margin) {
      const a = rng() * TAU;
      const d = Math.max(0.15, radius - margin) * Math.sqrt(rng());
      return [Math.cos(a) * d, Math.sin(a) * d];
    },
    center: [0, 0],
    fit: (x, z) => [(x * radius) / INNER_RADIUS, (z * radius) / INNER_RADIUS],
  };
}

/** Demi-disque (côté z > 0 du monde), bord droit à z = zMin ; en coordonnées de forme (y = −z). */
function halfShape(r: number, zMin: number, wobble: number, rng: Rng, n = 64): THREE.Shape {
  const p1 = rng() * TAU;
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI;
    const rr = r * (1 + wobble * Math.sin(5 * a + p1));
    pts.push(new THREE.Vector2(Math.cos(a) * rr, -Math.max(zMin, Math.sin(a) * rr)));
  }
  return new THREE.Shape(pts);
}

/** Hauteur de la charnière d'un calzone : la pliure, au ras du fond. */
export const CALZONE_PIVOT = DOUGH_TOP;

/**
 * Le fond d'un calzone : une demi-lune de pâte claire (dessus à DOUGH_TOP,
 * comme la pâte d'une pizza) bordée d'un bord soudé en tresse de pincées.
 */
export function buildCalzoneBase(rng: Rng): Part[] {
  const pivotY = CALZONE_PIVOT;
  const base: Part[] = [part(slab(halfShape(CALZONE_RADIUS * 0.96, 0, 0.008, rng, 72), 0.03, 0.04), CRUST.top)];
  // Le bord soudé : une tresse de pincées le long de l'arc.
  const n = 26;
  for (let i = 0; i < n; i++) {
    const a = (0.03 + (0.94 * (i + 0.5)) / n) * Math.PI;
    const g = ellipsoid(0.2, 0.55, 12);
    g.scale(1, 1, 0.62);
    g.rotateX(i % 2 ? 0.45 : -0.45);
    g.rotateY(-(a + Math.PI / 2));
    g.translate(Math.cos(a) * SEAL_R, pivotY + 0.07, Math.sin(a) * SEAL_R);
    base.push(part(g, i % 2 ? CRUST.rim : shade(CRUST.rim, -0.04)));
  }
  return base;
}

/**
 * Le dessus d'un calzone : un dôme doré qui part de la pliure (z = 0) et
 * retombe sur le bord soudé, coque fine fermée — dehors cuit et tacheté,
 * dedans pâte claire, visible quand il s'ouvre. Assez haut pour couvrir la
 * garniture (`fillTop` : son sommet). Donné fermé, en coordonnées absolues ;
 * il pivote autour de la pliure (axe x, hauteur CALZONE_PIVOT).
 */
export function buildCalzoneFlap(rng: Rng, fillTop: number): Part[] {
  const pivotY = CALZONE_PIVOT;
  // Le dedans du dôme doit passer au-dessus de la garniture, pliure comprise.
  const DOME_H = Math.min(2.2, Math.max(DOME_MIN, (fillTop - pivotY) * 1.55 + 0.12));
  // Le dessus : t le long de la pliure, s de la pliure (0) au bord soudé (1).
  const rimY = pivotY + 0.12;
  const at = (t: number, s: number, inner: boolean): [number, number, number] => {
    // Pointes de la demi-lune arrêtées juste avant le bord : une petite tranche
    // plutôt qu'un point où convergeraient tous les triangles (et leur contour).
    const x = (t - 0.5) * 2 * SEAL_R * 0.985;
    const zmax = Math.sqrt(Math.max(0, SEAL_R * SEAL_R - x * x)) * (inner ? 0.985 : 1);
    const v = Math.abs(x) / SEAL_R;
    const hx = DOME_H * Math.sqrt(Math.max(0, 1 - v * v));
    const h = inner ? Math.max(0, hx * 0.84 - 0.04) : hx;
    const z = (zmax * (1 - Math.cos(Math.PI * s))) / 2;
    const y = pivotY + (rimY - (inner ? 0.04 : 0) - pivotY) * s + h * Math.pow(Math.sin(Math.PI * s), 0.75);
    return [x, y, z];
  };
  const nT = 48;
  const nS = 26;
  const row = nS + 1;
  const layer = (nT + 1) * row;
  const pos = new Float32Array(layer * 2 * 3);
  const col = new Float32Array(layer * 2 * 3);
  for (let side = 0; side < 2; side++) {
    for (let i = 0; i <= nT; i++) {
      for (let j = 0; j <= nS; j++) {
        const k = side * layer + i * row + j;
        pos.set(at(i / nT, j / nS, side === 1), k * 3);
        tmp.set(side === 1 ? "#f1d8a2" : j / nS > 0.88 ? CRUST.deep : CRUST.rim);
        col.set([tmp.r, tmp.g, tmp.b], k * 3);
      }
    }
  }
  const out = (i: number, j: number) => i * row + j;
  const inn = (i: number, j: number) => layer + i * row + j;
  const idx: number[] = [];
  for (let i = 0; i < nT; i++) {
    for (let j = 0; j < nS; j++) {
      idx.push(out(i, j), out(i, j + 1), out(i + 1, j + 1), out(i, j), out(i + 1, j + 1), out(i + 1, j));
      idx.push(inn(i, j), inn(i + 1, j + 1), inn(i, j + 1), inn(i, j), inn(i + 1, j), inn(i + 1, j + 1));
    }
    // Tranche au bord soudé (s = 1).
    idx.push(out(i, nS), inn(i + 1, nS), out(i + 1, nS), out(i, nS), inn(i, nS), inn(i + 1, nS));
  }
  for (let j = 0; j < nS; j++) {
    // Pointes de la demi-lune (t = 0 et t = 1), dégénérées mais fermées.
    idx.push(out(0, j), inn(0, j + 1), out(0, j + 1), out(0, j), inn(0, j), inn(0, j + 1));
    idx.push(out(nT, j), out(nT, j + 1), inn(nT, j + 1), out(nT, j), inn(nT, j + 1), inn(nT, j));
  }
  const shell = new THREE.BufferGeometry();
  shell.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  shell.setAttribute("color", new THREE.BufferAttribute(col, 3));
  shell.setIndex(idx);
  shell.computeVertexNormals();
  const flap: Part[] = [part(shell, null)];

  // Taches de cuisson sur le dôme, couchées sur sa surface.
  const up = new THREE.Vector3(0, 1, 0);
  const q = new THREE.Quaternion();
  const p0 = new THREE.Vector3();
  const dt = new THREE.Vector3();
  const ds = new THREE.Vector3();
  for (let k = 0; k < 30; k++) {
    const t = between(rng, 0.14, 0.86);
    const sv = between(rng, 0.22, 0.8);
    p0.set(...at(t, sv, false));
    dt.set(...at(t + 0.01, sv, false)).sub(p0);
    ds.set(...at(t, sv + 0.01, false)).sub(p0);
    const normal = ds.clone().cross(dt).normalize();
    if (normal.y < 0) normal.negate();
    const g = ellipsoid(between(rng, 0.05, 0.12), 0.3, 10);
    g.scale(1, 1, between(rng, 0.6, 1));
    g.rotateY(rng() * TAU);
    g.applyQuaternion(q.setFromUnitVectors(up, normal));
    g.translate(p0.x - normal.x * 0.012, p0.y - normal.y * 0.012, p0.z - normal.z * 0.012);
    flap.push(part(g, rng() < 0.7 ? CRUST.char : CRUST.deep, false));
  }
  return flap;
}

/** La base étalée : un grand disque irrégulier (un demi-disque dans un calzone) et le tourbillon de la louche. */
function buildSauce(v: ToppingVisual, rng: Rng, region: Region): Piece {
  const [color, swirl] = v.colors;
  const calzone = region.form === "calzone";
  const shape = calzone ? halfShape(CALZONE_FILL + 0.18, CALZONE_FOLD - 0.12, 0.012, rng, 72) : wobblyShape(v.size, 0.012, rng, 96);
  const disc = slab(shape, 0.018, 0.026);
  const h = 0.018 + 0.052;
  // Spirale de la louche, en aplat plus clair (plus petite dans un calzone).
  const pts: THREE.Vector3[] = [];
  const turns = calzone ? 2.2 : 3.2;
  const reach = calzone ? 0.8 : v.size - 0.55;
  const [cx, cz] = region.center;
  for (let i = 0; i <= 160; i++) {
    const t = i / 160;
    const a = t * turns * TAU;
    const r = 0.25 + t * reach;
    pts.push(new THREE.Vector3(cx + Math.cos(a) * r, h, cz + Math.sin(a) * r));
  }
  const tube = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 320, 0.05, 4, false);
  tube.scale(1, 0.12, 1);
  tube.translate(0, h * 0.88, 0);
  return { parts: [part(disc, color), part(tube, swirl, false)], radius: v.size, height: h };
}

// ————————————————————————————————————————————————————————————————
// Pièces
// ————————————————————————————————————————————————————————————————

function buildBlob(v: ToppingVisual, rng: Rng): Piece {
  const r = v.size * between(rng, 0.78, 1.12);
  const depth = 0.02;
  const bevel = 0.045;
  const geo = slab(wobblyShape(r, 0.09, rng), depth, bevel);
  const h = depth + bevel * 2;
  const parts = [part(geo, v.colors[0])];
  if (v.id === "gorgonzola") {
    for (let i = 0; i < 7; i++) {
      const [x, z] = inDisc(rng, r * 0.62);
      parts.push(part(spot(between(rng, 0.025, 0.055), h, x, z, 1, between(rng, 0.5, 1)), v.colors[1], false));
    }
  } else if (v.colors[1] && rng() < (v.id === "scamorza" ? 0.9 : 0.45)) {
    // Gratiné : une tache dorée, ovale.
    const [x, z] = inDisc(rng, r * 0.35);
    const g = spot(r * between(rng, 0.18, 0.3), h, 0, 0, 1, between(rng, 0.55, 0.8));
    g.rotateY(rng() * TAU);
    g.translate(x, 0, z);
    parts.push(part(g, v.colors[1], false));
  }
  return { parts, radius: r, height: h };
}

function buildBurrata(v: ToppingVisual, rng: Rng): Piece {
  const r = v.size;
  const ball = ellipsoid(r, 0.66, 28);
  // Surface un peu bosselée : de la pâte filée, pas une bille.
  const pos = ball.getAttribute("position") as THREE.BufferAttribute;
  const ph = rng() * TAU;
  for (let k = 0; k < pos.count; k++) {
    const x = pos.getX(k);
    const y = pos.getY(k);
    const z = pos.getZ(k);
    const a = Math.atan2(z, x);
    const f = 1 + 0.035 * Math.sin(3 * a + ph) * Math.cos(y * 4);
    pos.setXYZ(k, x * f, y, z * f);
  }
  ball.computeVertexNormals();
  ball.translate(0, r * 0.66 * 0.82, 0);
  const top = r * 0.66 * 1.82;
  const knot = ellipsoid(r * 0.2, 0.9, 16);
  knot.translate(0, top + r * 0.08, 0);
  // Le nœud de la poche : une petite pointe pincée, penchée.
  const tip = ellipsoid(r * 0.09, 2.1, 12);
  tip.rotateZ(0.5);
  tip.translate(r * 0.09, top + r * 0.27, 0);
  const parts = [part(ball, v.colors[0]), part(knot, v.colors[1]), part(tip, v.colors[1])];
  // Quelques larmes de stracciatella au pied.
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TAU + rng() * 0.6;
    const d = r * between(rng, 0.95, 1.2);
    const g = ellipsoid(between(rng, 0.09, 0.15), 0.5, 12);
    g.translate(Math.cos(a) * d, 0.04, Math.sin(a) * d);
    parts.push(part(g, v.colors[0]));
  }
  return { parts, radius: r * 1.25, height: top + r * 0.4 };
}

function buildDollop(v: ToppingVisual, rng: Rng): Piece {
  const r = v.size * between(rng, 0.8, 1.15);
  const geo = ellipsoid(r, 0.5, 16);
  const pos = geo.getAttribute("position") as THREE.BufferAttribute;
  const ph = rng() * TAU;
  for (let k = 0; k < pos.count; k++) {
    const x = pos.getX(k);
    const z = pos.getZ(k);
    const f = 1 + 0.12 * Math.sin(4 * Math.atan2(z, x) + ph);
    pos.setXYZ(k, x * f, pos.getY(k), z * f);
  }
  geo.computeVertexNormals();
  geo.translate(0, r * 0.5 * 0.7, 0);
  return { parts: [part(geo, v.colors[0])], radius: r, height: r * 0.5 * 1.7 };
}

function buildShaving(v: ToppingVisual, rng: Rng): Piece {
  const L = v.size * 2 * between(rng, 0.75, 1.15);
  const W = L * between(rng, 0.28, 0.4);
  const j1 = rng() * TAU;
  const [base, vein] = v.colors;
  const geo = sheet({
    length: L,
    halfWidth: (t) => W * Math.pow(Math.sin(Math.PI * Math.min(1, Math.max(0, t))), 0.45) * (0.85 + 0.15 * Math.sin(t * 13 + j1)),
    lift: (t, s) => 0.14 * L * Math.pow(2 * t - 1, 2) + 0.02 * s,
    thickness: 0.014,
    nT: 12,
    nS: 4,
    colorAt: vein ? (t, s) => (Math.sin(t * 22 + s * 5 + j1) > 0.8 ? vein : base) : undefined,
    color: base,
  });
  return { parts: [part(seat(geo, 0.005), null)], radius: L / 2, height: 0.14 * L * 0.5 + 0.04 };
}

function buildGrated(v: ToppingVisual, rng: Rng): Piece {
  const parts: Part[] = [];
  const n = 9;
  for (let i = 0; i < n; i++) {
    const g = new RoundedBoxGeometry(between(rng, 0.16, 0.26), 0.035, 0.06, 1, 0.015);
    const [x, z] = inDisc(rng, v.size * 0.75);
    g.rotateY(rng() * TAU);
    g.translate(x, 0.02 + (i % 3) * 0.02, z);
    parts.push(part(g, rng() < 0.5 ? v.colors[0] : shade(v.colors[0], -0.07)));
  }
  return { parts, radius: v.size, height: 0.1 };
}

function buildMelt(v: ToppingVisual, rng: Rng): Piece {
  const L = v.size * 2 * between(rng, 0.85, 1.1);
  const W = L * 0.42;
  const [cheese, rind] = v.colors;
  const geo = sheet({
    length: L,
    halfWidth: (t) => W * (0.3 + 0.7 * t) * Math.min(1, Math.pow(Math.min(t, 1 - t) / 0.08 + 0.2, 0.5)),
    lift: (_t, s) => -0.03 * s * s,
    thickness: 0.06,
    nT: 14,
    nS: 8,
    colorAt: (t) => (t > 0.86 ? rind : cheese),
  });
  return { parts: [part(seat(geo, 0.004), null)], radius: L / 2, height: 0.08 };
}

type RoundDetail = "dots" | "inner" | "tomato" | "marble" | "mortadella";
const ROUND_DETAIL: Record<string, RoundDetail> = {
  pepperoni: "dots",
  chorizo: "dots",
  salami: "dots",
  mortadella: "mortadella",
  coppa: "marble",
  bresaola: "inner",
  merguez: "inner",
  chevre: "inner",
  duck: "inner",
  scallop: "inner",
  "tomato-slice": "tomato",
  eggplant: "inner",
  zucchini: "inner",
  potato: "inner",
  pickle: "inner",
  radish: "inner",
  cucumber: "inner",
};

function buildRound(v: ToppingVisual, rng: Rng): Piece {
  const r = v.size * between(rng, 0.88, 1.1);
  const h = v.id === "chevre" ? 0.09 : v.id === "potato" || v.id === "eggplant" ? 0.05 : 0.04;
  const cup = v.id === "pepperoni" || v.id === "chorizo" ? 0.035 : 0;
  const detail = ROUND_DETAIL[v.id];
  const parts = [part(roundedDisc(r, h, cup), v.colors[0])];
  const top = h + cup * 0.5;
  if (detail === "dots" || detail === "mortadella") {
    const n = detail === "mortadella" ? 9 : 6;
    for (let i = 0; i < n; i++) {
      const [x, z] = inDisc(rng, r * 0.7);
      parts.push(part(spot(between(rng, 0.018, 0.04) * (detail === "mortadella" ? 1.4 : 1), top, x, z), v.colors[1], false));
    }
    if (detail === "mortadella")
      for (let i = 0; i < 3; i++) {
        const [x, z] = inDisc(rng, r * 0.65);
        parts.push(part(spot(0.035, top, x, z), v.colors[2], false));
      }
  } else if (detail === "inner") {
    parts.push(part(spot(r * 0.8, h, 0, 0), v.colors[1], false));
  } else if (detail === "marble") {
    for (let i = 0; i < 4; i++) {
      const [x, z] = inDisc(rng, r * 0.55);
      const g = spot(between(rng, 0.05, 0.1), h, 0, 0, 1, between(rng, 0.3, 0.6));
      g.rotateY(rng() * TAU);
      g.translate(x, 0, z);
      parts.push(part(g, v.colors[1], false));
    }
  } else if (detail === "tomato") {
    parts.push(part(spot(r * 0.84, h, 0, 0), v.colors[1], false));
    const n = 4;
    const a0 = rng() * TAU;
    for (let i = 0; i < n; i++) {
      const a = a0 + (i / n) * TAU;
      const g = spot(r * 0.22, h + 0.004, 0, 0, 1, 0.45);
      g.rotateY(-a);
      g.translate(Math.cos(a) * r * 0.45, 0, Math.sin(a) * r * 0.45);
      parts.push(part(g, v.colors[2], false));
    }
  }
  return { parts, radius: r, height: top + 0.01 };
}

function buildCube(v: ToppingVisual, rng: Rng): Piece {
  const s = v.size * between(rng, 0.85, 1.15);
  const [main, second] = v.colors;
  const parts: Part[] = [];
  if (v.id === "lardons") {
    const meat = new RoundedBoxGeometry(s * 1.5, s * 0.75, s * 1.05, 2, s * 0.18);
    meat.translate(0, s * 0.375, 0);
    const fat = new RoundedBoxGeometry(s * 1.5, s * 0.45, s * 1.05, 2, s * 0.15);
    fat.translate(0, s * 0.75 + s * 0.2, 0);
    parts.push(part(meat, main), part(fat, second));
    const g = parts[0].geo;
    g.rotateY(0);
    return { parts: rotateParts(parts, rng() * TAU), radius: s * 0.9, height: s * 1.2 };
  }
  const box = new RoundedBoxGeometry(s * 1.5, s * 0.9, s * 1.3, 2, s * 0.22);
  box.translate(0, s * 0.45, 0);
  parts.push(part(box, main));
  if (second) {
    // Marques de grill.
    for (let i = -1; i <= 1; i += 2) {
      const g = new THREE.BoxGeometry(s * 1.2, 0.006, s * 0.14);
      g.rotateY(0.5);
      g.translate(0, s * 0.9 + 0.003, i * s * 0.3);
      parts.push(part(g, second, false));
    }
  }
  return { parts: rotateParts(parts, rng() * TAU), radius: s * 0.95, height: s * 0.95 };
}

export function rotateParts(parts: Part[], a: number): Part[] {
  for (const p of parts) p.geo.rotateY(a);
  return parts;
}

function buildCrumble(v: ToppingVisual, rng: Rng): Piece {
  const r = v.size * between(rng, 0.7, 1.2);
  const geo = new THREE.IcosahedronGeometry(r, 1);
  const pos = geo.getAttribute("position") as THREE.BufferAttribute;
  const seed = rng() * 100;
  // Même bosse pour les sommets confondus (la géométrie n'est pas indexée).
  for (let k = 0; k < pos.count; k++) {
    const x = pos.getX(k);
    const y = pos.getY(k);
    const z = pos.getZ(k);
    const n = Math.sin(x * 17.1 + seed) * Math.cos(z * 13.7 + seed) + Math.sin(y * 11.3 + seed * 0.5);
    const f = 1 + 0.16 * n;
    pos.setXYZ(k, x * f, y * f * 0.62, z * f);
  }
  geo.computeVertexNormals();
  geo.translate(0, r * 0.45, 0);
  // Au-delà de deux couleurs, un mélange (légumes rôtis) : chaque morceau la sienne.
  const color = v.colors.length > 2 ? v.colors[Math.floor(rng() * v.colors.length)] : v.colors[0];
  return { parts: [part(geo, shade(color, between(rng, -0.05, 0.05)))], radius: r, height: r * 0.95 };
}

function buildLeaf(v: ToppingVisual, rng: Rng): Piece {
  const L = v.size * 2 * between(rng, 0.85, 1.12);
  const [green, vein] = v.colors;
  const lobed = v.id === "rocket";
  const round = v.id === "spinach" || v.id === "salad";
  const W = L * (round ? 0.4 : lobed ? 0.22 : 0.3);
  const halfWidth = (t: number) => {
    const body = Math.pow(Math.sin(Math.PI * Math.min(1, t * (round ? 1 : 1.08))), round ? 0.55 : 0.8) * (1 - 0.18 * t);
    if (!lobed) return W * body;
    return W * body * (0.45 + 0.55 * Math.abs(Math.sin(Math.PI * t * 4.5)));
  };
  const arch = L * between(rng, 0.06, 0.11);
  const vfold = round ? 0.12 : 0.34;
  const lift = (t: number, s: number) => arch * Math.sin(Math.PI * t) + vfold * Math.abs(s) * halfWidth(t);
  const leaf = sheet({ length: L, halfWidth, lift, thickness: 0.018, nT: lobed ? 26 : 16, nS: 6, color: green });
  const parts: Part[] = [part(leaf, null)];
  if (!lobed && v.id !== "dried-tomato") {
    // Nervure centrale, en aplat plus clair.
    const rib = sheet({
      length: L * 0.84,
      halfWidth: () => 0.013,
      lift: (t) => lift(0.06 + t * 0.84, 0) + 0.012,
      thickness: 0.004,
      nT: 12,
      nS: 1,
      color: vein,
    });
    rib.translate(-L * 0.02, 0, 0);
    parts.push(part(rib, null, false));
  }
  return { parts: seatParts(parts, 0.012), radius: L * 0.5, height: arch + vfold * W + 0.03 };
}

/** Ramène un groupe de parts à y = 0 ensemble (le plus bas de toutes). */
export function seatParts(parts: Part[], lift = 0): Part[] {
  let min = Infinity;
  for (const p of parts) {
    p.geo.computeBoundingBox();
    min = Math.min(min, p.geo.boundingBox?.min.y ?? 0);
  }
  for (const p of parts) p.geo.translate(0, -min + lift, 0);
  return parts;
}

function buildRibbon(v: ToppingVisual, rng: Rng): Piece {
  const L = v.size * 2.1 * between(rng, 0.85, 1.12);
  const W = v.size * 0.4;
  const [meat, fat] = v.colors;
  const ph = rng() * TAU;
  const waves = between(rng, 1.1, 1.6);
  const salmon = v.id === "salmon";
  const geo = sheet({
    length: L,
    halfWidth: (t) => W * (1 + 0.1 * Math.sin(t * 9 + ph)) * Math.min(1, Math.pow(Math.min(t, 1 - t) / 0.06 + 0.25, 0.5)),
    lift: (t, s) => 0.075 * Math.sin(t * TAU * waves + ph) + 0.03 * s * s,
    thickness: 0.024,
    nT: 26,
    nS: 8,
    colorAt: salmon ? (t, s) => ((t * 7 + s * 0.6) % 1 < 0.14 ? fat : meat) : (_t, s) => (s > 0.55 ? fat : meat),
  });
  return { parts: [part(seat(geo, 0.004), null)], radius: L * 0.5, height: 0.2 };
}

function buildFold(v: ToppingVisual, rng: Rng): Piece {
  const L = v.size * 2 * between(rng, 0.9, 1.1);
  const W = L * 0.42;
  const [meat, edge] = v.colors;
  const geo = sheet({
    length: L,
    halfWidth: (t) => W * Math.min(1, Math.pow(Math.min(t, 1 - t) / 0.1 + 0.35, 0.5)),
    lift: (t, s) => 0.11 * Math.sin(Math.PI * t) * (0.55 + 0.45 * s),
    thickness: 0.03,
    nT: 16,
    nS: 8,
    colorAt: (t, s) => (Math.abs(s) > 0.8 || t < 0.06 || t > 0.94 ? edge : meat),
  });
  return { parts: [part(seat(geo, 0.004), null)], radius: L * 0.52, height: 0.16 };
}

function buildStrip(v: ToppingVisual, rng: Rng): Piece {
  const L = v.size * 2 * between(rng, 0.85, 1.1);
  // Aiguillette de poulet (salades) : plus large et plus épaisse qu'une lanière de lard.
  const chicken = v.id === "chicken-strip";
  const W = v.id === "asparagus" ? 0.055 : chicken ? 0.2 : 0.14;
  const [a, b] = v.colors;
  const ph = rng() * TAU;
  const colorAt =
    v.id === "pancetta"
      ? (_t: number, s: number) => (s < -0.55 || (s > 0.05 && s < 0.38) ? b : a)
      : v.id === "asparagus"
        ? (t: number) => (t > 0.82 ? b : a)
        : (_t: number, s: number) => (s > 0.2 ? b : a);
  const geo = sheet({
    length: L,
    halfWidth: (t) => W * Math.min(1, Math.pow(Math.min(t, 1 - t) / 0.06 + 0.3, 0.5)),
    lift: (t) => 0.035 * Math.sin(t * TAU * 1.5 + ph),
    thickness: v.id === "asparagus" || chicken ? 0.07 : 0.035,
    nT: 18,
    nS: 10,
    colorAt,
  });
  return { parts: [part(seat(geo, 0.004), null)], radius: L * 0.5, height: 0.1 };
}

/** Demi-œuf dur couché, la coupe en l'air : le blanc en dôme, le jaune au centre (salades). */
function buildEggHalf(v: ToppingVisual, rng: Rng): Piece {
  const r = v.size * between(rng, 0.92, 1.08);
  const [white, yolk] = v.colors;
  const dome = new THREE.SphereGeometry(r, 20, 8, 0, TAU, Math.PI / 2, Math.PI / 2);
  dome.scale(1.3, 0.78, 1);
  dome.translate(0, r * 0.78, 0);
  const cut = new THREE.CylinderGeometry(r, r, 0.014, 24);
  cut.scale(1.3, 1, 1);
  cut.translate(0, r * 0.78 + 0.005, 0);
  const center = ellipsoid(r * 0.5, 0.4, 16);
  center.scale(1.15, 1, 1);
  center.translate(0, r * 0.78 + 0.012, 0);
  return { parts: rotateParts([part(dome, white), part(cut, white), part(center, yolk)], rng() * TAU), radius: r * 1.3, height: r * 0.78 + r * 0.2 + 0.02 };
}

/** Une tartine grillée ; avec une troisième couleur, sa rondelle de fromage fondant (chèvre chaud). */
function buildToast(v: ToppingVisual, rng: Rng): Piece {
  const s = v.size * between(rng, 0.9, 1.1);
  const [crust, crumb, cheese] = v.colors;
  const bread = new RoundedBoxGeometry(s * 1.9, 0.13, s * 1.25, 2, 0.05);
  bread.translate(0, 0.065, 0);
  // La mie grillée, en aplat plus clair sur le dessus.
  const face = new RoundedBoxGeometry(s * 1.7, 0.008, s * 1.05, 1, 0.003);
  face.translate(0, 0.134, 0);
  const parts: Part[] = [part(bread, crust), part(face, crumb, false)];
  let height = 0.14;
  if (cheese) {
    const round = roundedDisc(s * 0.6, 0.13, 0.02, 24);
    round.translate(0, 0.13, 0);
    parts.push(part(round, cheese));
    // Gratiné : une tache dorée sur le dessus du fromage.
    parts.push(part(spot(s * 0.3, 0.27, s * 0.05, -s * 0.04, 1, 0.8), crust, false));
    height = 0.29;
  }
  return { parts: rotateParts(parts, rng() * TAU), radius: s * 1.1, height };
}

function buildRing(v: ToppingVisual, rng: Rng): Piece {
  const s = v.size * between(rng, 0.9, 1.1);
  const thin = v.id === "calamari" || v.id === "jalapeno" || v.id === "chili";
  const R = s * (thin ? 0.68 : 0.62);
  const tube = s * (thin ? 0.26 : 0.4);
  const geo = new THREE.TorusGeometry(R, tube, 10, 24);
  geo.rotateX(Math.PI / 2);
  geo.scale(1, 0.75, 1);
  geo.translate(0, tube * 0.75, 0);
  const parts = [part(geo, v.colors[0])];
  if (v.id === "jalapeno" || v.id === "chili") {
    for (let i = 0; i < 3; i++) {
      const [x, z] = inDisc(rng, R * 0.35);
      const g = ellipsoid(s * 0.09, 0.6, 8);
      g.translate(x, s * 0.08, z);
      parts.push(part(g, "#f3e2a8", false));
    }
  }
  return { parts, radius: R + tube, height: tube * 1.5 };
}

function buildArc(v: ToppingVisual, rng: Rng): Piece {
  const onion = v.id === "onion" || v.id === "red-onion";
  const R = v.size * between(rng, 0.8, 1.1);
  const tube = onion ? 0.032 : 0.06;
  const arc = onion ? between(rng, Math.PI * 0.9, Math.PI * 1.4) : between(rng, Math.PI * 0.45, Math.PI * 0.75);
  const geo = new THREE.TorusGeometry(R, tube, 8, 28, arc);
  geo.rotateX(Math.PI / 2);
  geo.scale(1, onion ? 0.8 : 0.5, onion ? 1 : 1);
  geo.translate(-R * Math.cos(arc / 2), tube, -R * Math.sin(arc / 2));
  geo.rotateY(arc / 2 - Math.PI / 2);
  const color = v.colors[Math.floor(rng() * (onion ? 1 : v.colors.length))];
  const parts = [part(geo, color)];
  if (onion && v.colors[1]) {
    // Deuxième anneau, plus fin, à l'intérieur (la couche suivante de l'oignon).
    const inner = new THREE.TorusGeometry(R * 0.72, tube * 0.8, 8, 24, arc * 0.9);
    inner.rotateX(Math.PI / 2);
    inner.scale(1, 0.8, 1);
    inner.translate(-R * 0.72 * Math.cos(arc * 0.45), tube, -R * 0.72 * Math.sin(arc * 0.45));
    inner.rotateY(arc * 0.45 - Math.PI / 2);
    parts.push(part(inner, v.colors[1]));
  }
  return { parts, radius: R * 0.8, height: tube * 2 };
}

function buildPearl(v: ToppingVisual, rng: Rng): Piece {
  const r = v.size * between(rng, 0.85, 1.15);
  const geo = ellipsoid(r, 0.82, 10);
  geo.translate(0, r * 0.75, 0);
  return { parts: [part(geo, shade(v.colors[0], between(rng, -0.04, 0.04)))], radius: r, height: r * 1.6 };
}

function buildHalf(v: ToppingVisual, rng: Rng): Piece {
  const r = v.size * between(rng, 0.9, 1.1);
  const [skin, flesh, seeds] = v.colors;
  const dome = new THREE.SphereGeometry(r, 18, 8, 0, TAU, Math.PI / 2, Math.PI / 2);
  dome.scale(1, 0.7, 1);
  dome.translate(0, r * 0.7, 0);
  const cap = new THREE.CylinderGeometry(r, r, 0.012, 18);
  cap.translate(0, r * 0.7 + 0.004, 0);
  const parts = [part(dome, skin), part(cap, flesh)];
  const top = r * 0.7 + 0.01;
  if (seeds) {
    if (v.id === "fig") {
      for (let i = 0; i < 9; i++) {
        const [x, z] = inDisc(rng, r * 0.6);
        parts.push(part(spot(0.014, top, x, z), seeds, false));
      }
    } else {
      const a0 = rng() * TAU;
      for (let i = 0; i < 3; i++) {
        const a = a0 + (i / 3) * TAU;
        const g = spot(r * 0.24, top, 0, 0, 1, 0.5);
        g.rotateY(-a);
        g.translate(Math.cos(a) * r * 0.45, 0, Math.sin(a) * r * 0.45);
        parts.push(part(g, seeds, false));
      }
    }
  }
  return { parts: rotateParts(parts, rng() * TAU), radius: r, height: top };
}

function buildMushroom(v: ToppingVisual, rng: Rng): Piece {
  const L = v.size * 2 * between(rng, 0.85, 1.1);
  const W = L * 0.5;
  const [flesh, skin] = v.colors;
  // Silhouette d'une lamelle : pied étroit (t < .48), chapeau bombé (t ≥ .48).
  const halfWidth = (t: number) => {
    if (t < 0.48) return W * (0.3 + 0.06 * (1 - t / 0.48));
    const u = (t - 0.48) / 0.52;
    return W * Math.pow(Math.max(0, 1 - u * u), 0.55) * (1 - 0.1 * u);
  };
  const geo = sheet({
    length: L,
    halfWidth,
    lift: (t) => 0.02 * Math.sin(Math.PI * t),
    thickness: 0.045,
    nT: 26,
    nS: 10,
    colorAt: (t, s) => (t > 0.5 && (t > 0.9 || Math.abs(s) > 0.84) ? skin : flesh),
  });
  return { parts: [part(seat(geo, 0.004), null)], radius: L * 0.5, height: 0.08 };
}

function buildWedge(v: ToppingVisual, rng: Rng): Piece {
  const L = v.size * 2 * between(rng, 0.85, 1.1);
  const [main, second] = v.colors;
  let halfWidth: (t: number) => number;
  let colorAt: (t: number, s: number) => string;
  let thickness = 0.06;
  switch (v.id) {
    case "pineapple":
      halfWidth = (t) => L * 0.28 * (0.55 + 0.45 * t);
      colorAt = (t) => (t > 0.86 ? second : main);
      thickness = 0.1;
      break;
    case "artichoke":
      halfWidth = (t) => L * 0.42 * Math.pow(Math.sin(Math.PI * Math.min(1, t * 0.92 + 0.04)), 0.7);
      colorAt = (_t, s) => (Math.abs(s) > 0.55 ? main : second);
      break;
    case "avocado":
      halfWidth = (t) => L * 0.27 * Math.pow(Math.sin(Math.PI * t), 0.7) * (0.65 + 0.35 * t);
      colorAt = (_t, s) => (Math.abs(s) > 0.78 ? second : main);
      break;
    default:
      // Poire, pomme : tranche en goutte, peau sur le pourtour.
      halfWidth = (t) => L * 0.25 * Math.pow(Math.sin(Math.PI * t), 0.7) * (0.6 + 0.4 * t);
      colorAt = (t, s) => (Math.abs(s) > 0.8 || t > 0.95 ? second : main);
  }
  const geo = sheet({ length: L, halfWidth, lift: (t) => 0.02 * Math.sin(Math.PI * t), thickness, nT: 16, nS: 10, colorAt });
  return { parts: [part(seat(geo, 0.004), null)], radius: L * 0.5, height: thickness + 0.04 };
}

function buildEgg(v: ToppingVisual, rng: Rng): Piece {
  const r = v.size;
  const white = slab(wobblyShape(r, 0.1, rng), 0.012, 0.03);
  const yolk = ellipsoid(r * 0.36, 0.62, 20);
  yolk.translate(r * 0.08, 0.06 + r * 0.36 * 0.45, -r * 0.05);
  return { parts: [part(white, v.colors[0]), part(yolk, v.colors[1])], radius: r * 1.1, height: 0.06 + r * 0.36 };
}

function buildFish(v: ToppingVisual, rng: Rng): Piece {
  const L = v.size * 2 * between(rng, 0.85, 1.1);
  const W = L * 0.075;
  const [body, line] = v.colors;
  const ph = rng() * TAU;
  const geo = sheet({
    length: L,
    halfWidth: (t) => W * Math.pow(Math.sin(Math.PI * Math.min(1, t * 1.02)), 0.7) * (t < 0.1 ? 0.6 + 4 * t : 1),
    lift: (t) => 0.03 * Math.sin(t * TAU + ph),
    thickness: 0.03,
    nT: 18,
    nS: 6,
    colorAt: (_t, s) => (Math.abs(s) < 0.34 ? line : body),
  });
  return { parts: [part(seat(geo, 0.004), null)], radius: L * 0.5, height: 0.08 };
}

function buildShrimp(v: ToppingVisual, rng: Rng): Piece {
  const R = v.size * 0.55 * between(rng, 0.9, 1.1);
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= 20; i++) {
    const a = (i / 20) * Math.PI * 1.45;
    pts.push(new THREE.Vector3(Math.cos(a) * R, 0, Math.sin(a) * R));
  }
  const tubular = 30;
  const radial = 10;
  const geo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), tubular, R * 0.42, radial, false);
  // Effilée vers la queue, rayée tous les trois anneaux.
  const pos = geo.getAttribute("position") as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const curve = new THREE.CatmullRomCurve3(pts);
  const c = new THREE.Vector3();
  const [shell, stripe] = v.colors;
  for (let k = 0; k < pos.count; k++) {
    const i = Math.floor(k / (radial + 1));
    const u = i / tubular;
    curve.getPointAt(u, c);
    const taper = 1 - 0.65 * u;
    pos.setXYZ(k, c.x + (pos.getX(k) - c.x) * taper, (pos.getY(k) - c.y) * taper * 0.7, c.z + (pos.getZ(k) - c.z) * taper);
    tmp.set(i % 4 === 0 ? stripe : shell);
    colors.set([tmp.r, tmp.g, tmp.b], k * 3);
  }
  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  geo.translate(0, R * 0.3, 0);
  return { parts: rotateParts([part(geo, null)], rng() * TAU), radius: R * 1.3, height: R * 0.6 };
}

/** Une pièce de la recette (les filets et les pluies d'herbes sont posés par la scène). */
export function buildPiece(v: ToppingVisual, rng: Rng, region: Region = PIZZA_REGION): Piece {
  switch (v.shape) {
    case "sauce":
      return buildSauce(v, rng, region);
    case "blob":
      return buildBlob(v, rng);
    case "burrata":
      return buildBurrata(v, rng);
    case "dollop":
      return buildDollop(v, rng);
    case "shaving":
      return buildShaving(v, rng);
    case "grated":
      return buildGrated(v, rng);
    case "melt":
      return buildMelt(v, rng);
    case "round":
      return buildRound(v, rng);
    case "cube":
      return buildCube(v, rng);
    case "leaf":
      return buildLeaf(v, rng);
    case "ribbon":
      return buildRibbon(v, rng);
    case "fold":
      return buildFold(v, rng);
    case "strip":
      return buildStrip(v, rng);
    case "ring":
      return buildRing(v, rng);
    case "arc":
      return buildArc(v, rng);
    case "pearl":
      return buildPearl(v, rng);
    case "half":
      return buildHalf(v, rng);
    case "mushroom":
      return buildMushroom(v, rng);
    case "wedge":
      return buildWedge(v, rng);
    case "egg":
      return buildEgg(v, rng);
    case "fish":
      return buildFish(v, rng);
    case "shrimp":
      return buildShrimp(v, rng);
    case "egg-half":
      return buildEggHalf(v, rng);
    case "toast":
      return buildToast(v, rng);
    default:
      return buildCrumble(v, rng);
  }
}

/** Un filet (miel, balsamique, pesto) : un trait continu en zigzag au-dessus de la couche. */
export function buildDrizzle(v: ToppingVisual, rng: Rng, heightAt: (x: number, z: number) => number, region: Region = PIZZA_REGION): Part[] {
  const parts: Part[] = [];
  const strokes = v.count;
  for (let s = 0; s < strokes; s++) {
    const pts: THREE.Vector3[] = [];
    const a0 = rng() * TAU;
    const n = 7;
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1);
      const along = (t - 0.5) * 2 * INNER_RADIUS * 0.82;
      const across = (s - (strokes - 1) / 2) * 0.8 + 0.3 * Math.sin(t * Math.PI * 3 + a0 + s);
      const x = Math.cos(a0) * along - Math.sin(a0) * across;
      const z = Math.sin(a0) * along + Math.cos(a0) * across;
      pts.push(new THREE.Vector3(x, 0, z));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const path = curve.getPoints(80).map((p) => {
      const [x, z] = region.fit(p.x, p.z);
      return new THREE.Vector3(x, 0, z);
    });
    // Hauteur lissée : le filet passe par-dessus les garnitures en douces
    // ondulations (le plus haut du voisinage, puis une moyenne), sans marches.
    const raw = path.map((p) => heightAt(p.x, p.z));
    const peak = raw.map((_, i) => Math.max(...raw.slice(Math.max(0, i - 4), i + 5)));
    const soft = peak.map((_, i) => {
      const w = peak.slice(Math.max(0, i - 3), i + 4);
      return w.reduce((a, b) => a + b, 0) / w.length;
    });
    const smooth = path.map((p, i) => new THREE.Vector3(p.x, soft[i] + v.size * 0.6, p.z));
    const tube = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(smooth), 120, v.size, 6, false);
    parts.push(part(tube, v.colors[0]));
  }
  return parts;
}

/** Une pluie d'herbes ou d'épices : de petits éclats plats, sans contour. */
export function buildSpecks(v: ToppingVisual, rng: Rng, count: number, heightAt: (x: number, z: number) => number, region: Region = PIZZA_REGION): Part[] {
  const parts: Part[] = [];
  for (let i = 0; i < count; i++) {
    const [x, z] = region.sample(rng, 0.1);
    const s = v.size * between(rng, 0.7, 1.4);
    const g = new THREE.CylinderGeometry(s, s, 0.008, 3 + Math.floor(rng() * 3));
    g.scale(1, 1, between(rng, 0.4, 1));
    g.rotateY(rng() * TAU);
    g.translate(x, heightAt(x, z) + 0.012, z);
    parts.push(part(g, v.colors[Math.floor(rng() * v.colors.length)], false));
  }
  return parts;
}
