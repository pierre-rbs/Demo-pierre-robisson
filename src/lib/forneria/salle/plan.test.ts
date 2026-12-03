import { describe, expect, it } from "vitest";
import {
  clampToZone,
  groupBounds,
  groupName,
  groupSeats,
  hitTable,
  isOutsideGroup,
  nextTableName,
  normalizeRot,
  rotatedBounds,
  seatSlots,
  seatsOfTable,
  snapToGrid,
  tableLabel,
  tableStateOf,
  tableTargetLabel,
  targetLabel,
  ticketOfTable,
} from "./plan";
import type { RoomTable, RoomTicket } from "../types";

const table = (over: Partial<RoomTable> & { id: string }): RoomTable => ({
  zoneId: "z1",
  name: over.id,
  shape: "round",
  seats: 4,
  x: 0,
  y: 0,
  w: 10,
  h: 10,
  rot: 0,
  groupId: null,
  dirty: false,
  bookable: true,
  comboId: null,
  comboPos: 0,
  ...over,
});

const ticket = (over: Partial<RoomTicket> & { id: string }): RoomTicket => ({
  publicRef: "T0001",
  tableId: null,
  groupId: null,
  seats: 2,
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

describe("snapToGrid", () => {
  it("aimante à l'unité et garde dans la zone", () => {
    expect(snapToGrid(12.4, 0, 100)).toBe(12);
    expect(snapToGrid(12.6, 0, 100)).toBe(13);
    expect(snapToGrid(-8, 0, 100)).toBe(0);
    expect(snapToGrid(140, 0, 100)).toBe(100);
  });
});

describe("groupBounds", () => {
  it("englobe les tables avec 20 cm de marge", () => {
    const b = groupBounds([table({ id: "a", x: 10, y: 10 }), table({ id: "b", x: 30, y: 10, w: 20, h: 8 })]);
    expect(b).toEqual({ x: 8, y: 8, w: 44, h: 14 });
  });

  it("n'existe pas pour une table seule", () => {
    expect(groupBounds([table({ id: "a" })])).toBeNull();
  });
});

describe("isOutsideGroup", () => {
  const others = [table({ id: "b", x: 30, y: 10 })];

  it("tolère 30 cm avant de dégrouper", () => {
    expect(isOutsideGroup({ x: 42, y: 10, w: 10, h: 10 }, others)).toBe(false);
  });

  it("dégroupe au-delà", () => {
    expect(isOutsideGroup({ x: 60, y: 10, w: 10, h: 10 }, others)).toBe(true);
  });
});

describe("hitTable", () => {
  it("détecte le centre sur la table cible, avec un peu de mou", () => {
    const t = table({ id: "b", x: 30, y: 30 });
    expect(hitTable(35, 35, t)).toBe(true);
    expect(hitTable(29.5, 35, t)).toBe(true);
    expect(hitTable(20, 35, t)).toBe(false);
  });
});

describe("nommage", () => {
  it("propose le plus grand numéro + 1, en ignorant les noms libres", () => {
    expect(nextTableName([{ name: "1" }, { name: "7" }, { name: "Bar 2" }])).toBe("8");
    expect(nextTableName([])).toBe("1");
  });

  it("préfixe « Table » seulement pour un numéro", () => {
    expect(tableLabel("7")).toBe("Table 7");
    expect(tableLabel("Bar 2")).toBe("Bar 2");
  });
});

describe("groupes", () => {
  const tables = [table({ id: "t4", name: "4", seats: 4 }), table({ id: "t5", name: "5", seats: 4 })];
  const group = { id: "g1", tableIds: ["t4", "t5"] };

  it("nomme et additionne les couverts", () => {
    expect(groupName(group, tables)).toBe("4 + 5");
    expect(groupSeats(group, tables)).toBe(8);
  });

  it("intitule le ticket d'un groupe", () => {
    expect(targetLabel({ tableId: null, groupId: "g1" }, { tables, groups: [group] })).toBe("Tables 4 + 5");
    expect(targetLabel({ tableId: "t4", groupId: null }, { tables, groups: [group] })).toBe("Table 4");
  });
});

describe("état d'une table", () => {
  it("suit le ticket ouvert", () => {
    expect(tableStateOf({ dirty: false }, ticket({ id: "1", status: "envoye" }))).toBe("envoye");
    expect(tableStateOf({ dirty: false }, ticket({ id: "1", status: "addition" }))).toBe("addition");
  });

  it("passe à redresser une fois le ticket payé", () => {
    expect(tableStateOf({ dirty: true }, ticket({ id: "1", status: "paye" }))).toBe("nettoyer");
    expect(tableStateOf({ dirty: false }, undefined)).toBe("libre");
  });

  it("ne se dit jamais libre tant qu'une addition court", () => {
    expect(tableStateOf({ dirty: true }, ticket({ id: "1", status: "addition" }))).toBe("addition");
  });
});

describe("ticketOfTable", () => {
  const groups = [{ id: "g1", tableIds: ["t4", "t5"] }];

  it("trouve le ticket par la table", () => {
    const tks = [ticket({ id: "A", tableId: "t1" })];
    expect(ticketOfTable("t1", tks, [])?.id).toBe("A");
  });

  it("trouve le ticket du groupe depuis n'importe quelle table collée", () => {
    const tks = [ticket({ id: "B", groupId: "g1" })];
    expect(ticketOfTable("t5", tks, groups)?.id).toBe("B");
  });

  it("ignore un ticket payé", () => {
    const tks = [ticket({ id: "C", tableId: "t1", status: "paye" })];
    expect(ticketOfTable("t1", tks, [])).toBeUndefined();
  });
});

describe("une table collée s'ouvre comme son groupe", () => {
  const t4 = table({ id: "t4", name: "4", seats: 4, groupId: "g1" });
  const t5 = table({ id: "t5", name: "5", seats: 4, groupId: "g1" });
  const t7 = table({ id: "t7", name: "7", seats: 2 });
  const plan = { tables: [t4, t5, t7], groups: [{ id: "g1", tableIds: ["t4", "t5"] }] };

  it("annonce la somme des couverts, depuis l'une ou l'autre", () => {
    expect(seatsOfTable(t4, plan)).toBe(8);
    expect(seatsOfTable(t5, plan)).toBe(8);
  });

  it("laisse une table seule avec ses propres couverts", () => {
    expect(seatsOfTable(t7, plan)).toBe(2);
  });

  it("porte le même nom quelle que soit la table tapée", () => {
    expect(tableTargetLabel(t4, plan)).toBe("Tables 4 + 5");
    expect(tableTargetLabel(t5, plan)).toBe("Tables 4 + 5");
    expect(tableTargetLabel(t7, plan)).toBe("Table 7");
  });

  it("mène au même ticket depuis l'une ou l'autre", () => {
    const tks = [ticket({ id: "A", groupId: "g1" })];
    expect(ticketOfTable("t4", tks, plan.groups)?.id).toBe("A");
    expect(ticketOfTable("t5", tks, plan.groups)?.id).toBe("A");
  });
});

describe("normalizeRot", () => {
  it("aimante au pas et reste dans un tour", () => {
    expect(normalizeRot(43)).toBe(45);
    expect(normalizeRot(-15)).toBe(345);
    expect(normalizeRot(370)).toBe(15);
    expect(normalizeRot(360)).toBe(0);
  });
});

describe("rotatedBounds", () => {
  it("laisse une boîte droite intacte", () => {
    expect(rotatedBounds({ x: 10, y: 10, w: 20, h: 8 }, 0)).toEqual({ x: 10, y: 10, w: 20, h: 8 });
    expect(rotatedBounds({ x: 10, y: 10, w: 20, h: 8 }, 180)).toEqual({ x: 10, y: 10, w: 20, h: 8 });
  });

  it("échange largeur et profondeur au quart de tour, sans déplacer le centre", () => {
    const b = rotatedBounds({ x: 10, y: 10, w: 20, h: 8 }, 90);
    expect(b.w).toBeCloseTo(8);
    expect(b.h).toBeCloseTo(20);
    expect(b.x + b.w / 2).toBeCloseTo(20);
    expect(b.y + b.h / 2).toBeCloseTo(14);
  });

  it("élargit l'empreinte d'une table posée de biais", () => {
    const b = rotatedBounds({ x: 0, y: 0, w: 10, h: 10 }, 45);
    expect(b.w).toBeCloseTo(Math.SQRT2 * 10);
  });
});

describe("clampToZone", () => {
  it("rentre l'empreinte pivotée dans la zone", () => {
    // Une table de 10 × 10 à 45° occupe 14,1 : posée au bord, elle doit rentrer.
    const p = clampToZone({ x: 0, y: 0, w: 10, h: 10 }, 45, { width: 100, height: 100 });
    expect(p.x).toBe(2);
    expect(p.y).toBe(2);
  });

  it("ne bouge pas ce qui tient déjà", () => {
    expect(clampToZone({ x: 30, y: 20, w: 10, h: 10 }, 0, { width: 100, height: 100 })).toEqual({ x: 30, y: 20 });
  });
});

describe("seatSlots", () => {
  it("répartit les chaises autour d'une ronde", () => {
    const s = seatSlots("round", 4, 10, 10);
    expect(s).toHaveLength(4);
    expect(s.map((x) => x.a)).toEqual([0, 90, 180, 270]);
  });

  it("remplit les longs côtés d'un rectangle", () => {
    const s = seatSlots("rect", 6, 17, 9);
    expect(s.filter((x) => x.a === 0)).toHaveLength(3);
    expect(s.filter((x) => x.a === 180)).toHaveLength(3);
    expect(s.filter((x) => x.a === 90)).toHaveLength(0);
  });

  it("met le convive impair en bout de table", () => {
    const s = seatSlots("rect", 5, 17, 9);
    expect(s.filter((x) => x.a === 90)).toHaveLength(1);
  });

  it("fait le tour d'une carrée", () => {
    const s = seatSlots("square", 4, 11, 11);
    expect(new Set(s.map((x) => x.a))).toEqual(new Set([0, 90, 180, 270]));
  });

  it("ne dessine rien sans convive", () => {
    expect(seatSlots("round", 0, 10, 10)).toEqual([]);
  });
});

describe("groupBounds avec des tables de biais", () => {
  it("englobe l'empreinte réelle, pas la boîte droite", () => {
    const b = groupBounds([table({ id: "a", x: 10, y: 10, rot: 45 }), table({ id: "b", x: 30, y: 10 })]);
    // Une table de 10 à 45° occupe 14,1 : elle déborde de 2,07 de sa boîte,
    // et le contour ajoute encore ses 2 unités de marge.
    expect(b!.x).toBeCloseTo(5.93, 2);
  });
});
