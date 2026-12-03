/**
 * Forneria — flyer comptoir A4 (fonction pure, testable sans Chromium) :
 * annonce la commande en ligne aux clients de la pizzeria, QR code géant vers
 * la vitrine. Pensé pour être imprimé en noir & couleur au comptoir et lu à
 * deux mètres : très peu de texte, un seul geste demandé (scanner). En tête,
 * le logo de Mes pages (le nom à défaut) ; rien d'éphémère — ni moyen de
 * paiement ni horaires : l'affiche reste au mur, les réglages changent.
 * Tout est auto-suffisant (QR en data URL, polices inlinées, styles inline) —
 * consommé par prospect-pdf.ts (page.pdf) uniquement.
 */

import { HANKEN_GROTESK_WOFF2_B64, OSWALD_WOFF2_B64 } from "./prospect-pdf-fonts";
import { vocab } from "../cuisines";

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Affichage lisible de l'URL : sans protocole ni slash final. */
const displayUrl = (u: string) => u.replace(/^https?:\/\//, "").replace(/\/$/, "");

export function flyerPdfHtml(input: {
  pizzeriaName: string;
  siteUrl: string;
  qrDataUrl: string;
  /** Logo de Mes pages (URL ou data URL) ; null = le nom en toutes lettres. */
  logoSrc?: string | null;
  cuisine?: string | null;
}): string {
  const { pizzeriaName, siteUrl, qrDataUrl, logoSrc } = input;
  const v = vocab(input.cuisine);

  const steps = [
    ["1", "Scannez le QR code"],
    ["2", `Choisissez vos ${v.items}`],
    ["3", "C'est prêt à l'heure choisie"],
  ];

  return `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="utf-8" />
<style>
  @font-face {
    font-family: "Oswald";
    src: url(data:font/woff2;base64,${OSWALD_WOFF2_B64}) format("woff2");
    font-weight: 300 700;
  }
  @font-face {
    font-family: "Hanken Grotesk";
    src: url(data:font/woff2;base64,${HANKEN_GROTESK_WOFF2_B64}) format("woff2");
    font-weight: 400 800;
  }
  @page { size: A4; margin: 0; }
  * { margin: 0; padding: 0; box-sizing: border-box; }
  html, body { width: 210mm; height: 297mm; }
  body {
    font-family: "Hanken Grotesk", Arial, sans-serif;
    background: #f8f1e2;
    color: #141210;
    display: flex;
    flex-direction: column;
    padding: 16mm 16mm 12mm;
    text-align: center;
  }
  .name {
    font-family: "Oswald", "Arial Narrow", sans-serif;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.14em;
    font-size: 17pt;
    color: #ab3019;
  }
  .logo { display: block; margin: 0 auto; max-height: 34mm; max-width: 120mm; width: auto; height: auto; object-fit: contain; }
  .rule { width: 34mm; height: 1.2mm; background: #ab3019; border-radius: 2mm; margin: 5mm auto 8mm; }
  h1 {
    font-family: "Oswald", "Arial Narrow", sans-serif;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: -0.01em;
    line-height: 1.02;
    font-size: 46pt;
  }
  .lead { margin-top: 6mm; font-size: 15pt; line-height: 1.5; color: #4a3f35; }
  .qr-wrap { margin: 10mm auto 0; background: #ffffff; border: 1.6mm solid #141210; border-radius: 6mm; padding: 7mm; width: 96mm; }
  .qr-wrap img { display: block; width: 82mm; height: 82mm; }
  .url { margin-top: 5mm; font-weight: 700; font-size: 14.5pt; color: #141210; }
  .steps { display: flex; gap: 6mm; margin-top: 10mm; }
  .step { flex: 1; }
  .step .n {
    width: 11mm; height: 11mm; margin: 0 auto 3mm;
    display: flex; align-items: center; justify-content: center;
    border-radius: 50%;
    background: #ab3019; color: #fdf9ee;
    font-family: "Oswald", sans-serif; font-weight: 700; font-size: 14pt;
  }
  .step .t { font-weight: 700; font-size: 12pt; line-height: 1.3; }
  .foot { margin-top: auto; padding-top: 8mm; font-size: 11pt; color: #4a3f35; }
  .foot strong { color: #2f5d3a; }
  .brand { margin-top: 3mm; font-size: 8.5pt; color: #9b8d7e; }
</style>
</head>
<body>
  ${logoSrc ? `<img class="logo" src="${esc(logoSrc)}" alt="${esc(pizzeriaName)}" />` : `<div class="name">${esc(pizzeriaName)}</div>`}
  <div class="rule"></div>
  <h1>Commandez<br />en ligne</h1>
  <p class="lead">Plus besoin d'appeler pendant le coup de feu :<br />commandez quand vous voulez, ${v.wePrepare} à l'heure dite.</p>
  <div class="qr-wrap"><img src="${qrDataUrl}" alt="QR code vers ${esc(displayUrl(siteUrl))}" /></div>
  <div class="url">${esc(displayUrl(siteUrl))}</div>
  <div class="steps">
    ${steps.map(([n, t]) => `<div class="step"><div class="n">${n}</div><div class="t">${esc(t)}</div></div>`).join("\n    ")}
  </div>
  <p class="foot"><strong>Sans application, sans compte.</strong></p>
  <p class="brand">Site propulsé par Forneria</p>
</body>
</html>`;
}
