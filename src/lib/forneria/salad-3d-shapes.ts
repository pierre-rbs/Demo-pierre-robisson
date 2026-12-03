/**
 * Forneria — les formes d'une salade : le saladier, le lit en dôme, et la
 * pose des garnitures.
 *
 * Même style que la pizza (pizza-3d-shapes.ts). Le saladier est une coupe de
 * céramique crème cerclée de tomate — la charte ; le lit, un dôme qui dépasse
 * du bord : des feuilles froissées, penchées au hasard sur un fond plus
 * sombre (un trou entre deux feuilles a l'air d'une ombre), ou un dôme de
 * grains, ou un tas de pâtes. Les garnitures de la pizza s'y posent en
 * suivant sa pente (pizza-3d-layout.ts), l'assaisonnement en filet dessus.
 */
import * as THREE from "three";
import { HeightField, layLayer, type Placed } from "./pizza-3d-layout";
import {
  TAU,
  between,
  buildPiece,
  discRegion,
  ellipsoid,
  hashSeed,
  layerOf,
  part,
  seededRng,
  shade,
  type LayerGeometry,
  type Part,
  type Rng,
} from "./pizza-3d-shapes";
import type { ToppingVisual } from "./pizza-3d-toppings";
import { defaultSaladBed, resolveSaladBed, resolveSaladLayer, type SaladBed, type SaladBedKind } from "./salad-3d";
import type { Pizza3dLayer } from "./types";

/** Rayon du saladier au bord, et hauteur du bord. */
export const BOWL_RADIUS = 2.98;
export const BOWL_RIM_Y = 1.47;
/** Le lit : son rayon, sa hauteur au bord (juste sous le bord du saladier) et au sommet de son dôme. */
const BED_RADIUS = 2.7;
export const BED_EDGE_Y = 1.3;
const BED_TOP: Record<SaladBedKind, number> = { leaves: 2.05, grain: 1.86, pasta: 1.9 };
/** Où se posent les garnitures : le haut du dôme, loin du bord. */
const REGION = discRegion("salad", 2.15);
const UP = new THREE.Vector3(0, 1, 0);

const CERAMIC = "#f4ecdb";
/** L'intérieur, plus sable que le dehors : le riz blanc s'en détache. */
const GLAZE = "#e2cfa6";
const BAND = "#c63d26";
const FOOT = "#dccbab";

/** Hauteur du lit en (x, z) : un dôme, qui plonge au-delà de son bord. */
export function bedHeight(kind: SaladBedKind, x: number, z: number): number {
  const u = Math.hypot(x, z) / BED_RADIUS;
  if (u >= 1) return BED_EDGE_Y - (u - 1) * 3;
  return BED_EDGE_Y + (BED_TOP[kind] - BED_EDGE_Y) * (1 - u * u);
}

/** Normale du dôme en (x, z). */
function bedNormal(kind: SaladBedKind, x: number, z: number, out = new THREE.Vector3()): THREE.Vector3 {
  const r = Math.hypot(x, z);
  if (r < 1e-6 || r >= BED_RADIUS) return out.set(0, 1, 0);
  const slope = (2 * (BED_TOP[kind] - BED_EDGE_Y) * r) / (BED_RADIUS * BED_RADIUS);
  return out.set((slope * x) / r, 1, (slope * z) / r).normalize();
}

