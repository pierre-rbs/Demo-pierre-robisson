#!/usr/bin/env node
// Détoure un logo posé sur un fond uni ou presque (affiche sur ardoise, logo sur
// blanc) en PNG transparent, quand la pizzeria n'a pas de fichier propre.
//
//   node detourer-logo.mjs affiche.jpg --crop x,y,l,h --fond sombre|clair --out logo.png
//        [--seuils 64,108] [--masque x,y,l,h]...
//
// --fond sombre : l'opacité suit la valeur (max R,G,B) — le fond noir part, les
//   couleurs et les contours blancs restent ; les ombres très sombres partent aussi,
//   ce qui ne se voit pas sur une vitrine sombre.
// --fond clair : l'opacité suit l'écart au blanc (255 - min R,G,B).
// --seuils bas,haut : sous « bas » transparent, au-dessus de « haut » opaque.
// --masque : rectangle (coordonnées DANS le recadrage) forcé transparent — pour
//   les éclaboussures ou le texte voisin qui touchent le logo. Répétable.
// Écrit aussi <out>-apercu.jpg : le logo sur fond sombre puis sur fond clair.
import { createRequire } from "node:module";
import { resolve, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const repo = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");
const sharp = createRequire(join(repo, "package.json"))("sharp");

const argv = process.argv.slice(2);
const src = argv.shift();
let crop = null;
let fond = "sombre";
let out = "logo.png";
let [lo, hi] = [64, 108];
const masks = [];
while (argv.length) {
  const a = argv.shift();
  if (a === "--crop") crop = argv.shift().split(",").map(Number);
  else if (a === "--fond") fond = argv.shift();
  else if (a === "--out") out = argv.shift();
  else if (a === "--seuils") [lo, hi] = argv.shift().split(",").map(Number);
  else if (a === "--masque") masks.push(argv.shift().split(",").map(Number));
}
if (!src) throw new Error("usage : node detourer-logo.mjs image --crop x,y,l,h --fond sombre|clair --out logo.png [--seuils 64,108] [--masque x,y,l,h]");

let img = sharp(src).removeAlpha();
if (crop) img = img.extract({ left: crop[0], top: crop[1], width: crop[2], height: crop[3] });
const { data, info } = await img.raw().toBuffer({ resolveWithObject: true });
const { width: W, height: H } = info;
const rgba = Buffer.alloc(W * H * 4);
for (let y = 0; y < H; y++)
  for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 3;
    const o = (y * W + x) * 4;
    const [r, g, b] = [data[i], data[i + 1], data[i + 2]];
    const v = fond === "clair" ? 255 - Math.min(r, g, b) : Math.max(r, g, b);
    let a = (v - lo) / (hi - lo);
    a = a < 0 ? 0 : a > 1 ? 1 : a;
    a = a * a * (3 - 2 * a);
    if (masks.some(([mx, my, mw, mh]) => x >= mx && x < mx + mw && y >= my && y < my + mh)) a = 0;
    rgba[o] = r;
    rgba[o + 1] = g;
    rgba[o + 2] = b;
    rgba[o + 3] = Math.round(a * 255);
  }
const png = await sharp(rgba, { raw: { width: W, height: H, channels: 4 } }).png().toBuffer();
const trimmed = await sharp(png).trim({ threshold: 1 }).toBuffer();
await sharp(trimmed)
  .extend({ top: 6, bottom: 6, left: 6, right: 6, background: { r: 0, g: 0, b: 0, alpha: 0 } })
  .png({ compressionLevel: 9 })
  .toFile(out);
const m = await sharp(out).metadata();
const tiles = [];
for (const bg of ["#171412", "#f8f1e2"])
  tiles.push(await sharp({ create: { width: m.width + 40, height: m.height + 40, channels: 3, background: bg } }).composite([{ input: out, left: 20, top: 20 }]).png().toBuffer());
const preview = out.replace(/\.png$/i, "") + "-apercu.jpg";
await sharp({ create: { width: m.width + 40, height: (m.height + 40) * 2, channels: 3, background: "#000" } })
  .composite([
    { input: tiles[0], left: 0, top: 0 },
    { input: tiles[1], left: 0, top: m.height + 40 },
  ])
  .jpeg({ quality: 82 })
  .toFile(preview);
console.log(`${resolve(out)} · ${m.width}×${m.height} · aperçu ${resolve(preview)}`);
