import { describe, expect, it } from "vitest";
import { subscriptionRevenueToDate } from "./crm-stages";

describe("subscriptionRevenueToDate", () => {
  const now = new Date("2026-08-04T12:00:00Z");

  it("compte le 1er mois dès le démarrage (facturation d'avance)", () => {
    expect(subscriptionRevenueToDate({ monthlyPrice: 79, startedAt: "2026-08-01T00:00:00Z", canceledAt: null }, now)).toBe(79);
  });

  it("compte les mois entamés depuis started_at", () => {
    // ~3,1 mois écoulés → 4 mois entamés.
    expect(subscriptionRevenueToDate({ monthlyPrice: 79, startedAt: "2026-05-01T00:00:00Z", canceledAt: null }, now)).toBe(79 * 4);
  });

  it("borne à canceled_at pour un abonnement résilié", () => {
    const revenue = subscriptionRevenueToDate(
      { monthlyPrice: 79, startedAt: "2026-01-01T00:00:00Z", canceledAt: "2026-03-15T00:00:00Z" },
      now,
    );
    expect(revenue).toBe(79 * 3); // ~2,4 mois → 3 entamés
  });

  it("0 si jamais démarré (essai en cours), prix nul ou dates incohérentes", () => {
    expect(subscriptionRevenueToDate({ monthlyPrice: 79, startedAt: null, canceledAt: null }, now)).toBe(0);
    expect(subscriptionRevenueToDate({ monthlyPrice: 0, startedAt: "2026-05-01T00:00:00Z", canceledAt: null }, now)).toBe(0);
    expect(subscriptionRevenueToDate(null, now)).toBe(0);
    expect(
      subscriptionRevenueToDate({ monthlyPrice: 79, startedAt: "2026-09-01T00:00:00Z", canceledAt: null }, now),
    ).toBe(0);
  });
});
