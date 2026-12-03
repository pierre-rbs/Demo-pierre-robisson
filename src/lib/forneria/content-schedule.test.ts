import { describe, expect, it } from "vitest";
import {
  addDaysIso,
  dateKeyToIso,
  calendarMonths,
  dayCellState,
  isWeekendIso,
  latePostCount,
  monthRowDays,
  planningRunway,
  isoToDateKey,
  monthLabel,
  nextMonthToPlan,
  planMonth,
  publishingSlots,
  resolvePublishedAt,
  rotationOrder,
  todayIso,
  weekStartIso,
} from "./content-schedule";

/** Les cadences réelles de la doctrine, telles qu'elles sont seedées. */
const TARGETS = [
  { id: "P1", monthlyTarget: 3, position: 1 },
  { id: "P2", monthlyTarget: 2, position: 2 },
  { id: "P3", monthlyTarget: 1, position: 3 },
  { id: "P4", monthlyTarget: 2, position: 4 },
  { id: "P5", monthlyTarget: 1, position: 5 },
  { id: "P6", monthlyTarget: 1, position: 6 },
];

const countBy = (ids: string[]) =>
  ids.reduce<Record<string, number>>((acc, id) => ({ ...acc, [id]: (acc[id] || 0) + 1 }), {});

describe("conversions de date", () => {
  it("passe de l'ISO paddé au dateKey de time.ts et revient", () => {
    expect(isoToDateKey("2026-09-14")).toBe("2026-9-14");
    expect(dateKeyToIso("2026-9-14")).toBe("2026-09-14");
    expect(dateKeyToIso(isoToDateKey("2026-01-05"))).toBe("2026-01-05");
  });

  it("ajoute des jours sans décaler au passage de mois", () => {
    expect(addDaysIso("2026-09-30", 1)).toBe("2026-10-01");
    expect(addDaysIso("2026-01-01", -1)).toBe("2025-12-31");
  });

  it("ramène au lundi de la semaine", () => {
    expect(weekStartIso("2026-09-16")).toBe("2026-09-14"); // mercredi → lundi
    expect(weekStartIso("2026-09-14")).toBe("2026-09-14"); // déjà lundi
    expect(weekStartIso("2026-09-20")).toBe("2026-09-14"); // dimanche → lundi d'avant
  });

  it("lit le jour courant en Europe/Paris, pas en UTC", () => {
    // 23 h 30 UTC le 23 août = déjà le 24 à Paris (UTC+2 en été).
    expect(todayIso(new Date("2026-08-23T23:30:00Z"))).toBe("2026-08-24");
    // 00 h 30 UTC le 1er janvier = déjà le 1er à Paris (UTC+1 en hiver).
    expect(todayIso(new Date("2026-01-01T00:30:00Z"))).toBe("2026-01-01");
  });
});

describe("publishingSlots", () => {
  it("ne renvoie que des lundis, mercredis et vendredis", () => {
    for (const iso of publishingSlots(2026, 10)) {
      const [y, m, d] = iso.split("-").map(Number);
      expect([1, 3, 5]).toContain(new Date(Date.UTC(y, m - 1, d)).getUTCDay());
    }
  });

  it("couvre le mois entier, du premier créneau au dernier", () => {
    const oct = publishingSlots(2026, 10); // 31 jours
    expect(oct[0]).toBe("2026-10-02");
    expect(oct[oct.length - 1]).toBe("2026-10-30");
    expect(oct).toHaveLength(13);
    expect(publishingSlots(2026, 11)).toHaveLength(13); // 30 jours
    expect(publishingSlots(2026, 2)).toHaveLength(12); // février
  });
});

describe("rotationOrder", () => {
  it("respecte les cadences lues en base", () => {
    expect(countBy(rotationOrder(TARGETS))).toEqual({ P1: 3, P2: 2, P3: 1, P4: 2, P5: 1, P6: 1 });
  });

  it("suit une cadence modifiée depuis l'interface", () => {
    const boosted = TARGETS.map((t) => (t.id === "P1" ? { ...t, monthlyTarget: 4 } : t));
    const order = rotationOrder(boosted);
    expect(order).toHaveLength(11);
    expect(countBy(order).P1).toBe(4);
  });

  it("ne pose jamais deux fois le même type d'affilée", () => {
    const order = rotationOrder(TARGETS);
    for (let i = 1; i < order.length; i++) expect(order[i]).not.toBe(order[i - 1]);
  });

  it("étale chaque type au lieu de le grouper", () => {
    const order = rotationOrder(TARGETS);
    const p1 = order.map((id, i) => (id === "P1" ? i : -1)).filter((i) => i >= 0);
    // Trois P1 sur dix créneaux : jamais deux dans la même moitié de mois.
    expect(Math.min(...p1)).toBeLessThan(3);
    expect(Math.max(...p1)).toBeGreaterThan(6);
  });

  it("ignore les types dont la cadence est tombée à zéro", () => {
    const muted = TARGETS.map((t) => (t.id === "P6" ? { ...t, monthlyTarget: 0 } : t));
    expect(rotationOrder(muted)).not.toContain("P6");
  });
});

