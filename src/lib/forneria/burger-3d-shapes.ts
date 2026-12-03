/**
 * Forneria — les formes d'un burger, et sa pile.
 *
 * Même style que la pizza (pizza-3d-shapes.ts) : aplats deux tons, contour
 * encre, géométries construites à la main, couleur par sommet. Le pain est un
 * talon et un chapeau bombé semé de sésame, le steak un disque épais au bord
 * irrégulier, saisi de taches, le cheddar une tranche carrée qui fond sur ses
 * coins, la salade une feuille frisée qui déborde, la sauce une flaque qui
 * coule sur le bord du pain. Les autres garnitures (champignons, œuf,
 * jalapeños…) reprennent les pièces de la pizza, à l'échelle du burger.
 *
 * `buildBurgerLayers` monte la pile : chaque couche se pose sur la précédente,
 * de sorte que le burger fermé est un vrai burger ; la scène (pizza-3d-scene.ts)
 * n'a plus qu'à écarter les couches.
 */
import * as THREE from "three";
import { HeightField, layLayer } from "./pizza-3d-layout";
import {
  TAU,
  between,
  discRegion,
  ellipsoid,
  hashSeed,
  inDisc,
  layerOf,
  part,
  roundedDisc,
  rotateParts,
  seat,
  seededRng,
  shade,
  sheet,
  slab,
  spot,
  wobblyShape,
  type LayerGeometry,
  type Part,
  type Rng,
} from "./pizza-3d-shapes";
import { BUN_LABEL, resolveBurgerIngredient, type BurgerVisual } from "./burger-3d";
import type { ToppingVisual } from "./pizza-3d-toppings";
import type { Pizza3dLayer } from "./types";

/** Rayon du pain. */
export const BUN_RADIUS = 2.05;
/** Rayon d'encombrement du burger : la salade, le steak et les coulures débordent un peu du pain. */
export const BURGER_RADIUS = 2.35;
/** Hauteur du talon, et du chapeau au sommet de son dôme. */
const BOTTOM_H = 0.62;
const DOME_H = 1.5;
/** Rayon du steak (la tranche de fromage retombe au-delà). */
const PATTY_R = 2.12;
/** Où se posent les garnitures en pièces : le dessus du pain, sans déborder. */
const PIECES = discRegion("burger", 1.72);
/** Les pièces de la pizza, agrandies à l'échelle du burger (un pain fait le tiers d'une pizza). */
const PIECE_SCALE = 1.55;

const tmp = new THREE.Color();

/** Une couche de la pile en coordonnées locales : ses parts, posées sur y = 0, et l'épaisseur sur laquelle repose la suivante. */
type Built = { parts: Part[]; height: number };

