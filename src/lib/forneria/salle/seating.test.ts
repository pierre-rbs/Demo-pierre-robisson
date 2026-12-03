import { describe, expect, it } from "vitest";
import {
  conflicts,
  freeTablesAt,
  isFrozen,
  maxBookableParty,
  optionsFor,
  seatingMode,
  seatingOptions,
  slotFeasible,
  solveDay,
  tableCheckFor,
  toSeatBookings,
  type SeatBooking,
  type SeatCombo,
  type SeatPlan,
  type SeatTable,
  type SeatZone,
  type SeatingRow,
} from "./seating";
import { reservationSlots } from "../availability";
import { DEFAULT_CONFIG } from "../defaults";

const zone = (id: string, over: Partial<SeatZone> = {}): SeatZone => ({ id, name: id, bookable: true, ...over });
const table = (id: string, seats = 2, over: Partial<SeatTable> = {}): SeatTable => ({
  id,
  name: id,
  zoneId: "z1",
  seats,
  bookable: true,
  comboId: null,
  comboPos: 0,
  ...over,
});
const combo = (id: string, position: number, zoneId = "z1"): SeatCombo => ({ id, zoneId, position });
const booking = (key: string, party: number, mins: number, over: Partial<SeatBooking> = {}): SeatBooking => ({
  key,
  party,
  mins,
  zoneId: null,
  fixed: false,
  tableIds: [],
  ...over,
});

/** Trois tables de deux, rien d'autre. */
const plan3x2: SeatPlan = { zones: [zone("z1")], tables: [table("t1"), table("t2"), table("t3")], combos: [] };

/** Quatre tables de deux groupables entre elles (A), deux autres entre elles (B). */
const planAB: SeatPlan = {
  zones: [zone("z1")],
  tables: [
    table("A1", 2, { comboId: "A", comboPos: 0 }),
    table("A2", 2, { comboId: "A", comboPos: 1 }),
    table("A3", 2, { comboId: "A", comboPos: 2 }),
    table("A4", 2, { comboId: "A", comboPos: 3 }),
    table("B1", 2, { comboId: "B", comboPos: 0 }),
    table("B2", 2, { comboId: "B", comboPos: 1 }),
  ],
  combos: [combo("A", 0), combo("B", 1)],
};

const config = { reservation: { ...DEFAULT_CONFIG.reservation, duration: 90, freeze: 60 }, timezone: "Europe/Paris" };
const DUR = 90;
const NOON = 12 * 60;
const EIGHT = 20 * 60;

const ids = (r: ReturnType<typeof solveDay>, key: string) => (r.ok ? r.assignment.get(key) : undefined);

describe("le mode", () => {
  it("les tables font foi dès qu'une salle est dessinée", () => {
    expect(seatingMode({ tables: [] })).toBe("seats");
    expect(seatingMode({ tables: [table("t1")] })).toBe("tables");
  });

  it("deux réservations se gênent quand leurs intervalles se chevauchent", () => {
    expect(conflicts(NOON, 19 * 60, DUR)).toBe(false);
    expect(conflicts(19 * 60, EIGHT, DUR)).toBe(true);
    expect(conflicts(19 * 60, 20 * 60 + 30, DUR)).toBe(false);
  });
});

describe("trois tables de deux", () => {
  it("trois solos passent, le quatrième est refusé — la jauge dirait pourtant trois couverts", () => {
    const bookings = [
      booking("s1", 1, EIGHT, { tableIds: ["t1"] }),
      booking("s2", 1, EIGHT, { tableIds: ["t2"] }),
      booking("s3", 1, EIGHT, { tableIds: ["t3"] }),
    ];
    const r = solveDay(plan3x2, DUR, bookings, { key: "s4", party: 1, mins: EIGHT, zoneId: null });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toBe("no-table");
    expect(freeTablesAt(plan3x2, DUR, bookings, EIGHT, null)).toBe(0);
  });

  it("place les solos un par un, chacun sur sa table", () => {
    let bookings: SeatBooking[] = [];
    for (const k of ["s1", "s2", "s3"]) {
      const r = solveDay(plan3x2, DUR, bookings, { key: k, party: 1, mins: EIGHT, zoneId: null });
      expect(r.ok).toBe(true);
      bookings = [...bookings, booking(k, 1, EIGHT, { tableIds: ids(r, k)! })];
    }
    expect(bookings.map((b) => b.tableIds[0]).sort()).toEqual(["t1", "t2", "t3"]);
  });
});

