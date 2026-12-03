/**
 * Forneria — les envois d'une table.
 *
 * Une table ne commande pas en une fois : les boissons partent, puis les plats,
 * puis les desserts. Chaque « Envoyer en cuisine » forme un ENVOI — un paquet de
 * lignes qui vit son propre cycle (en cuisine → prêt → servi) pendant que le
 * suivant se saisit encore.
 *
 * Module PUR, partagé par l'écran et par le serveur : la cuisine, la salle et
 * l'écran Commandes doivent lire le même état du même ticket, sinon deux
 * serveurs porteraient deux fois le même plat.
 *
 * LE STATUT DU TICKET SE DÉDUIT, IL NE SE DÉCRÈTE PAS. C'est l'envoi le moins
 * avancé qui gagne : une table dont les boissons sont servies et les plats en
 * cuisine est en cuisine. Sans quoi le second envoi ferait redescendre le
 * premier, ou le premier ferait passer le second pour servi.
 */
import { liveLines } from "./ticket";
import type { Order, OrderItem, OrderStatus, RoomTicket, RoomTicketLine, RoomTicketStatus } from "../types";

/** L'état d'un envoi — le cycle de préparation, sans l'argent. */
export type RoundStatus = "envoyee" | "prete" | "servie";

export type RoomRound = {
  sendNo: number;
  sentAt: string | null;
  status: RoundStatus;
  lines: RoomTicketLine[];
};

/** Du moins avancé au plus avancé : l'ordre qui décide de tout ici. */
const RANK: Record<RoundStatus, number> = { envoyee: 0, prete: 1, servie: 2 };

/**
 * L'état d'un paquet de lignes : le moins avancé gagne. Un envoi dont une seule
 * pizza attend encore est un envoi qui attend — le serveur ne se déplace pas
 * pour un plat sur trois.
 */
export function roundStatusOf(lines: Pick<RoomTicketLine, "status">[]): RoundStatus {
  let worst: RoundStatus = "servie";
  for (const l of lines) {
    if (l.status === "saisie" || l.status === "annulee") continue;
    if (RANK[l.status] < RANK[worst]) worst = l.status;
  }
  return worst;
}

/** Les envois du ticket, du plus ancien au plus récent. Une ligne annulée n'en fait plus partie. */
export function roundsOf(ticket: Pick<RoomTicket, "lines">): RoomRound[] {
  const byNo = new Map<number, RoomTicketLine[]>();
  for (const line of liveLines(ticket)) {
    if (line.sendNo == null) continue;
    const bucket = byNo.get(line.sendNo);
    if (bucket) bucket.push(line);
    else byNo.set(line.sendNo, [line]);
  }
  return [...byNo.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([sendNo, lines]) => ({
      sendNo,
      sentAt: lines.map((l) => l.sentAt).find((d): d is string => !!d) ?? null,
      status: roundStatusOf(lines),
      lines,
    }));
}

/** Ce qui attend encore de partir en cuisine — la saisie en cours, hors de tout envoi. */
export function pendingLines(ticket: Pick<RoomTicket, "lines">): RoomTicketLine[] {
  return liveLines(ticket).filter((l) => l.status === "saisie");
}

/**
 * Le statut que le ticket DOIT porter, vu ses envois.
 *
 * « addition » et « paye » ne parlent pas de préparation mais d'argent : ils
 * sont posés à la main et priment — recalculer par-dessus rouvrirait une
 * addition déjà demandée à chaque plat marqué prêt en cuisine.
 */
export function deriveTicketStatus(ticket: Pick<RoomTicket, "lines" | "status">): RoomTicketStatus {
  if (ticket.status === "addition" || ticket.status === "paye") return ticket.status;
  const rounds = roundsOf(ticket);
  if (!rounds.length) return "saisie";
  const worst = rounds.reduce<RoundStatus>((w, r) => (RANK[r.status] < RANK[w] ? r.status : w), "servie");
  return worst === "envoyee" ? "envoye" : worst === "prete" ? "prete" : "servi";
}

