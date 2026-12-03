/**
 * Forneria — la pose des pièces d'une couche, commune aux trois plats.
 *
 * Chaque pièce est placée dans la zone garnie sans chevaucher ses voisines,
 * puis descend jusqu'à toucher ce qu'il y a déjà dessous : une carte des
 * hauteurs suit l'empilement (la pâte d'une pizza, le dôme de feuilles d'une
 * salade, le dessus d'une couche de burger). Une pièce centrale (burrata,
 * œuf) n'est pas un appui : les couches suivantes la contournent.
 */
import * as THREE from "three";
import { DOUGH_RADIUS, DOUGH_TOP, buildDrizzle, buildPiece, buildSpecks, type Part, type Piece, type Region, type Rng } from "./pizza-3d-shapes";
import type { ToppingVisual } from "./pizza-3d-toppings";

/** Écart minimal entre les centres de deux pièces, en fraction de leurs rayons cumulés. */
const SPACING: Partial<Record<ToppingVisual["shape"], number>> = {
  leaf: 0.7,
  ribbon: 0.62,
  blob: 0.82,
  shaving: 0.7,
  crumble: 0.9,
  pearl: 1.05,
  arc: 0.75,
  grated: 0.7,
};

/** Carte des hauteurs : chaque pièce se pose sur ce qu'il y a déjà dessous. `base` : la surface de départ (la pâte, par défaut). */
export class HeightField {
  private readonly n = 128;
  private readonly half = DOUGH_RADIUS;
  private readonly h: Float32Array;
  constructor(base: (x: number, z: number) => number = () => DOUGH_TOP) {
    this.h = new Float32Array(this.n * this.n);
    const step = (2 * this.half) / this.n;
    for (let j = 0; j < this.n; j++) {
      for (let i = 0; i < this.n; i++) this.h[j * this.n + i] = base(-this.half + (i + 0.5) * step, -this.half + (j + 0.5) * step);
    }
  }
  private cell(x: number, z: number): number {
    const i = Math.min(this.n - 1, Math.max(0, Math.floor(((x + this.half) / (2 * this.half)) * this.n)));
    const j = Math.min(this.n - 1, Math.max(0, Math.floor(((z + this.half) / (2 * this.half)) * this.n)));
    return j * this.n + i;
  }
  at(x: number, z: number): number {
    return this.h[this.cell(x, z)];
  }
  /** Le plus haut sous une empreinte de rayon r (centre + couronne). */
  under(x: number, z: number, r: number): number {
    let m = this.at(x, z);
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      m = Math.max(m, this.at(x + Math.cos(a) * r * 0.6, z + Math.sin(a) * r * 0.6));
    }
    return m;
  }
  raise(x: number, z: number, r: number, top: number) {
    const step = (2 * this.half) / this.n;
    for (let dz = -r; dz <= r; dz += step) {
      for (let dx = -r; dx <= r; dx += step) {
        if (dx * dx + dz * dz > r * r) continue;
        const c = this.cell(x + dx, z + dz);
        if (this.h[c] < top) this.h[c] = top;
      }
    }
  }
}

export type Placed = { x: number; z: number; r: number };

export type LayOptions = {
  /** Construit une pièce (par défaut, celles de la pizza). */
  build?: (v: ToppingVisual, rng: Rng, region: Region) => Piece;
  /** Inclinaison d'une pièce posée en (x, z) : elle suit la pente de ce qui la porte (le dôme d'une salade). */
  tilt?: (x: number, z: number) => THREE.Quaternion | null;
};

/**
 * Place les pièces d'une couche, les transforme et les verse dans ses deux
 * seaux. `reserved` : les pièces centrales déjà posées (burrata, œuf) — les
 * couches suivantes les contournent au lieu de s'y percher. Rend la hauteur
 * du plan de la couche (le pied de sa pièce la plus basse).
 */
