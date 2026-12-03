import { describe, expect, it } from "vitest";
import { checkOrderRules, intakeMessage, matchMenuName, normalizeLabel, resolveLines, type IntakeMenuRow } from "./rules";
import type { WeekSchedule } from "../types";

const menu: IntakeMenuRow[] = [
  { id: "m1", name: "Margherita", type: "pizza", price: 9.5, sizes: [], applies_to: null, dispo: true, special_from: null, special_until: null },
  { id: "m2", name: "La Reine", type: "pizza", price: 11, sizes: [{ label: "30 cm", price: 11 }, { label: "40 cm", price: 15 }], applies_to: null, dispo: true, special_from: null, special_until: null },
  { id: "m3", name: "Calzone", type: "pizza", price: 12, sizes: [], applies_to: null, dispo: true, special_from: null, special_until: null },
  { id: "m4", name: "Tiramisu", type: "dessert", price: 5, sizes: [], applies_to: null, dispo: true, special_from: null, special_until: null },
  { id: "m5", name: "Diavola", type: "pizza", price: 12.5, sizes: [], applies_to: null, dispo: false, special_from: null, special_until: null },
  { id: "m6", name: "Pizza du moment", type: "pizza", price: 13, sizes: [], applies_to: null, dispo: true, special_from: "2026-09-01", special_until: "2026-09-10" },
  { id: "s1", name: "Burrata", type: "supplement", price: 2, sizes: [], applies_to: { types: ["pizza"], item_ids: [] }, dispo: true, special_from: null, special_until: null },
  { id: "s2", name: "Chantilly", type: "supplement", price: 1, sizes: [], applies_to: { types: ["dessert"], item_ids: [] }, dispo: true, special_from: null, special_until: null },
  { id: "s3", name: "Truffe", type: "supplement", price: 4, sizes: [], applies_to: { types: ["pizza"], item_ids: [] }, dispo: false, special_from: null, special_until: null },
];
const now = new Date(Date.UTC(2026, 8, 22, 8, 0)); // mardi 22/09/2026, 10h00 à Paris
const opts = { byName: true, now, timezone: "Europe/Paris" };

describe("matchMenuName", () => {
  it("ignore accents, casse, articles et le mot « pizza »", () => {
    expect(normalizeLabel("Pâté  d'Étoile !")).toBe("pate d etoile");
    expect(matchMenuName("la MARGHÉRITA", menu).item?.id).toBe("m1");
    expect(matchMenuName("une pizza reine", menu).item?.id).toBe("m2");
  });
  it("propose sans trancher quand la couverture est partielle", () => {
    const r = matchMenuName("calzone royale", menu);
    expect(r.item).toBeUndefined();
    expect(r.suggestions).toEqual(["Calzone"]);
  });
  it("ne renvoie rien sur un nom inconnu", () => {
    expect(matchMenuName("sushi", menu)).toEqual({ suggestions: [] });
  });
});

