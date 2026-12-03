#!/usr/bin/env node
// Les couleurs dominantes d'une ou plusieurs images (affiches, logo, devanture),
// pour relever une charte au lieu de la deviner à l'œil.
//
//   node palette.mjs image1.jpg [image2.png ...] [--crop x,y,l,h] [--k 8] [--nuancier nuancier.png]
//
// Les pixels presque transparents sont ignorés. Affiche chaque couleur avec sa
// part et sa saturation (les « vives » sont les candidates aux couleurs
// principale et secondaire de Mes pages, les sombres/claires aux fonds de décor).
import { createRequire } from "node:module";
import { resolve, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const repo = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");
const sharp = createRequire(join(repo, "package.json"))("sharp");

const argv = process.argv.slice(2);
const files = [];
let crop = null;
let k = 8;
let swatch = null;
while (argv.length) {
  const a = argv.shift();
  if (a === "--crop") crop = argv.shift().split(",").map(Number);
  else if (a === "--k") k = Number(argv.shift());
  else if (a === "--nuancier") swatch = argv.shift();
  else files.push(a);
}
if (!files.length) throw new Error("usage : node palette.mjs image... [--crop x,y,l,h] [--k 8] [--nuancier f.png]");

const px = [];
for (const f of files) {
  let img = sharp(f).ensureAlpha();
  if (crop) img = img.extract({ left: crop[0], top: crop[1], width: crop[2], height: crop[3] });
  const { data } = await img.resize(96, 96, { fit: "inside" }).raw().toBuffer({ resolveWithObject: true });
  for (let i = 0; i < data.length; i += 4) if (data[i + 3] > 200) px.push([data[i], data[i + 1], data[i + 2]]);
}

// k-moyennes, graines réparties sur la luminance pour un résultat stable.
const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const sorted = [...px].sort((a, b) => lum(a) - lum(b));
let centers = Array.from({ length: k }, (_, i) => sorted[Math.floor(((i + 0.5) / k) * sorted.length)]);
let assign = new Array(px.length).fill(0);
for (let it = 0; it < 20; it++) {
  for (let i = 0; i < px.length; i++) {
    let best = 0;
    let bd = Infinity;
    for (let j = 0; j < k; j++) {
      const d = (px[i][0] - centers[j][0]) ** 2 + (px[i][1] - centers[j][1]) ** 2 + (px[i][2] - centers[j][2]) ** 2;
      if (d < bd) {
        bd = d;
        best = j;
      }
    }
    assign[i] = best;
  }
  centers = centers.map((c, j) => {
    const mine = px.filter((_, i) => assign[i] === j);
    return mine.length ? [0, 1, 2].map((ch) => mine.reduce((s, p) => s + p[ch], 0) / mine.length) : c;
  });
}
const hex = (c) => "#" + c.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("");
const sat = (c) => {
  const mx = Math.max(...c);
  const mn = Math.min(...c);
  return mx ? (mx - mn) / mx : 0;
};
const rows = centers
  .map((c, j) => ({ c, share: assign.filter((a) => a === j).length / px.length }))
  .filter((r) => r.share > 0.005)
  .sort((a, b) => b.share - a.share);
for (const r of rows) {
  const kind = sat(r.c) > 0.45 && Math.max(...r.c) > 90 ? "vive" : lum(r.c) < 60 ? "sombre" : lum(r.c) > 200 ? "claire" : "neutre";
  console.log(`${hex(r.c)}  ${(r.share * 100).toFixed(1).padStart(5)} %  ${kind}`);
}
if (swatch) {
  const S = 80;
  await sharp({ create: { width: S * rows.length, height: S, channels: 3, background: "#000" } })
    .composite(rows.map((r, i) => ({ input: { create: { width: S, height: S, channels: 3, background: hex(r.c) } }, left: i * S, top: 0 })))
    .png()
    .toFile(swatch);
  console.log(`Nuancier : ${resolve(swatch)}`);
}