/** Profil de révolution coloré ([rayon, hauteur, couleur]) : des points confondus changent la couleur d'un coup (le bandeau). */
function colorLathe(profile: [number, number, string][], segments: number): THREE.BufferGeometry {
  const geo = new THREE.LatheGeometry(
    profile.map(([r, y]) => new THREE.Vector2(r, y)),
    segments,
  );
  const pos = geo.getAttribute("position") as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  for (let k = 0; k < pos.count; k++) {
    c.set(profile[k % profile.length][2]);
    colors.set([c.r, c.g, c.b], k * 3);
  }
  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

/** Le saladier : une coupe creuse sur son pied, crème, cerclée d'un bandeau tomate sous le bord. */
function buildBowl(): Part[] {
  const geo = colorLathe(
    [
      [0, 0.03, FOOT],
      [1.3, 0.03, FOOT],
      [1.36, 0, FOOT],
      [1.44, 0.1, CERAMIC],
      [1.8, 0.3, CERAMIC],
      [2.3, 0.66, CERAMIC],
      [2.62, 0.98, CERAMIC],
      [2.62, 0.98, BAND],
      [2.8, 1.2, BAND],
      [2.8, 1.2, CERAMIC],
      [2.93, 1.38, CERAMIC],
      [BOWL_RADIUS, 1.44, CERAMIC],
      [2.92, BOWL_RIM_Y, CERAMIC],
      [2.85, 1.44, GLAZE],
      [2.6, 1.14, GLAZE],
      [2.2, 0.76, GLAZE],
      [1.7, 0.44, GLAZE],
      [1.0, 0.24, GLAZE],
      [0, 0.22, GLAZE],
    ],
    96,
  );
  return [part(geo, null)];
}

/** Le dôme du lit, décalé de `offset` : son pied suit l'intérieur du saladier, sans jamais le traverser. */
function domeGeometry(kind: SaladBedKind, offset: number): THREE.BufferGeometry {
  const profile = [
    [0, 0.26],
    [1.65, 0.46],
    [2.15, 0.78],
    [2.55, 1.12],
  ].map(([r, y]) => new THREE.Vector2(r, y));
  for (let k = 0; k <= 14; k++) {
    const r = BED_RADIUS * (1 - k / 14);
    profile.push(new THREE.Vector2(r, bedHeight(kind, r, 0) + offset));
  }
  const geo = new THREE.LatheGeometry(profile, 72);
  geo.computeVertexNormals();
  return geo;
}

/** Oriente une pièce (déjà construite, base à y = 0) sur le dôme, en (x, z), avec un lacet et un penché. */
function placeOnDome(parts: Part[], kind: SaladBedKind, x: number, z: number, yaw: number, lean: number, sink: number, rng: Rng) {
  const q = new THREE.Quaternion().setFromAxisAngle(UP, yaw);
  q.premultiply(new THREE.Quaternion().setFromUnitVectors(UP, bedNormal(kind, x, z)));
  if (lean) q.premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(rng() - 0.5, 0, rng() - 0.5).normalize(), lean));
  const m = new THREE.Matrix4().compose(new THREE.Vector3(x, bedHeight(kind, x, z) - sink, z), q, new THREE.Vector3(1, 1, 1));
  for (const p of parts) p.geo.applyMatrix4(m);
}

/**
 * Un lit de feuilles : un fond vert, et des feuilles froissées qui s'y
 * chevauchent, en trois verts (plusieurs salades si la fiche en mêle). Près
 * du bord, elles se couchent le long du saladier au lieu de le traverser.
 */
function buildLeafBed(beds: SaladBed[], rng: Rng): Part[] {
  const parts: Part[] = [part(domeGeometry("leaves", -0.08), shade(beds[0].colors[0], -0.07), false)];
  const small = beds.every((b) => b.id === "rocket" || b.id === "lamb-lettuce");
  const count = small ? 84 : 60;
  for (let i = 0; i < count; i++) {
    const bed = beds[i % beds.length];
    const tiny = bed.id === "rocket" || bed.id === "lamb-lettuce";
    const tone = rng();
    const v: ToppingVisual = {
      id: bed.id === "rocket" ? "rocket" : bed.id === "spinach" || bed.id === "lamb-lettuce" ? "spinach" : "salad",
      shape: "leaf",
      colors: [tone < 0.4 ? bed.colors[0] : tone < 0.75 ? shade(bed.colors[0], 0.06) : bed.colors[1], shade(bed.colors[1], 0.12)],
      size: (tiny ? 0.36 : 0.58) * between(rng, 0.85, 1.15),
      count: 1,
    };
    const piece = buildPiece(v, rng);
    const a = rng() * TAU;
    const d = (tiny ? 2.45 : 2.4) * Math.sqrt(between(rng, 0.01, 1));
    // Au bord, la feuille suit le tour du saladier (son long côté tangent au bord).
    const yaw = d > 1.7 ? -(a + Math.PI / 2) + between(rng, -0.35, 0.35) : rng() * TAU;
    placeOnDome(piece.parts, "leaves", Math.cos(a) * d, Math.sin(a) * d, yaw, between(rng, -0.5, 0.5), between(rng, 0.0, 0.1), rng);
    parts.push(...piece.parts);
  }
  return parts;
}

