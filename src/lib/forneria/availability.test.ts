import { describe, expect, it } from "vitest";
import {
  activeLocationOverride,
  currentAddress,
  dayAddress,
  hasDayAddresses,
  openingPastille,
  orderHorizonDays,
  ovenLoadDays,
  pickupDays,
  pickupSlots,
  realPickupSlots,
  todayDayKey,
  validatePickupSlot,
  reservationSlots,
  scheduleOn,
} from "./availability";
import type { WeekSchedule } from "./types";

const schedule: WeekSchedule = {
  lun: { closed: true, slots: [] },
  mar: { closed: false, slots: [["18:30", "22:30"]], address: "Marché de Laurens" },
  mer: { closed: false, slots: [["18:30", "22:30"]], address: "  " },
  jeu: { closed: false, slots: [["18:30", "22:30"]] },
};
const base = { schedule, address: "Place du village, Autignac", timezone: "Europe/Paris" };

describe("dayAddress", () => {
  it("retourne l'adresse spécifique du jour quand elle existe", () => {
    expect(dayAddress(base, "mar")).toBe("Marché de Laurens");
  });
  it("retombe sur l'adresse principale sans adresse du jour (absente ou blanche)", () => {
    expect(dayAddress(base, "jeu")).toBe("Place du village, Autignac");
    expect(dayAddress(base, "mer")).toBe("Place du village, Autignac");
    expect(dayAddress(base, "dim")).toBe("Place du village, Autignac");
  });
});

describe("hasDayAddresses", () => {
  it("détecte une adresse par jour non vide", () => {
    expect(hasDayAddresses(base)).toBe(true);
  });
  it("ignore les adresses blanches et les schedules sans adresse", () => {
    expect(hasDayAddresses({ schedule: { mer: schedule.mer, jeu: schedule.jeu } })).toBe(false);
  });
});

describe("todayDayKey", () => {
  it("suit le fuseau de la pizzeria, pas celui du serveur", () => {
    // 2026-07-14 23:30 UTC = mercredi 15/07 01:30 à Paris
    const now = new Date(Date.UTC(2026, 6, 14, 23, 30));
    expect(todayDayKey({ timezone: "Europe/Paris" }, now)).toBe("mer");
    expect(todayDayKey({ timezone: "America/New_York" }, now)).toBe("mar");
  });
});

describe("activeLocationOverride", () => {
  const now = new Date(Date.UTC(2026, 6, 15, 12, 0)); // 15 juillet, midi UTC (14h Paris)
  const override = { date: "2026-07-15", address: "Marché de Laurens", note: "" };

  it("active le jour même (fuseau pizzeria)", () => {
    expect(activeLocationOverride({ locationOverride: override, timezone: "Europe/Paris" }, now)).toEqual(override);
  });
  it("inerte la veille et le lendemain", () => {
    expect(activeLocationOverride({ locationOverride: { ...override, date: "2026-07-14" }, timezone: "Europe/Paris" }, now)).toBeNull();
    expect(activeLocationOverride({ locationOverride: { ...override, date: "2026-07-16" }, timezone: "Europe/Paris" }, now)).toBeNull();
  });
  it("bascule à minuit dans le fuseau de la pizzeria", () => {
    // 14/07 22:30 UTC = déjà le 15/07 00:30 à Paris (été)
    const lateNight = new Date(Date.UTC(2026, 6, 14, 22, 30));
    expect(activeLocationOverride({ locationOverride: override, timezone: "Europe/Paris" }, lateNight)).toEqual(override);
  });
  it("ignore une annonce vide ou sans date", () => {
    expect(activeLocationOverride({ locationOverride: { date: "2026-07-15", address: "  ", note: "" }, timezone: "Europe/Paris" }, now)).toBeNull();
    expect(activeLocationOverride({ locationOverride: null }, now)).toBeNull();
  });
  it("reste active avec une note seule (bannière sans itinéraire)", () => {
    const noteOnly = { date: "2026-07-15", address: "", note: "Ce soir on est ailleurs !" };
    expect(activeLocationOverride({ locationOverride: noteOnly, timezone: "Europe/Paris" }, now)).toEqual(noteOnly);
  });
});

describe("currentAddress", () => {
  const now = new Date(Date.UTC(2026, 6, 14, 18, 0)); // mardi 14/07, 20h Paris

  it("priorise l'annonce ponctuelle active", () => {
    const config = { ...base, locationOverride: { date: "2026-07-14", address: "Parking de la plage", note: "" } };
    expect(currentAddress(config, now)).toBe("Parking de la plage");
  });
  it("retombe sur l'adresse du jour sans annonce (ou annonce expirée)", () => {
    expect(currentAddress({ ...base, locationOverride: null }, now)).toBe("Marché de Laurens");
    const expired = { ...base, locationOverride: { date: "2026-07-13", address: "Parking de la plage", note: "" } };
    expect(currentAddress(expired, now)).toBe("Marché de Laurens");
  });
});

