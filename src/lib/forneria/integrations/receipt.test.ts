import { describe, expect, it } from "vitest";
import { renderReceipt, type Receipt, type ReceiptShop } from "./ticket";

const shop: ReceiptShop = {
  name: "La Planque",
  legalName: "SARL LA PLANQUE",
  address: "12 rue du Four, Autignac",
  siret: "12345678900012",
  vatNumber: "FR12345678900",
  phone: "04 67 00 00 00",
};

const receipt: Receipt = {
  ticketNumber: 42,
  type: "vente",
  createdAt: "2026-09-08T18:30:00.000Z",
  mode: "emporter",
  items: [
    { label: "Reine", qty: 2, unit_cents: 1250, rate_bp: 550 },
    { label: "Blonde", qty: 1, unit_cents: 400, rate_bp: 2000 },
  ],
  vatLines: [
    { rate_bp: 550, base_cents: 2370, vat_cents: 130 },
    { rate_bp: 2000, base_cents: 333, vat_cents: 67 },
  ],
  payments: [{ method: "especes", amount_cents: 2900 }],
  totalCents: 2900,
  changeCents: 100,
  operator: "Pierre",
};

describe("renderReceipt", () => {
  const out = renderReceipt(receipt, shop, "Europe/Paris");

  it("porte les mentions légales de l'émetteur", () => {
    expect(out).toContain("SARL LA PLANQUE");
    expect(out).toContain("La Planque"); // l'enseigne, sous la raison sociale
    expect(out).toContain("SIRET 12345678900012");
    expect(out).toContain("TVA FR12345678900");
    expect(out).toContain("12 rue du Four, Autignac");
  });

  it("numérote le document et l'horodate dans le fuseau de la pizzeria", () => {
    expect(out).toContain("TICKET N42");
    // 18h30 UTC = 20h30 à Paris en septembre.
    expect(out).toContain("08/09/2026");
    expect(out).toContain("20:30");
  });

  it("détaille les lignes avec leur quantité", () => {
    expect(out).toContain("2x Reine");
    expect(out).toContain("25,00 EUR");
    expect(out).toContain("Blonde");
  });

  it("ventile la TVA par taux — la raison d'être du ticket", () => {
    expect(out).toContain("DETAIL TVA");
    expect(out).toContain("5,5 %");
    expect(out).toContain("20 %");
    expect(out).toContain("23,70 EUR");
    expect(out).toContain("1,30 EUR");
  });

  it("dit comment le client a payé et ce qu'on lui rend", () => {
    expect(out).toContain("Espèces");
    expect(out).toContain("Rendu");
    expect(out).toContain("1,00 EUR");
  });

  it("affiche le total", () => {
    expect(out).toContain("TOTAL");
    expect(out).toContain("29,00 EUR");
  });

  it("marque un duplicata, qui ne doit jamais passer pour l'original", () => {
    expect(out).not.toContain("DUPLICATA");
    expect(renderReceipt({ ...receipt, duplicate: true }, shop)).toContain("*** DUPLICATA ***");
  });

  it("titre une annulation pour ce qu'elle est", () => {
    const annul = renderReceipt({ ...receipt, type: "annulation", totalCents: -2900 }, shop);
    expect(annul).toContain("ANNULATION N42");
    expect(annul).toContain("-29,00 EUR");
  });

  it("se passe des mentions absentes sans imprimer de ligne vide", () => {
    const minimal = renderReceipt(receipt, { name: "Chez Toni" });
    expect(minimal).toContain("CHEZ TONI");
    expect(minimal).not.toContain("SIRET");
    expect(minimal).not.toContain("TVA FR");
  });

  it("tient dans la largeur du rouleau (42 colonnes)", () => {
    for (const l of out.split("\n")) expect(l.length).toBeLessThanOrEqual(42);
  });
});
