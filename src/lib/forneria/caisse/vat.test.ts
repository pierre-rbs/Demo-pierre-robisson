import { describe, expect, it } from "vitest";
import { buildVatLines, rateLabel, resolveRateBp, spreadDiscount, splitVat, toCents, totalCents, type VatRateRow } from "./vat";
import type { CashItem } from "./chain";

// Les six lignes insérées par la migration 20260914120000.
const rates: VatRateRow[] = [
  { category: "immediat", mode: null, rate_bp: 1000 },
  { category: "conditionne", mode: "salle", rate_bp: 1000 },
  { category: "conditionne", mode: "emporter", rate_bp: 550 },
  { category: "conditionne", mode: "livraison", rate_bp: 550 },
  { category: "alcool", mode: null, rate_bp: 2000 },
  { category: "autre", mode: null, rate_bp: 2000 },
];

describe("resolveRateBp", () => {
  // Le contresens que ces cas existent pour empêcher : croire que le taux suit
  // le LIEU. Il suit la consommation — immédiate ou différée.
  it("garde la pizza à 10 % sur place, à emporter ET livrée", () => {
    expect(resolveRateBp(rates, "immediat", "salle")).toBe(1000);
    expect(resolveRateBp(rates, "immediat", "emporter")).toBe(1000);
    expect(resolveRateBp(rates, "immediat", "livraison")).toBe(1000);
  });
  it("ne fait descendre à 5,5 % que ce qui se conserve, et seulement s'il part", () => {
    expect(resolveRateBp(rates, "conditionne", "emporter")).toBe(550);
    expect(resolveRateBp(rates, "conditionne", "livraison")).toBe(550);
    // La même canette servie à table relève du service de restauration : 10 %.
    expect(resolveRateBp(rates, "conditionne", "salle")).toBe(1000);
  });
  it("garde l'alcool à 20 % quel que soit le mode", () => {
    expect(resolveRateBp(rates, "alcool", "emporter")).toBe(2000);
    expect(resolveRateBp(rates, "alcool", "salle")).toBe(2000);
    expect(resolveRateBp(rates, "alcool", "livraison")).toBe(2000);
  });
  it("traite le non-alimentaire à 20 % partout", () => {
    expect(resolveRateBp(rates, "autre", "emporter")).toBe(2000);
    expect(resolveRateBp(rates, "autre", "salle")).toBe(2000);
  });
  it("refuse de deviner un taux qu'elle ne connaît pas", () => {
    expect(() => resolveRateBp([], "immediat", "salle")).toThrow(/Aucun taux/);
  });
});

describe("splitVat", () => {
  it("déduit le HT d'un TTC, la TVA étant le reste", () => {
    expect(splitVat(1055, 550)).toEqual({ base_cents: 1000, vat_cents: 55 });
    expect(splitVat(1100, 1000)).toEqual({ base_cents: 1000, vat_cents: 100 });
    expect(splitVat(1200, 2000)).toEqual({ base_cents: 1000, vat_cents: 200 });
  });
  it("boucle toujours : base + tva === ttc, arrondi compris", () => {
    for (const ttc of [1, 7, 99, 1234, 2350, 99999]) {
      for (const rate of [550, 1000, 2000]) {
        const { base_cents, vat_cents } = splitVat(ttc, rate);
        expect(base_cents + vat_cents).toBe(ttc);
      }
    }
  });
  it("tient sur un ticket nul comme sur un montant négatif (une annulation)", () => {
    expect(splitVat(0, 550)).toEqual({ base_cents: 0, vat_cents: 0 });
    const neg = splitVat(-2350, 550);
    expect(neg.base_cents + neg.vat_cents).toBe(-2350);
  });
});

describe("buildVatLines", () => {
  const pizza = (rate: number, cents: number, qty = 1): CashItem => ({ label: "x", qty, unit_cents: cents, rate_bp: rate });

  it("regroupe par taux et décompose une seule fois", () => {
    const lines = buildVatLines([pizza(550, 1200), pizza(550, 1150), pizza(2000, 500)]);
    expect(lines).toHaveLength(2);
    expect(lines[0].rate_bp).toBe(550);
    expect(lines[0].base_cents + lines[0].vat_cents).toBe(2350);
    expect(lines[1].base_cents + lines[1].vat_cents).toBe(500);
  });

  it("ne dérive pas : la ventilation somme exactement au total du panier", () => {
    const panier = [pizza(550, 1233, 3), pizza(1000, 877), pizza(2000, 649, 2)];
    const lines = buildVatLines(panier);
    const somme = lines.reduce((s, l) => s + l.base_cents + l.vat_cents, 0);
    expect(somme).toBe(totalCents(panier));
  });

  it("compte les quantités", () => {
    expect(totalCents([pizza(550, 1200, 3)])).toBe(3600);
    expect(buildVatLines([pizza(550, 1200, 3)])[0].base_cents + buildVatLines([pizza(550, 1200, 3)])[0].vat_cents).toBe(3600);
  });

  it("trie par taux, pour que l'ordre de saisie ne change pas le sceau du ticket", () => {
    expect(buildVatLines([pizza(2000, 500), pizza(550, 1200)]).map((l) => l.rate_bp)).toEqual([550, 2000]);
  });

  it("rend un panier vide sans ligne", () => {
    expect(buildVatLines([])).toEqual([]);
  });
});

describe("toCents / rateLabel", () => {
  it("convertit les euros de la carte sans flottement", () => {
    expect(toCents(12)).toBe(1200);
    expect(toCents(23.5)).toBe(2350);
    expect(toCents(0.1 + 0.2)).toBe(30);
  });
  it("écrit le taux comme il s'imprime", () => {
    expect(rateLabel(550)).toBe("5,5 %");
    expect(rateLabel(1000)).toBe("10 %");
    expect(rateLabel(2000)).toBe("20 %");
  });
});

describe("spreadDiscount", () => {
  const item = (rate: number, cents: number, qty = 1): CashItem => ({ label: "x", qty, unit_cents: cents, rate_bp: rate });

  it("répartit la remise au prorata de chaque taux", () => {
    const panier = [item(1000, 2000), item(2000, 2000)];
    const remises = spreadDiscount(panier, 400);
    expect(remises).toHaveLength(2);
    expect(remises.map((r) => r.unit_cents)).toEqual([-200, -200]);
  });

  it("rend exactement la remise demandée, arrondis compris", () => {
    for (const remise of [1, 7, 33, 99, 333]) {
      const panier = [item(550, 1233), item(1000, 877), item(2000, 649)];
      const somme = spreadDiscount(panier, remise).reduce((s, r) => s + r.unit_cents, 0);
      expect(somme).toBe(-remise);
    }
  });

  it("garde la ventilation cohérente une fois la remise appliquée", () => {
    const panier = [item(1000, 2000), item(2000, 1000)];
    const avecRemise = [...panier, ...spreadDiscount(panier, 300)];
    const lignes = buildVatLines(avecRemise);
    const somme = lignes.reduce((s, l) => s + l.base_cents + l.vat_cents, 0);
    expect(somme).toBe(2700);
    expect(somme).toBe(totalCents(avecRemise));
  });

  it("ne descend jamais sous zéro : la remise est plafonnée au panier", () => {
    const panier = [item(550, 1000)];
    expect(spreadDiscount(panier, 5000).reduce((s, r) => s + r.unit_cents, 0)).toBe(-1000);
  });

  it("ne rend rien pour une remise nulle ou un panier vide", () => {
    expect(spreadDiscount([item(550, 1000)], 0)).toEqual([]);
    expect(spreadDiscount([], 500)).toEqual([]);
  });
});
