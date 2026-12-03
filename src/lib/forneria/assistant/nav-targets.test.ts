import { describe, expect, it } from "vitest";
import { NAV_TARGETS, canOpen, navTarget, pageLabel, resolveHref } from "./nav-targets";

describe("NAV_TARGETS", () => {
  it("a des clés uniques", () => {
    const keys = NAV_TARGETS.map((t) => t.key);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("réserve les onglets sensibles au propriétaire", () => {
    const paiement = navTarget("reglages_paiement")!;
    expect(canOpen(paiement, { sections: ["reglages"], role: "member" })).toBe(false);
    expect(canOpen(paiement, { sections: ["reglages"], role: "owner" })).toBe(true);
    expect(canOpen(navTarget("reglages_infos")!, { sections: ["reglages"], role: "member" })).toBe(true);
    expect(canOpen(navTarget("carte")!, { sections: ["commandes"], role: "member" })).toBe(false);
    expect(canOpen(navTarget("vitrine")!, { sections: [], role: "member" })).toBe(true);
  });

  it("construit l'URL de la vitrine à partir du slug", () => {
    expect(resolveHref(navTarget("vitrine")!, "bella-napoli")).toBe("/bella-napoli");
    expect(resolveHref(navTarget("carte_ajouter")!, "x")).toBe("/dashboard/menu?tour=add");
  });
});

describe("pageLabel", () => {
  it("nomme la page ouverte comme le pizzaiolo la voit", () => {
    expect(pageLabel("/dashboard/menu")).toBe("Ma carte");
    expect(pageLabel("/dashboard/reglages", "?tab=paiement")).toBe("Réglages › Paiement");
    expect(pageLabel("/dashboard/reglages", "")).toBe("Réglages");
    expect(pageLabel("/dashboard/recruter/offre-1")).toBe("Recruter");
    expect(pageLabel("/dashboard")).toBe("Tableau de bord");
  });
});
