import { describe, expect, it } from "vitest";
import type { OrderItem } from "../types";
import { eurosSpoken, itemsPhrase, orderCheckPhrase, orderFingerprint, orderLine, unfinishedOrder } from "./order-recap";

const reine: OrderItem = { id: "r", name: "Reine", qty: 1, unit_price: 13 };
const margherita: OrderItem = { id: "m", name: "Margherita", qty: 1, size: "26 cm", unit_price: 9.5 };

describe("eurosSpoken", () => {
  it("dit un montant comme au comptoir", () => {
    expect(eurosSpoken(22.5)).toBe("22 euros 50");
    expect(eurosSpoken(20)).toBe("20 euros");
    expect(eurosSpoken(9.05)).toBe("9 euros 05");
  });
});

describe("itemsPhrase / orderCheckPhrase", () => {
  it("relit les lignes telles qu'elles seront préparées : quantité, taille, suppléments, remarque", () => {
    expect(itemsPhrase([reine, margherita])).toBe("1 Reine et 1 Margherita 26 cm");
    expect(itemsPhrase([{ ...reine, qty: 2, supplements: [{ id: "b", name: "Burrata", price: 2 }, { id: "o", name: "Oeuf", price: 0.5 }], note: "bien cuite" }, margherita, { name: "Tiramisu", qty: 3 }])).toBe(
      "2 Reine avec burrata et oeuf (bien cuite), 1 Margherita 26 cm et 3 Tiramisu",
    );
  });
  it("fait valider les articles, le créneau et le total en une phrase — l'appel d'essai du 02/10/2026", () => {
    expect(orderCheckPhrase({ items: [reine, margherita], mode: "emporter", slot: "à 19h30", total: 22.5 })).toBe("1 Reine et 1 Margherita 26 cm, à emporter à 19h30 : 22 euros 50. C'est bien ça ?");
    expect(orderCheckPhrase({ items: [reine], mode: "livraison", slot: "demain à 20h00", total: 15.5 })).toBe("1 Reine, en livraison demain à 20h00 : 15 euros 50. C'est bien ça ?");
  });
});

describe("orderFingerprint", () => {
  const fp = (items: OrderItem[], mode = "emporter", dateKey = "2026-10-2", mins = 1170) => orderFingerprint(items, mode, dateKey, mins);

  it("reconnaît la même commande au second appel, quel que soit l'ordre des lignes ou le texte libre", () => {
    expect(fp([reine, margherita])).toBe(fp([margherita, reine]));
    expect(fp([{ ...reine, note: "sans oignons" }, margherita])).toBe(fp([{ ...reine, note: "sans oignon svp" }, margherita]));
    expect(fp([reine, margherita])).toMatch(/^[0-9a-f]{8}$/);
  });
  it("change dès que ce qui sera préparé change : quantité, taille, supplément, mode, jour, heure", () => {
    const base = fp([reine, margherita]);
    const others = [
      fp([{ ...reine, qty: 2 }, margherita]),
      fp([reine, { ...margherita, size: "33 cm" }]),
      fp([{ ...reine, supplements: [{ id: "b", name: "Burrata", price: 2 }] }, margherita]),
      fp([reine]),
      fp([reine, margherita], "livraison"),
      fp([reine, margherita], "emporter", "2026-10-3"),
      fp([reine, margherita], "emporter", "2026-10-2", 1200),
    ];
    for (const o of others) expect(o).not.toBe(base);
    expect(new Set(others).size).toBe(others.length);
  });
});

describe("unfinishedOrder", () => {
  const line = orderLine({ items: [reine, margherita], mode: "emporter", slot: "à 19h30", total: 22.5 });
  const quote = { name: "standard_commander", ok: true, code: "devis:a5937fb4", note: line };

  it("signale une commande vérifiée mais jamais enregistrée — client qui raccroche, agent qui salue trop tôt", () => {
    expect(unfinishedOrder([{ name: "standard_creneaux", ok: true }, quote])).toBe("1 Reine et 1 Margherita 26 cm, à emporter à 19h30 : 22 euros 50");
    // Plusieurs vérifications (le client a corrigé) : c'est la dernière qui compte.
    expect(unfinishedOrder([quote, { ...quote, code: "devis:ffff0000", note: "2 Reine, à emporter demain à 20h00 : 26 euros" }])).toContain("2 Reine");
    expect(unfinishedOrder([{ name: "standard_commander", ok: true, code: "devis:a5937fb4" }])).toBe("une commande");
  });
  it("ne signale rien quand la commande est passée, ou qu'il n'y en a jamais eu", () => {
    expect(unfinishedOrder([quote, { name: "standard_commander", ok: true, code: "commande:a5937fb4" }])).toBeNull();
    expect(unfinishedOrder([{ name: "standard_creneaux", ok: true }, { name: "standard_commander", ok: false, code: "size_required" }])).toBeNull();
    expect(unfinishedOrder([])).toBeNull();
  });
});