/** Profil de révolution coloré ([rayon, hauteur, couleur], du centre du dessous au centre du dessus), au tour légèrement tremblé. */
function lathe(profile: [number, number, string][], rng: Rng, segments = 72, wobble = 0.008): THREE.BufferGeometry {
  const geo = new THREE.LatheGeometry(
    profile.map(([r, y]) => new THREE.Vector2(r, y)),
    segments,
  );
  const pos = geo.getAttribute("position") as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const p1 = rng() * TAU;
  const p2 = rng() * TAU;
  for (let k = 0; k < pos.count; k++) {
    const x = pos.getX(k);
    const z = pos.getZ(k);
    const a = Math.atan2(z, x);
    const w = 1 + wobble * Math.sin(3 * a + p1) + wobble * 0.6 * Math.sin(7 * a + p2);
    pos.setXYZ(k, x * w, pos.getY(k), z * w);
    tmp.set(profile[k % profile.length][2]);
    colors.set([tmp.r, tmp.g, tmp.b], k * 3);
  }
  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

/** Couleur par sommet d'après l'orientation : le dessus et le dessous d'une teinte, les flancs d'une autre. */
function colorByNormal(geo: THREE.BufferGeometry, face: string, side: string) {
  geo.computeVertexNormals();
  const pos = geo.getAttribute("position");
  const nor = geo.getAttribute("normal");
  const colors = new Float32Array(pos.count * 3);
  for (let k = 0; k < pos.count; k++) {
    tmp.set(Math.abs(nor.getY(k)) > 0.6 ? face : side);
    colors.set([tmp.r, tmp.g, tmp.b], k * 3);
  }
  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
}

/** Rectangle aux coins arrondis (filet de poisson pané), centré. */
function roundedRect(hw: number, hd: number, r: number): THREE.Shape {
  const s = new THREE.Shape();
  s.moveTo(-hw + r, -hd);
  s.lineTo(hw - r, -hd);
  s.quadraticCurveTo(hw, -hd, hw, -hd + r);
  s.lineTo(hw, hd - r);
  s.quadraticCurveTo(hw, hd, hw - r, hd);
  s.lineTo(-hw + r, hd);
  s.quadraticCurveTo(-hw, hd, -hw, hd - r);
  s.lineTo(-hw, -hd + r);
  s.quadraticCurveTo(-hw, -hd, -hw + r, -hd);
  return s;
}

/**
 * Feuille épaisse en disque (coordonnées polaires) : dessus, dessous et bord
 * fermés. `radius(a)` dessine le tour, `lift(a, u)` la hauteur (u du centre,
 * 0, au bord, 1) — la salade frisée.
 */
function polarSheet(o: {
  radius: (a: number) => number;
  lift: (a: number, u: number) => number;
  thickness: number;
  nA: number;
  nR: number;
  colorAt: (a: number, u: number) => string;
}): THREE.BufferGeometry {
  const { nA, nR } = o;
  const row = nR + 1;
  const layer = nA * row;
  const pos = new Float32Array(layer * 2 * 3);
  const col = new Float32Array(layer * 2 * 3);
  for (let side = 0; side < 2; side++) {
    for (let i = 0; i < nA; i++) {
      const a = (i / nA) * TAU;
      const r = o.radius(a);
      for (let j = 0; j <= nR; j++) {
        const u = j / nR;
        const k = side * layer + i * row + j;
        pos.set([Math.cos(a) * r * u, o.lift(a, u) + (side === 0 ? o.thickness / 2 : -o.thickness / 2), Math.sin(a) * r * u], k * 3);
        tmp.set(o.colorAt(a, u));
        col.set([tmp.r, tmp.g, tmp.b], k * 3);
      }
    }
  }
  const top = (i: number, j: number) => (i % nA) * row + j;
  const bot = (i: number, j: number) => layer + (i % nA) * row + j;
  const idx: number[] = [];
  for (let i = 0; i < nA; i++) {
    for (let j = 0; j < nR; j++) {
      idx.push(top(i, j), top(i + 1, j), top(i + 1, j + 1), top(i, j), top(i + 1, j + 1), top(i, j + 1));
      idx.push(bot(i, j), bot(i + 1, j + 1), bot(i + 1, j), bot(i, j), bot(i, j + 1), bot(i + 1, j + 1));
    }
    // Le bord, tourné vers l'extérieur.
    idx.push(top(i, nR), bot(i + 1, nR), bot(i, nR), top(i, nR), top(i + 1, nR), bot(i + 1, nR));
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

// ————————————————————————————————————————————————————————————————
// Le pain
// ————————————————————————————————————————————————————————————————

/** Le talon : un disque doré au flanc arrondi, la mie grillée en dessus. */
function buildBunBottom(v: BurgerVisual, rng: Rng): Built {
  const [crust, crumb] = v.colors;
  const R = BUN_RADIUS;
  const under = shade(crust, -0.1);
  const geo = lathe(
    [
      [0, 0, under],
      [R * 0.86, 0, under],
      [R * 0.96, 0.05, crust],
      [R, 0.18, crust],
      [R * 0.995, 0.38, crust],
      [R * 0.975, 0.52, crust],
      [R * 0.95, BOTTOM_H - 0.015, shade(crust, 0.06)],
      [R * 0.9, BOTTOM_H, shade(crumb, -0.12)],
      [R * 0.8, BOTTOM_H, crumb],
      [0, BOTTOM_H, crumb],
    ],
    rng,
  );
  return { parts: [part(geo, null)], height: BOTTOM_H };
}

/** Le dôme du chapeau : hauteur à la fraction u du rayon (0 au sommet, 1 au bord). */
const domeY = (u: number) => 0.18 + (DOME_H - 0.18) * Math.pow(Math.max(0, 1 - u * u), 0.55);

/** Le chapeau : la mie dessous, un bandeau plus clair, le dôme doré semé de sésame (sans graines, un pain brioché). */
function buildBunTop(v: BurgerVisual, rng: Rng): Built {
  const [crust, crumb, seed] = v.colors;
  const R = BUN_RADIUS;
  const band = shade(crust, 0.14);
  const profile: [number, number, string][] = [
    [0, 0, crumb],
    [R * 0.9, 0, crumb],
    [R * 0.97, 0.04, band],
    [R * 1.005, 0.16, band],
  ];
  for (const u of [0.99, 0.95, 0.88, 0.78, 0.66, 0.52, 0.36, 0.18, 0]) profile.push([R * u, domeY(u), u > 0.6 ? crust : shade(crust, -0.05)]);
  const parts: Part[] = [part(lathe(profile, rng), null)];
  if (seed) {
    const up = new THREE.Vector3(0, 1, 0);
    const q = new THREE.Quaternion();
    const n = new THREE.Vector3();
    for (let k = 0; k < 46; k++) {
      const u = between(rng, 0.08, 0.84);
      const a = rng() * TAU;
      // Couchées sur le dôme : la normale suit sa pente.
      const slope = -((DOME_H - 0.18) * 0.55 * Math.pow(1 - u * u, -0.45) * 2 * u) / R;
      n.set(-slope * Math.cos(a), 1, -slope * Math.sin(a)).normalize();
      const g = ellipsoid(0.075, 0.34, 8);
      g.scale(1, 1, 0.55);
      g.rotateY(rng() * TAU);
      g.applyQuaternion(q.setFromUnitVectors(up, n));
      g.translate(Math.cos(a) * R * u, domeY(u) - 0.004, Math.sin(a) * R * u);
      parts.push(part(g, seed, false));
    }
  }
  return { parts, height: DOME_H };
}

// ————————————————————————————————————————————————————————————————
// Steaks et galettes
// ————————————————————————————————————————————————————————————————

/** Le steak (ou la galette) : un disque épais au bord irrégulier, saisi de taches. Deux steaks s'empilent. */
function buildPatty(v: BurgerVisual, rng: Rng): Built {
  const [meat, crust, light] = v.colors;
  const n = Math.max(1, Math.min(3, v.count));
  const smash = v.id === "smash";
  const chicken = v.id === "chicken";
  const h = (n > 1 ? 0.36 : 0.44) * (smash ? 0.8 : 1);
  const parts: Part[] = [];
  for (let k = 0; k < n; k++) {
    const r = PATTY_R * between(rng, 0.97, 1.03) * (smash ? 1.03 : chicken ? 0.95 : 1);
    const bevel = h * 0.26;
    const geo = slab(wobblyShape(r - bevel, smash ? 0.055 : 0.028, rng, 72), h - 2 * bevel, bevel);
    if (chicken) geo.scale(1.1, 1, 0.88);
    colorByNormal(geo, meat, crust);
    const yaw = rng() * TAU;
    const piece: Part[] = [part(geo, null)];
    if (chicken) {
      // Filet grillé : les marques de la grille.
      for (let i = -2; i <= 2; i++) {
        const g = new THREE.BoxGeometry(r * 1.7, 0.008, 0.07);
        g.rotateY(0.6);
        g.translate(i * 0.38, h + 0.004, 0);
        piece.push(part(g, crust, false));
      }
    } else {
      for (let i = 0; i < 16; i++) {
        const [x, z] = inDisc(rng, r * 0.74);
        piece.push(part(spot(between(rng, 0.05, 0.14), h, x, z, 1, between(rng, 0.45, 1)), rng() < 0.55 ? light : crust, false));
      }
    }
    for (const p of rotateParts(piece, yaw)) p.geo.translate(0, k * h, 0);
    parts.push(...piece);
  }
  return { parts, height: n * h };
}

/** Poulet ou poisson pané : une pièce gonflée, dorée, hérissée de chapelure. */
function buildCrispy(v: BurgerVisual, rng: Rng): Built {
  const [coat, light, deep] = v.colors;
  const fish = v.id === "fish";
  const h = 0.5;
  const bevel = 0.15;
  const geo = slab(fish ? roundedRect(1.95, 1.2, 0.5) : wobblyShape(PATTY_R * 0.98 - bevel, 0.09, rng, 72), h - 2 * bevel, bevel);
  if (!fish) geo.scale(1.1, 1, 0.9);
  colorByNormal(geo, light, coat);
  const parts: Part[] = [part(geo, null)];
  for (let i = 0; i < 44; i++) {
    const [x, z] = fish ? [between(rng, -1.7, 1.7), between(rng, -0.95, 0.95)] : inDisc(rng, 1.75);
    const g = new THREE.IcosahedronGeometry(between(rng, 0.035, 0.07), 0);
    g.translate(fish ? x : x * 1.1, h + 0.005, fish ? z : z * 0.9);
    parts.push(part(g, rng() < 0.5 ? deep : shade(light, 0.06), false));
  }
  return { parts: rotateParts(parts, rng() * TAU), height: h };
}

/** Viande effilochée : un tas de brins laqués sur un fond de sauce. */
function buildPulled(v: BurgerVisual, rng: Rng): Built {
  const [meat, light, dark] = v.colors;
  const parts: Part[] = [part(slab(wobblyShape(PATTY_R * 0.86, 0.07, rng, 48), 0.08, 0.05), dark)];
  for (let i = 0; i < 64; i++) {
    const [x, z] = inDisc(rng, PATTY_R * 0.8);
    const d = Math.hypot(x, z) / (PATTY_R * 0.8);
    const g = ellipsoid(between(rng, 0.06, 0.09), 0.7, 8);
    g.scale(between(rng, 3, 5), 1, 1);
    g.rotateZ(between(rng, -0.35, 0.35));
    g.rotateY(rng() * TAU);
    g.translate(x, 0.12 + 0.34 * (1 - d * d) * between(rng, 0.6, 1), z);
    parts.push(part(g, [meat, light, meat][Math.floor(rng() * 3)]));
  }
  return { parts, height: 0.5 };
}

// ————————————————————————————————————————————————————————————————
// Fromage, crudités, garnitures
// ————————————————————————————————————————————————————————————————

/**
 * La tranche de fromage : un carré qui fond sur le steak et retombe par ses
 * coins, plus foncé là où il coule. Double : deux tranches croisées.
 */
function buildSlice(v: BurgerVisual, rng: Rng): Built {
  const [color, vein] = v.colors;
  const n = Math.max(1, Math.min(3, v.count));
  const s = PATTY_R * 0.9;
  const flat = PATTY_R * 0.86;
  const corner = s * Math.SQRT2;
  const melt = shade(color, -0.08);
  const parts: Part[] = [];
  for (let k = 0; k < n; k++) {
    const ph = rng() * TAU;
    const over = (t: number, w: number) => Math.max(0, Math.hypot((t - 0.5) * 2 * s, w * s) - flat) / (corner - flat);
    const geo = sheet({
      length: 2 * s,
      halfWidth: () => s,
      lift: (t, w) => 0.012 * Math.sin((t - 0.5) * 2 * s * 2.3 + w * s * 1.7 + ph),
      thickness: 0.045,
      nT: 24,
      nS: 24,
      colorAt: (t, w) => (over(t, w) > 0.12 ? melt : color),
    });
    // Au-delà du bord du steak, la tranche se replie : elle déborde juste ce
    // qu'il faut pour passer le bord, puis ses coins pendent le long du steak.
    const pos = geo.getAttribute("position") as THREE.BufferAttribute;
    const out = PATTY_R * 1.09 - flat;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const d = Math.hypot(x, z);
      if (d <= flat) continue;
      const o = d - flat;
      const nd = flat + Math.min(o, out);
      const drop = 0.3 * Math.min(o, out) + Math.max(0, o - out);
      pos.setXYZ(i, (x * nd) / d, pos.getY(i) - drop, (z * nd) / d);
    }
    geo.computeVertexNormals();
    geo.rotateY(ph + k * 0.7);
    geo.translate(0, 0.03 + k * 0.05, 0);
    parts.push(part(geo, null));
    // Un bleu : ses veines, en aplats.
    if (vein)
      for (let i = 0; i < 10; i++) {
        const [x, z] = inDisc(rng, flat * 0.8);
        parts.push(part(spot(between(rng, 0.04, 0.09), 0.055 + k * 0.05, x, z, 1, between(rng, 0.4, 1)), vein, false));
      }
  }
  return { parts, height: 0.06 + (n - 1) * 0.05 };
}

/** La salade : une grande feuille frisée qui déborde du pain, côtes claires au centre. */
function buildLettuce(v: BurgerVisual, rng: Rng): Built {
  const [green, light] = v.colors;
  const R = BUN_RADIUS * 1.12;
  const [p1, p2, p3, p4] = [rng() * TAU, rng() * TAU, rng() * TAU, rng() * TAU];
  const geo = polarSheet({
    nA: 120,
    nR: 9,
    thickness: 0.035,
    radius: (a) => R * (1 + 0.05 * Math.sin(5 * a + p1) + 0.035 * Math.sin(13 * a + p2)),
    lift: (a, u) => 0.07 * u + (0.12 * Math.sin(11 * a + p3) + 0.05 * Math.sin(23 * a + p4)) * Math.pow(u, 4),
    colorAt: (_a, u) => (u < 0.42 ? light : green),
  });
  return { parts: [part(geo, null)], height: 0.2 };
}

/** Trois grandes rondelles de tomate, en éventail. */
function buildTomato(v: BurgerVisual, rng: Rng): Built {
  const [skin, flesh, seeds] = v.colors;
  const parts: Part[] = [];
  const a0 = rng() * TAU;
  const h = 0.13;
  for (let k = 0; k < 3; k++) {
    const a = a0 + (k * TAU) / 3 + between(rng, -0.15, 0.15);
    const r = 0.86 * between(rng, 0.95, 1.05);
    const slice: Part[] = [part(roundedDisc(r, h, 0, 32), skin), part(spot(r * 0.86, h, 0, 0), flesh, false)];
    const s0 = rng() * TAU;
    for (let i = 0; i < 4; i++) {
      const sa = s0 + (i / 4) * TAU;
      const g = spot(r * 0.2, h + 0.004, 0, 0, 1, 0.5);
      g.rotateY(-sa);
      g.translate(Math.cos(sa) * r * 0.48, 0, Math.sin(sa) * r * 0.48);
      slice.push(part(g, seeds, false));
    }
    for (const p of slice) p.geo.translate(Math.cos(a) * 0.95, k * 0.025, Math.sin(a) * 0.95);
    parts.push(...slice);
  }
  return { parts, height: h + 0.06 };
}

/** Rondelles d'oignon cru : des anneaux doubles, jetés au hasard. */
function buildOnion(v: BurgerVisual, rng: Rng): Built {
  const [ring, inner] = v.colors;
  const parts: Part[] = [];
  for (let k = 0; k < 4; k++) {
    const R = between(rng, 0.5, 0.78);
    const [x, z] = inDisc(rng, 1.05);
    const y = 0.045 + k * 0.022;
    for (const [rr, tube, color] of [
      [R, 0.055, ring],
      [R * 0.74, 0.04, inner],
    ] as [number, number, string][]) {
      const g = new THREE.TorusGeometry(rr, tube, 8, 40);
      g.rotateX(Math.PI / 2);
      g.scale(1, 0.75, 1);
      g.translate(x, y, z);
      parts.push(part(g, color));
    }
  }
  return { parts, height: 0.14 };
}

/** Rondelles de cornichon : une au centre, cinq autour. */
function buildPickles(v: BurgerVisual, rng: Rng): Built {
  const [skin, flesh] = v.colors;
  const parts: Part[] = [];
  const a0 = rng() * TAU;
  const spots: [number, number][] = [[0, 0]];
  for (let k = 0; k < 5; k++) {
    const a = a0 + (k / 5) * TAU + between(rng, -0.2, 0.2);
    spots.push([Math.cos(a) * 1.08, Math.sin(a) * 1.08]);
  }
  spots.forEach(([x, z], k) => {
    const r = 0.34 * between(rng, 0.9, 1.08);
    const slice: Part[] = [part(roundedDisc(r, 0.06, 0, 20), skin), part(spot(r * 0.74, 0.06, 0, 0), flesh, false)];
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * TAU;
      slice.push(part(spot(0.022, 0.064, Math.cos(a) * r * 0.35, Math.sin(a) * r * 0.35), shade(flesh, 0.12), false));
    }
    for (const p of slice) p.geo.translate(x, (k % 2) * 0.012, z);
    parts.push(...slice);
  });
  return { parts, height: 0.085 };
}

/** Coleslaw : un fond crémeux hérissé de lanières de chou et de carotte. */
function buildSlaw(v: BurgerVisual, rng: Rng): Built {
  const [cabbage, green, red, carrot] = v.colors;
  const parts: Part[] = [part(slab(wobblyShape(1.8, 0.06, rng, 48), 0.03, 0.03), shade(cabbage, -0.04))];
  for (let i = 0; i < 90; i++) {
    const [x, z] = inDisc(rng, 1.7);
    const d = Math.hypot(x, z) / 1.7;
    const g = new THREE.BoxGeometry(between(rng, 0.25, 0.42), 0.022, 0.045);
    g.rotateZ(between(rng, -0.4, 0.4));
    g.rotateY(rng() * TAU);
    g.translate(x, 0.09 + 0.16 * (1 - d * d) * rng(), z);
    const c = rng();
    parts.push(part(g, c < 0.6 ? cabbage : c < 0.78 ? green : c < 0.9 ? red : carrot, false));
  }
  return { parts, height: 0.28 };
}

/** Trois tranches de bacon ondulées, veinées de gras, qui dépassent du pain. */
function buildBacon(v: BurgerVisual, rng: Rng): Built {
  const [meat, fat] = v.colors;
  const parts: Part[] = [];
  const yaw = rng() * TAU;
  for (let k = 0; k < 3; k++) {
    const ph = rng() * TAU;
    const geo = sheet({
      length: 3.6 * between(rng, 0.92, 1.05),
      halfWidth: (t) => 0.23 * (1 + 0.08 * Math.sin(t * 9 + ph)) * Math.min(1, Math.pow(Math.min(t, 1 - t) / 0.05 + 0.3, 0.5)),
      lift: (t, s) => 0.07 * Math.sin(t * TAU * 1.7 + ph) + 0.015 * s * s,
      thickness: 0.05,
      nT: 30,
      nS: 8,
      colorAt: (_t, s) => (s < -0.55 || (s > -0.1 && s < 0.18) || s > 0.8 ? fat : meat),
    });
    seat(geo, 0);
    geo.translate(between(rng, -0.25, 0.25), 0.02 * k, (k - 1) * 0.62);
    geo.rotateY(yaw + between(rng, -0.12, 0.12));
    parts.push(part(geo, null));
  }
  return { parts, height: 0.2 };
}

/**
 * La sauce : une flaque étalée sur le talon, qui coule par-dessus le bord du
 * pain. Une deuxième sauce se pose en filet sur la première ; le guacamole
 * et le fromage frais s'étalent épais, sans couler.
 */
function buildSpread(v: BurgerVisual, rng: Rng, asDrizzle: boolean): Built {
  const color = v.colors[0];
  if (asDrizzle) {
    const ph = rng() * TAU;
    const yaw = rng() * TAU;
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 40; i++) {
      const t = i / 40;
      const x = (t - 0.5) * 3;
      const z = 0.5 * Math.sin(t * TAU * 2.5 + ph) * Math.sqrt(Math.max(0, 1 - (x / 1.75) ** 2));
      pts.push(new THREE.Vector3(x * Math.cos(yaw) - z * Math.sin(yaw), 0.05, x * Math.sin(yaw) + z * Math.cos(yaw)));
    }
    return { parts: [part(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 120, 0.045, 6, false), color)], height: 0.09 };
  }
  const thick = v.id === "guacamole" ? 0.14 : v.id === "cream-cheese" ? 0.1 : 0.04;
  const bevel = Math.min(0.03, thick * 0.4);
  const liquid = thick < 0.06;
  // Une flaque aux bords en lobes (la sauce s'étale en coulant), pas un disque.
  const parts: Part[] = [part(slab(wobblyShape(liquid ? 1.78 : 1.85, liquid ? 0.075 : 0.08, rng, 72), thick - 2 * bevel, bevel), color)];
  if (v.id === "guacamole") {
    for (let i = 0; i < 16; i++) {
      const [x, z] = inDisc(rng, 1.5);
      parts.push(part(spot(between(rng, 0.04, 0.09), thick, x, z), shade(color, -0.14), false));
    }
  } else if (liquid) {
    // Le brillant : deux reflets plus clairs sur la flaque.
    for (let i = 0; i < 2; i++) {
      const [x, z] = inDisc(rng, 1.0);
      const g = spot(between(rng, 0.14, 0.24), thick, x, z, 1, 0.45);
      g.rotateY(rng() * TAU);
      parts.push(part(g, shade(color, 0.12), false));
    }
    // Trois coulures : des langues qui s'avancent jusqu'au bord de la mie.
    const a0 = rng() * TAU;
    for (let k = 0; k < 3; k++) {
      const a = a0 + (k * TAU) / 3 + between(rng, -0.5, 0.5);
      const tongue = ellipsoid(0.15, 0.24, 12);
      tongue.scale(1.8, 1, 0.85);
      tongue.rotateY(-a);
      tongue.translate(Math.cos(a) * 1.88, 0.012, Math.sin(a) * 1.88);
      parts.push(part(tongue, color));
    }
  }
  return { parts, height: thick };
}

