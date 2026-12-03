import "server-only";
/**
 * Forneria — courrier de prospection PDF (A4 couleur) : deux captures mobiles
 * de la vitrine du prospect (accueil — où la 1re pizza apparaît déjà en bas —
 * puis carte scrollée sur les pizzas 2 et 3) + promesse + QR code vers son
 * invitation. Le format téléphone garde textes et photos lisibles une fois
 * imprimés en petit — le screenshot desktop devenait illisible sur papier.
 *
 * Une seule session Chromium fait tout : screenshots de la vitrine puis rendu
 * du template HTML (prospect-pdf-template.ts — screenshots et QR inlinés en
 * data URL, zéro requête réseau) en PDF via page.pdf. En prod le binaire vient
 * de @sparticuz/chromium (importé dynamiquement pour ne jamais le charger en
 * local) ; en dev on pilote le Chrome de la machine.
 *
 * IMPORTANT : n'importer ce module QUE depuis /api/export-pdf — tout autre
 * import embarquerait Chromium dans d'autres lambdas.
 */
import puppeteer, { type Browser } from "puppeteer-core";
import { prospectPdfHtml } from "./prospect-pdf-template";
import { flyerPdfHtml } from "./flyer-pdf-template";
import { counterCardHtml, type CounterCardInput } from "./counter-card-template";
import type { LetterMetricsInput } from "../prospect-letter";

async function launchBrowser(): Promise<Browser> {
  if (process.env.VERCEL) {
    const chromium = (await import("@sparticuz/chromium")).default;
    return puppeteer.launch({
      args: chromium.args,
      executablePath: await chromium.executablePath(),
      headless: true,
    });
  }
  return puppeteer.launch({
    executablePath:
      process.env.CHROME_EXECUTABLE_PATH || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    headless: true,
  });
}

const MOBILE_VIEWPORT = { width: 390, deviceScaleFactor: 2, isMobile: true, hasTouch: true } as const;

/** Deux captures mobiles de la vitrine (accueil + carte) puis rendu de la lettre A4 recto/verso. */
export async function generateProspectPdf(input: {
  pizzeriaName: string;
  /** URL de la vitrine — sert à la capture ; la lettre n'écrit aucune URL (tout passe par les QR). */
  siteUrl: string;
  inviteQrDataUrl: string;
  siteQrDataUrl: string;
  simulatorQrDataUrl: string;
  /** Date rédigée (« 3 août 2026 ») pour la ligne « Magalas, le … ». */
  dateLabel: string;
  /** Chiffres du calcul saisis sur la carte CRM (moyennes du secteur à défaut). */
  letter?: LetterMetricsInput;
  /** Type de resto du prospect (vocabulaire de la lettre). */
  cuisine?: string | null;
}): Promise<Buffer> {
  const browser = await launchBrowser();
  try {
    const page = await browser.newPage();
    await page.setViewport({ ...MOBILE_VIEWPORT, height: 844 });
    await page.goto(input.siteUrl, { waitUntil: "networkidle2", timeout: 20_000 }).catch(() => {
      // Un flux qui traîne (analytics…) ne doit pas faire échouer la capture.
    });
    // Laisse la photo du hero finir de peindre.
    await new Promise((r) => setTimeout(r, 800));

    // Repère la barre sticky et les cartes à cadrer dans la 2e vue : la vue
    // accueil (viewport allongé) montre déjà la 1re pizza en bas, donc on vise
    // les pizzas 2 et 3 — entières, quitte à allonger un peu le viewport.
    // Menu à une seule carte : on retombe sur elle.
    const zone = await page.evaluate(() => {
      const barH = document.querySelector("header")?.getBoundingClientRect().height ?? 70;
      const grid = Array.from(document.querySelectorAll("#carte section > div")).find(
        (d) => getComputedStyle(d).display === "grid"
      );
      const cards = grid ? Array.from(grid.children) : [];
      const targets = cards.length > 1 ? cards.slice(1, 3) : cards.slice(0, 1);
      if (targets.length === 0) return { barH, top: null, height: null };
      const top = targets[0].getBoundingClientRect().top + window.scrollY;
      const bottom = targets[targets.length - 1].getBoundingClientRect().bottom + window.scrollY;
      return { barH, top, height: bottom - top };
    });
    const viewHeight =
      zone.height == null ? 844 : Math.min(1024, Math.max(844, Math.ceil(zone.height + zone.barH) + 28));
    if (viewHeight !== 844) {
      await page.setViewport({ ...MOBILE_VIEWPORT, height: viewHeight });
      await new Promise((r) => setTimeout(r, 200));
    }
    const shotHome = await page.screenshot({ type: "jpeg", quality: 85, encoding: "base64" });

    // 2e vue : les pizzas visées cadrées sous la barre sticky.
    if (zone.top != null && zone.height != null) {
      const slack = viewHeight - zone.barH - zone.height;
      const y = Math.max(0, zone.top - zone.barH - Math.max(10, slack / 2));
      await page.evaluate((yy) => window.scrollTo(0, yy), y);
    } else {
      await page.evaluate(() => document.getElementById("carte")?.scrollIntoView());
    }
    await new Promise((r) => setTimeout(r, 300));
    const shotMenu = await page.screenshot({ type: "jpeg", quality: 85, encoding: "base64" });

    const html = prospectPdfHtml({
      pizzeriaName: input.pizzeriaName,
      shotHomeDataUrl: `data:image/jpeg;base64,${shotHome}`,
      shotMenuDataUrl: `data:image/jpeg;base64,${shotMenu}`,
      inviteQrDataUrl: input.inviteQrDataUrl,
      siteQrDataUrl: input.siteQrDataUrl,
      simulatorQrDataUrl: input.simulatorQrDataUrl,
      dateLabel: input.dateLabel,
      letter: input.letter,
      cuisine: input.cuisine,
    });
    // Tout est inliné en data URL : "load" suffit, rien ne charge en réseau.
    await page.setContent(html, { waitUntil: "load" });
    // Les @font-face data URL se décodent de façon asynchrone : sans cette
    // attente, page.pdf peut partir avec la police de secours.
    await page.evaluate(() => document.fonts.ready);
    const pdf = await page.pdf({ format: "A4", printBackground: true, preferCSSPageSize: true });
    return Buffer.from(pdf);
  } finally {
    await browser.close();
  }
}

/** Flyer comptoir A4 du pizzaiolo (QR vers sa vitrine) — pas de screenshots, juste le template. */
export async function generateFlyerPdf(input: Parameters<typeof flyerPdfHtml>[0]): Promise<Buffer> {
  return renderTemplatePdf(flyerPdfHtml(input));
}

/** Chevalet de comptoir : feuille A4 à plier en deux, une face de chaque côté. */
export async function generateCounterCardPdf(input: CounterCardInput): Promise<Buffer> {
  return renderTemplatePdf(counterCardHtml({ ...input, mode: "sheet" }));
}

/** Rendu A4 d'un template auto-suffisant (polices, QR et images inlinés). */
async function renderTemplatePdf(html: string): Promise<Buffer> {
  const browser = await launchBrowser();
  try {
    const page = await browser.newPage();
    await page.setContent(html, { waitUntil: "load" });
    // Les @font-face data URL se décodent de façon asynchrone (cf. generateProspectPdf).
    await page.evaluate(() => document.fonts.ready);
    const pdf = await page.pdf({ format: "A4", printBackground: true, preferCSSPageSize: true });
    return Buffer.from(pdf);
  } finally {
    await browser.close();
  }
}
