import { describe, expect, it } from "vitest";
import { buildCashItems } from "./register-order";
import { buildVatLines, totalCents, type VatCategory, type VatRateRow } from "./vat";
import type { OrderItem } from "../types";

const rates: VatRateRow[] = [
  { category: "immediat", mode: null, rate_bp: 1000 },
  { category: "conditionne", mode: "salle", rate_bp: 1000 },
  { category: "conditionne", mode: "emporter", rate_bp: 550 },
  { category: "conditionne", mode: "livraison", rate_bp: 550 },
  { category: "alcool", mode: null, rate_bp: 2000 },
  { category: "autre", mode: null, rate_bp: 2000 },
];
const categories = new Map<string, VatCategory>([
  ["pizza-1", "immediat"],
  ["biere-1", "alcool"],
  ["coca-1", "conditionne"],
]);

const items: OrderItem[] = [
  { id: "pizza-1", name: "Reine", qty: 2, unit_price: 12.5 },
  { id: "biere-1", name: "Blonde", qty: 1, unit_price: 4 },
];

describe("buildCashItems", () => {
  it("applique à chaque ligne le taux de sa catégorie", () => {
    const lignes = buildCashItems({ items, mode: "emporter", deliveryFeeCents: 0, categories, rates });
    expect(lignes.map((l) => l.rate_bp)).toEqual([1000, 2000]);
    expect(lignes[0].unit_cents).toBe(1250);
    expect(totalCents(lignes)).toBe(2900);
  });

  // Le cas qui manquait, et qui a laissé passer une sous-déclaration : une
  // pizza chaude ne descend JAMAIS à 5,5 % au motif qu'elle sort du four pour
  // sortir de la maison.
  it("garde la pizza à 10 % dans les trois modes", () => {
    for (const mode of ["salle", "emporter", "livraison"] as const) {
      const lignes = buildCashItems({ items, mode, deliveryFeeCents: 0, categories, rates });
      expect(lignes[0].rate_bp).toBe(1000);
      expect(lignes[1].rate_bp).toBe(2000);
    }
  });

  it("ne fait basculer que la canette, et seulement quand elle part", () => {
    const canette: OrderItem[] = [{ id: "coca-1", name: "Coca 33cl", qty: 1, unit_price: 2.5 }];
    const emportee = buildCashItems({ items: canette, mode: "emporter", deliveryFeeCents: 0, categories, rates });
    const surPlace = buildCashItems({ items: canette, mode: "salle", deliveryFeeCents: 0, categories, rates });
    expect(emportee[0].rate_bp).toBe(550);
    expect(surPlace[0].rate_bp).toBe(1000);
  });

  it("ajoute les frais de livraison au taux du repas livré, soit 10 %", () => {
    const lignes = buildCashItems({ items, mode: "livraison", deliveryFeeCents: 300, categories, rates });
    expect(lignes).toHaveLength(3);
    expect(lignes[2]).toEqual({ label: "Frais de livraison", qty: 1, unit_cents: 300, rate_bp: 1000 });
    expect(totalCents(lignes)).toBe(3200);
  });

  it("nomme la taille choisie, comme sur le ticket", () => {
    const lignes = buildCashItems({
      items: [{ id: "pizza-1", name: "Reine", qty: 1, unit_price: 15, size: "Grande" }],
      mode: "emporter", deliveryFeeCents: 0, categories, rates,
    });
    expect(lignes[0].label).toBe("Reine (Grande)");
  });

  it("classe un article inconnu du catalogue en 'immediat', jamais en dessous", () => {
    const lignes = buildCashItems({
      items: [{ name: "Ancienne pizza", qty: 1, unit_price: 10 }],
      mode: "emporter", deliveryFeeCents: 0, categories, rates,
    });
    // Se tromper vers 10 % fait payer plus que dû ; se tromper vers 5,5 %
    // serait une sous-déclaration. Le repli penche donc toujours du bon côté.
    expect(lignes[0].rate_bp).toBe(1000);
  });

  it("écarte une ligne sans prix snapshoté : elle ne se ventile pas", () => {
    const lignes = buildCashItems({
      items: [{ id: "pizza-1", name: "Reine", qty: 1 }, ...items],
      mode: "emporter", deliveryFeeCents: 0, categories, rates,
    });
    expect(lignes).toHaveLength(2);
  });

  it("produit une ventilation qui somme au total, taux mêlés", () => {
    const lignes = buildCashItems({ items, mode: "salle", deliveryFeeCents: 0, categories, rates });
    const somme = buildVatLines(lignes).reduce((s, l) => s + l.base_cents + l.vat_cents, 0);
    expect(somme).toBe(totalCents(lignes));
    expect(somme).toBe(2900);
  });
});