describe("resolveLines — par nom (téléphone)", () => {
  it("fige nom, taille, prix unitaire suppléments inclus, et compte les pizzas", () => {
    const r = resolveLines([{ name: "reine", qty: 2, size: "40", supplements: ["burrata"], note: "bien cuite" }, { name: "tiramisu", qty: 1 }], menu, opts);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.items[0]).toEqual({ id: "m2", name: "La Reine", qty: 2, size: "40 cm", unit_price: 17, supplements: [{ id: "s1", name: "Burrata", price: 2 }], note: "bien cuite", upsell: undefined });
    expect(r.subtotal).toBe(39);
    expect(r.pizzaCount).toBe(2);
  });
  it("exige une taille quand l'article en a plusieurs", () => {
    const r = resolveLines([{ name: "reine", qty: 1 }], menu, opts);
    expect(r).toMatchObject({ ok: false, error: { code: "size_required", suggestions: ["30 cm", "40 cm"] } });
  });
  it("refuse l'inconnu avec suggestions, l'épuisé, le hors-fenêtre, le supplément seul", () => {
    expect(resolveLines([{ name: "calzone royale", qty: 1 }], menu, opts)).toMatchObject({ ok: false, error: { code: "unknown_item", suggestions: ["Calzone"] } });
    expect(resolveLines([{ name: "diavola", qty: 1 }], menu, opts)).toMatchObject({ ok: false, error: { code: "unavailable_item", itemName: "Diavola" } });
    expect(resolveLines([{ name: "pizza du moment", qty: 1 }], menu, opts)).toMatchObject({ ok: false, error: { code: "special_ended" } });
    expect(resolveLines([{ name: "burrata", qty: 1 }], menu, opts)).toMatchObject({ ok: false, error: { code: "supplement_alone" } });
    expect(resolveLines([{ name: "margherita", qty: 0 }], menu, opts)).toMatchObject({ ok: false, error: { code: "invalid_qty" } });
    expect(resolveLines([], menu, opts)).toMatchObject({ ok: false, error: { code: "empty_cart" } });
  });
  it("distingue un supplément inconnu d'un supplément qui ne va pas sur ce plat, et écarte l'épuisé", () => {
    expect(resolveLines([{ name: "margherita", qty: 1, supplements: ["chantilly"] }], menu, opts)).toMatchObject({ ok: false, error: { code: "supplement_not_applicable", detail: "Chantilly" } });
    expect(resolveLines([{ name: "margherita", qty: 1, supplements: ["caviar"] }], menu, opts)).toMatchObject({ ok: false, error: { code: "unknown_supplement", detail: "caviar" } });
    expect(resolveLines([{ name: "margherita", qty: 1, supplements: ["truffe"] }], menu, opts)).toMatchObject({ ok: false, error: { code: "supplement_not_applicable" } });
  });
});

describe("resolveLines — par id (vitrine)", () => {
  const byId = { ...opts, byName: false };
  it("garde le comportement historique : taille absente = prix de base", () => {
    const r = resolveLines([{ id: "m2", name: "La Reine", qty: 1 }], menu, byId);
    expect(r).toMatchObject({ ok: true, subtotal: 11 });
  });
  it("refuse un id inconnu au lieu d'une ligne à zéro euro", () => {
    expect(resolveLines([{ id: "zz", name: "Calzone royale", qty: 1 }], menu, byId)).toMatchObject({ ok: false, error: { code: "unknown_item", suggestions: ["Calzone"] } });
  });
  it("refuse une taille renommée entre-temps", () => {
    expect(resolveLines([{ id: "m2", qty: 1, size: "grande" }], menu, byId)).toMatchObject({ ok: false, error: { code: "unknown_size" } });
  });
});

