import { describe, expect, it } from "vitest";
import { isSpecialVisible, specialLabel,specialStatus, specialUntilLabel } from "./menu-special";

const TZ = "Europe/Paris";
// 24/07/2026 14:00 à Paris (12:00 UTC, été = UTC+2).
const noon = new Date(Date.UTC(2026, 6, 24, 12, 0));

describe("specialStatus", () => {
  it("null/null → none (article permanent)", () => {
    expect(specialStatus({ special_from: null, special_until: null }, noon, TZ)).toBe("none");
    expect(specialStatus({}, noon, TZ)).toBe("none");
  });

  it("fenêtre couvrant aujourd'hui → active (bornes incluses)", () => {
    const w = { special_from: "2026-07-24", special_until: "2026-07-24" };
    expect(specialStatus(w, noon, TZ)).toBe("active");
  });

  it("active jusqu'à la fin de journée locale, ended le lendemain", () => {
    const w = { special_from: "2026-07-20", special_until: "2026-07-24" };
    // 24/07 23:50 à Paris (21:50 UTC) : toujours actif.
    expect(specialStatus(w, new Date(Date.UTC(2026, 6, 24, 21, 50)), TZ)).toBe("active");
    // 25/07 00:10 à Paris (24/07 22:10 UTC) : terminé.
    expect(specialStatus(w, new Date(Date.UTC(2026, 6, 24, 22, 10)), TZ)).toBe("ended");
  });

  it("compare dans le fuseau de la pizzeria, pas celui du serveur", () => {
    const w = { special_from: "2026-07-20", special_until: "2026-07-24" };
    // 22:30 UTC le 24/07 = déjà le 25/07 à Paris, mais encore le 24/07 18:30 à New York.
    const instant = new Date(Date.UTC(2026, 6, 24, 22, 30));
    expect(specialStatus(w, instant, "Europe/Paris")).toBe("ended");
    expect(specialStatus(w, instant, "America/New_York")).toBe("active");
  });

  it("scheduled avant la date de début (borne de début incluse)", () => {
    const w = { special_from: "2026-07-25", special_until: "2026-07-30" };
    expect(specialStatus(w, noon, TZ)).toBe("scheduled");
    // Minuit passé à Paris le 25/07 : la fenêtre démarre.
    expect(specialStatus(w, new Date(Date.UTC(2026, 6, 24, 22, 10)), TZ)).toBe("active");
  });

  it("accepte les dates zero-paddées (PostgREST) et non paddées (dateKey maison)", () => {
    expect(specialStatus({ special_from: "2026-07-24", special_until: "2026-07-24" }, noon, TZ)).toBe("active");
    expect(specialStatus({ special_from: "2026-7-24", special_until: "2026-7-24" }, noon, TZ)).toBe("active");
  });

  it("fenêtre partielle ou date invalide → none (jamais de faux masquage)", () => {
    expect(specialStatus({ special_from: "2026-07-24", special_until: null }, noon, TZ)).toBe("none");
    expect(specialStatus({ special_from: "n'importe quoi", special_until: "2026-07-24" }, noon, TZ)).toBe("none");
  });

  it("timezone absent → Europe/Paris par défaut", () => {
    const w = { special_from: "2026-07-20", special_until: "2026-07-24" };
    expect(specialStatus(w, new Date(Date.UTC(2026, 6, 24, 22, 10)), undefined)).toBe("ended");
  });
});

describe("isSpecialVisible", () => {
  it("visible si permanent ou en cours, masqué si à venir ou terminé", () => {
    expect(isSpecialVisible({}, noon, TZ)).toBe(true);
    expect(isSpecialVisible({ special_from: "2026-07-24", special_until: "2026-07-25" }, noon, TZ)).toBe(true);
    expect(isSpecialVisible({ special_from: "2026-07-25", special_until: "2026-07-26" }, noon, TZ)).toBe(false);
    expect(isSpecialVisible({ special_from: "2026-07-01", special_until: "2026-07-23" }, noon, TZ)).toBe(false);
  });
});

describe("specialLabel", () => {
  it("adapte le label au type d'article", () => {
    expect(specialLabel("pizza")).toBe("Pizza du moment");
    expect(specialLabel("plat")).toBe("Plat du moment");
    expect(specialLabel("entree")).toBe("Entrée du moment");
    expect(specialLabel("dessert")).toBe("Dessert du moment");
    expect(specialLabel("boisson")).toBe("Boisson du moment");
    expect(specialLabel(undefined)).toBe("Pizza du moment");
  });
});

describe("specialUntilLabel", () => {
  it("dernier jour, demain, puis la date en toutes lettres (jour local pizzeria)", () => {
    expect(specialUntilLabel({ special_from: "2026-07-20", special_until: "2026-07-24" }, noon, TZ)).toBe("Dernier jour");
    expect(specialUntilLabel({ special_from: "2026-07-20", special_until: "2026-07-25" }, noon, TZ)).toBe("Jusqu'à demain");
    expect(specialUntilLabel({ special_from: "2026-07-20", special_until: "2026-08-02" }, noon, TZ)).toBe("Jusqu'au dimanche 2 août");
  });

  it("sans fenêtre valide → null", () => {
    expect(specialUntilLabel({ special_from: null, special_until: null }, noon, TZ)).toBeNull();
    expect(specialUntilLabel({ special_from: "2026-07-20", special_until: "n'importe quoi" }, noon, TZ)).toBeNull();
  });
});
