import { describe, expect, it } from "vitest";
import { type RoomState, applyPlanPatches } from "./plan-optimistic";
import { groupOfTable, seatsOfTable, tableTargetLabel, ticketOfTable } from "./plan";
import { ticketTotalCents } from "./ticket";
import type { RoomPlan, RoomTable, RoomTicket, RoomTicketLine } from "../types";

const table = (id: string, name: string, seats = 4, groupId: string | null = null): RoomTable => ({
  id,
  zoneId: "z1",
  name,
  shape: "round",
  seats,
  x: 0,
  y: 0,
  w: 10,
  h: 10,
  rot: 0,
  groupId,
  dirty: false,
  bookable: true,
  comboId: null,
  comboPos: 0,
});

const line = (id: string, unitCents: number, qty = 1): RoomTicketLine => ({
  id,
  menuItemId: "m1",
  label: "Birria",
  size: null,
  supplements: [],
  unitCents,
  qty,
  paidQty: 0,
  vatCategory: "immediat",
  seat: null,
  note: "",
  status: "saisie",
  cancelReason: "",
  sendNo: null,
  sentAt: null,
  createdBy: "",
  createdAt: "",
});

const ticket = (over: Partial<RoomTicket> & { id: string }): RoomTicket => ({
  publicRef: "T0001",
  tableId: null,
  groupId: null,
  seats: 4,
  status: "saisie",
  orderId: null,
  discountCents: 0,
  discountReason: "",
  tipCents: 0,
  sendCount: 0,
  openedBy: "",
  openedAt: "",
  closedAt: null,
  lines: [],
  payments: [],
  ...over,
});

const state = (tables: RoomTable[], groups: RoomPlan["groups"] = [], tickets: RoomTicket[] = []): RoomState => ({
  plan: { zones: [{ id: "z1", name: "Salle", position: 0, width: 100, height: 100, bookable: true }], tables, fixtures: [], groups, combos: [] },
  tickets,
});

describe("coller deux tables", () => {
  it("rend l'état tel quel quand rien n'est en vol", () => {
    const s = state([table("a", "4"), table("b", "5")]);
    expect(applyPlanPatches(s, [])).toBe(s);
  });

  it("crée le groupe sous le doigt, et les couverts s'additionnent", () => {
    const s = state([table("a", "4", 4), table("b", "5", 4)]);
    const v = applyPlanPatches(s, [{ kind: "merge", dragId: "a", dropId: "b", groupId: "g-opt" }]);
    expect(groupOfTable("a", v.plan.groups)?.tableIds).toEqual(["a", "b"]);
    expect(seatsOfTable(v.plan.tables[0], v.plan)).toBe(8);
    expect(tableTargetLabel(v.plan.tables[0], v.plan)).toBe("Tables 4 + 5");
  });

  it("garde l'ordre du plan dans le nom du groupe", () => {
    const s = state([table("a", "4"), table("b", "5")]);
    const v = applyPlanPatches(s, [{ kind: "merge", dragId: "b", dropId: "a", groupId: "g-opt" }]);
    expect(tableTargetLabel(v.plan.tables[0], v.plan)).toBe("Tables 4 + 5");
  });

  it("emmène tout le groupe quand on colle une table à un groupe existant", () => {
    const s = state([table("a", "4", 4, "g1"), table("b", "5", 4, "g1"), table("c", "6", 2)], [{ id: "g1", tableIds: ["a", "b"] }]);
    const v = applyPlanPatches(s, [{ kind: "merge", dragId: "c", dropId: "a", groupId: "g-opt" }]);
    expect(v.plan.groups).toHaveLength(1);
    expect(groupOfTable("c", v.plan.groups)?.tableIds).toEqual(["a", "b", "c"]);
  });

  it("ne fait rien sur deux tables déjà collées ensemble", () => {
    const s = state([table("a", "4", 4, "g1"), table("b", "5", 4, "g1")], [{ id: "g1", tableIds: ["a", "b"] }]);
    expect(applyPlanPatches(s, [{ kind: "merge", dragId: "a", dropId: "b", groupId: "g-opt" }])).toBe(s);
  });

  it("fusionne les deux tickets : le total ne fait pas un aller-retour par le vide", () => {
    const s = state(
      [table("a", "4"), table("b", "5")],
      [],
      [ticket({ id: "ta", tableId: "a", lines: [line("l1", 1000)] }), ticket({ id: "tb", tableId: "b", lines: [line("l2", 500)] })],
    );
    const v = applyPlanPatches(s, [{ kind: "merge", dragId: "a", dropId: "b", groupId: "g-opt" }]);
    // Le ticket d'accueil est celui de la table sur laquelle on a lâché.
    expect(v.tickets.map((t) => t.id)).toEqual(["tb"]);
    expect(ticketTotalCents(v.tickets[0])).toBe(1500);
    expect(v.tickets[0]).toMatchObject({ tableId: null, groupId: "g-opt", seats: 8 });
    expect(ticketOfTable("a", v.tickets, v.plan.groups)?.id).toBe("tb");
  });

  it("porte le ticket de la table tirée quand la table d'accueil est libre", () => {
    const s = state([table("a", "4"), table("b", "5")], [], [ticket({ id: "ta", tableId: "a", lines: [line("l1", 1000)] })]);
    const v = applyPlanPatches(s, [{ kind: "merge", dragId: "a", dropId: "b", groupId: "g-opt" }]);
    expect(v.tickets).toHaveLength(1);
    expect(ticketOfTable("b", v.tickets, v.plan.groups)?.id).toBe("ta");
  });

  it("ne modifie pas les données serveur", () => {
    const s = state([table("a", "4"), table("b", "5")], [], [ticket({ id: "ta", tableId: "a" })]);
    applyPlanPatches(s, [{ kind: "merge", dragId: "a", dropId: "b", groupId: "g-opt" }]);
    expect(s.plan.tables[0].groupId).toBeNull();
    expect(s.plan.groups).toHaveLength(0);
    expect(s.tickets[0].groupId).toBeNull();
  });
});