describe("planMonth", () => {
  const slots = publishingSlots(2026, 10);

  it("pose les dix posts sur les premiers créneaux du mois", () => {
    const plan = planMonth(TARGETS, slots, []);
    expect(plan).toHaveLength(10);
    expect(plan[0].scheduledFor).toBe("2026-10-02");
    expect(countBy(plan.map((p) => p.typeId))).toEqual({ P1: 3, P2: 2, P3: 1, P4: 2, P5: 1, P6: 1 });
  });

  it("saute les dates déjà occupées sans jamais les écraser", () => {
    const taken = ["2026-10-02", "2026-10-05", "2026-10-07"];
    const plan = planMonth(TARGETS, slots, taken);
    expect(plan).toHaveLength(10);
    expect(plan.map((p) => p.scheduledFor)).not.toContain("2026-10-02");
    for (const iso of taken) expect(plan.map((p) => p.scheduledFor)).not.toContain(iso);
    expect(plan[0].scheduledFor).toBe("2026-10-09");
  });

  it("dégrade proprement quand le mois n'a plus assez de créneaux", () => {
    const plan = planMonth(TARGETS, slots, slots.slice(0, 9));
    expect(plan).toHaveLength(4); // 13 créneaux − 9 pris
    expect(plan.every((p) => p.typeId)).toBe(true);
  });

  it("ne crée rien quand tout le mois est déjà planifié", () => {
    expect(planMonth(TARGETS, slots, slots)).toHaveLength(0);
  });
});

describe("nextMonthToPlan", () => {
  it("enchaîne sur le mois qui suit le dernier post du planning", () => {
    const planning = ["2026-08-24", "2026-09-02", "2026-09-18"];
    expect(nextMonthToPlan(planning, "2026-08-24")).toEqual({ year: 2026, month: 10 });
  });

  it("part du mois courant quand le planning est vide", () => {
    expect(nextMonthToPlan([], "2026-08-24")).toEqual({ year: 2026, month: 9 });
  });

  it("bascule sur l'année suivante en décembre", () => {
    expect(nextMonthToPlan(["2026-12-14"], "2026-12-01")).toEqual({ year: 2027, month: 1 });
  });

  it("ne propose jamais un mois déjà passé sur un planning laissé de côté", () => {
    expect(nextMonthToPlan(["2026-01-12"], "2026-08-24")).toEqual({ year: 2026, month: 9 });
  });
});

describe("resolvePublishedAt", () => {
  const now = "2026-09-02T18:30:00.000Z";

  it("horodate au passage en publié", () => {
    expect(resolvePublishedAt("publie", null, now)).toBe(now);
  });

  it("préserve l'horodatage d'un post déjà publié", () => {
    expect(resolvePublishedAt("publie", "2026-08-24T10:00:00.000Z", now)).toBe("2026-08-24T10:00:00.000Z");
  });

  it("remet à null dès qu'un post quitte publié", () => {
    expect(resolvePublishedAt("a_faire", "2026-08-24T10:00:00.000Z", now)).toBeNull();
    expect(resolvePublishedAt("pret", "2026-08-24T10:00:00.000Z", now)).toBeNull();
    expect(resolvePublishedAt("abandonne", "2026-08-24T10:00:00.000Z", now)).toBeNull();
  });
});

describe("monthLabel", () => {
  it("nomme le mois en français pour le bouton de génération", () => {
    expect(monthLabel(2026, 10)).toBe("octobre 2026");
    expect(monthLabel(2027, 1)).toBe("janvier 2027");
  });
});