/**
 * Le statut de la commande miroir, dans le vocabulaire de la file de commandes.
 * « Servi » en salle et « Remise » en commandes sont le MÊME geste : le service
 * est fini, le plat est devant le client.
 */
export function mirrorOrderStatus(ticket: Pick<RoomTicket, "lines" | "status">): OrderStatus {
  const status = deriveTicketStatus(ticket);
  if (status === "servi" || status === "addition" || status === "paye") return "remise";
  if (status === "prete") return "prete";
  return "en-cours";
}

/**
 * Comment on nomme un envoi à l'oral. Le premier est « l'envoi », les suivants
 * sont « la suite » — c'est le mot du service, déjà employé sur le bon de
 * cuisine et dans le ticket de salle.
 */
export function roundLabel(sendNo: number): string {
  return sendNo > 1 ? `suite ${sendNo}` : "envoi 1";
}

/** L'état d'un envoi, tel qu'il s'affiche sur une carte de cuisine. */
export const ROUND_STATUS_LABELS: Record<RoundStatus, string> = {
  envoyee: "En cuisine",
  prete: "Prêt",
  servie: "Servi",
};

/* -------------------------------------------------------------------------- */
/* Ce que la cuisine a sous les yeux                                           */
/* -------------------------------------------------------------------------- */

/** Une ligne de salle dans le vocabulaire de la file de commandes. */
export function lineToOrderItem(line: RoomTicketLine): OrderItem {
  return {
    name: line.label,
    qty: line.qty,
    size: line.size ?? undefined,
    unit_price: line.unitCents / 100,
    supplements: line.supplements.length ? line.supplements : undefined,
    sendNo: line.sendNo ?? undefined,
    note: line.note || undefined,
  };
}

/**
 * Une carte de préparation : ce qu'un cuisinier prend en main d'un seul geste.
 *
 * Pour une commande à emporter, c'est la commande entière. Pour une table,
 * c'est UN ENVOI — les boissons peuvent sortir pendant que les pizzas cuisent,
 * et le bouton de l'une ne doit pas déplacer l'autre.
 */
export type KitchenCard = {
  key: string;
  order: Order;
  /** Le rang d'envoi, ou null quand la commande n'en a pas (emporter, livraison). */
  sendNo: number | null;
  /** La colonne où la carte se range, dans le vocabulaire des commandes. */
  status: OrderStatus;
  /** « envoi 1 », « suite 2 » — vide pour une commande ordinaire. */
  roundLabel: string;
  items: OrderItem[];
  totalCents: number;
};

const ROUND_TO_ORDER: Record<RoundStatus, OrderStatus> = {
  envoyee: "en-cours",
  prete: "prete",
  servie: "remise",
};

/**
 * Les cartes de cuisine d'une commande. Sans ticket de salle — ou tant que rien
 * n'est parti — la commande reste une carte unique : rien ne change pour
 * l'emporter et la livraison, qui n'ont jamais commandé en plusieurs fois.
 */
export function kitchenCardsOf(order: Order, ticket?: RoomTicket): KitchenCard[] {
  const rounds = ticket ? roundsOf(ticket) : [];
  if (!rounds.length) {
    return [
      {
        key: order.id,
        order,
        sendNo: null,
        status: order.status,
        roundLabel: "",
        items: order.items || [],
        totalCents: Math.round(order.total * 100),
      },
    ];
  }
  return rounds.map((r) => ({
    key: `${order.id}:${r.sendNo}`,
    order,
    sendNo: r.sendNo,
    status: order.status === "annulee" ? "annulee" : ROUND_TO_ORDER[r.status],
    roundLabel: roundLabel(r.sendNo),
    items: r.lines.map(lineToOrderItem),
    totalCents: r.lines.reduce((sum, l) => sum + l.unitCents * l.qty, 0),
  }));
}

/** Le ticket de salle d'une commande, s'il en reste un d'ouvert. */
export function ticketOfOrder(orderId: string, tickets: RoomTicket[]): RoomTicket | undefined {
  return tickets.find((t) => t.orderId === orderId && t.status !== "paye");
}
