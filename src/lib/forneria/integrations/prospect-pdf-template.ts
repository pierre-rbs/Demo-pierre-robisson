/**
 * Forneria — template HTML de la lettre de prospection A4 recto/verso
 * (fonction pure, testable sans Chromium). Une seule lettre, axée sur la
 * seule douleur validée : la vente additionnelle (desserts, boissons,
 * suppléments) que le téléphone laisse filer. Ça doit ressembler à une
 * lettre, pas à une plaquette : un seul élément visuel fort (le téléphone
 * avec SON site), le reste en texte aligné à gauche, deux couleurs max.
 * Aucune offre ni URL écrite dans la lettre (personne ne retape un lien —
 * tout passe par les QR) : elle vend l'appel, pas l'abonnement.
 *
 * Recto : titre-question, corps court, les téléphones en grand + légende
 * « Ce n'est pas une maquette » avec le QR du lien d'invitation dessous
 * (trace le scan et ouvre le bandeau « ce site est le tien »), le calcul
 * « ce que ça donne chez toi » (chiffres saisis sur la carte CRM, moyennes
 * du secteur à défaut — du CA supplémentaire, jamais de la marge) avec le
 * QR du simulateur, puis le bloc signature (photo de Pierre). Verso : plein
 * page « Commandez en ligne » + QR géant vers la vitrine publique — l'objet
 * comptoir qu'il garde même s'il ne signe pas.
 *
 * Tout est auto-suffisant : captures mobiles, QR et photo arrivent en data
 * URL, styles inline, aucune requête réseau au rendu. Consommé par
 * prospect-pdf.ts (page.pdf) uniquement.
 */

import { HANKEN_GROTESK_WOFF2_B64, OSWALD_WOFF2_B64 } from "./prospect-pdf-fonts";
import { PIERRE_PHOTO_JPEG_B64 } from "./prospect-pdf-photo";
import { normalizeCuisine, vocab, type Cuisine } from "../cuisines";
import { fmtEuros, fmtInt, letterMath, type LetterMetricsInput } from "../prospect-letter";

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** L'exemple concret d'upsell que personne n'a le temps de proposer au téléphone. */
const UPSELL_EXAMPLES: Record<Cuisine, string> = {
  pizzeria: "un tiramisu ou une bouteille de coca",
  burger: "un milkshake ou un cookie",
  tacos: "des churros ou une bouteille de coca",
  asiatique: "des mochis ou un thé glacé",
  sain: "un cookie ou un jus pressé",
};

