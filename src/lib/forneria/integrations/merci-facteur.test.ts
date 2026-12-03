import { describe, expect, it } from "vitest";
import { buildLetterRecipient, matchExistingAddress } from "./merci-facteur";
import { nextStageAfterLetterSent, PROSPECT_STAGES } from "../crm-stages";
import { letterStoragePath } from "../prospect-letter-archive";

describe("buildLetterRecipient", () => {
  it("valide et normalise une adresse complète", () => {
    const res = buildLetterRecipient({
      name: "  Chez Tony  ",
      address: " 12 rue de la République ",
      postalCode: " 34480 ",
      city: " Magalas ",
    });
    expect(res).toEqual({
      ok: true,
      recipient: { name: "Chez Tony", address: "12 rue de la République", postalCode: "34480", city: "Magalas" },
    });
  });

  it("refuse une adresse vide avec une erreur actionnable", () => {
    const res = buildLetterRecipient({ name: "Chez Tony", address: null, postalCode: "34480", city: "Magalas" });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toContain("adresse");
  });

  it("refuse un code postal qui n'a pas exactement 5 chiffres", () => {
    for (const postalCode of [null, "", "3448", "344800", "3448A", "34 48"]) {
      const res = buildLetterRecipient({ name: "Chez Tony", address: "12 rue X", postalCode, city: "Magalas" });
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.error).toContain("code postal");
    }
  });

  it("refuse une ville manquante", () => {
    const res = buildLetterRecipient({ name: "Chez Tony", address: "12 rue X", postalCode: "34480", city: "  " });
    expect(res.ok).toBe(false);
  });
});

describe("matchExistingAddress", () => {
  const recipient = { name: "Chez Tony", address: "12 rue de la République", postalCode: "34480", city: "Magalas" };

  it("retrouve l'id d'une adresse identique du carnet", () => {
    const list = [
      { id: 11, nom: "Autre", adresse1: "1 rue X", cp: "75001", ville: "Paris" },
      { id: 42, nom: "Chez Tony", adresse1: "12 rue de la République", cp: "34480", ville: "Magalas" },
    ];
    expect(matchExistingAddress(list, recipient)).toBe("42");
  });

  it("rapproche malgré entités HTML, accents et casse (retour API)", () => {
    const list = [
      { id: 7, nom: "CHEZ TONY", adresse1: "12 rue de la R&eacute;publique", cp: "34480", ville: "MAGALAS" },
    ];
    expect(matchExistingAddress(list, recipient)).toBe("7");
  });

  it("accepte un nom rangé dans societe plutôt que nom", () => {
    const list = [
      { id: 9, nom: "", societe: "Chez Tony", adresse1: "12 rue de la République", cp: "34480", ville: "Magalas" },
    ];
    expect(matchExistingAddress(list, recipient)).toBe("9");
  });

  it("ne retourne rien si aucune entrée ne correspond exactement", () => {
    const list = [
      { id: 3, nom: "Chez Tony", adresse1: "12 rue de la République", cp: "34480", ville: "Béziers" },
      { id: 4, nom: "Chez Tony", adresse1: "13 rue de la République", cp: "34480", ville: "Magalas" },
    ];
    expect(matchExistingAddress(list, recipient)).toBe("");
    expect(matchExistingAddress(null, recipient)).toBe("");
    expect(matchExistingAddress("pas une liste", recipient)).toBe("");
  });
});

describe("nextStageAfterLetterSent", () => {
  it("fait passer une carte pas encore contactée en « Relance / contact »", () => {
    expect(nextStageAfterLetterSent("a_prospecter")).toBe("relance");
  });

  it("n'écrase jamais une relance, une discussion en cours ni un statut final", () => {
    for (const s of PROSPECT_STAGES.map((s) => s.value)) {
      if (s === "a_prospecter") continue;
      expect(nextStageAfterLetterSent(s)).toBeNull();
    }
  });
});

describe("letterStoragePath", () => {
  it("range chaque PDF sous le dossier du prospect avec l'id du courrier", () => {
    expect(letterStoragePath("p-1", "l-2")).toBe("prospect-letters/p-1/l-2.pdf");
  });
});
