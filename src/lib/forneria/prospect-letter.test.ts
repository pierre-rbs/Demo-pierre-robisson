import { describe, expect, it } from "vitest";
import { fmtEuros, fmtInt, letterMath, LETTER_DEFAULTS } from "./prospect-letter";

describe("letterMath", () => {
  it("moyennes du secteur par défaut : 770 commandes, 385 en ligne, 15 200 € de CA en plus", () => {
    const m = letterMath();
    expect(m.ordersPerNight).toBe(LETTER_DEFAULTS.ordersPerNight);
    expect(m.ordersPerMonth).toBe(770);
    expect(m.onlineOrders).toBe(385);
    expect(m.annualExtra).toBe(15_200);
  });

  it("chaque champ est surchargeable, le CA annuel est arrondi à la centaine", () => {
    const m = letterMath({ ordersPerNight: 50, nightsPerMonth: 24, onlineRatio: 4, basketUplift: 4 });
    expect(m.ordersPerMonth).toBe(1200);
    expect(m.onlineOrders).toBe(300);
    expect(m.annualExtra).toBe(14_400);
  });

  it("null, zéro ou valeur invalide retombent sur la moyenne du secteur", () => {
    const m = letterMath({ ordersPerNight: null, nightsPerMonth: 0, onlineRatio: -1, basketUplift: Number.NaN });
    expect(m).toEqual(letterMath());
  });
});

describe("formats", () => {
  it("fmtInt groupe les milliers en insécables, fmtEuros met la virgule", () => {
    expect(fmtInt(15_246)).toBe("15 246");
    expect(fmtInt(770)).toBe("770");
    expect(fmtEuros(3.3)).toBe("3,30");
  });
});