export function prospectPdfHtml(input: {
  pizzeriaName: string;
  shotHomeDataUrl: string;
  shotMenuDataUrl: string;
  /** QR du lien d'invitation (recto) : trace le scan, ouvre le bandeau « ce site est le tien ». */
  inviteQrDataUrl: string;
  /** QR de la vitrine publique (verso comptoir « Commandez en ligne »). */
  siteQrDataUrl: string;
  /** QR du simulateur (recto, à côté du calcul). */
  simulatorQrDataUrl: string;
  /** Date rédigée (« 3 août 2026 ») — passée par l'appelant, la fonction reste pure. */
  dateLabel: string;
  /** Chiffres du calcul, saisis sur la carte CRM (moyennes du secteur à défaut). */
  letter?: LetterMetricsInput;
  /** Type de resto du prospect — décline le vocabulaire de la lettre. */
  cuisine?: string | null;
}): string {
  const { pizzeriaName, shotHomeDataUrl, shotMenuDataUrl, inviteQrDataUrl, siteQrDataUrl, simulatorQrDataUrl, dateLabel } = input;
  const v = vocab(input.cuisine);
  const upsell = UPSELL_EXAMPLES[normalizeCuisine(input.cuisine)];
  const m = letterMath(input.letter);

  return `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8" />
<style>
  /* Polices de la marque (mêmes que la vitrine), inlinées : le Chromium de
     prod n'a aucune police système, sans ça il rend sa police par défaut. */
  @font-face {
    font-family: "Oswald";
    font-style: normal;
    font-weight: 200 700;
    src: url(data:font/woff2;base64,${OSWALD_WOFF2_B64}) format("woff2");
  }
  @font-face {
    font-family: "Hanken Grotesk";
    font-style: normal;
    font-weight: 100 900;
    src: url(data:font/woff2;base64,${HANKEN_GROTESK_WOFF2_B64}) format("woff2");
  }
  @page { size: A4; margin: 0; }
  * { margin: 0; padding: 0; box-sizing: border-box; }
  html, body { width: 210mm; }
  body {
    font-family: "Hanken Grotesk", Arial, Helvetica, sans-serif;
    background: #ffffff;
    color: #2b2018;
  }
  .display { font-family: "Oswald", "Arial Narrow", Arial, sans-serif; font-weight: 600; letter-spacing: 0.01em; }
  /* Une lettre : espaces généreux, texte aligné à gauche, blanc dominant. */
  .page {
    width: 210mm; height: 297mm; overflow: hidden;
    padding: 13mm 20mm 12mm;
    display: flex; flex-direction: column;
  }
  .page.recto { page-break-after: always; }

  /* ------------------------------------------- RECTO : toute la lettre */
  .letterhead { display: flex; align-items: baseline; justify-content: space-between; margin-bottom: 7mm; }
  .wordmark { font-size: 14px; letter-spacing: 0.24em; text-transform: uppercase; color: #c73a1d; font-weight: 700; }
  .dateline { font-size: 12px; color: #8a7a6d; }
  h1 { font-size: 24px; line-height: 1.22; margin-bottom: 6mm; }
  .body p { font-size: 13px; line-height: 1.6; color: #4a3c31; margin-bottom: 3.6mm; }
  .body strong, .caption strong { color: #2b2018; }
  /* Le seul élément visuel fort : les téléphones, en grand — on doit le voir. */
  .showcase { display: flex; gap: 8mm; align-items: center; margin: 3mm 0 4mm; }
  .phones { flex: none; display: flex; gap: 4mm; align-items: flex-start; }
  .phone { width: 38mm; }
  .phone .screen { background: #2b2018; border-radius: 4.5mm; padding: 1.4mm; }
  .phone .screen img { display: block; width: 100%; border-radius: 3.2mm; }
  .caption { font-size: 12.5px; line-height: 1.6; color: #4a3c31; margin-bottom: 4mm; }
  .showcase-qr { display: flex; gap: 4mm; align-items: center; }
  .showcase-qr img { flex: none; display: block; width: 27mm; height: 27mm; }
  .showcase-qr .hint { font-size: 12px; font-weight: 700; color: #c73a1d; }
  /* Le calcul « chez toi », affiché en CA supplémentaire uniquement, avec le
     QR du simulateur pour le refaire avec ses chiffres. */
  .math-row { display: flex; gap: 7mm; align-items: center; }
  .math { flex: 1; min-width: 0; }
  .math h2 { font-size: 15px; margin-bottom: 2.5mm; }
  .math p { font-size: 12px; line-height: 1.55; color: #4a3c31; margin-bottom: 1.4mm; }
  .math strong { color: #2b2018; font-size: 13px; }
  .total { margin: 3mm 0 1mm; font-size: 25px; color: #c73a1d; }
  .total-note { font-size: 11px; font-style: italic; color: #8a7a6d; }
  .math-qr { flex: none; text-align: center; }
  .math-qr img { display: block; width: 22mm; height: 22mm; margin: 0 auto 1.5mm; }
  .math-qr .hint { font-size: 10.5px; font-weight: 700; color: #2b2018; }
  .signoff { margin-top: auto; }
  .portrait { float: left; width: 13mm; height: 13mm; margin: 1mm 4mm 1mm 0; }
  .portrait img { display: block; width: 100%; height: 100%; border-radius: 50%; }
  .signoff p { font-size: 12px; line-height: 1.6; color: #4a3c31; margin-bottom: 3mm; }
  .signoff strong { color: #2b2018; }
  .contact { font-size: 12.5px; color: #2b2018; }
  .contact .name { font-weight: 700; }

  /* --------- VERSO : affiche comptoir « Commandez en ligne » à la sauce
     Forneria — crème douce de la marque (pas de dégradé, rien de brutal),
     coins ronds, et une marge blanche tout autour pour l'impression. */
  .page.verso { padding: 10mm; }
  .poster {
    flex: 1; border-radius: 9mm;
    background: #f6f3ee;
    display: flex; flex-direction: column; align-items: center; justify-content: center;
    text-align: center; padding: 10mm;
  }
  .poster .headline { font-size: 44px; text-transform: uppercase; letter-spacing: 0.06em; color: #c73a1d; }
  .poster .place { font-size: 22px; color: #4a3c31; margin: 4mm 0 12mm; }
  .poster .qr { background: #ffffff; border-radius: 7mm; padding: 6mm; box-shadow: 0 2mm 8mm rgba(43, 32, 24, 0.1); }
  .poster .qr img { display: block; width: 84mm; height: 84mm; }
</style>
</head>
<body>
  <div class="page recto">
    <div class="letterhead">
      <span class="display wordmark">Forneria</span>
      <span class="dateline">Magalas, le ${esc(dateLabel)}</span>
    </div>

    <h1 class="display">Sur dix commandes au téléphone,<br/>combien prennent un dessert&nbsp;?</h1>

    <div class="body">
      <p>Probablement une ou deux.</p>
      <p>Quand ça sonne en plein service, personne n'a le temps de proposer ${upsell}. On prend la commande, on raccroche, on retourne ${v.atStation}.</p>
      <p>En ligne, c'est proposé à chaque commande. Sans que personne ait à y penser.</p>
      <p><strong>Sur une année, ça se compte en milliers d'euros</strong> — sur des produits que tu as déjà dans ton frigo.</p>
    </div>

    <div class="showcase">
      <div class="phones">
        <div class="phone"><div class="screen"><img src="${shotHomeDataUrl}" alt="" /></div></div>
        <div class="phone"><div class="screen"><img src="${shotMenuDataUrl}" alt="" /></div></div>
      </div>
      <div>
        <p class="caption">
          <strong>Ce n'est pas une maquette.</strong><br/>
          C'est le site de ${esc(pizzeriaName)}, en ligne aujourd'hui, avec ta carte et tes prix.
          J'ai généré les photos de trois ${v.items} pour te montrer le rendu. Les autres attendent ton feu vert.
        </p>
        <div class="showcase-qr">
          <img src="${inviteQrDataUrl}" alt="" />
          <span class="hint">Scanne :<br/>c'est ton site.</span>
        </div>
      </div>
    </div>

    <div class="math-row">
      <div class="math">
        <h2 class="display">Ce que ça donne chez toi</h2>
        <p><strong>${m.ordersPerNight} commandes par soir</strong> × ${m.nightsPerMonth} soirs = ${fmtInt(m.ordersPerMonth)} commandes par mois</p>
        <p><strong>1 client sur ${m.onlineRatio} commande en ligne</strong> = ${fmtInt(m.onlineOrders)} commandes</p>
        <p><strong>+${fmtEuros(m.basketUplift)}&nbsp;€ de panier moyen</strong> (desserts, boissons, suppléments)</p>
        <div class="display total">≈ ${fmtInt(m.annualExtra)} € de chiffre d'affaires en plus par an (sans rien changer)</div>
        <div class="total-note">qui reste aujourd'hui sur la table — estimation sur des moyennes du secteur.</div>
      </div>
      <div class="math-qr">
        <img src="${simulatorQrDataUrl}" alt="" />
        <div class="hint">Fais le calcul<br/>avec tes chiffres</div>
      </div>
    </div>

    <div class="signoff">
      <div class="portrait"><img src="data:image/jpeg;base64,${PIERRE_PHOTO_JPEG_B64}" alt="" /></div>
      <p>Je m'appelle Pierre, je suis développeur à Magalas. Je construis Forneria pour les restaurateurs indépendants : site, commande en ligne, paiement, réservations. <strong>0&nbsp;% de commission sur tes ventes</strong> — tu gardes tout.</p>
      <p>Regarde le site. Si les prix sont bons et que ça te parle, appelle-moi. Si ça ne t'intéresse pas, jette cette lettre — je ne te relancerai pas.</p>
      <p class="contact"><span class="name">Pierre Robisson</span><br/>06 98 76 54 32 · pierre@forneria.fr</p>
    </div>
  </div>

  <div class="page verso">
    <div class="poster">
      <div class="display headline">Commandez en ligne</div>
      <div class="place">${esc(pizzeriaName)}</div>
      <div class="qr"><img src="${siteQrDataUrl}" alt="" /></div>
    </div>
  </div>
</body>
</html>`;
}
