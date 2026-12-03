import { describe, expect, it } from "vitest";
import { cheapestSize, crossSellItems, pickUpsellItems, upsellStats, type UpsellOrder } from "./upsell";
import type { MenuItem, MenuType } from "./types";

const TZ = "Europe/Paris";
// 24/07/2026 14:00 à Paris (12:00 UTC, été = UTC+2).
const noon = new Date(Date.UTC(2026, 6, 24, 12, 0));

const item = (id: string, type: MenuType, position: number, extra: Partial<MenuItem> = {}): MenuItem => ({
  id,
  name: id,
  type,
  ingredients: "",
  price: 5,
  dispo: true,
  position,
  ...extra,
});

const MENU: MenuItem[] = [
  item("margherita", "pizza", 1),
  item("regina", "pizza", 2),
  item("mozzarella", "supplement", 3),
  item("tiramisu", "dessert", 12),
  item("panna-cotta", "dessert", 13),
  item("cannoli", "dessert", 14),
  item("limonata", "boisson", 15),
  item("chinotto", "boisson", 16),
  item("eau", "boisson", 17),
];

describe("cheapestSize", () => {
  it("retourne la taille la moins chère, ou undefined sans multi-format", () => {
    expect(cheapestSize(item("coca", "boisson", 1, { sizes: [{ label: "50 cl", price: 4 }, { label: "33 cl", price: 2.5 }] }))?.label).toBe("33 cl");
    expect(cheapestSize(item("eau", "boisson", 1))).toBeUndefined();
  });
});

describe("crossSellItems", () => {
  const menu = [
    ...MENU,
    item("frites", "side", 5),
    item("potatoes", "side", 4),
    item("bruschetta", "entree", 6),
    item("side-epuise", "side", 1, { dispo: false }),
  ];

  it("produit principal : sides (type side puis entree) et boissons, ordre de la carte", () => {
    const { sides, drinks } = crossSellItems(item("margherita", "pizza", 1), menu, noon, TZ);
    expect(sides.map((s) => s.id)).toEqual(["potatoes", "frites", "bruschetta"]);
    expect(drinks.map((d) => d.id)).toEqual(["limonata", "chinotto", "eau"]);
  });

  it("les articles épuisés et hors fenêtre « du moment » sont exclus", () => {
    const withSpecial = [...menu, item("side-fini", "side", 0, { special_from: "2026-07-01", special_until: "2026-07-02" })];
    const { sides } = crossSellItems(item("margherita", "pizza", 1), withSpecial, noon, TZ);
    expect(sides.map((s) => s.id)).not.toContain("side-epuise");
    expect(sides.map((s) => s.id)).not.toContain("side-fini");
  });

  it("proposé pour tous les types, moins la famille de l'article lui-même", () => {
    const dessert = crossSellItems(item("tiramisu", "dessert", 1), menu, noon, TZ);
    expect(dessert.sides.map((s) => s.id)).toEqual(["potatoes", "frites", "bruschetta"]);
    expect(dessert.drinks.map((d) => d.id)).toEqual(["limonata", "chinotto", "eau"]);
    // Une boisson ne propose pas de boissons, un side (ou une entrée) pas de sides.
    const drink = crossSellItems(item("limonata", "boisson", 1), menu, noon, TZ);
    expect(drink.drinks).toEqual([]);
    expect(drink.sides.map((s) => s.id)).toEqual(["potatoes", "frites", "bruschetta"]);
    expect(crossSellItems(item("frites", "side", 1), menu, noon, TZ).sides).toEqual([]);
    expect(crossSellItems(item("bruschetta", "entree", 1), menu, noon, TZ).sides).toEqual([]);
    expect(crossSellItems(item("frites", "side", 1), menu, noon, TZ).drinks.length).toBe(3);
  });

  it("vide pour un supplément", () => {
    expect(crossSellItems(item("mozzarella", "supplement", 1), menu, noon, TZ)).toEqual({ sides: [], drinks: [] });
  });
});