describe("décoller une table", () => {
  it("à deux, le groupe disparaît et le ticket redescend sur la table qui reste", () => {
    const s = state(
      [table("a", "4", 4, "g1"), table("b", "5", 6, "g1")],
      [{ id: "g1", tableIds: ["a", "b"] }],
      [ticket({ id: "t1", groupId: "g1", seats: 10, lines: [line("l1", 1000)] })],
    );
    const v = applyPlanPatches(s, [{ kind: "detach", tableId: "a" }]);
    expect(v.plan.groups).toHaveLength(0);
    expect(v.plan.tables.every((t) => t.groupId === null)).toBe(true);
    expect(v.tickets[0]).toMatchObject({ tableId: "b", groupId: null, seats: 6 });
    expect(ticketOfTable("b", v.tickets, v.plan.groups)?.id).toBe("t1");
    // La table sortie est libre, celle qui reste porte l'addition.
    expect(ticketOfTable("a", v.tickets, v.plan.groups)).toBeUndefined();
  });

  it("à trois, seule la table sortie quitte le groupe et le ticket ne bouge pas", () => {
    const s = state(
      [table("a", "4", 4, "g1"), table("b", "5", 4, "g1"), table("c", "6", 4, "g1")],
      [{ id: "g1", tableIds: ["a", "b", "c"] }],
      [ticket({ id: "t1", groupId: "g1", seats: 12 })],
    );
    const v = applyPlanPatches(s, [{ kind: "detach", tableId: "a" }]);
    expect(groupOfTable("a", v.plan.groups)).toBeUndefined();
    expect(v.plan.groups[0].tableIds).toEqual(["b", "c"]);
    expect(v.tickets[0].groupId).toBe("g1");
  });

  it("ne fait rien sur une table qui n'est collée à personne", () => {
    const s = state([table("a", "4")]);
    expect(applyPlanPatches(s, [{ kind: "detach", tableId: "a" }])).toBe(s);
  });
});

describe("plusieurs gestes en vol", () => {
  it("s'appliquent dans l'ordre, coller puis décoller revient au point de départ", () => {
    const s = state([table("a", "4"), table("b", "5")]);
    const v = applyPlanPatches(s, [
      { kind: "merge", dragId: "a", dropId: "b", groupId: "g-opt" },
      { kind: "detach", tableId: "a" },
    ]);
    expect(v.plan.groups).toHaveLength(0);
    expect(v.plan.tables.every((t) => t.groupId === null)).toBe(true);
  });
});
