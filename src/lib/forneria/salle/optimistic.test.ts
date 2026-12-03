import { describe, expect, it } from "vitest";
import { type Draft, type TicketPatch, applyTicketPatches, sameDraft, synthLine } from "./optimistic";
import { ticketTotalCents, unsentCount } from "./ticket";
import type { RoomTicket, RoomTicketLine } from "../types";

const line = (over: Partial<RoomTicketLine> & { id: string }): RoomTicketLine => ({
  menuItemId: "m1",
  label: "Birria",
  size: null,
  supplements: [],
  unitCents: 1250,
  qty: 1,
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
  ...over,
});

const ticket = (lines: RoomTicketLine[]): RoomTicket => ({
  id: "T",
  publicRef: "T0002",
  tableId: "t1",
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
  lines,
  payments: [],
});

const draft = (over: Partial<Draft> = {}): Draft => ({
  menuItemId: "m1",
  label: "Birria",
  size: null,
  supplements: [],
  unitCents: 1250,
  vatCategory: "immediat",
  seat: null,
  ...over,
});

let key = 0;
const add = (d: Draft, matchId: string | null = null): TicketPatch => ({ kind: "add", matchId, draft: d, line: synthLine(++key, d) });
const qty = (lineId: string, delta: number): TicketPatch => ({ kind: "qty", lineId, delta });

describe("sameDraft — la règle de regroupement du serveur, rejouée à l'écran", () => {
  it("regroupe un article identique encore en saisie", () => {
    expect(sameDraft(line({ id: "a" }), draft())).toBe(true);
  });

  it("ne touche pas à ce qui est parti en cuisine", () => {
    expect(sameDraft(line({ id: "a", status: "envoyee" }), draft())).toBe(false);
  });

  it("sépare deux formats, deux prix, deux convives", () => {
    expect(sameDraft(line({ id: "a", size: "Grande" }), draft())).toBe(false);
    expect(sameDraft(line({ id: "a", unitCents: 1400 }), draft())).toBe(false);
    expect(sameDraft(line({ id: "a", seat: 2 }), draft())).toBe(false);
  });

  it("laisse une ligne notée tranquille : la note vaut pour son article", () => {
    expect(sameDraft(line({ id: "a", note: "sans oignon" }), draft())).toBe(false);
  });
});

describe("applyTicketPatches — les ajouts", () => {
  it("rend le ticket tel quel quand rien n'est en vol", () => {
    const tk = ticket([line({ id: "a" })]);
    expect(applyTicketPatches(tk, [])).toBe(tk);
  });

  it("pose l'article manquant tout de suite, sans attendre le serveur", () => {
    const view = applyTicketPatches(ticket([]), [add(draft())]);
    expect(view.lines).toHaveLength(1);
    expect(view.lines[0]).toMatchObject({ label: "Birria", qty: 1, optimistic: true });
    expect(ticketTotalCents(view)).toBe(1250);
    expect(unsentCount(view)).toBe(1);
  });

  it("incrémente la ligne existante plutôt que d'en empiler une seconde", () => {
    const view = applyTicketPatches(ticket([line({ id: "a", qty: 4 })]), [add(draft(), "a")]);
    expect(view.lines).toHaveLength(1);
    expect(view.lines[0].qty).toBe(5);
    expect(ticketTotalCents(view)).toBe(6250);
  });

  it("empile deux taps rapides sur la même tuile en une seule ligne", () => {
    const d = draft();
    const view = applyTicketPatches(ticket([]), [add(d), add(d)]);
    expect(view.lines).toHaveLength(1);
    expect(view.lines[0].qty).toBe(2);
  });

  it("garde deux lignes quand les convives diffèrent", () => {
    const view = applyTicketPatches(ticket([]), [add(draft({ seat: 1 })), add(draft({ seat: 2 }))]);
    expect(view.lines).toHaveLength(2);
  });

  it("retombe sur un ajout simple si la ligne visée a disparu entre-temps", () => {
    const view = applyTicketPatches(ticket([]), [add(draft(), "envolee")]);
    expect(view.lines).toHaveLength(1);
    expect(view.lines[0].qty).toBe(1);
  });

  it("ne modifie pas le ticket serveur", () => {
    const tk = ticket([line({ id: "a", qty: 4 })]);
    applyTicketPatches(tk, [add(draft(), "a")]);
    expect(tk.lines[0].qty).toBe(4);
  });
});

describe("applyTicketPatches — les − / +", () => {
  it("monte et descend la quantité affichée", () => {
    const tk = ticket([line({ id: "a", qty: 2 })]);
    expect(applyTicketPatches(tk, [qty("a", 1)]).lines[0].qty).toBe(3);
    expect(applyTicketPatches(tk, [qty("a", -1)]).lines[0].qty).toBe(1);
  });

  it("additionne une rafale de taps au lieu de l'écraser", () => {
    const view = applyTicketPatches(ticket([line({ id: "a", qty: 1 })]), [qty("a", 1), qty("a", 1), qty("a", 1)]);
    expect(view.lines[0].qty).toBe(4);
    expect(ticketTotalCents(view)).toBe(5000);
  });

  it("laisse la ligne corrigeable : elle existe côté serveur, elle n'est pas un fantôme", () => {
    const view = applyTicketPatches(ticket([line({ id: "a", qty: 2 })]), [qty("a", 1)]);
    expect(view.lines[0].optimistic).toBeUndefined();
  });

  it("fait disparaître la ligne descendue à zéro, comme le fera le serveur", () => {
    const tk = ticket([line({ id: "a", qty: 1 }), line({ id: "b", qty: 2, menuItemId: "m2", label: "Paleta", unitCents: 400 })]);
    const view = applyTicketPatches(tk, [qty("a", -1)]);
    expect(view.lines.map((l) => l.id)).toEqual(["b"]);
    expect(unsentCount(view)).toBe(2);
  });

  it("ignore un pas sur une ligne que le serveur ne connaît plus", () => {
    const tk = ticket([line({ id: "a", qty: 2 })]);
    expect(applyTicketPatches(tk, [qty("envolee", 1)]).lines[0].qty).toBe(2);
  });

  it("ne modifie pas le ticket serveur", () => {
    const tk = ticket([line({ id: "a", qty: 2 })]);
    applyTicketPatches(tk, [qty("a", 5)]);
    expect(tk.lines[0].qty).toBe(2);
  });

  it("cumule un ajout et un pas sur la même ligne", () => {
    const view = applyTicketPatches(ticket([line({ id: "a", qty: 1 })]), [add(draft(), "a"), qty("a", 1)]);
    expect(view.lines[0].qty).toBe(3);
  });
});