/** Onion rings : trois anneaux panés, dodus. */
function buildRings(v: BurgerVisual, rng: Rng): Built {
  const [coat, light] = v.colors;
  const parts: Part[] = [];
  const a0 = rng() * TAU;
  for (let k = 0; k < 3; k++) {
    const a = a0 + (k * TAU) / 3;
    const cx = Math.cos(a) * 0.72;
    const cz = Math.sin(a) * 0.72;
    const y = 0.15 + k * 0.05;
    const g = new THREE.TorusGeometry(0.6, 0.19, 12, 30);
    g.rotateX(Math.PI / 2);
    g.scale(1, 0.8, 1);
    g.translate(cx, y, cz);
    parts.push(part(g, k % 2 ? coat : shade(coat, 0.05)));
    for (let i = 0; i < 10; i++) {
      const t = rng() * TAU;
      const c = new THREE.IcosahedronGeometry(between(rng, 0.03, 0.05), 0);
      c.translate(cx + Math.cos(t) * 0.6, y + 0.15, cz + Math.sin(t) * 0.6);
      parts.push(part(c, light, false));
    }
  }
  return { parts, height: 0.42 };
}

/** Une tranche d'ananas : un anneau épais, l'écorce plus sombre. */
function buildPineapple(v: BurgerVisual, rng: Rng): Built {
  const [flesh, rim] = v.colors;
  const geo = lathe(
    [
      [0.3, 0, flesh],
      [0.98, 0, rim],
      [1.02, 0.07, rim],
      [0.98, 0.14, rim],
      [0.9, 0.14, flesh],
      [0.3, 0.14, flesh],
      [0.27, 0.07, flesh],
      [0.3, 0, flesh],
    ],
    rng,
    48,
    0.01,
  );
  return { parts: [part(geo, null)], height: 0.14 };
}

