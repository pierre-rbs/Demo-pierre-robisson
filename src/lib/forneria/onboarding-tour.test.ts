import { describe, expect, it } from "vitest";
import { TOUR_CHAPTERS, TOUR_STEPS, countDoneSteps, currentTourChapter, isTourActive, nextTourStep, withStepDone } from "./onboarding-tour";
import type { OnboardingTour } from "./types";

const fresh: OnboardingTour = {
  started_at: "2026-07-23T10:00:00.000Z",
  source: "qr_invite",
  dismissed_at: null,
  completed_at: null,
  steps: {},
};

describe("isTourActive", () => {
  it("actif quand démarré, ni masqué ni terminé", () => {
    expect(isTourActive(fresh)).toBe(true);
  });
  it("inactif sans tuto (colonne nulle)", () => {
    expect(isTourActive(null)).toBe(false);
    expect(isTourActive(undefined)).toBe(false);
  });
  it("inactif une fois masqué ou terminé", () => {
    expect(isTourActive({ ...fresh, dismissed_at: "2026-07-23T11:00:00.000Z" })).toBe(false);
    expect(isTourActive({ ...fresh, completed_at: "2026-07-23T11:00:00.000Z" })).toBe(false);
  });
});

describe("nextTourStep", () => {
  it("suit l'ordre d'affichage", () => {
    expect(nextTourStep(fresh)).toBe("menu_seen");
    expect(nextTourStep({ ...fresh, steps: { menu_seen: "t" } })).toBe("item_created");
  });
  it("saute les steps cochés hors ordre (photo posée avant l'article)", () => {
    expect(nextTourStep({ ...fresh, steps: { menu_seen: "t", photo_uploaded: "t" } })).toBe("item_created");
  });
  it("null quand tout est fait", () => {
    const all = Object.fromEntries(TOUR_STEPS.map((s) => [s.id, "t"])) as OnboardingTour["steps"];
    expect(nextTourStep({ ...fresh, steps: all })).toBeNull();
  });
});

describe("currentTourChapter", () => {
  it("le premier chapitre incomplet, dans l'ordre", () => {
    expect(currentTourChapter(fresh)?.id).toBe("carte");
    const carteDone = Object.fromEntries(TOUR_CHAPTERS[0].steps.map((s) => [s.id, "t"])) as OnboardingTour["steps"];
    expect(currentTourChapter({ ...fresh, steps: carteDone })?.id).toBe("pages");
  });
  it("un step coché en avance ne saute pas le chapitre courant", () => {
    expect(currentTourChapter({ ...fresh, steps: { order_test: "t" } })?.id).toBe("carte");
  });
  it("null quand tout est fait", () => {
    const all = Object.fromEntries(TOUR_STEPS.map((s) => [s.id, "t"])) as OnboardingTour["steps"];
    expect(currentTourChapter({ ...fresh, steps: all })).toBeNull();
  });
});

describe("withStepDone", () => {
  it("coche le step avec le timestamp fourni", () => {
    const next = withStepDone(fresh, "menu_seen", "2026-07-23T10:05:00.000Z");
    expect(next.steps.menu_seen).toBe("2026-07-23T10:05:00.000Z");
    expect(next.completed_at).toBeNull();
    expect(countDoneSteps(next)).toBe(1);
  });
  it("idempotent : un step déjà coché garde son timestamp d'origine", () => {
    const once = withStepDone(fresh, "menu_seen", "2026-07-23T10:05:00.000Z");
    const twice = withStepDone(once, "menu_seen", "2026-07-23T12:00:00.000Z");
    expect(twice).toBe(once);
  });
  it("pose completed_at quand le dernier step est coché — pas avant", () => {
    let tour = fresh;
    const all = TOUR_STEPS.map((s) => s.id);
    for (const step of all.slice(0, -1)) {
      tour = withStepDone(tour, step, "2026-07-23T10:05:00.000Z");
      expect(tour.completed_at).toBeNull();
    }
    tour = withStepDone(tour, all[all.length - 1], "2026-07-23T10:30:00.000Z");
    expect(tour.completed_at).toBe("2026-07-23T10:30:00.000Z");
    expect(countDoneSteps(tour)).toBe(TOUR_STEPS.length);
  });
});
