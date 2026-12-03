#!/usr/bin/env node
// Captures et contrôles d'une vitrine dans un Chrome headless (le panneau du
// navigateur intégré, masqué, ne capture pas une page entière).
//
//   node captures.mjs <url-vitrine> [--out dossier] [--pages concept,infos,commande,reserver] [--sans-interactions]
//   node captures.mjs --hash <url-a> <url-b>      compare le CSS du thème servi par deux vitrines (local ↔ prod)
//
// Produit dans --out (défaut ./captures) :
//   accueil-ordinateur.png / accueil-mobile.png   pages entières (après défilement : les pizzas dessinées se chargent à l'approche)
//   planche.jpg                                    le haut de l'accueil (ordinateur + mobile) et le haut des autres pages, à regarder d'un coup
//   i-3d.png, i-options.png, i-panier.png          visionneuse 3D, fenêtre d'options, panier
// et affiche : croix de la visionneuse cliquable ou non, erreurs de page.
import { createRequire } from "node:module";
import { createHash } from "node:crypto";
import { mkdirSync } from "node:fs";
import { resolve, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const repo = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");
const require = createRequire(join(repo, "package.json"));
const puppeteer = (await import(join(repo, "node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js"))).default;
const sharp = require("sharp");

const launch = () =>
  puppeteer.launch({
    executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    headless: true,
    args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--hide-scrollbars"],
  });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const VIEWS = {
  ordinateur: { width: 1366, height: 900, deviceScaleFactor: 1 },
  mobile: { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
};
const themeCss = () => [...document.querySelectorAll("style")].map((s) => s.textContent).find((t) => t.includes("[data-forn-theme]")) ?? "";

const argv = process.argv.slice(2);

if (argv[0] === "--hash") {
  const browser = await launch();
  for (const url of argv.slice(1)) {
    const page = await browser.newPage();
    await page.goto(url, { waitUntil: "networkidle0", timeout: 60000 });
    const css = await page.evaluate(themeCss);
    console.log(`${createHash("sha1").update(css).digest("hex").slice(0, 12)}  ${css.length} car.  ${url}`);
    await page.close();
  }
  await browser.close();
  process.exit(0);
}

const base = argv.shift()?.replace(/\/$/, "");
if (!base) throw new Error("usage : node captures.mjs <url-vitrine> [--out dossier] [--pages a,b] [--sans-interactions]");
let out = "captures";
let pages = ["concept", "infos", "commande", "reserver"];
let interactions = true;
while (argv.length) {
  const a = argv.shift();
  if (a === "--out") out = argv.shift();
  else if (a === "--pages") pages = argv.shift().split(",").filter(Boolean);
  else if (a === "--sans-interactions") interactions = false;
}
mkdirSync(out, { recursive: true });

const browser = await launch();
const errors = [];
async function open(url, view) {
  const page = await browser.newPage();
  await page.setViewport(VIEWS[view]);
  page.on("pageerror", (e) => errors.push(`${url} (${view}) : ${e.message}`));
  const res = await page.goto(url, { waitUntil: "networkidle0", timeout: 60000 });
  if (!res || res.status() >= 400) console.log(`⚠ ${url} → HTTP ${res?.status()}`);
  await page.evaluate(async () => {
    for (let y = 0; y < document.body.scrollHeight; y += 500) {
      window.scrollTo(0, y);
      await new Promise((r) => setTimeout(r, 200));
    }
    window.scrollTo(0, 0);
  });
  await sleep(1200);
  return page;
}

const tiles = [];
for (const view of ["ordinateur", "mobile"]) {
  const page = await open(base, view);
  const file = join(out, `accueil-${view}.png`);
  // Pleine page : la barre collante resterait figée au milieu de l'image. Le
  // temps de la capture seulement, elle reprend sa place en haut.
  await page.addStyleTag({ content: "header{position:relative!important}" });
  await sleep(300);
  await page.screenshot({ path: file, fullPage: true });
  const m = await sharp(file).metadata();
  const h = view === "mobile" ? Math.min(m.height, 3200) : Math.min(m.height, 1500);
  tiles.push(await sharp(file).extract({ left: 0, top: 0, width: m.width, height: h }).resize(view === "mobile" ? 260 : 700).toBuffer());
  await page.close();
}
for (const p of pages) {
  const page = await open(`${base}/${p}`, "ordinateur");
  const file = join(out, `page-${p}.png`);
  await page.screenshot({ path: file });
  tiles.push(await sharp(file).resize(460).toBuffer());
  await page.close();
}

if (interactions) {
  const page = await open(base, "ordinateur");
  const v3d = await page.$('#carte [aria-label^="Voir "][aria-label*="en 3D"]');
  if (v3d) {
    await v3d.evaluate((el) => el.scrollIntoView({ block: "center" }));
    await sleep(600);
    await v3d.click();
    await sleep(2500);
    await page.screenshot({ path: join(out, "i-3d.png") });
    const close = await page.evaluate(() => {
      const b = [...document.querySelectorAll("button")].find((x) => /^fermer$/i.test(x.getAttribute("aria-label") || ""));
      if (!b) return "AUCUN bouton Fermer";
      const r = b.getBoundingClientRect();
      return b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)) ? "cliquable" : "MASQUÉE (contexte d'empilement autour de #carte ?)";
    });
    console.log(`Croix de la visionneuse 3D : ${close}`);
    await page.keyboard.press("Escape");
    await sleep(600);
  } else console.log("Pas d'article en 3D sur la carte : visionneuse non testée.");
  const add = await page.$('#carte [style*="card-bg"] button[aria-label^="Ajouter "]');
  if (add) {
    await add.evaluate((el) => el.scrollIntoView({ block: "center" }));
    await add.click();
    await sleep(1200);
    await page.screenshot({ path: join(out, "i-options.png") });
    const confirm = await page.evaluateHandle(() => [...document.querySelectorAll('[role="dialog"] button')].find((b) => /^\s*(\+\s*)?Ajouter/.test(b.textContent || "")));
    if (await confirm.evaluate((b) => !!b)) {
      await confirm.click();
      await sleep(1200);
    }
    await page.screenshot({ path: join(out, "i-panier.png") });
  }
  await page.close();
}
await browser.close();

// Planche : les hauts de page côte à côte, pour un premier regard.
const metas = await Promise.all(tiles.map((t) => sharp(t).metadata()));
const W = metas.reduce((s, m) => s + m.width, 0) + 10 * (tiles.length - 1);
const H = Math.max(...metas.map((m) => m.height));
let x = 0;
const comp = tiles.map((t, i) => {
  const c = { input: t, left: x, top: 0 };
  x += metas[i].width + 10;
  return c;
});
await sharp({ create: { width: W, height: H, channels: 3, background: "#808080" } }).composite(comp).jpeg({ quality: 70 }).toFile(join(out, "planche.jpg"));
console.log(`Captures dans ${resolve(out)} (planche.jpg pour le coup d'œil).`);
console.log(errors.length ? `Erreurs de page :\n- ${errors.slice(0, 6).join("\n- ")}` : "Aucune erreur de page.");
