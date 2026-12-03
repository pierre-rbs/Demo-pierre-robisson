import { describe, expect, it } from "vitest";
import { diffPatch, mergeExternal, stableStringify } from "./config-patch";

describe("stableStringify", () => {
  it("ignore l'ordre des clés", () => {
    expect(stableStringify({ a: 1, b: { c: 2, d: [1, 2] } })).toBe(stableStringify({ b: { d: [1, 2], c: 2 }, a: 1 }));
  });

  it("traite une clé undefined comme absente, et undefined comme null", () => {
    expect(stableStringify({ a: 1, b: undefined })).toBe(stableStringify({ a: 1 }));
    expect(stableStringify(undefined)).toBe(stableStringify(null));
  });

  it("distingue les valeurs réellement différentes", () => {
    expect(stableStringify({ a: [1, 2] })).not.toBe(stableStringify({ a: [2, 1] }));
    expect(stableStringify("1")).not.toBe(stableStringify(1));
  });
});

describe("diffPatch", () => {
  it("ne garde que les clés modifiées", () => {
    const base = { name: "Bella", phone: "01", schedule: { lun: { closed: false, slots: [["11:30", "14:00"]] } } };
    const next = { ...base, phone: "02" };
    expect(diffPatch(base, next)).toEqual({ phone: "02" });
  });

  it("compare en profondeur, pas par référence", () => {
    const base = { modes: { emporter: true, livraison: false } };
    expect(diffPatch(base, { modes: { livraison: false, emporter: true } })).toEqual({});
    expect(diffPatch(base, { modes: { emporter: true, livraison: true } })).toEqual({ modes: { emporter: true, livraison: true } });
  });

  it("rend un patch vide quand rien n'a bougé", () => {
    expect(diffPatch({ a: 1, b: null }, { a: 1, b: undefined })).toEqual({});
  });
});

describe("mergeExternal", () => {
  type Conf = { name: string; forceClosed: boolean; locationOverride: { note: string } | null };
  // Le brouillon garde un encart vide ouvert, que la sauvegarde envoie à null.
  const project = (c: Conf) => ({ name: c.name, forceClosed: c.forceClosed, locationOverride: c.locationOverride?.note ? c.locationOverride : null });

  it("rend null quand le serveur tient ce qu'on a sauvegardé", () => {
    const base: Conf = { name: "Bella", forceClosed: false, locationOverride: { note: "" } };
    const server: Conf = { name: "Bella", forceClosed: false, locationOverride: null };
    expect(mergeExternal(base, server, project)).toBeNull();
  });

  it("reprend les clés changées ailleurs, sur la base comme dans le pick", () => {
    const base: Conf = { name: "Bella", forceClosed: false, locationOverride: null };
    const server: Conf = { name: "Bella", forceClosed: true, locationOverride: null };
    const merged = mergeExternal(base, server, project);
    expect(merged?.pick).toEqual({ forceClosed: true });
    expect(merged?.base).toEqual({ name: "Bella", forceClosed: true, locationOverride: null });
  });
});
