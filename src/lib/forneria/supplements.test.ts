import { describe, expect, it } from "vitest";
import { applicableSupplements, supplementBumpIds } from "./supplements";
import type { MenuItem } from "./types";

const pizza = { id: "pz-1", type: "pizza" } as const;

const sup = (id: string, over: Partial<MenuItem> = {}): MenuItem => ({
  id,
  name: id,
  type: "supplement",
  ingredients: "",
  price: 2,
  dispo: true,
  applies_to: { types: ["pizza"], item_ids: [] },
  ...over,
});

describe("applicableSupplements", () => {
  it("trie les plus commandés d'abord, repli sur position à égalité", () => {
    const menu = [
      sup("champignons", { position: 0, order_count: 2 }),
      sup("burrata", { position: 1, order_count: 9 }),
      sup("oeuf", { position: 2, order_count: 2 }),
      sup("chorizo", { position: 3 }),
    ];
    expect(applicableSupplements(pizza, menu).map((s) => s.id)).toEqual(["burrata", "champignons", "oeuf", "chorizo"]);
  });

  it("sans aucune commande, l'ordre éditorial (position) est préservé", () => {
    const menu = [sup("b", { position: 2 }), sup("a", { position: 1 }), sup("c", { position: 3, order_count: 0 })];
    expect(applicableSupplements(pizza, menu).map((s) => s.id)).toEqual(["a", "b", "c"]);
  });

  it("filtre toujours dispo et ciblage", () => {
    const menu = [
      sup("epuise", { dispo: false, order_count: 50 }),
      sup("dessert-only", { applies_to: { types: ["dessert"], item_ids: [] }, order_count: 50 }),
      sup("ok"),
      { ...sup("pas-un-supplement"), type: "pizza" as const },
    ];
    expect(applicableSupplements(pizza, menu).map((s) => s.id)).toEqual(["ok"]);
  });
});

describe("supplementBumpIds", () => {
  it("répète chaque supplément qty fois et cumule les lignes", () => {
    const ids = supplementBumpIds([
      { qty: 3, supplements: [{ id: "burrata" }, { id: "oeuf" }] },
      { qty: 1, supplements: [{ id: "burrata" }] },
      { qty: 2 },
      { qty: 1, supplements: null },
    ]);
    expect(ids.filter((x) => x === "burrata")).toHaveLength(4);
    expect(ids.filter((x) => x === "oeuf")).toHaveLength(3);
    expect(ids).toHaveLength(7);
  });

  it("panier sans suppléments → tableau vide (pas d'appel RPC)", () => {
    expect(supplementBumpIds([{ qty: 2 }, { qty: 1, supplements: [] }])).toEqual([]);
  });
});