export function layLayer(
  visuals: ToppingVisual[],
  rng: Rng,
  field: HeightField,
  reserved: Placed[],
  outlined: Part[],
  details: Part[],
  region: Region,
  opts: LayOptions = {},
): number {
  const build = opts.build ?? buildPiece;
  const placed: Placed[] = [];
  let floor = Infinity;
  const share = visuals.length > 1 ? 1 / Math.sqrt(visuals.length) : 1;
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const put = (parts: Part[]) => {
    for (const p of parts) (p.outline ? outlined : details).push(p);
  };
  const free = (x: number, z: number, r: number) => reserved.every((c) => Math.hypot(c.x - x, c.z - z) >= c.r * 0.9 + r * 0.85);
  for (const v of visuals) {
    if (v.shape === "drizzle") {
      put(buildDrizzle(v, rng, (x, z) => field.at(x, z), region));
      continue;
    }
    if (v.shape === "specks") {
      put(buildSpecks(v, rng, Math.round(v.count * share), (x, z) => field.at(x, z), region));
      continue;
    }
    const single = v.shape === "sauce" || v.count === 1;
    const count = single ? 1 : Math.max(3, Math.round(v.count * share));
    const spacing = SPACING[v.shape] ?? 0.95;
    const pending: { x: number; z: number; r: number; piece: Piece; angle: number }[] = [];
    for (let n = 0; n < count; n++) {
      const piece = build(v, rng, region);
      let spot: { x: number; z: number } | null = null;
      if (v.shape === "sauce") {
        // La sauce est dessinée à sa place (disque ou demi-disque) : pas de déplacement.
        spot = { x: 0, z: 0 };
      } else if (single) {
        const [cx, cz] = region.center;
        const taken = reserved.some((c) => Math.hypot(c.x - cx, c.z - cz) < c.r + piece.radius * 0.5);
        spot = taken ? { x: cx + 1.05, z: cz - (region.form === "calzone" ? 0 : 0.35) } : { x: cx, z: cz };
      } else {
        // Pièce entière dans la zone garnie, sans chevaucher ses voisines.
        for (let attempt = 0; attempt < 48 && !spot; attempt++) {
          const [x, z] = region.sample(rng, piece.radius * 0.9);
          if (free(x, z, piece.radius) && placed.every((p) => Math.hypot(p.x - x, p.z - z) >= (p.r + piece.radius) * spacing)) spot = { x, z };
        }
      }
      if (!spot) {
        for (const p of piece.parts) p.geo.dispose();
        continue;
      }
      placed.push({ ...spot, r: piece.radius });
      pending.push({ ...spot, r: piece.radius, piece, angle: v.shape === "sauce" ? 0 : rng() * Math.PI * 2 });
    }
    // Pose : la pièce descend jusqu'à toucher ce qu'il y a dessous (couches
    // précédentes, pièces déjà posées), sommet par sommet ; puis la carte des
    // hauteurs monte sous son empreinte.
    for (const { x, z, r, piece, angle } of pending) {
      q.setFromAxisAngle(up, angle);
      const tilt = v.shape === "sauce" ? null : opts.tilt?.(x, z);
      if (tilt) q.premultiply(tilt);
      m.compose(new THREE.Vector3(x, 0, z), q, new THREE.Vector3(1, 1, 1));
      for (const p of piece.parts) p.geo.applyMatrix4(m);
      let base = DOUGH_TOP - 0.008;
      if (v.shape !== "sauce") {
        base = -Infinity;
        for (const p of piece.parts) {
          if (!p.outline) continue;
          const pos = p.geo.getAttribute("position") as THREE.BufferAttribute;
          const stride = Math.max(1, Math.floor(pos.count / 240));
          for (let k = 0; k < pos.count; k += stride) base = Math.max(base, field.at(pos.getX(k), pos.getZ(k)) - pos.getY(k));
        }
        if (!Number.isFinite(base)) base = field.under(x, z, r);
        base += 0.004;
      }
      for (const p of piece.parts) p.geo.translate(0, base, 0);
      floor = Math.min(floor, base);
      put(piece.parts);
      // Une pièce centrale (burrata, œuf) ne sert pas d'appui : les suivantes la contournent.
      if (single && v.shape !== "sauce") reserved.push({ x, z, r });
      else field.raise(x, z, r * (v.shape === "sauce" ? 1 : 0.8), base + piece.height);
    }
  }
  return Number.isFinite(floor) ? floor : field.at(0, 0);
}