/** Un lit de grains (riz, quinoa, boulgour, lentilles) : un dôme lisse, piqué de grains couchés sur sa pente. */
function buildGrainBed(bed: SaladBed, rng: Rng): Part[] {
  const [main, grain, accent] = bed.colors;
  const parts: Part[] = [part(domeGeometry("grain", 0), main)];
  for (let i = 0; i < 320; i++) {
    const a = rng() * TAU;
    const d = BED_RADIUS * 0.97 * Math.sqrt(rng());
    const g = ellipsoid(bed.id === "lentils" ? 0.056 : 0.05, 0.45, 6);
    g.scale(1, 1, 0.6);
    const piece = [part(g, accent && rng() < 0.12 ? accent : rng() < 0.7 ? grain : shade(main, -0.05), false)];
    placeOnDome(piece, "grain", Math.cos(a) * d, Math.sin(a) * d, rng() * TAU, 0, -0.004, rng);
    parts.push(...piece);
  }
  return parts;
}

/** Un lit de pâtes (ou de nouilles) : des penne — des vermicelles en boucles — sur un fond doré. */
function buildPastaBed(bed: SaladBed, rng: Rng): Part[] {
  const [main, second] = bed.colors;
  const parts: Part[] = [part(domeGeometry("pasta", -0.06), shade(main, -0.1), false)];
  const noodles = bed.id === "noodles";
  for (let i = 0; i < 54; i++) {
    const a = rng() * TAU;
    const d = 2.4 * Math.sqrt(rng());
    const g = noodles ? new THREE.TorusGeometry(0.22, 0.035, 6, 20, Math.PI * 1.3) : new THREE.CylinderGeometry(0.085, 0.085, 0.44, 10);
    if (noodles) g.rotateX(Math.PI / 2);
    else g.rotateZ(Math.PI / 2);
    g.translate(0, noodles ? 0.03 : 0.085, 0);
    const piece = [part(g, rng() < 0.6 ? main : second)];
    placeOnDome(piece, "pasta", Math.cos(a) * d, Math.sin(a) * d, rng() * TAU, between(rng, -0.3, 0.3), between(rng, 0, 0.06), rng);
    parts.push(...piece);
  }
  return parts;
}

/**
 * Dessine la salade, sans rendu : la couche 0 est le saladier et son lit
 * (le lit de la fiche — plusieurs salades s'y mêlent) ; les suivantes, les
 * garnitures posées sur le dôme en suivant sa pente, dans l'ordre du plan
 * (planSaladLayers), l'assaisonnement en filet. Même graine, même dessin.
 */
export function buildSaladLayers(layers: Pizza3dLayer[], seed = ""): LayerGeometry[] {
  const rng = seededRng(hashSeed(`${seed}|${layers.map((l) => l.label).join("|")}`));
  const beds = (layers[0]?.parts ?? [layers[0]?.label ?? ""]).map((l) => resolveSaladBed(l)).filter((b): b is SaladBed => !!b);
  const main = beds[0] ?? defaultSaladBed("").bed;
  const kind = main.kind;
  const field = new HeightField((x, z) => bedHeight(kind, x, z) + (kind === "leaves" ? 0.12 : 0.03));
  const reserved: Placed[] = [];
  const n = new THREE.Vector3();
  // Les garnitures suivent la pente du dôme, sans s'y coucher tout à fait.
  const tilt = (x: number, z: number) => new THREE.Quaternion().setFromUnitVectors(UP, bedNormal(kind, x, z, n).lerp(UP, 0.3).normalize());
  return layers.map((layer, i) => {
    if (i === 0) {
      const bed = kind === "leaves" ? buildLeafBed(beds.filter((b) => b.kind === "leaves").length ? beds.filter((b) => b.kind === "leaves") : [main], rng) : kind === "grain" ? buildGrainBed(main, rng) : buildPastaBed(main, rng);
      return { ...layerOf([...buildBowl(), ...bed], BED_EDGE_Y), reach: BOWL_RADIUS };
    }
    const placed: Part[] = [];
    const plane = layLayer(resolveSaladLayer(layer), rng, field, reserved, placed, placed, REGION, { tilt });
    return layerOf(placed, plane);
  });
}
