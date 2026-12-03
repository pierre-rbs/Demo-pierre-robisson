import { describe, expect, it } from "vitest";
import { FINDER_MODELS, PRINTER_SETUPS, isPrinterOnline, recommendSetup, seenLabel } from "./printer-guide";

describe("recommendSetup", () => {
  it("pose les questions dans l'ordre tant qu'il en faut", () => {
    expect(recommendSetup({})).toEqual({ next: "link" });
    expect(recommendSetup({ link: "box" })).toEqual({ next: "brand" });
    expect(recommendSetup({ link: "wifi", brand: "epson" })).toEqual({ next: "model" });
  });

  it("branchée en USB, ou pas encore installée : le PC du comptoir", () => {
    expect(recommendSetup({ link: "usb" })).toMatchObject({ setup: "pc" });
    expect(recommendSetup({ link: "none" })).toMatchObject({ setup: "pc" });
  });

  it("une autre marque que Epson ou Star : le PC du comptoir", () => {
    expect(recommendSetup({ link: "box", brand: "other" })).toMatchObject({ setup: "pc" });
  });

  it("un modèle compatible : le réseau direct de sa marque", () => {
    expect(recommendSetup({ link: "box", brand: "epson", model: "TM-m30II ou TM-m30III" })).toMatchObject({ setup: "epson" });
    expect(recommendSetup({ link: "wifi", brand: "star", model: "mC-Print3" })).toMatchObject({ setup: "star" });
  });

  it("dans le doute (autre modèle, modèle inconnu) : le PC du comptoir", () => {
    expect(recommendSetup({ link: "box", brand: "epson", model: "Un autre modèle (TM-T20…)" })).toMatchObject({ setup: "pc" });
    expect(recommendSetup({ link: "box", brand: "star", model: "inventé" })).toMatchObject({ setup: "pc" });
  });

  it("chaque marque propose « un autre modèle », et il mène au PC", () => {
    for (const models of Object.values(FINDER_MODELS)) expect(models.filter((m) => !m.ok)).toHaveLength(1);
  });
});

describe("PRINTER_SETUPS", () => {
  it("chaque configuration finit par un essai d'impression réel", () => {
    for (const setup of Object.values(PRINTER_SETUPS)) expect(setup.steps.at(-1)?.action).toBe("enableAndTest");
  });

  it("les configurations réseau créent l'adresse avant de la faire coller", () => {
    for (const id of ["epson", "star"] as const) {
      const actions = PRINTER_SETUPS[id].steps.map((st) => st.action);
      expect(actions.indexOf("networkKey")).toBeLessThan(actions.indexOf("networkUrl"));
      expect(PRINTER_SETUPS[id].menu).toBeTruthy();
    }
  });
});

describe("état de l'imprimante", () => {
  const now = new Date("2026-09-30T18:00:00Z");
  it("en ligne si elle est passée dans les deux dernières minutes", () => {
    expect(isPrinterOnline("2026-09-30T17:59:00Z", now)).toBe(true);
    expect(isPrinterOnline("2026-09-30T17:57:00Z", now)).toBe(false);
    expect(isPrinterOnline(null, now)).toBe(false);
  });
  it("dit quand elle est passée pour la dernière fois", () => {
    expect(seenLabel("2026-09-30T17:59:40Z", now)).toBe("à l'instant");
    expect(seenLabel("2026-09-30T17:45:00Z", now)).toBe("il y a 15 min");
    expect(seenLabel("2026-09-30T15:00:00Z", now)).toBe("il y a 3 h");
    expect(seenLabel(null, now)).toBeNull();
  });
});
