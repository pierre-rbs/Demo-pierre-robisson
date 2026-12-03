/**
 * Forneria — chevalet de comptoir (fonction pure, testable sans Chromium) :
 * le petit support « Commandez en ligne » que le pizzaiolo pose près de la
 * caisse, au style Forneria (crème, tomate, Oswald) avec SON logo et le QR de
 * sa vitrine. Le client qui attend sa commande scanne : la prochaine fois, il
 * commande en ligne.
 *
 * Deux rendus du même visuel :
 * - "sheet" : la feuille A4 à imprimer, deux faces A5 paysage de part et
 *   d'autre du pli, celle du haut retournée — pliée en deux, elle tient debout
 *   toute seule et se lit des deux côtés. Chaque face garde une marge blanche :
 *   aucune imprimante de bureau n'imprime à fond perdu.
 * - "face" : une seule face, pour l'aperçu du dashboard (Mes pages > QR code).
 *
 * Rien d'éphémère n'y est écrit (ni moyen de paiement, ni horaires) : le
 * papier reste au comptoir des mois, les réglages changent. Le logo vient de
 * Mes pages (version sombre, faite pour les fonds clairs) ; sans logo, le nom
 * en toutes lettres. Tout est auto-suffisant (QR et logo en data URL côté PDF,
 * polices inlinées) — consommé par prospect-pdf.ts (page.pdf) et par la route
 * d'aperçu /api/dashboard/qr.
 */