describe("les tables groupables", () => {
  it("une tablée de 4 prend le début de la première liste", () => {
    const r = solveDay(planAB, DUR, [], { key: "x", party: 4, mins: EIGHT, zoneId: null });
    expect(ids(r, "x")).toEqual(["A1", "A2"]);
  });

  it("une tablée de 6 fait passer la tablée de 4 sur l'autre liste", () => {
    const bookings = [booking("x", 4, EIGHT, { tableIds: ["A1", "A2"] })];
    const r = solveDay(planAB, DUR, bookings, { key: "y", party: 6, mins: EIGHT, zoneId: null });
    expect(r.ok).toBe(true);
    expect(ids(r, "y")).toEqual(["A1", "A2", "A3"]);
    expect(ids(r, "x")).toEqual(["B1", "B2"]);
    if (r.ok) expect(r.moved).toEqual(["x"]);
  });

  it("figée, la tablée de 4 ne bouge pas et la tablée de 6 est refusée", () => {
    const bookings = [booking("x", 4, EIGHT, { tableIds: ["A1", "A2"], fixed: true })];
    const r = solveDay(planAB, DUR, bookings, { key: "y", party: 6, mins: EIGHT, zoneId: null });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toBe("no-table");
  });

  it("un candidat figé dès sa naissance se place dans les trous sans déplacer personne", () => {
    const bookings = [booking("x", 4, EIGHT, { tableIds: ["A1", "A2"] })];
    const r = solveDay(planAB, DUR, bookings, { key: "y", party: 6, mins: EIGHT, zoneId: null }, { stable: true });
    expect(r.ok).toBe(false);
    const r2 = solveDay(planAB, DUR, bookings, { key: "z", party: 4, mins: EIGHT, zoneId: null }, { stable: true });
    expect(ids(r2, "z")).toEqual(["A3", "A4"]);
  });

  it("ne déplace personne tant qu'il reste une option", () => {
    const bookings = [booking("x", 4, EIGHT, { tableIds: ["A1", "A2"] })];
    const r = solveDay(planAB, DUR, bookings, { key: "z", party: 4, mins: EIGHT, zoneId: null });
    expect(ids(r, "z")).toEqual(["A3", "A4"]);
    expect(ids(r, "x")).toEqual(["A1", "A2"]);
    if (r.ok) expect(r.moved).toEqual([]);
  });

  it("déplace deux tablées s'il le faut, et le dit", () => {
    const plan: SeatPlan = {
      ...planAB,
      tables: [...planAB.tables, table("C1", 2, { comboId: "C", comboPos: 0 }), table("C2", 2, { comboId: "C", comboPos: 1 })],
      combos: [...planAB.combos, combo("C", 2)],
    };
    const bookings = [booking("x", 4, EIGHT, { tableIds: ["A1", "A2"] }), booking("y", 4, EIGHT, { tableIds: ["A3", "A4"] })];
    const r = solveDay(plan, DUR, bookings, { key: "w", party: 6, mins: EIGHT, zoneId: null });
    expect(r.ok).toBe(true);
    expect(ids(r, "w")).toEqual(["A1", "A2", "A3"]);
    expect(ids(r, "x")).toEqual(["B1", "B2"]);
    expect(ids(r, "y")).toEqual(["C1", "C2"]);
    if (r.ok) expect([...r.moved].sort()).toEqual(["x", "y"]);
  });

  it("garde une table hors liste pour les petites tablées, et les listes pour les grandes", () => {
    const plan: SeatPlan = { ...planAB, tables: [...planAB.tables, table("s1", 2)] };
    expect(ids(solveDay(plan, DUR, [], { key: "x", party: 2, mins: EIGHT, zoneId: null }), "x")).toEqual(["s1"]);
    expect(ids(solveDay(plan, DUR, [], { key: "x", party: 4, mins: EIGHT, zoneId: null }), "x")).toEqual(["A1", "A2"]);
  });

  it("ne joint que des voisines : A1 et A3 ne font pas une tablée", () => {
    const busy = [booking("m", 1, EIGHT, { tableIds: ["A2"], fixed: true })];
    expect(ids(solveDay(planAB, DUR, busy, { key: "x", party: 4, mins: EIGHT, zoneId: null }), "x")).toEqual(["A3", "A4"]);
    const busier = [...busy, booking("n", 1, EIGHT, { tableIds: ["A4"], fixed: true })];
    expect(ids(solveDay(planAB, DUR, busier, { key: "x", party: 4, mins: EIGHT, zoneId: null }), "x")).toEqual(["B1", "B2"]);
    const full = [...busier, booking("o", 1, EIGHT, { tableIds: ["B1"], fixed: true })];
    expect(solveDay(planAB, DUR, full, { key: "x", party: 4, mins: EIGHT, zoneId: null }).ok).toBe(false);
  });

  it("une table non réservable coupe la suite", () => {
    const plan: SeatPlan = { ...planAB, tables: planAB.tables.map((t) => (t.id === "A2" ? { ...t, bookable: false } : t)) };
    expect(solveDay(plan, DUR, [], { key: "x", party: 6, mins: EIGHT, zoneId: null }).ok).toBe(false);
    expect(ids(solveDay(plan, DUR, [], { key: "x", party: 4, mins: EIGHT, zoneId: null }), "x")).toEqual(["A3", "A4"]);
    expect(seatingOptions(plan).some((o) => o.tableIds.includes("A2"))).toBe(false);
  });

  it("abandonne quand le budget est épuisé", () => {
    const bookings = [booking("x", 4, EIGHT, { tableIds: ["A1", "A2"] }), booking("y", 4, EIGHT, { tableIds: ["A3", "A4"] })];
    const r = solveDay(planAB, DUR, bookings, { key: "w", party: 6, mins: EIGHT, zoneId: null }, { budget: 1 });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toBe("budget");
  });
});