/** Galette de pommes de terre (rösti) : dorée, striée de brins grillés. */
function buildRosti(v: BurgerVisual, rng: Rng): Built {
  const [gold, deep] = v.colors;
  const geo = slab(wobblyShape(1.75, 0.07, rng, 48), 0.1, 0.045);
  colorByNormal(geo, gold, deep);
  const parts: Part[] = [part(geo, null)];
  for (let i = 0; i < 34; i++) {
    const [x, z] = inDisc(rng, 1.5);
    const g = new THREE.BoxGeometry(between(rng, 0.22, 0.4), 0.02, 0.035);
    g.rotateY(rng() * TAU);
    g.translate(x, 0.19, z);
    parts.push(part(g, deep, false));
  }
  return { parts, height: 0.19 };
}

/**
 * Les garnitures de la pizza (champignons, œuf, jalapeños, roquette…),
 * agrandies à l'échelle du burger et posées sur le dessus du pain, sans se
 * chevaucher — en moins grand nombre : la place est plus petite.
 */
function buildPieces(visuals: ToppingVisual[], rng: Rng): Built {
  const scaled = visuals.map((v) => ({
    ...v,
    size: v.size * (v.shape === "drizzle" || v.shape === "specks" ? 1.2 : PIECE_SCALE),
    count: v.count === 1 ? 1 : Math.max(3, Math.min(9, Math.round(v.count * 0.35))),
  }));
  const parts: Part[] = [];
  layLayer(scaled, rng, new HeightField(() => 0), [], parts, parts, PIECES);
  let height = 0;
  for (const p of parts) {
    p.geo.computeBoundingBox();
    height = Math.max(height, p.geo.boundingBox?.max.y ?? 0);
  }
  // La couche suivante s'y pose en l'écrasant un peu.
  return { parts, height: Math.max(0.08, height * 0.8) };
}