describe("checkOrderRules", () => {
  const schedule: WeekSchedule = {
    lun: { closed: true, slots: [] },
    mar: { closed: false, slots: [["18:30", "22:00"]] },
    mer: { closed: false, slots: [["18:30", "22:00"]] },
    jeu: { closed: false, slots: [["18:30", "22:00"]] },
    ven: { closed: false, slots: [["18:30", "22:00"]] },
    sam: { closed: false, slots: [["18:30", "22:00"]] },
    dim: { closed: false, slots: [["18:30", "22:00"]] },
  };
  const config = { schedule, slots: { interval: 15, capacity: 8, lead: 20 }, timezone: "Europe/Paris", forceClosed: false, modes: { emporter: true, place: true, livraison: true }, minOrder: 15, deliveryFee: 2.5, orderHorizonDays: 3 };
  const resolved = { items: [], subtotal: 12, pizzaCount: 1 };
  const strict = { requireSlot: true, phoneRule: "fr" as const, requireEmail: false };
  const lenient = { requireSlot: false, phoneRule: "lenient" as const, requireEmail: true };
  const slot = { dateKey: "2026-9-22", mins: 19 * 60 + 30 };

  it("accepte et normalise le téléphone, calcule le total avec les frais", () => {
    const r = checkOrderRules(config, { mode: "livraison", slot, firstName: "Marie", phone: "+33 6 12 34 56 78", address: "3 rue du four" }, { ...resolved, subtotal: 20 }, () => 0, now, strict);
    expect(r).toEqual({ ok: true, total: 22.5, fees: 2.5, phone: "0612345678", email: null });
  });
  it("applique le minimum et l'adresse en livraison seulement", () => {
    expect(checkOrderRules(config, { mode: "livraison", slot, firstName: "Marie", phone: "0612345678", address: "x" }, resolved, () => 0, now, strict)).toMatchObject({ ok: false, error: { code: "min_order", message: "En livraison, la commande minimum est de 15 €." } });
    expect(checkOrderRules(config, { mode: "livraison", slot, firstName: "Marie", phone: "0612345678" }, resolved, () => 0, now, strict)).toMatchObject({ ok: false, error: { code: "missing_address" } });
    expect(checkOrderRules(config, { mode: "emporter", slot, firstName: "Marie", phone: "0612345678" }, resolved, () => 0, now, strict)).toMatchObject({ ok: true, total: 12 });
  });
  it("refuse un mode désactivé", () => {
    expect(checkOrderRules({ ...config, modes: { emporter: true, place: true, livraison: false } }, { mode: "livraison", slot, firstName: "M", phone: "0612345678", address: "x" }, resolved, () => 0, now, strict)).toMatchObject({ ok: false, error: { code: "mode_disabled" } });
  });
  it("téléphone : strict au standard, tolérant sur la vitrine ; email exigé sur la vitrine", () => {
    expect(checkOrderRules(config, { mode: "emporter", slot, firstName: "M", phone: "12" }, resolved, () => 0, now, strict)).toMatchObject({ ok: false, error: { code: "invalid_phone" } });
    expect(checkOrderRules(config, { mode: "emporter", slot, firstName: "M", phone: "+41 22 000", email: "a@b.c" }, resolved, () => 0, now, lenient)).toMatchObject({ ok: true, phone: "+41 22 000", email: "a@b.c" });
    expect(checkOrderRules(config, { mode: "emporter", slot, firstName: "M", phone: "0612345678" }, resolved, () => 0, now, lenient)).toMatchObject({ ok: false, error: { code: "invalid_email" } });
    expect(checkOrderRules(config, { mode: "emporter", slot, firstName: "", phone: "0612345678" }, resolved, () => 0, now, strict)).toMatchObject({ ok: false, error: { code: "missing_contact" } });
  });
  it("créneau : obligatoire au standard, validé quand il est donné", () => {
    expect(checkOrderRules(config, { mode: "emporter", slot: null, firstName: "M", phone: "0612345678" }, resolved, () => 0, now, strict)).toMatchObject({ ok: false, error: { code: "slot_required" } });
    expect(checkOrderRules(config, { mode: "emporter", slot: null, firstName: "M", phone: "06", email: "a@b.c" }, resolved, () => 0, now, lenient)).toMatchObject({ ok: true });
    expect(checkOrderRules(config, { mode: "emporter", slot: { dateKey: "2026-9-30", mins: 19 * 60 }, firstName: "M", phone: "0612345678" }, resolved, () => 0, now, strict)).toMatchObject({ ok: false, error: { code: "beyond_horizon", message: "Les commandes sont prises jusqu'au vendredi 25 septembre 2026 au plus tard." } });
    expect(checkOrderRules(config, { mode: "emporter", slot, firstName: "M", phone: "0612345678" }, { ...resolved, pizzaCount: 3 }, () => 6, now, strict)).toMatchObject({ ok: false, error: { code: "full" } });
  });
  it("chaque code a une phrase", () => {
    for (const code of ["empty_cart", "unknown_item", "off_grid", "too_soon", "closed_day", "outside_hours", "past_day", "invalid_date", "force_closed"] as const) {
      expect(intakeMessage(code, { itemName: "X", config }).length).toBeGreaterThan(8);
    }
  });
});
