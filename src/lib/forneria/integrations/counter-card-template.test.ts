import { describe, expect, it } from "vitest";
import { counterCardHtml } from "./counter-card-template";
import { flyerPdfHtml } from "./flyer-pdf-template";

const base = { pizzeriaName: "Pizza <Power>", siteUrl: "https://forneria.fr/pizza-power/", qrDataUrl: "data:image/png;base64,QR", cuisine: "pizzeria" };

describe("counterCardHtml", () => {
  it("la feuille A4 porte deux faces, celle du haut retournée, et le pli entre les deux", () => {
    const html = counterCardHtml(base);
    expect(html.match(/class="panel"/g)).toHaveLength(2);
    expect(html).toContain('class="half flipped"');
    expect(html).toContain("Plier ici");
    expect(html).toContain("size: A4");
  });

  it("l'aperçu n'affiche qu'une face, au format A5 paysage", () => {
    const html = counterCardHtml({ ...base, mode: "face" });
    expect(html.match(/class="panel"/g)).toHaveLength(1);
    expect(html).not.toContain('class="half flipped"');
    expect(html).toContain("size: 210mm 148.5mm");
  });

  it("montre le logo quand il existe, sinon le nom — échappé", () => {
    expect(counterCardHtml({ ...base, logoSrc: "https://cdn/logo.png" })).toContain('<img class="logo" src="https://cdn/logo.png"');
    const noLogo = counterCardHtml(base);
    expect(noLogo).not.toContain('class="logo"');
    expect(noLogo).toContain('<div class="name">Pizza &lt;Power&gt;</div>');
  });

  it("affiche l'URL sans protocole, décline le vocabulaire et ne promet aucun moyen de paiement", () => {
    const html = counterCardHtml({ ...base, cuisine: "burger" });
    expect(html).toContain("forneria.fr/pizza-power<");
    expect(html).toContain("choisissez vos burgers");
    expect(html).not.toMatch(/paiement/i);
  });
});

describe("flyerPdfHtml", () => {
  it("prend le logo en tête et ne promet plus de paiement en ligne", () => {
    const html = flyerPdfHtml({ ...base, logoSrc: "https://cdn/logo.png" });
    expect(html).toContain('<img class="logo" src="https://cdn/logo.png"');
    expect(html).not.toMatch(/paiement/i);
  });
});
