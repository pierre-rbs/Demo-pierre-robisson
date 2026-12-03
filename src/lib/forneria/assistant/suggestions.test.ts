import { describe, expect, it } from "vitest";
import { suggestionsFor } from "./suggestions";

describe("suggestionsFor", () => {
  const owner = ["commandes", "menu", "reglages", "pages", "reservations", "avis", "actualites", "stats", "standard"] as const;

  it("propose d'abord ce que la page permet", () => {
    expect(suggestionsFor({ pathname: "/dashboard/menu", sections: owner, setupInProgress: false })[0]).toBe("Passe la margherita à 11 €");
  });

  it("commence par le point d'étape pendant la mise en route", () => {
    expect(suggestionsFor({ pathname: "/dashboard/menu", sections: owner, setupInProgress: true })[0]).toBe("Qu'est-ce qu'il me reste à faire ?");
  });

  it("ne propose pas ce que le compte ne peut pas faire, et jamais plus de quatre", () => {
    const waiter = suggestionsFor({ pathname: "/dashboard/menu", sections: ["commandes"], setupInProgress: false });
    expect(waiter.some((s) => s.includes("margherita"))).toBe(false);
    expect(waiter.length).toBeLessThanOrEqual(4);
    expect(waiter).toContain("Je ferme ce soir");
  });
});