describe("pickUpsellItems", () => {
  it("ne suggère que desserts et boissons (jamais pizzas, plats, suppléments)", () => {
    const out = pickUpsellItems(MENU, [{ id: "margherita" }], noon, TZ);
    expect(out.every((m) => m.type === "dessert" || m.type === "boisson")).toBe(true);
  });

  it("entrelace dessert/boisson en commençant par un dessert, plafonné à 4", () => {
    const out = pickUpsellItems(MENU, [{ id: "margherita" }], noon, TZ);
    expect(out.map((m) => m.id)).toEqual(["tiramisu", "limonata", "panna-cotta", "chinotto"]);
  });

  it("respecte l'ordre de la carte (position) dans chaque famille", () => {
    const shuffled = [...MENU].reverse();
    const out = pickUpsellItems(shuffled, [{ id: "margherita" }], noon, TZ);
    expect(out.map((m) => m.id)).toEqual(["tiramisu", "limonata", "panna-cotta", "chinotto"]);
  });

  it("exclut les articles indisponibles", () => {
    const menu = MENU.map((m) => (m.id === "tiramisu" ? { ...m, dispo: false } : m));
    const out = pickUpsellItems(menu, [{ id: "margherita" }], noon, TZ);
    expect(out.map((m) => m.id)).toEqual(["panna-cotta", "limonata", "cannoli", "chinotto"]);
  });

  it("exclut les articles déjà au panier", () => {
    const out = pickUpsellItems(MENU, [{ id: "margherita" }, { id: "tiramisu" }], noon, TZ);
    expect(out.map((m) => m.id)).not.toContain("tiramisu");
  });

  it("un dessert au panier → plus aucun dessert suggéré, que des boissons", () => {
    const out = pickUpsellItems(MENU, [{ id: "margherita" }, { id: "tiramisu" }], noon, TZ);
    expect(out.map((m) => m.id)).toEqual(["limonata", "chinotto", "eau"]);
  });

  it("une boisson au panier → plus aucune boisson suggérée, que des desserts", () => {
    const out = pickUpsellItems(MENU, [{ id: "limonata" }], noon, TZ);
    expect(out.map((m) => m.id)).toEqual(["tiramisu", "panna-cotta", "cannoli"]);
  });

  it("dessert ET boisson au panier → aucune suggestion", () => {
    const out = pickUpsellItems(MENU, [{ id: "tiramisu" }, { id: "limonata" }], noon, TZ);
    expect(out).toEqual([]);
  });

  it("des sides sur la carte → suggérés en premier, entrelacés avec desserts et boissons", () => {
    const menu = [...MENU, item("frites", "side", 5), item("potatoes", "side", 6)];
    const out = pickUpsellItems(menu, [{ id: "margherita" }], noon, TZ);
    expect(out.map((m) => m.id)).toEqual(["frites", "tiramisu", "limonata", "potatoes"]);
  });

  it("un side au panier → plus aucun side suggéré", () => {
    const menu = [...MENU, item("frites", "side", 5), item("potatoes", "side", 6)];
    const out = pickUpsellItems(menu, [{ id: "margherita" }, { id: "frites" }], noon, TZ);
    expect(out.map((m) => m.id)).toEqual(["tiramisu", "limonata", "panna-cotta", "chinotto"]);
  });

  it("respecte la fenêtre « du moment » (hors fenêtre = exclu, en cours = inclus)", () => {
    const menu = MENU.map((m) => {
      if (m.id === "tiramisu") return { ...m, special_from: "2026-07-01", special_until: "2026-07-10" }; // terminé
      if (m.id === "panna-cotta") return { ...m, special_from: "2026-07-20", special_until: "2026-07-30" }; // en cours
      return m;
    });
    const out = pickUpsellItems(menu, [{ id: "margherita" }], noon, TZ);
    expect(out.map((m) => m.id)).toEqual(["panna-cotta", "limonata", "cannoli", "chinotto"]);
  });

  it("menu sans dessert ni boisson → aucune suggestion", () => {
    const out = pickUpsellItems([item("margherita", "pizza", 1)], [{ id: "margherita" }], noon, TZ);
    expect(out).toEqual([]);
  });

  it("un id de panier inconnu du menu (ancien article supprimé) est ignoré sans erreur", () => {
    const out = pickUpsellItems(MENU, [{ id: "fantome" }], noon, TZ);
    expect(out.map((m) => m.id)).toEqual(["tiramisu", "limonata", "panna-cotta", "chinotto"]);
  });

  it("le plafond est paramétrable", () => {
    const out = pickUpsellItems(MENU, [{ id: "margherita" }], noon, TZ, 2);
    expect(out.map((m) => m.id)).toEqual(["tiramisu", "limonata"]);
  });
});

describe("upsellStats", () => {
  const order = (over: Partial<UpsellOrder>): UpsellOrder => ({
    items: [],
    source: "ligne",
    status: "nouvelle",
    ...over,
  });

  it("agrège CA et quantités des seules lignes upsell", () => {
    const stats = upsellStats([
      order({
        items: [
          { name: "Margherita", qty: 2, unit_price: 11.5 },
          { name: "Tiramisu", qty: 2, unit_price: 6.5, upsell: true },
          { name: "Limonata", qty: 1, unit_price: 4, upsell: true },
        ],
      }),
    ]);
    expect(stats.revenue).toBe(17);
    expect(stats.itemCount).toBe(3);
    expect(stats.ordersWithUpsell).toBe(1);
    expect(stats.onlineOrderCount).toBe(1);
  });

  it("ignore les commandes annulées", () => {
    const stats = upsellStats([
      order({ status: "annulee", items: [{ name: "Tiramisu", qty: 1, unit_price: 6.5, upsell: true }] }),
    ]);
    expect(stats.revenue).toBe(0);
    expect(stats.onlineOrderCount).toBe(0);
  });

  it("les commandes hors ligne ne comptent ni dans la base ni dans le taux", () => {
    const stats = upsellStats([
      order({ source: "tel", items: [{ name: "Tiramisu", qty: 1, unit_price: 6.5, upsell: true }] }),
      order({ items: [{ name: "Margherita", qty: 1, unit_price: 11.5 }] }),
    ]);
    // La ligne upsell d'une saisie manuelle compte dans le CA, pas dans le taux en ligne.
    expect(stats.revenue).toBe(6.5);
    expect(stats.onlineOrderCount).toBe(1);
    expect(stats.ordersWithUpsell).toBe(0);
  });

  it("classe le top par quantité puis CA, plafonné", () => {
    const stats = upsellStats(
      [
        order({
          items: [
            { name: "Tiramisu", qty: 3, unit_price: 6.5, upsell: true },
            { name: "Limonata", qty: 3, unit_price: 4, upsell: true },
            { name: "Panna cotta", qty: 5, unit_price: 6, upsell: true },
            { name: "Chinotto", qty: 1, unit_price: 4, upsell: true },
          ],
        }),
      ],
      2,
    );
    expect(stats.top.map((t) => t.name)).toEqual(["Panna cotta", "Tiramisu"]);
  });

  it("les anciennes commandes sans flag ni unit_price ne cassent rien", () => {
    const stats = upsellStats([order({ items: [{ name: "Margherita", qty: 1 }] })]);
    expect(stats).toMatchObject({ revenue: 0, itemCount: 0, ordersWithUpsell: 0, top: [] });
  });
});
