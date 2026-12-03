#!/usr/bin/env node
// Assemble le thème d'un paquet docs/prospection/sites/<slug>/ (theme.json + son
// cssFile) en arguments prêts pour site_theme, {{media:<fichier>}} remplacés par
// les URLs données.
//
//   node build-theme.mjs docs/prospection/sites/<slug> [--site <slug>] [--out theme-args.json] [--mode fusionner] [nom=url ...]
//
// Sans --out, écrit <scratch>/theme-<slug>.json à côté du dossier courant. Le
// même fichier sert au local (mcp-local.mjs site_theme @fichier) et de source à
// recopier pour l'appel mcp__forneria__site_theme en prod.
import { readFileSync, writeFileSync } from "node:fs";
import { basename, resolve, join } from "node:path";

const argv = process.argv.slice(2);
const dir = argv.shift();
if (!dir) throw new Error("usage : node build-theme.mjs <dossier-du-paquet> [--site slug] [--out f.json] [--mode fusionner] [nom=url ...]");
const opt = { site: basename(resolve(dir)), out: null, mode: "remplacer" };
const media = {};
while (argv.length) {
  const a = argv.shift();
  if (a === "--site") opt.site = argv.shift();
  else if (a === "--out") opt.out = argv.shift();
  else if (a === "--mode") opt.mode = argv.shift();
  else if (a.includes("=")) media[a.slice(0, a.indexOf("="))] = a.slice(a.indexOf("=") + 1);
}
const sub = (s) =>
  s.replace(/\{\{media:([^}]+)\}\}/g, (_, k) => {
    if (!media[k]) throw new Error(`média sans URL : ${k} — passe ${k}=<url> (site_importer_image la donne)`);
    return media[k];
  });

const t = JSON.parse(readFileSync(join(dir, "theme.json"), "utf8"));
const theme = {};
if (t.tokens) theme.tokens = Object.fromEntries(Object.entries(t.tokens).map(([k, v]) => [k, sub(v)]));
if (t.sections) theme.sections = t.sections;
if (t.font) theme.font = t.font;
if (t.cssFile) theme.css = sub(readFileSync(join(dir, t.cssFile), "utf8"));

const out = opt.out ?? `theme-${opt.site}.json`;
writeFileSync(out, JSON.stringify({ site: opt.site, mode: opt.mode, theme }));
console.log(`${out} · site ${opt.site} · css ${theme.css?.length ?? 0} car. · ${Object.keys(theme.tokens ?? {}).length} jetons`);
if ((theme.css?.length ?? 0) > 20000) console.log("⚠ CSS > 20 000 caractères : la plateforme le tronque (MAX_CSS).");