function buildUnit(v: BurgerVisual, rng: Rng, drizzle: boolean): Built {
  switch (v.shape) {
    case "patty":
      return buildPatty(v, rng);
    case "crispy":
      return buildCrispy(v, rng);
    case "pulled":
      return buildPulled(v, rng);
    case "slice":
      return buildSlice(v, rng);
    case "lettuce":
      return buildLettuce(v, rng);
    case "tomato":
      return buildTomato(v, rng);
    case "onion":
      return buildOnion(v, rng);
    case "pickles":
      return buildPickles(v, rng);
    case "slaw":
      return buildSlaw(v, rng);
    case "bacon":
      return buildBacon(v, rng);
    case "spread":
      return buildSpread(v, rng, drizzle);
    case "rings":
      return buildRings(v, rng);
    case "pineapple":
      return buildPineapple(v, rng);
    case "rosti":
      return buildRosti(v, rng);
    default:
      return buildPieces(v.topping ? [v.topping] : [], rng);
  }
}

/**
 * Monte le burger, sans rendu : pour chaque couche du plan (planBurgerLayers),
 * ses pièces posées sur la précédente — le talon, puis la sauce, les
 * crudités, le steak… et le chapeau. Une couche fusionnée empile ses
 * ingrédients. Même graine, même dessin.
 */
