/**
 * Capture de la vitrine démo « La Planque » → public/landing/sur-mesure-apercu.webp,
 * l'image montrée dans le bloc « Aller plus loin » de « Mes pages ».
 *
 * Le dev server doit tourner (npm run dev, port 3100). Même lanceur Chromium
 * que src/lib/forneria/integrations/prospect-pdf.ts.
 *
 *   node scripts/capture-demo.mjs [url]
 */
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import puppeteer from "puppeteer-core";
import sharp from "sharp";

const URL = process.argv[2] || "http://localhost:3100/la-planque";
const OUT = path.join(process.cwd(), "public", "landing", "sur-mesure-apercu.webp");
// Le bloc affiche l'image en bandeau (hauteur fixe, cadrage haut) : on capture
// un large 16/9 et on laisse le CSS recadrer.
const VIEWPORT = { width: 1440, height: 810, deviceScaleFactor: 2 };

const browser = await puppeteer.launch({
  executablePath:
    process.env.CHROME_EXECUTABLE_PATH || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  headless: true,
});

try {
  const page = await browser.newPage();
  await page.setViewport(VIEWPORT);
  await page.goto(URL, { waitUntil: "networkidle0", timeout: 60_000 });
  // Les polices Google arrivent après l'hydratation : sans cette attente, la
  // capture montre la police de secours.
  await page.evaluate(() => document.fonts.ready);
  // L'indicateur de dev de Next.js se glisse sinon dans l'image (pastille en
  // bas à gauche) — l'image finit dans le dashboard, elle doit être propre.
  await page.addStyleTag({ content: "nextjs-portal { display: none !important; }" });
  const png = await page.screenshot({ type: "png" });
  await mkdir(path.dirname(OUT), { recursive: true });
  await writeFile(OUT, await sharp(png).resize({ width: 1440 }).webp({ quality: 82 }).toBuffer());
  console.log(`Capture écrite : ${path.relative(process.cwd(), OUT)}`);
} finally {
  await browser.close();
}