import { HANKEN_GROTESK_WOFF2_B64, OSWALD_WOFF2_B64 } from "./prospect-pdf-fonts";
import { vocab } from "../cuisines";

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Affichage lisible de l'URL : sans protocole ni slash final. */
const displayUrl = (u: string) => u.replace(/^https?:\/\//, "").replace(/\/$/, "");

/** Le wordmark Forneria (public/Forneria_logo.svg), lettres en `ink`, point tomate. */
function forneriaWordmark(ink: string, dot: string): string {
  return `<svg class="wordmark" viewBox="0 0 281 55" role="img" aria-label="Forneria" style="fill:${ink};fill-rule:evenodd;clip-rule:evenodd"><g transform="matrix(1,0,0,1,-0,0.305176)"> <g transform="matrix(66.666667,0,0,66.666667,0,54)"> <path d="M0.061,-0L0.061,-0.81L0.403,-0.81L0.403,-0.698L0.226,-0.698L0.226,-0.479L0.376,-0.479L0.376,-0.364L0.226,-0.364L0.226,-0L0.061,-0Z" /> </g> <g transform="matrix(66.666667,0,0,66.666667,28.323047,54)"> <path d="M0.287,0.011C0.228,0.011 0.181,0.001 0.146,-0.021C0.111,-0.042 0.086,-0.073 0.071,-0.113C0.056,-0.152 0.049,-0.2 0.049,-0.255L0.049,-0.557C0.049,-0.613 0.056,-0.66 0.071,-0.699C0.087,-0.738 0.112,-0.768 0.146,-0.789C0.181,-0.81 0.228,-0.82 0.287,-0.82C0.347,-0.82 0.395,-0.81 0.43,-0.789C0.464,-0.768 0.489,-0.738 0.505,-0.699C0.52,-0.66 0.527,-0.613 0.527,-0.557L0.527,-0.255C0.527,-0.2 0.52,-0.152 0.505,-0.113C0.489,-0.073 0.464,-0.042 0.43,-0.021C0.395,0.001 0.347,0.011 0.287,0.011ZM0.287,-0.108C0.308,-0.108 0.324,-0.113 0.334,-0.123C0.344,-0.132 0.351,-0.146 0.354,-0.162C0.357,-0.178 0.359,-0.196 0.359,-0.214L0.359,-0.597C0.359,-0.616 0.357,-0.633 0.354,-0.649C0.351,-0.665 0.344,-0.678 0.334,-0.687C0.324,-0.697 0.308,-0.702 0.287,-0.702C0.267,-0.702 0.252,-0.697 0.242,-0.687C0.232,-0.678 0.225,-0.665 0.222,-0.649C0.219,-0.633 0.217,-0.616 0.217,-0.597L0.217,-0.214C0.217,-0.196 0.219,-0.178 0.222,-0.162C0.225,-0.146 0.231,-0.132 0.241,-0.123C0.251,-0.113 0.266,-0.108 0.287,-0.108Z" /> </g> <g transform="matrix(66.666667,0,0,66.666667,66.722656,54)"> <path d="M0.061,-0L0.061,-0.81L0.271,-0.81C0.325,-0.81 0.372,-0.804 0.411,-0.791C0.45,-0.779 0.48,-0.757 0.501,-0.726C0.523,-0.695 0.533,-0.651 0.533,-0.596C0.533,-0.563 0.53,-0.533 0.525,-0.508C0.519,-0.482 0.509,-0.459 0.495,-0.441C0.48,-0.422 0.46,-0.407 0.434,-0.395L0.546,-0L0.377,-0L0.284,-0.367L0.226,-0.367L0.226,-0L0.061,-0ZM0.226,-0.465L0.274,-0.465C0.301,-0.465 0.322,-0.469 0.337,-0.478C0.352,-0.487 0.363,-0.5 0.37,-0.518C0.376,-0.535 0.379,-0.557 0.379,-0.583C0.379,-0.621 0.373,-0.649 0.359,-0.669C0.345,-0.688 0.32,-0.698 0.282,-0.698L0.226,-0.698L0.226,-0.465Z" /> </g> <g transform="matrix(66.666667,0,0,66.666667,105.573047,54)"> <path d="M0.061,-0L0.061,-0.81L0.176,-0.81L0.356,-0.389L0.356,-0.81L0.492,-0.81L0.492,-0L0.382,-0L0.202,-0.448L0.202,-0L0.061,-0Z" /> </g> <g transform="matrix(66.666667,0,0,66.666667,142.504687,54)"> <path d="M0.061,-0L0.061,-0.81L0.414,-0.81L0.414,-0.696L0.226,-0.696L0.226,-0.481L0.371,-0.481L0.371,-0.366L0.226,-0.366L0.226,-0.112L0.416,-0.112L0.416,-0L0.061,-0Z" /> </g> <g transform="matrix(66.666667,0,0,66.666667,171.736979,54)"> <path d="M0.061,-0L0.061,-0.81L0.271,-0.81C0.325,-0.81 0.372,-0.804 0.411,-0.791C0.45,-0.779 0.48,-0.757 0.501,-0.726C0.523,-0.695 0.533,-0.651 0.533,-0.596C0.533,-0.563 0.53,-0.533 0.525,-0.508C0.519,-0.482 0.509,-0.459 0.495,-0.441C0.48,-0.422 0.46,-0.407 0.434,-0.395L0.546,-0L0.377,-0L0.284,-0.367L0.226,-0.367L0.226,-0L0.061,-0ZM0.226,-0.465L0.274,-0.465C0.301,-0.465 0.322,-0.469 0.337,-0.478C0.352,-0.487 0.363,-0.5 0.37,-0.518C0.376,-0.535 0.379,-0.557 0.379,-0.583C0.379,-0.621 0.373,-0.649 0.359,-0.669C0.345,-0.688 0.32,-0.698 0.282,-0.698L0.226,-0.698L0.226,-0.465Z" /> </g> <g transform="matrix(66.666667,0,0,66.666667,210.58737,54)"> <rect x="0.063" y="-0.81" width="0.165" height="0.81" /> </g> <g transform="matrix(66.666667,0,0,66.666667,229.901823,54)"> <path d="M0.021,-0L0.178,-0.81L0.361,-0.81L0.517,-0L0.364,-0L0.335,-0.178L0.207,-0.178L0.176,-0L0.021,-0ZM0.222,-0.279L0.319,-0.279L0.27,-0.606L0.222,-0.279Z" /> </g> <g transform="matrix(66.666667,0,0,66.666667,265.797786,54)"> <rect x="0.047" y="-0.147" width="0.144" height="0.147" fill="${dot}" /> </g> </g></svg>`;
}

export type CounterCardInput = {
  pizzeriaName: string;
  siteUrl: string;
  qrDataUrl: string;
  /** Logo de Mes pages (URL ou data URL) ; null = le nom en toutes lettres. */
  logoSrc?: string | null;
  cuisine?: string | null;
};

function face(input: CounterCardInput): string {
  const { pizzeriaName, siteUrl, qrDataUrl, logoSrc } = input;
  const v = vocab(input.cuisine);
  const brand = logoSrc
    ? `<img class="logo" src="${esc(logoSrc)}" alt="${esc(pizzeriaName)}" />`
    : `<div class="name">${esc(pizzeriaName)}</div>`;
  return `<div class="panel">
    <div class="main">
      <div class="pitch">
        <div class="brand">${brand}</div>
        <h1>Commandez<br /><span>en ligne</span></h1>
        <p class="lead">Scannez, choisissez vos ${esc(v.items)} :<br />c'est prêt à l'heure choisie.</p>
        <p class="easy">Sans application, sans compte.</p>
      </div>
      <div class="scan">
        <div class="qr"><img src="${qrDataUrl}" alt="QR code vers ${esc(displayUrl(siteUrl))}" /></div>
        <div class="url">${esc(displayUrl(siteUrl))}</div>
      </div>
    </div>
    <div class="foot">Commande en ligne propulsée par ${forneriaWordmark("#2b2018", "#c73a1d")}</div>
  </div>`;
}

export function counterCardHtml(input: CounterCardInput & { mode?: "sheet" | "face" }): string {
  const sheet = (input.mode ?? "sheet") === "sheet";
  const card = face(input);
  const body = sheet
    ? `<div class="half flipped">${card}</div>
  <div class="fold"><span>Plier ici</span></div>
  <div class="half">${card}</div>`
    : `<div class="half">${card}</div>`;

  return `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Chevalet — ${esc(input.pizzeriaName)}</title>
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
  @page { size: ${sheet ? "A4" : "210mm 148.5mm"}; margin: 0; }
  * { margin: 0; padding: 0; box-sizing: border-box; }
  html, body { width: 210mm; height: ${sheet ? "297mm" : "148.5mm"}; background: #ffffff; }
  body { font-family: "Hanken Grotesk", Arial, sans-serif; color: #2b2018; display: flex; flex-direction: column; }
  .half { position: relative; height: 148.5mm; padding: 7mm; display: flex; }
  .half.flipped { transform: rotate(180deg); }
  /* Le pli : une ligne pointillée discrète, posée sur la jointure des deux faces. */
  .fold { position: relative; height: 0; }
  .fold::before { content: ""; position: absolute; left: 7mm; right: 7mm; top: 0; border-top: 0.3mm dashed #cbbfae; }
  .fold span {
    position: absolute; left: 50%; top: 0; transform: translate(-50%, -50%);
    background: #ffffff; padding: 0 3mm;
    font-size: 7pt; letter-spacing: 0.12em; text-transform: uppercase; color: #a89a8a;
  }
  .panel {
    flex: 1; border-radius: 7mm; background: #f6f3ee;
    display: flex; flex-direction: column; padding: 9mm 10mm 6mm;
  }
  .main { flex: 1; display: flex; align-items: center; gap: 9mm; }
  .pitch { flex: 1; min-width: 0; display: flex; flex-direction: column; }
  .brand { height: 24mm; display: flex; align-items: center; margin-bottom: 6mm; }
  .logo { display: block; max-height: 24mm; max-width: 78mm; width: auto; height: auto; object-fit: contain; }
  .name {
    font-family: "Oswald", "Arial Narrow", sans-serif; font-weight: 600;
    text-transform: uppercase; letter-spacing: 0.1em; font-size: 20pt; line-height: 1.1; color: #2b2018;
  }
  h1 {
    font-family: "Oswald", "Arial Narrow", sans-serif; font-weight: 700;
    text-transform: uppercase; line-height: 0.98; font-size: 38pt; letter-spacing: -0.005em; color: #2b2018;
  }
  h1 span { color: #c73a1d; }
  .lead { margin-top: 5mm; font-size: 12.5pt; line-height: 1.45; color: #4a3c31; }
  .easy { margin-top: 2.5mm; font-size: 10.5pt; font-weight: 700; color: #2f5d3a; }
  .scan { flex: none; display: flex; flex-direction: column; align-items: center; }
  .qr { background: #ffffff; border-radius: 5mm; padding: 4.5mm; box-shadow: 0 1.5mm 6mm rgba(43, 32, 24, 0.1); }
  .qr img { display: block; width: 62mm; height: 62mm; }
  .url { margin-top: 3.5mm; max-width: 72mm; text-align: center; font-weight: 700; font-size: 9.5pt; color: #2b2018; word-break: break-all; }
  .foot {
    margin-top: 5mm; padding-top: 3.5mm; border-top: 0.3mm solid #e4dccf;
    display: flex; align-items: center; justify-content: center; gap: 2mm;
    font-size: 7.5pt; color: #8a7a6d;
  }
  .wordmark { height: 3mm; width: auto; display: block; }
</style>
</head>
<body>
  ${body}
</body>
</html>`;
}
