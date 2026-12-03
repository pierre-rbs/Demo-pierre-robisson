#!/usr/bin/env node
// Convertit la sortie texte de site_carte (prod) en arguments de
// site_carte_remplacer, pour recopier la carte d'une démo de prod sur sa copie
// locale.
//
//   node carte-locale.mjs carte-prod.txt [--site <slug>] [--out carte-locale.json]
//
// carte-prod.txt = le texte rendu par mcp__forneria__site_carte, collé tel quel.
// Les photos restent sur le stockage de prod : le serveur local les télécharge et
// les réhéberge. Les suppléments réservés à des articles précis (ids de prod)
// perdent ce lien : seuls les types sont gardés (signalé).
import { readFileSync, writeFileSync } from "node:fs";

const argv = process.argv.slice(2);
const file = argv.shift();
if (!file) throw new Error("usage : node carte-locale.mjs carte-prod.txt [--site slug] [--out f.json]");
let site = null;
let out = "carte-locale.json";
while (argv.length) {
  const a = argv.shift();
  if (a === "--site") site = argv.shift();
  else if (a === "--out") out = argv.shift();
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const num = (s) => Number(s.replace(/[\s  €]/g, "").replace(",", "."));
const PRICE = /^\d[\d\s  ]*,\d{2}\s*€$/;

const lines = readFileSync(file, "utf8").split("\n");
const articles = [];
const warnings = [];
let type = null;
for (let i = 0; i < lines.length; i++) {
  const l = lines[i];
  const head = l.match(/^# Carte de .*\(\/([^,)]+)/);
  if (head && !site) site = head[1];
  const sec = l.match(/^## .*\(([a-z]+)\) — \d+/);
  if (sec) {
    type = sec[1];
    continue;
  }
  const it = l.match(/^- \[[^\]]+\] (.*)$/);
  if (!it || !type) continue;
  const bits = it[1].split(" · ");
  const a = { nom: bits.shift(), type };
  const price = bits.shift() ?? "";
  if (PRICE.test(price)) a.prix = num(price);
  else {
    a.tailles = price.split(" / ").map((s) => {
      const m = s.match(/^(.*?)\s+(\d[\d\s  ]*,\d{2}\s*€)$/);
      return { libelle: m?.[1] ?? s, prix: m ? num(m[2]) : NaN };
    });
    a.prix = Math.min(...a.tailles.map((t) => t.prix));
  }
  for (const b of bits) {
    if (b.startsWith("au lieu de ")) a.prix_barre = num(b.slice(11));
    else if (b === "ÉPUISÉ") a.disponible = false;
    else if (b.startsWith("badges : "))
      a.badges = b.slice(9).split(", ").map((x) => {
        const m = x.match(/^(.*) \((neutral|tomato|basil|amber)\)$/);
        return m ? { libelle: m[1], ton: m[2] } : { libelle: x };
      });
    else if (b.startsWith("photo ")) a.image = b.slice(6);
    else if (b === "vue 3D") a.vue_3d = true;
    else if (b === "sans vue 3D") a.vue_3d = false;
    else if (b.startsWith("du moment ")) {
      const [du, au] = b.slice(10).split(" → ");
      a.moment_du = du;
      a.moment_au = au;
    } else if (b.startsWith("proposé sur : ")) {
      const all = b.slice(14).split(", ").filter((x) => x && x !== "rien");
      const ids = all.filter((x) => UUID.test(x));
      if (ids.length) warnings.push(`${a.nom} : proposé sur ${ids.length} article(s) précis — lien perdu, à refaire à la main si besoin`);
      a.supplement_pour = { types: all.filter((x) => !UUID.test(x)) };
    } else if (b.startsWith("TVA ")) a.tva = b.slice(4);
    else warnings.push(`${a.nom} : mention non reconnue « ${b} »`);
  }
  if (lines[i + 1]?.startsWith("  ")) a.ingredients = lines[++i].trim();
  articles.push(a);
}
if (!site) throw new Error("slug introuvable : passe --site <slug>");
writeFileSync(out, JSON.stringify({ site, articles }, null, 1));
const photos = articles.filter((a) => a.image).length;
console.log(`${out} · ${site} · ${articles.length} articles, ${photos} photos`);
if (photos > 10) console.log("⚠ plus de 10 photos : site_carte_remplacer peut dépasser son délai ; au besoin, retirer des photos et les ajouter ensuite article par article.");
for (const w of warnings) console.log("⚠ " + w);