describe("la préférence", () => {
  const plan: SeatPlan = {
    zones: [zone("z1")],
    tables: [table("t4", 4), table("t2", 2), table("A1", 2, { comboId: "A", comboPos: 0 }), table("A2", 2, { comboId: "A", comboPos: 1 })],
    combos: [combo("A", 0)],
  };

  it("gaspille le moins de places, puis colle le moins de tables", () => {
    const options = seatingOptions(plan);
    expect(optionsFor(options, 2, null, plan)[0].tableIds).toEqual(["t2"]);
    expect(optionsFor(options, 4, null, plan)[0].tableIds).toEqual(["t4"]);
    expect(optionsFor(options, 3, null, plan)[0].tableIds).toEqual(["t4"]);
  });

  it("sait la plus grande tablée possible", () => {
    expect(maxBookableParty(planAB)).toBe(8);
    expect(maxBookableParty(plan)).toBe(4);
    expect(maxBookableParty({ zones: [zone("z1", { bookable: false })], tables: [table("t1")], combos: [] })).toBe(0);
  });
});

describe("les zones", () => {
  const plan: SeatPlan = {
    zones: [zone("z1", { name: "Salle" }), zone("z2", { name: "Terrasse" })],
    tables: [table("t1"), table("t2"), table("t3", 4, { zoneId: "z2" })],
    combos: [],
  };

  it("une zone demandée ne propose que ses tables", () => {
    expect(ids(solveDay(plan, DUR, [], { key: "x", party: 2, mins: EIGHT, zoneId: "z2" }), "x")).toEqual(["t3"]);
    expect(maxBookableParty(plan, "z2")).toBe(4);
    expect(maxBookableParty(plan, "z1")).toBe(2);
  });

  it("une zone fermée ne propose plus rien, et un souhait pour elle retombe ailleurs", () => {
    const closed: SeatPlan = { ...plan, zones: plan.zones.map((z) => (z.id === "z2" ? { ...z, bookable: false } : z)) };
    expect(maxBookableParty(closed, "z2")).toBe(0);
    expect(maxBookableParty(closed)).toBe(2);
    expect(ids(solveDay(closed, DUR, [], { key: "x", party: 2, mins: EIGHT, zoneId: "z2" }), "x")).toEqual(["t1"]);
    expect(solveDay(closed, DUR, [], { key: "x", party: 4, mins: EIGHT, zoneId: null }).ok).toBe(false);
  });
});