describe("openingPastille", () => {
  // Le mardi du planning `base` ouvre 18:30–22:30 au Marché de Laurens.
  const openTue = new Date(Date.UTC(2026, 6, 14, 18, 0)); // mardi 14/07, 20h00 à Paris

  it("ouvert : heure de fermeture + lieu du jour (food truck)", () => {
    expect(openingPastille(base, openTue)).toEqual({ open: true, text: "Ouvert · jusqu'à 22h30", address: "Marché de Laurens" });
  });
  it("avant l'ouverture du jour : « aujourd'hui à … »", () => {
    const afternoon = new Date(Date.UTC(2026, 6, 14, 14, 0)); // mardi 16h00 à Paris
    expect(openingPastille(base, afternoon)).toMatchObject({ open: false, text: "Ouvre aujourd'hui à 18h30" });
  });
  it("après la fermeture : jour suivant, avec l'adresse principale si le jour n'a pas la sienne", () => {
    const lateNight = new Date(Date.UTC(2026, 6, 14, 21, 0)); // mardi 23h00 à Paris — 21h00 UTC serait encore « ouvert »
    expect(openingPastille(base, lateNight)).toEqual({ open: false, text: "Ouvre demain à 18h30", address: "Place du village, Autignac" });
  });
  it("calcule dans le fuseau de la pizzeria, pas celui du serveur", () => {
    const instant = new Date(Date.UTC(2026, 6, 14, 21, 0)); // 23h00 à Paris, 17h00 à New York
    expect(openingPastille({ ...base, timezone: "America/New_York" }, instant)).toMatchObject({ open: false, text: "Ouvre aujourd'hui à 18h30" });
  });
  it("nomme le jour au-delà de demain", () => {
    const thuNight = new Date(Date.UTC(2026, 6, 16, 21, 30)); // jeudi 23h30 à Paris → ven/sam/dim absents, lun fermé
    expect(openingPastille(base, thuNight)).toMatchObject({ open: false, text: "Ouvre mardi à 18h30" });
  });
  it("fermeture exceptionnelle : vise le prochain jour ouvré", () => {
    expect(openingPastille({ ...base, forceClosed: true }, openTue)).toMatchObject({ open: false, text: "Ouvre demain à 18h30" });
  });
  it("l'annonce ponctuelle du jour prime sur l'adresse du jour", () => {
    const config = { ...base, locationOverride: { date: "2026-07-14", address: "Parking de la plage", note: "" } };
    expect(openingPastille(config, openTue)).toMatchObject({ address: "Parking de la plage" });
  });
  it("pizzeria fixe : pas de lieu dans la pastille", () => {
    const fixed = { ...base, schedule: { mar: { closed: false, slots: [["18:30", "22:30"]] as [string, string][] } } };
    expect(openingPastille(fixed, openTue)).toEqual({ open: true, text: "Ouvert · jusqu'à 22h30", address: null });
  });
  it("planning vide : null", () => {
    expect(openingPastille({ ...base, schedule: { lun: { closed: true, slots: [] } } }, openTue)).toBeNull();
  });
});

