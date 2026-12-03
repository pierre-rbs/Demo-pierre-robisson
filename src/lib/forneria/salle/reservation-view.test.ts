import { describe, expect, it } from "vitest";
import {
  assignmentLabel,
  bookableCapacity,
  bookableZones,
  comboLetter,
  comboLetters,
  comboOfTable,
  conflictingReservation,
  hasBookableTables,
  isContiguousRun,
  reservedTags,
} from "./reservation-view";
import { minToLabel } from "../format";
import type { Reservation } from "../types";
import type { SeatPlan } from "./seating";

const plan: SeatPlan & { zones: { id: string; name: string; bookable: boolean; position: number }[] } = {
  zones: [
    { id: "z2", name: "Terrasse", bookable: true, position: 1 },
    { id: "z1", name: "Salle", bookable: true, position: 0 },
  ],
  tables: [
    { id: "t4", name: "4", zoneId: "z1", seats: 4, bookable: true, comboId: "A", comboPos: 0 },
    { id: "t5", name: "5", zoneId: "z1", seats: 2, bookable: true, comboId: "A", comboPos: 1 },
    { id: "t6", name: "6", zoneId: "z1", seats: 2, bookable: true, comboId: "A", comboPos: 2 },
    { id: "t10", name: "10", zoneId: "z2", seats: 2, bookable: false, comboId: null, comboPos: 0 },
    { id: "bar", name: "Bar 1", zoneId: "z1", seats: 2, bookable: true, comboId: "B", comboPos: 0 },
    { id: "bar2", name: "Bar 2", zoneId: "z1", seats: 2, bookable: true, comboId: "B", comboPos: 1 },
  ],
  combos: [
    { id: "B", zoneId: "z1", position: 1 },
    { id: "A", zoneId: "z1", position: 0 },
  ],
};

const resa = (over: Partial<Reservation> & { id: string }): Reservation => ({
  pizzeria_id: "p",
  public_ref: over.id,
  source: "en ligne",
  name: "Rossi",
  phone: "",
  party: 2,
  date: "2026-9-20",
  mins: 19 * 60 + 30,
  status: "confirmee",
  created_at: "",
  zone_id: null,
  pinned: false,
  table_ids: [],
  ...over,
});

describe("ce que la salle offre", () => {
  it("compte les tables réservables des zones ouvertes", () => {
    expect(hasBookableTables(plan)).toBe(true);
    expect(bookableCapacity(plan)).toEqual({ seats: 12, tables: 5 });
    expect(bookableZones(plan).map((z) => z.id)).toEqual(["z1"]);
    const closed = { ...plan, zones: plan.zones.map((z) => ({ ...z, bookable: false })) };
    expect(hasBookableTables(closed)).toBe(false);
    expect(bookableCapacity(closed)).toEqual({ seats: 0, tables: 0 });
  });
});

describe("les listes groupables", () => {
  it("nomme les listes par rang dans la zone", () => {
    expect(comboLetter(0)).toBe("A");
    expect(comboLetter(25)).toBe("Z");
    expect(comboLetter(26)).toBe("27");
    expect(comboLetters(plan, "z1")).toEqual({ t4: "A", t5: "A", t6: "A", bar: "B", bar2: "B" });
  });

  it("dit où est une table dans sa liste", () => {
    expect(comboOfTable(plan, "t5")).toMatchObject({ letter: "A", pos: 2, size: 3 });
    expect(comboOfTable(plan, "bar2")).toMatchObject({ letter: "B", pos: 2, size: 2 });
    expect(comboOfTable(plan, "t10")).toBeNull();
  });

  it("sait si des tables choisies sont voisines", () => {
    expect(isContiguousRun(plan, ["t4", "t5"])).toBe(true);
    expect(isContiguousRun(plan, ["t6", "t4", "t5"])).toBe(true);
    expect(isContiguousRun(plan, ["t4", "t6"])).toBe(false);
    expect(isContiguousRun(plan, ["t4", "bar"])).toBe(true);
    expect(isContiguousRun(plan, ["t10"])).toBe(true);
  });
});

describe("le carnet", () => {
  it("libelle l'attribution avec sa zone", () => {
    expect(assignmentLabel({ table_ids: ["t4"] }, plan)).toBe("Table 4 · Salle");
    expect(assignmentLabel({ table_ids: ["t5", "t4"] }, plan)).toBe("Tables 4 + 5 · Salle");
    expect(assignmentLabel({ table_ids: ["bar"] }, plan)).toBe("Bar 1 · Salle");
    expect(assignmentLabel({ table_ids: [] }, plan)).toBe("");
    expect(assignmentLabel({ table_ids: ["inconnue"] }, plan)).toBe("");
  });

  it("trouve qui tient déjà une table à cette heure", () => {
    const others = [resa({ id: "a", table_ids: ["t4"], mins: 19 * 60 }), resa({ id: "b", table_ids: ["t5"], mins: 12 * 60 }), resa({ id: "c", table_ids: ["t6"], status: "annulee" })];
    expect(conflictingReservation("t4", 20 * 60, others, "x", 90)?.id).toBe("a");
    expect(conflictingReservation("t4", 20 * 60 + 30, others, "x", 90)).toBeUndefined();
    expect(conflictingReservation("t4", 20 * 60, others, "a", 90)).toBeUndefined();
    expect(conflictingReservation("t5", 12 * 60, others, "x", 90)?.id).toBe("b");
    expect(conflictingReservation("t6", 19 * 60 + 30, others, "x", 90)).toBeUndefined();
  });
});

describe("les pastilles du poste de salle", () => {
  const cfg = {
    services: [
      { name: "Midi", start: "12:00", end: "14:00" },
      { name: "Soir", start: "19:00", end: "22:30" },
    ],
    duration: 90,
  };
  const reservations = [
    resa({ id: "a", table_ids: ["t4", "t5"], mins: 19 * 60 + 30, party: 6, name: "Rossi" }),
    resa({ id: "b", table_ids: ["t4"], mins: 21 * 60 + 30, party: 2, name: "Bianchi" }),
    resa({ id: "m", table_ids: ["t6"], mins: 12 * 60 + 30, party: 2, name: "Midi" }),
    resa({ id: "x", table_ids: ["bar"], mins: 20 * 60, status: "annulee" }),
  ];

  it("montre la prochaine réservation du service à venir, par table", () => {
    const tags = reservedTags(reservations, cfg, 16 * 60);
    expect(tags.t4).toMatchObject({ id: "a", label: `${minToLabel(19 * 60 + 30)} · 6`, name: "Rossi" });
    expect(tags.t5).toMatchObject({ id: "a" });
    expect(tags.t6).toBeUndefined();
    expect(tags.bar).toBeUndefined();
  });

  it("passe à la suivante quand la première est finie", () => {
    const tags = reservedTags(reservations, cfg, 21 * 60 + 5);
    expect(tags.t4).toMatchObject({ id: "b", label: `${minToLabel(21 * 60 + 30)} · 2` });
    expect(tags.t5).toBeUndefined();
  });

  it("le midi, ne montre que le midi", () => {
    const tags = reservedTags(reservations, cfg, 12 * 60);
    expect(tags.t6).toMatchObject({ id: "m" });
    expect(tags.t4).toBeUndefined();
  });
});