describe("les cas tordus", () => {
  it("la même table sert à midi et le soir, pas deux fois le soir", () => {
    const one: SeatPlan = { zones: [zone("z1")], tables: [table("t1")], combos: [] };
    const bookings = [booking("a", 2, 19 * 60, { tableIds: ["t1"] })];
    expect(solveDay(one, DUR, [booking("m", 2, NOON, { tableIds: ["t1"] })], { key: "x", party: 2, mins: 19 * 60, zoneId: null }).ok).toBe(true);
    expect(solveDay(one, DUR, bookings, { key: "x", party: 2, mins: EIGHT, zoneId: null }).ok).toBe(false);
    expect(solveDay(one, DUR, bookings, { key: "x", party: 2, mins: 20 * 60 + 30, zoneId: null }).ok).toBe(true);
  });

  it("une orpheline se repose si on peut, sinon elle reste à placer sans bloquer le candidat", () => {
    const r = solveDay(plan3x2, DUR, [booking("o", 2, EIGHT, { tableIds: ["disparue"] })], { key: "x", party: 2, mins: EIGHT, zoneId: null });
    expect(r.ok).toBe(true);
    expect(ids(r, "o")).toHaveLength(1);
    if (r.ok) expect(r.unplaced).toEqual([]);

    const one: SeatPlan = { zones: [zone("z1")], tables: [table("t1")], combos: [] };
    const r2 = solveDay(one, DUR, [booking("o", 2, EIGHT, { tableIds: ["disparue"] })], { key: "x", party: 2, mins: EIGHT, zoneId: null });
    expect(ids(r2, "x")).toEqual(["t1"]);
    if (r2.ok) expect(r2.unplaced).toEqual(["o"]);
  });

  it("replacer une journée sans candidat repose les orphelines et garde le reste", () => {
    const bookings = [booking("x", 4, EIGHT, { tableIds: ["A3", "A4"] }), booking("o", 2, EIGHT)];
    const r = solveDay(planAB, DUR, bookings);
    expect(ids(r, "x")).toEqual(["A3", "A4"]);
    expect(ids(r, "o")).toEqual(["A1"]);
    if (r.ok) expect(r.moved).toEqual([]);
  });

  it("en strict, une affectation sur une table devenue non réservable est reposée", () => {
    const plan: SeatPlan = { ...planAB, tables: planAB.tables.map((t) => (t.id === "A1" ? { ...t, bookable: false } : t)) };
    const r = solveDay(plan, DUR, [booking("x", 2, EIGHT, { tableIds: ["A1"] })], null, { strict: true });
    expect(ids(r, "x")).toEqual(["A2"]);
    if (r.ok) expect(r.moved).toEqual(["x"]);
  });
});