describe("horizon de commande", () => {
  const week: WeekSchedule = {
    lun: { closed: true, slots: [] },
    mar: { closed: false, slots: [["11:30", "14:00"], ["18:30", "22:00"]] },
    mer: { closed: false, slots: [["18:30", "22:00"]] },
    jeu: { closed: false, slots: [["18:30", "22:00"]] },
    ven: { closed: false, slots: [["18:30", "22:00"]] },
    sam: { closed: false, slots: [["18:30", "22:00"]] },
    dim: { closed: false, slots: [["18:30", "22:00"]] },
  };
  const cfg = { schedule: week, slots: { interval: 15, capacity: 8, lead: 20 }, timezone: "Europe/Paris" };
  // Mardi 22/09/2026, 10h00 à Paris (heure d'été, UTC+2).
  const tuesdayMorning = new Date(Date.UTC(2026, 8, 22, 8, 0));

  it("orderHorizonDays : défaut 3, entier borné à 0..30", () => {
    expect(orderHorizonDays({})).toBe(3);
    expect(orderHorizonDays(null)).toBe(3);
    expect(orderHorizonDays({ orderHorizonDays: 0 })).toBe(0);
    expect(orderHorizonDays({ orderHorizonDays: 45 })).toBe(30);
    expect(orderHorizonDays({ orderHorizonDays: -2 })).toBe(0);
    expect(orderHorizonDays({ orderHorizonDays: Number.NaN })).toBe(3);
  });

  it("pickupDays : les jours ouverts de l'horizon, fuseau pizzeria, lundi sauté", () => {
    const days = pickupDays({ ...cfg, orderHorizonDays: 7 }, tuesdayMorning);
    expect(days.map((d) => d.dateKey)).toEqual(["2026-9-22", "2026-9-23", "2026-9-24", "2026-9-25", "2026-9-26", "2026-9-27", "2026-9-29"]);
    expect(days.map((d) => d.label)).toEqual(["Aujourd'hui", "Demain", "Jeu. 24", "Ven. 25", "Sam. 26", "Dim. 27", "Mar. 29 sept."]);
    expect(pickupDays({ ...cfg, orderHorizonDays: 0 }, tuesdayMorning)).toHaveLength(1);
  });

  it("pickupDays : la frontière du jour est celle de la pizzeria, pas celle du serveur", () => {
    const lateUtc = new Date(Date.UTC(2026, 8, 22, 22, 30)); // 00h30 le 23 à Paris
    expect(pickupDays({ ...cfg, orderHorizonDays: 0 }, lateUtc)[0].dateKey).toBe("2026-9-23");
  });

  it("pickupSlots : sans option, l'horizon historique (aujourd'hui + 3) et le cap de 18", () => {
    const slots = pickupSlots(cfg, 1, () => 0, 18, tuesdayMorning);
    expect(slots.length).toBeLessThanOrEqual(18);
    expect(Math.max(...slots.map((s) => s.dayOffset))).toBeLessThanOrEqual(3);
    expect(slots[0]).toMatchObject({ dateKey: "2026-9-22", dayLabel: "Aujourd'hui", mins: 11 * 60 + 30 });
  });

  it("pickupSlots : l'horizon de la config ouvre plus loin, et dateKey ne rend qu'un jour", () => {
    const far = pickupSlots({ ...cfg, orderHorizonDays: 10 }, 1, () => 0, Infinity, tuesdayMorning, { dateKey: "2026-10-2" });
    expect(far.length).toBeGreaterThan(0);
    expect(new Set(far.map((s) => s.dateKey))).toEqual(new Set(["2026-10-2"]));
    expect(pickupSlots({ ...cfg, orderHorizonDays: 3 }, 1, () => 0, Infinity, tuesdayMorning, { dateKey: "2026-10-2" })).toEqual([]);
  });

  it("pickupSlots : le délai mini ne vaut que pour aujourd'hui", () => {
    const evening = new Date(Date.UTC(2026, 8, 22, 17, 0)); // 19h00 à Paris
    const today = pickupSlots(cfg, 1, () => 0, Infinity, evening, { dateKey: "2026-9-22" });
    expect(today[0].mins).toBe(19 * 60 + 30);
    const tomorrow = pickupSlots(cfg, 1, () => 0, Infinity, evening, { dateKey: "2026-9-23" });
    expect(tomorrow[0].mins).toBe(18 * 60 + 30);
  });

  it("ovenLoadDays et realPickupSlots suivent l'horizon", () => {
    expect(ovenLoadDays({ ...cfg, orderHorizonDays: 10 }, () => 0, tuesdayMorning).length).toBeGreaterThan(4);
    expect(ovenLoadDays(cfg, () => 0, tuesdayMorning, 2)).toHaveLength(2);
    const real = realPickupSlots({ ...cfg, orderHorizonDays: 10 }, 1, () => 0, Infinity, tuesdayMorning, { dateKey: "2026-9-30" });
    expect(new Set(real.map((s) => s.dateKey))).toEqual(new Set(["2026-9-30"]));
  });

  describe("validatePickupSlot", () => {
    const at = (h: number, m = 0) => h * 60 + m;
    it("accepte un créneau du jour sur la grille, avec la capacité honnête", () => {
      expect(validatePickupSlot(cfg, { dateKey: "2026-9-22", mins: at(19, 30) }, 2, () => 5, tuesdayMorning)).toEqual({ ok: true, remaining: 3, dayOffset: 0 });
    });
    it("refuse hors horizon, dans le passé, ou une date malformée", () => {
      expect(validatePickupSlot(cfg, { dateKey: "2026-9-26", mins: at(19) }, 1, () => 0, tuesdayMorning)).toEqual({ ok: false, code: "beyond_horizon" });
      expect(validatePickupSlot({ ...cfg, orderHorizonDays: 10 }, { dateKey: "2026-9-26", mins: at(19) }, 1, () => 0, tuesdayMorning)).toMatchObject({ ok: true });
      expect(validatePickupSlot(cfg, { dateKey: "2026-9-21", mins: at(19) }, 1, () => 0, tuesdayMorning)).toEqual({ ok: false, code: "past_day" });
      expect(validatePickupSlot(cfg, { dateKey: "hier", mins: at(19) }, 1, () => 0, tuesdayMorning)).toEqual({ ok: false, code: "invalid_date" });
      expect(validatePickupSlot(cfg, { dateKey: "2026-9-22", mins: 19.5 }, 1, () => 0, tuesdayMorning)).toEqual({ ok: false, code: "invalid_date" });
    });
    it("refuse un jour fermé, une heure hors plage, ou hors grille", () => {
      expect(validatePickupSlot({ ...cfg, orderHorizonDays: 7 }, { dateKey: "2026-9-28", mins: at(19) }, 1, () => 0, tuesdayMorning)).toEqual({ ok: false, code: "closed_day" });
      expect(validatePickupSlot(cfg, { dateKey: "2026-9-22", mins: at(15) }, 1, () => 0, tuesdayMorning)).toEqual({ ok: false, code: "outside_hours" });
      expect(validatePickupSlot(cfg, { dateKey: "2026-9-22", mins: at(22) }, 1, () => 0, tuesdayMorning)).toEqual({ ok: false, code: "outside_hours" });
      expect(validatePickupSlot(cfg, { dateKey: "2026-9-22", mins: at(19, 5) }, 1, () => 0, tuesdayMorning)).toEqual({ ok: false, code: "off_grid" });
    });
    it("applique le délai mini aujourd'hui seulement, avec deux minutes de tolérance", () => {
      const evening = new Date(Date.UTC(2026, 8, 22, 17, 12)); // 19h12 à Paris, lead 20 → 19h32
      expect(validatePickupSlot(cfg, { dateKey: "2026-9-22", mins: at(19, 15) }, 1, () => 0, evening)).toEqual({ ok: false, code: "too_soon" });
      expect(validatePickupSlot(cfg, { dateKey: "2026-9-22", mins: at(19, 30) }, 1, () => 0, evening)).toMatchObject({ ok: true });
      expect(validatePickupSlot(cfg, { dateKey: "2026-9-23", mins: at(18, 30) }, 1, () => 0, evening)).toMatchObject({ ok: true });
    });
    it("fermeture exceptionnelle : aujourd'hui seulement ; complet quand il ne reste pas assez", () => {
      expect(validatePickupSlot({ ...cfg, forceClosed: true }, { dateKey: "2026-9-22", mins: at(19, 30) }, 1, () => 0, tuesdayMorning)).toEqual({ ok: false, code: "force_closed" });
      expect(validatePickupSlot({ ...cfg, forceClosed: true }, { dateKey: "2026-9-23", mins: at(19, 30) }, 1, () => 0, tuesdayMorning)).toMatchObject({ ok: true });
      expect(validatePickupSlot(cfg, { dateKey: "2026-9-23", mins: at(19, 30) }, 3, () => 6, tuesdayMorning)).toEqual({ ok: false, code: "full" });
    });
  });
});

describe("fermetures datées", () => {
  const closures = [{ id: "c", from: "2026-07-14", until: "2026-07-15", note: "" }];
  it("ferment la prise de commande ces jours-là, puis la vitrine rouvre", () => {
    const config = { ...base, closures, slots: { interval: 15, capacity: 8, lead: 20 } };
    const now = new Date("2026-07-13T08:00:00Z");
    expect(scheduleOn(config, "2026-7-14")).toEqual({ closed: true, slots: [] });
    const days = pickupDays({ ...config, orderHorizonDays: 3 }, now).map((d) => d.dateKey);
    expect(days).not.toContain("2026-7-14");
    expect(days).not.toContain("2026-7-15");
    expect(validatePickupSlot(config, { dateKey: "2026-7-14", mins: 19 * 60 }, 1, () => 0, now)).toEqual({ ok: false, code: "closed_day" });
    const reservation = { enabled: true, seats: 30, duration: 90, maxParty: 8, lead: 60, interval: 30, services: [{ name: "Soir", start: "19:00", end: "21:00" }] };
    expect(reservationSlots({ reservation, closures }, "2026-7-15", 2)).toEqual([]);
    expect(reservationSlots({ reservation, closures }, "2026-7-16", 2).length).toBe(1);
  });
});
