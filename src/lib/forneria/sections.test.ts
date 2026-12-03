import { describe, it, expect } from "vitest";
import {
  SECTIONS,
  ALL_SECTIONS,
  SECTION_LABELS,
  SECTION_HINTS,
  parseSections,
  landingPath,
  sectionPath,
  sectionsForConfigPatch,
  isOwnerOnlySettingsTab,
} from "./sections";

describe("parseSections", () => {
  it("écarte ce qui n'est pas une section connue", () => {
    expect(parseSections(["commandes", "prospection", "", null, 42])).toEqual(["commandes"]);
  });

  it("dédoublonne et rend l'ordre canonique, quel que soit l'ordre en base", () => {
    expect(parseSections(["reglages", "commandes", "commandes", "menu"])).toEqual(["commandes", "menu", "reglages"]);
  });

  it("rend une liste vide sur une valeur qui n'est pas un tableau", () => {
    for (const raw of [null, undefined, "commandes", {}]) expect(parseSections(raw)).toEqual([]);
  });
});

describe("landingPath", () => {
  it("envoie sur la première section dans l'ordre canonique", () => {
    expect(landingPath(["reglages", "reservations"])).toBe("/dashboard/reservations");
  });

  it("envoie le cuisinier droit sur l'écran cuisine", () => {
    expect(landingPath(["kds"])).toBe("/kds");
  });

  it("renvoie sur la vitrine quand le compte n'a aucune section", () => {
    expect(landingPath([])).toBe("/");
  });
});

describe("sectionPath", () => {
  it("sort l'écran cuisine du shell dashboard", () => {
    expect(sectionPath("kds")).toBe("/kds");
    expect(sectionPath("menu")).toBe("/dashboard/menu");
  });
});

describe("sectionsForConfigPatch", () => {
  it("classe le contenu de la vitrine dans « mes pages »", () => {
    expect(sectionsForConfigPatch({ pages: {}, photos: {}, logo: "x" })).toEqual(["pages"]);
  });

  it("range l'information du consommateur avec les réglages", () => {
    expect(sectionsForConfigPatch({ meatOrigins: { bovine: "France" }, allergenNotice: "" })).toEqual(["reglages"]);
  });

  it("laisse la fermeture exceptionnelle au service", () => {
    expect(sectionsForConfigPatch({ forceClosed: true })).toEqual(["commandes"]);
  });

  it("exige TOUTES les sections couvertes par un patch mixte", () => {
    expect(sectionsForConfigPatch({ forceClosed: true, schedule: {}, pages: {} })).toEqual([
      "commandes",
      "pages",
      "reglages",
    ]);
  });

  it("réserve au propriétaire une clé inconnue, plutôt que de la laisser passer", () => {
    expect(sectionsForConfigPatch({ colonneAjouteeDemain: 1 })).toEqual(["reglages"]);
  });

  it("n'exige rien sur un patch vide", () => {
    expect(sectionsForConfigPatch({})).toEqual([]);
  });
});

describe("catalogue", () => {
  it("donne un libellé et une aide à chaque section", () => {
    for (const s of SECTIONS) {
      expect(SECTION_LABELS[s]).toBeTruthy();
      expect(SECTION_HINTS[s]).toBeTruthy();
    }
  });

  it("ferme au collaborateur les onglets de réglages sensibles", () => {
    // « caisse » porte la clé de l'imprimante et la liaison SumUp : fermé aussi.
    for (const tab of ["paiement", "caisse", "instagram", "domaine", "abo", "appareils", "equipe"]) {
      expect(isOwnerOnlySettingsTab(tab)).toBe(true);
    }
    for (const tab of ["infos", "service", "reservation"]) {
      expect(isOwnerOnlySettingsTab(tab)).toBe(false);
    }
  });
});

describe("section « standard »", () => {
  it("est une section connue, rangée avec les canaux de vente", () => {
    expect(SECTIONS.indexOf("standard")).toBe(SECTIONS.indexOf("reservations") + 1);
    expect(SECTION_LABELS.standard).toBe("Standard");
    expect(SECTION_HINTS.standard).toContain("standard téléphonique");
  });

  it("envoie un collaborateur qui n'a que le standard sur sa page", () => {
    expect(landingPath(["standard"])).toBe("/dashboard/standard");
  });

  it("classe les réglages du standard dans sa section, et l'horizon dans les réglages", () => {
    expect(sectionsForConfigPatch({ standardInstructions: "Parking derrière" })).toEqual(["standard"]);
    expect(sectionsForConfigPatch({ standardVoice: "claire", standardOrderValidation: true, standardSmsRecap: false })).toEqual(["standard"]);
    expect(sectionsForConfigPatch({ orderHorizonDays: 7 })).toEqual(["reglages"]);
    expect(sectionsForConfigPatch({ orderHorizonDays: 7, standardVoice: "lea" })).toEqual(["standard", "reglages"]);
  });
});

describe("section « recruter »", () => {
  it("est une section connue, que le propriétaire a par construction", () => {
    expect(SECTIONS).toContain("recruter");
    expect(SECTION_LABELS.recruter).toBe("Recruter");
    expect(ALL_SECTIONS).toContain("recruter");
  });

  it("n'est jamais la page d'accueil d'un compte qui a d'autres sections", () => {
    expect(landingPath(["recruter", "menu"])).toBe("/dashboard/menu");
    expect(landingPath(["recruter"])).toBe("/dashboard/recruter");
  });
});
