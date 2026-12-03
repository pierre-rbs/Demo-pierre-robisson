import { describe, expect, it } from "vitest";
import { formatSiret, storefrontLegalGaps } from "./legal";

const complete = {
  legalName: "SARL La Planque",
  siret: "123 456 789 00012",
  address: "14 rue du Marché, 13100 Aix-en-Provence",
  phone: "04 42 00 00 00",
  email: "ciao@laplanque.fr",
};

describe("storefrontLegalGaps", () => {
  it("ne signale rien quand les mentions sont complètes", () => {
    expect(storefrontLegalGaps(complete)).toEqual([]);
  });

  it("liste raison sociale et SIRET absents, espaces seuls compris", () => {
    expect(storefrontLegalGaps({ ...complete, legalName: "  ", siret: "" })).toEqual(["raison sociale", "SIRET"]);
  });

  it("distingue un SIRET absent d'un SIRET incomplet", () => {
    expect(storefrontLegalGaps({ ...complete, siret: "123 456 789" })).toEqual(["SIRET complet (14 chiffres)"]);
  });

  it("signale les coordonnées manquantes, dans l'ordre de la page", () => {
    expect(storefrontLegalGaps({ ...complete, address: "", phone: "", email: "" })).toEqual(["adresse", "téléphone", "e-mail"]);
  });
});

describe("formatSiret", () => {
  it("groupe un SIRET de 14 chiffres et rend tel quel un SIRET incomplet", () => {
    expect(formatSiret("12345678900012")).toBe("123 456 789 00012");
    expect(formatSiret("123 456")).toBe("123 456");
  });
});