describe("dayCellState", () => {
  it("laisse une journée sans post à vide", () => {
    expect(dayCellState([], "2026-09-02", "2026-08-24")).toBe("vide");
  });

  it("reprend le statut tel quel sur une date à venir", () => {
    expect(dayCellState(["a_faire"], "2026-09-02", "2026-08-24")).toBe("a_faire");
    expect(dayCellState(["pret"], "2026-09-02", "2026-08-24")).toBe("pret");
    expect(dayCellState(["publie"], "2026-09-02", "2026-08-24")).toBe("publie");
  });

  it("passe un « à faire » de la veille en retard, mais pas un « prêt »", () => {
    expect(dayCellState(["a_faire"], "2026-08-23", "2026-08-24")).toBe("retard");
    expect(dayCellState(["pret"], "2026-08-23", "2026-08-24")).toBe("pret");
  });

  it("ne met pas en retard le jour même", () => {
    expect(dayCellState(["a_faire"], "2026-08-24", "2026-08-24")).toBe("a_faire");
  });

  it("montre le plus urgent quand deux posts tombent le même jour", () => {
    expect(dayCellState(["publie", "a_faire"], "2026-09-02", "2026-08-24")).toBe("a_faire");
    expect(dayCellState(["publie", "abandonne"], "2026-09-02", "2026-08-24")).toBe("publie");
    expect(dayCellState(["pret", "a_faire"], "2026-08-20", "2026-08-24")).toBe("retard");
  });
});

describe("calendarMonths", () => {
  it("va de deux mois en arrière à neuf mois devant, le mois courant inclus", () => {
    const months = calendarMonths("2026-08-24");
    expect(months).toHaveLength(12);
    expect(months[0]).toEqual({ year: 2026, month: 6 });
    expect(months[2]).toEqual({ year: 2026, month: 8 });
    expect(months.at(-1)).toEqual({ year: 2027, month: 5 });
  });

  it("franchit le nouvel an dans les deux sens", () => {
    expect(calendarMonths("2026-01-15")[0]).toEqual({ year: 2025, month: 11 });
    expect(calendarMonths("2026-01-15").at(-1)).toEqual({ year: 2026, month: 10 });
  });
});

describe("monthRowDays", () => {
  it("aligne la ligne sur le 1er du mois et s'arrête au dernier jour", () => {
    const days = monthRowDays(2026, 9);
    expect(days).toHaveLength(31);
    expect(days[0]).toBe("2026-09-01");
    expect(days[29]).toBe("2026-09-30");
    expect(days[30]).toBeNull();
  });

  it("laisse la ligne de février se terminer plus tôt", () => {
    expect(monthRowDays(2026, 2).filter(Boolean)).toHaveLength(28);
    expect(monthRowDays(2028, 2).filter(Boolean).at(-1)).toBe("2028-02-29");
  });

  it("n'emprunte jamais un jour au mois voisin", () => {
    for (const month of [1, 4, 11, 12]) {
      const days = monthRowDays(2026, month).filter(Boolean);
      expect(days).toHaveLength(new Date(Date.UTC(2026, month, 0)).getUTCDate());
      expect(days.every((iso) => iso!.slice(0, 7) === `2026-${String(month).padStart(2, "0")}`)).toBe(true);
    }
  });
});

describe("isWeekendIso", () => {
  it("ne retient que le samedi et le dimanche", () => {
    // Du lundi 24 au dimanche 30 août 2026.
    const week = Array.from({ length: 7 }, (_, i) => addDaysIso("2026-08-24", i));
    expect(week.map(isWeekendIso)).toEqual([false, false, false, false, false, true, true]);
  });
});

describe("latePostCount", () => {
  const posts = [
    { scheduledFor: "2026-08-19", status: "a_faire" as const },
    { scheduledFor: "2026-08-21", status: "a_faire" as const },
    { scheduledFor: "2026-08-21", status: "pret" as const },
    { scheduledFor: "2026-08-17", status: "publie" as const },
    { scheduledFor: "2026-08-17", status: "abandonne" as const },
    { scheduledFor: "2026-08-26", status: "a_faire" as const },
  ];

  it("ne compte que les « à faire » dont la date est passée", () => {
    expect(latePostCount(posts, "2026-08-24")).toBe(2);
  });

  it("ne met pas en retard le jour même", () => {
    expect(latePostCount([{ scheduledFor: "2026-08-24", status: "a_faire" }], "2026-08-24")).toBe(0);
  });

  it("compte comme la frise colore : un « prêt » en retard n'est pas rouge", () => {
    const late = posts.filter((p) => dayCellState([p.status], p.scheduledFor, "2026-08-24") === "retard");
    expect(late).toHaveLength(latePostCount(posts, "2026-08-24"));
  });
});

describe("planningRunway", () => {
  it("donne la dernière date posée et les jours d'avance", () => {
    expect(planningRunway(["2026-08-26", "2026-09-18", "2026-09-02"], "2026-08-24")).toEqual({
      last: "2026-09-18",
      days: 25,
    });
  });

  it("tombe à zéro quand le planning est à sec", () => {
    expect(planningRunway(["2026-08-19"], "2026-08-24")).toEqual({ last: "2026-08-19", days: 0 });
  });

  it("n'invente pas de date sur un planning vide", () => {
    expect(planningRunway([], "2026-08-24")).toEqual({ last: null, days: 0 });
  });
});