export function buildBurgerLayers(layers: Pizza3dLayer[], seed = ""): LayerGeometry[] {
  const rng = seededRng(hashSeed(`${seed}|${layers.map((l) => l.label).join("|")}`));
  let y = 0;
  return layers.map((layer, i) => {
    let built: Built;
    if (layer.kind === "bun") {
      const bread = resolveBurgerIngredient(layer.parts?.[0] ?? layer.label);
      const visual = bread.role === "bread" ? bread.visual : resolveBurgerIngredient(BUN_LABEL).visual;
      built = i === 0 ? buildBunBottom(visual, rng) : buildBunTop(visual, rng);
    } else {
      const units = (layer.parts ?? [layer.label]).map((label) => resolveBurgerIngredient(label).visual);
      const parts: Part[] = [];
      let local = 0;
      let spreads = 0;
      for (let k = 0; k < units.length; ) {
        let unit: Built;
        if (units[k].shape === "pieces") {
          // Les garnitures en pièces qui se suivent se posent ensemble.
          const group: ToppingVisual[] = [];
          for (; k < units.length && units[k].shape === "pieces"; k++) {
            const topping = units[k].topping;
            if (topping) group.push(topping);
          }
          unit = buildPieces(group, rng);
        } else {
          unit = buildUnit(units[k], rng, units[k].shape === "spread" && spreads++ > 0);
          k++;
        }
        for (const p of unit.parts) p.geo.translate(0, local, 0);
        parts.push(...unit.parts);
        local += unit.height;
      }
      built = { parts, height: local };
    }
    for (const p of built.parts) p.geo.translate(0, y, 0);
    const geo = layerOf(built.parts, y);
    y += built.height;
    return geo;
  });
}
