import { describe, expect, it } from "vitest";
import { deriveTicketStatus, kitchenCardsOf, lineToOrderItem, mirrorOrderStatus, pendingLines, roundLabel, roundStatusOf, roundsOf } from "./rounds";
import type { Order, RoomTicket, RoomTicketLine } from "../types";

const line = (over: Partial<RoomTicketLine> & { id: string }): RoomTicketLine => ({
  menuItemId: null,
  label: "Margherita",
  size: null,
  supplements: [],
  unitCents: 1050,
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

const ticket = (lines: RoomTicketLine[], status: RoomTicket["status"] = "saisie"): RoomTicket => ({
  id: "T",
  publicRef: "T0001",
  tableId: "t1",
  groupId: null,
  seats: 4,
  status,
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

describe("roundStatusOf", () => {
  it("retient le moins avancé : un envoi dont une pizza attend est un envoi qui attend", () => {
    expect(roundStatusOf([{ status: "servie" }, { status: "envoyee" }, { status: "prete" }])).toBe("envoyee");
  });

  it("ignore les lignes annulées et celles jamais parties", () => {
    expect(roundStatusOf([{ status: "prete" }, { status: "annulee" }, { status: "saisie" }])).toBe("prete");
  });
});

describe("roundsOf", () => {
  const t = ticket([
    line({ id: "a", label: "Coca", status: "servie", sendNo: 1, sentAt: "2026-09-17T18:00:00Z" }),
    line({ id: "b", label: "Rosé", status: "servie", sendNo: 1, sentAt: "2026-09-17T18:00:00Z" }),
    line({ id: "c", label: "Reine", status: "envoyee", sendNo: 2, sentAt: "2026-09-17T18:40:00Z" }),
    line({ id: "d", label: "Tiramisu" }),
    line({ id: "e", label: "Calzone", status: "annulee", sendNo: 2 }),
  ]);

  it("groupe par rang d'envoi, du plus ancien au plus récent", () => {
    expect(roundsOf(t).map((r) => r.sendNo)).toEqual([1, 2]);
  });

  it("laisse hors des envois ce qui n'est pas encore parti", () => {
    expect(roundsOf(t).flatMap((r) => r.lines.map((l) => l.id))).toEqual(["a", "b", "c"]);
    expect(pendingLines(t).map((l) => l.id)).toEqual(["d"]);
  });

  it("porte l'heure du départ et l'état de chaque envoi", () => {
    const [premier, second] = roundsOf(t);
    expect(premier.status).toBe("servie");
    expect(premier.sentAt).toBe("2026-09-17T18:00:00Z");
    expect(second.status).toBe("envoyee");
  });
});

describe("deriveTicketStatus", () => {
  it("sans aucun envoi, la table est en saisie", () => {
    expect(deriveTicketStatus(ticket([line({ id: "a" })]))).toBe("saisie");
  });

  it("les boissons servies ne font pas passer les plats en cuisine pour servis", () => {
    const t = ticket([
      line({ id: "a", status: "servie", sendNo: 1 }),
      line({ id: "b", status: "envoyee", sendNo: 2 }),
    ]);
    expect(deriveTicketStatus(t)).toBe("envoye");
  });

  it("tous les envois prêts : la table attend son serveur", () => {
    const t = ticket([line({ id: "a", status: "prete", sendNo: 1 }), line({ id: "b", status: "prete", sendNo: 2 })]);
    expect(deriveTicketStatus(t)).toBe("prete");
  });

  it("tout servi : le service est fini, même si un dessert se saisit encore", () => {
    const t = ticket([line({ id: "a", status: "servie", sendNo: 1 }), line({ id: "b" })]);
    expect(deriveTicketStatus(t)).toBe("servi");
  });

  it("ne rouvre jamais une addition demandée ni un ticket payé", () => {
    const lines = [line({ id: "a", status: "envoyee", sendNo: 1 })];
    expect(deriveTicketStatus(ticket(lines, "addition"))).toBe("addition");
    expect(deriveTicketStatus(ticket(lines, "paye"))).toBe("paye");
  });
});

describe("mirrorOrderStatus", () => {
  it("traduit le cycle de la salle dans celui de la file de commandes", () => {
    expect(mirrorOrderStatus(ticket([line({ id: "a", status: "envoyee", sendNo: 1 })]))).toBe("en-cours");
    expect(mirrorOrderStatus(ticket([line({ id: "a", status: "prete", sendNo: 1 })]))).toBe("prete");
    expect(mirrorOrderStatus(ticket([line({ id: "a", status: "servie", sendNo: 1 })]))).toBe("remise");
  });

  it("une addition demandée est un service fini côté cuisine", () => {
    expect(mirrorOrderStatus(ticket([line({ id: "a", status: "prete", sendNo: 1 })], "addition"))).toBe("remise");
  });
});

describe("roundLabel", () => {
  it("le premier est l'envoi, les suivants sont des suites", () => {
    expect(roundLabel(1)).toBe("envoi 1");
    expect(roundLabel(3)).toBe("suite 3");
  });
});

describe("lineToOrderItem", () => {
  it("emporte la consigne de préparation avec l'article", () => {
    const item = lineToOrderItem(line({ id: "a", label: "Reine", note: "sans oignons", sendNo: 2 }));
    expect(item.note).toBe("sans oignons");
    expect(item.sendNo).toBe(2);
  });

  it("n'invente pas une consigne vide", () => {
    expect(lineToOrderItem(line({ id: "a" })).note).toBeUndefined();
  });
});

describe("kitchenCardsOf", () => {
  const order = { id: "o1", public_ref: "C-014", status: "en-cours", total: 31.5, items: [{ name: "Coca", qty: 1 }] } as Order;

  it("sans ticket de salle, la commande reste une seule carte", () => {
    const [card] = kitchenCardsOf(order);
    expect(card.key).toBe("o1");
    expect(card.sendNo).toBeNull();
    expect(card.roundLabel).toBe("");
  });

  it("une table fait une carte par envoi, chacune dans sa colonne", () => {
    const t = ticket([
      line({ id: "a", label: "Coca", unitCents: 350, status: "prete", sendNo: 1 }),
      line({ id: "b", label: "Reine", unitCents: 1400, qty: 2, status: "envoyee", sendNo: 2, note: "bien cuite" }),
      line({ id: "c", label: "Tiramisu" }),
    ]);
    const cards = kitchenCardsOf(order, t);
    expect(cards.map((c) => c.key)).toEqual(["o1:1", "o1:2"]);
    expect(cards.map((c) => c.status)).toEqual(["prete", "en-cours"]);
    expect(cards[1].roundLabel).toBe("suite 2");
    // Le total de la carte est celui de son envoi, pas celui de la table.
    expect(cards[1].totalCents).toBe(2800);
    expect(cards[1].items[0].note).toBe("bien cuite");
    // Ce qui n'est pas parti n'est sur aucune carte de cuisine.
    expect(cards.flatMap((c) => c.items.map((i) => i.name))).not.toContain("Tiramisu");
  });
});
