import { describe, expect, it } from "vitest";
import { prospectPdfHtml } from "./prospect-pdf-template";

const input = {
  pizzeriaName: `Chez "Gino" & fils`,
  shotHomeDataUrl: "data:image/jpeg;base64,AAAA",
  shotMenuDataUrl: "data:image/jpeg;base64,CCCC",
  inviteQrDataUrl: "data:image/png;base64,BBBB",
  siteQrDataUrl: "data:image/png;base64,DDDD",
  simulatorQrDataUrl: "data:image/png;base64,EEEE",
  dateLabel: "3 août 2026",
};

describe("prospectPdfHtml", () => {
  it("recto : titre-question, date, mockup, légende « pas une maquette » et signature", () => {
    const html = prospectPdfHtml(input);
    expect(html).toContain("combien prennent un dessert");
    expect(html).toContain("Magalas, le 3 août 2026");
    expect(html).toContain(input.shotHomeDataUrl);
    expect(html).toContain(input.shotMenuDataUrl);
    expect(html).toContain("Ce n'est pas une maquette.");
    expect(html).toContain("trois pizzas");
    expect(html).toContain("je ne te relancerai pas");
    expect(html).toContain("Pierre Robisson");
    expect(html).toContain("06 98 76 54 32");
    expect(html).toContain("@page { size: A4; margin: 0; }");
  });

  it("l'angle est la vente additionnelle, sans condescendance, sans offre ni fonctionnalités", () => {
    const html = prospectPdfHtml(input);
    expect(html).toContain("un tiramisu ou une bouteille de coca");
    expect(html).toContain("on retourne au four");
    expect(html).toContain("Sur une année, ça se compte en milliers d'euros");
    // « Ce n'est pas la faute de tes clients » : retiré, ça infantilise.
    expect(html).not.toContain("la faute de tes clients");
    // La lettre vend l'appel, pas l'abonnement : aucune offre, aucun prix,
    // aucune liste de fonctionnalités (KDS, Google Maps, réservations en avant).
    expect(html).not.toContain("mois gratuit");
    expect(html).not.toContain("gratuit à vie");
    expect(html).not.toContain("margherita");
    expect(html).not.toMatch(/79\s*€|€\s*\/\s*mois/);
    expect(html).not.toContain("Tes galères");
    expect(html).not.toContain("Google Maps");
  });

  it("le calcul au recto : moyennes du secteur par défaut, en CA supplémentaire (jamais de marge)", () => {
    const html = prospectPdfHtml(input);
    expect(html).toContain("Ce que ça donne chez toi");
    expect(html).toContain("<strong>35 commandes par soir</strong> × 22 soirs = 770 commandes par mois");
    expect(html).toContain("<strong>1 client sur 2 commande en ligne</strong> = 385 commandes");
    expect(html).toContain("+3,30&nbsp;€ de panier moyen");
    expect(html).toContain("≈ 15 200 € de chiffre d'affaires en plus par an");
    expect(html).toContain("par an (sans rien changer)");
    expect(html).toContain("qui reste aujourd'hui sur la table");
    expect(html).not.toContain("de marge");
    // Le calcul vit sur le recto, avant le saut de page.
    expect(html.indexOf("Ce que ça donne chez toi")).toBeLessThan(html.indexOf('class="page verso"'));
  });

  it("le calcul suit les chiffres saisis sur la carte CRM", () => {
    const html = prospectPdfHtml({
      ...input,
      letter: { ordersPerNight: 50, nightsPerMonth: 24, onlineRatio: 4, basketUplift: 4 },
    });
    expect(html).toContain("<strong>50 commandes par soir</strong> × 24 soirs = 1 200 commandes par mois");
    expect(html).toContain("<strong>1 client sur 4 commande en ligne</strong> = 300 commandes");
    expect(html).toContain("+4,00&nbsp;€ de panier moyen");
    expect(html).toContain("≈ 14 400 € de chiffre d'affaires en plus par an");
  });

  it("trois QR (invitation, simulateur, vitrine) et aucune URL écrite — personne ne retape un lien", () => {
    const html = prospectPdfHtml(input);
    expect(html).toContain(input.inviteQrDataUrl);
    expect(html).toContain(input.simulatorQrDataUrl);
    expect(html).toContain(input.siteQrDataUrl);
    // Les seules « URL » du document sont les data: (images, QR, polices) —
    // l'adresse email de la signature reste, c'est un contact, pas un lien à retaper.
    expect(html).not.toMatch(/https?:\/\//);
  });

  it("verso : affiche « Commandez en ligne » sur la crème douce Forneria, QR vitrine", () => {
    const html = prospectPdfHtml(input);
    expect(html).toContain("Commandez en ligne");
    expect(html).toContain("Chez &quot;Gino&quot; &amp; fils");
    // Fond crème de la marque, pas de dégradé.
    expect(html).toContain("background: #f6f3ee");
    expect(html).not.toContain("linear-gradient");
    // Le QR vitrine vit au verso, après le saut de page.
    expect(html.indexOf(input.siteQrDataUrl)).toBeGreaterThan(html.indexOf('class="page verso"'));
  });

  it("échappe le nom de la pizzeria", () => {
    const html = prospectPdfHtml(input);
    expect(html).toContain("Chez &quot;Gino&quot; &amp; fils");
    expect(html).not.toContain(`"Gino" & fils`);
  });

  it("le vocabulaire suit la cuisine du prospect", () => {
    const html = prospectPdfHtml({ ...input, cuisine: "burger" });
    expect(html).toContain("un milkshake ou un cookie");
    expect(html).toContain("on retourne à la plancha");
    expect(html).toContain("trois burgers");
    expect(html).not.toContain("tiramisu");
  });

  it("deux pages : recto avec saut de page puis verso", () => {
    const html = prospectPdfHtml(input);
    expect(html).toContain('class="page recto"');
    expect(html).toContain('class="page verso"');
    expect(html).toContain("page-break-after: always");
  });
});