describe("le gel", () => {
  const resa = { date: "2026-9-20", mins: 19 * 60 + 30 };

  it("fige une heure avant le début du service, pas avant chaque table", () => {
    expect(isFrozen(resa, config, new Date("2026-09-20T15:59:00Z"))).toBe(false);
    expect(isFrozen(resa, config, new Date("2026-09-20T16:00:00Z"))).toBe(true);
    expect(isFrozen({ date: "2026-9-20", mins: 21 * 60 + 30 }, config, new Date("2026-09-20T16:00:00Z"))).toBe(true);
  });

  it("hors service, s'ancre sur l'heure de la réservation", () => {
    const off = { date: "2026-9-20", mins: 15 * 60 };
    expect(isFrozen(off, config, new Date("2026-09-20T11:59:00Z"))).toBe(false);
    expect(isFrozen(off, config, new Date("2026-09-20T12:00:00Z"))).toBe(true);
  });

  it("respecte le délai réglé, et fige tout ce qui est passé", () => {
    const zero = { ...config, reservation: { ...config.reservation, freeze: 0 } };
    expect(isFrozen(resa, zero, new Date("2026-09-20T16:59:00Z"))).toBe(false);
    expect(isFrozen(resa, zero, new Date("2026-09-20T17:00:00Z"))).toBe(true);
    expect(isFrozen({ date: "2026-9-19", mins: 19 * 60 }, config, new Date("2026-09-20T08:00:00Z"))).toBe(true);
  });

  it("une ligne épinglée ou figée devient fixe pour le solveur", () => {
    const rows: SeatingRow[] = [
      { key: "a", date: "2026-9-20", mins: 19 * 60, party: 2, zoneId: null, tableIds: ["t1"], pinned: true },
      { key: "b", date: "2026-9-20", mins: 19 * 60, party: 2, zoneId: null, tableIds: ["t2"], pinned: false },
      { key: "c", date: "2026-9-21", mins: 19 * 60, party: 2, zoneId: null, tableIds: ["t3"], pinned: false },
    ];
    const early = toSeatBookings(rows, "2026-9-20", config, new Date("2026-09-20T10:00:00Z"));
    expect(early.map((b) => [b.key, b.fixed])).toEqual([
      ["a", true],
      ["b", false],
    ]);
    const late = toSeatBookings(rows, "2026-9-20", config, new Date("2026-09-20T16:30:00Z"));
    expect(late.every((b) => b.fixed)).toBe(true);
    expect(toSeatBookings(rows, "2026-9-20", config, new Date("2026-09-20T10:00:00Z"), "a").map((b) => b.key)).toEqual(["b"]);
  });
});

describe("la grille de créneaux", () => {
  it("un créneau est complet quand aucune table ne convient, et compte les tables libres", () => {
    const rows: SeatingRow[] = ["t1", "t2", "t3"].map((t, i) => ({
      key: String(i),
      date: "2026-9-21",
      mins: EIGHT,
      party: 1,
      zoneId: null,
      tableIds: [t],
      pinned: false,
    }));
    const now = new Date("2026-09-20T10:00:00Z");
    const check = tableCheckFor(plan3x2, rows, config, 1, null, now);
    const services = reservationSlots(config, "2026-9-21", 1, 1, () => 0, now, check);
    const soir = services.find((s) => s.name === "Soir")!;
    const by = Object.fromEntries(soir.slots.map((s) => [s.mins, s]));
    expect(by[19 * 60].full).toBe(true);
    expect(by[20 * 60].full).toBe(true);
    expect(by[20 * 60].remaining).toBe(0);
    expect(by[21 * 60].full).toBe(true);
    expect(by[21 * 60 + 30].full).toBe(false);
    expect(by[21 * 60 + 30].remaining).toBe(3);
    const midi = services.find((s) => s.name === "Midi")!;
    expect(midi.slots.every((s) => !s.full && s.remaining === 3)).toBe(true);
  });

  it("slotFeasible dit la même chose que solveDay", () => {
    expect(slotFeasible(planAB, DUR, [], 8, EIGHT, null)).toBe(true);
    expect(slotFeasible(planAB, DUR, [], 9, EIGHT, null)).toBe(false);
  });
});
