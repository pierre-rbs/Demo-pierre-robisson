import { describe, expect, it } from "vitest";
import { DEFAULT_MONTHLY_CAP_EUR, budgetExhausted, monthStart, monthlyCapEur, nextMonthLabel } from "./quota";

describe("budget de l'assistant", () => {
  it("lit le plafond, et retombe sur 5 € si la valeur est illisible", () => {
    expect(monthlyCapEur(undefined)).toBe(DEFAULT_MONTHLY_CAP_EUR);
    expect(monthlyCapEur("abc")).toBe(DEFAULT_MONTHLY_CAP_EUR);
    expect(monthlyCapEur("7,5")).toBe(7.5);
    expect(monthlyCapEur("0")).toBe(0);
  });

  it("compte le mois en heure de Paris", () => {
    // 30 septembre 23h30 UTC = 1er octobre 1h30 à Paris : le mois d'octobre a commencé.
    expect(monthStart(new Date("2026-09-30T23:30:00Z")).toISOString()).toBe("2026-09-30T22:00:00.000Z");
    expect(monthStart(new Date("2026-09-24T12:00:00Z")).toISOString()).toBe("2026-08-31T22:00:00.000Z");
  });

  it("annonce la reprise au 1er du mois suivant", () => {
    expect(nextMonthLabel(new Date("2026-09-24T12:00:00Z"))).toBe("1er octobre");
    expect(nextMonthLabel(new Date("2026-12-24T12:00:00Z"))).toBe("1er janvier");
  });

  it("s'arrête au plafond", () => {
    expect(budgetExhausted(4.99, 5)).toBe(false);
    expect(budgetExhausted(5, 5)).toBe(true);
  });
});
