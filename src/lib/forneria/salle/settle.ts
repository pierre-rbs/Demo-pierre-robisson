import "server-only";
/**
 * Forneria — la jonction entre la salle et la caisse.
 *
 * Deux gestes seulement, et aucun des deux n'invente de mécanique : ils
 * branchent le ticket de salle sur ce qui existe déjà.
 *
 *  1. ENVOYER EN CUISINE reflète le ticket dans la file de commandes. Une
 *     commande de salle est une pizza_order comme les autres (source « salle »,
 *     mode « salle ») : l'écran Commandes, le KDS, les statistiques et le bon
 *     de cuisine CloudPRNT continuent de marcher sans rien savoir de la salle.
 *     Le miroir naît au PREMIER envoi, pas à l'ouverture de la table — une
 *     table où l'on n'a encore rien commandé n'a rien à faire dans la file.
 *
 *     LA TABLE RESTE UNE SEULE COMMANDE, même commandée en trois fois : c'est
 *     un couvert, un panier, une ligne de chiffre d'affaires. Ce sont ses
 *     ENVOIS qui se suivent séparément — chaque ligne porte son rang, le bon de
 *     cuisine ne contient que le dernier envoi, et le statut de la commande se
 *     déduit de l'envoi le moins avancé (voir rounds.ts).
 *
 *  2. SCELLER écrit UNE écriture au registre inaltérable, au moment où le solde
 *     tombe à zéro — pas une par règlement. Le registre sait déjà porter
 *     plusieurs règlements dans son champ `payments` : un partage en trois est
 *     une vente, pas trois ventes. Les règlements partiels attendent donc dans
 *     room_ticket_payment, hors registre, jusque-là.
 */
import { createServiceClient } from "@/lib/supabase/service";
import { emitOrderEvent } from "../integrations/events";
import { mapRoomTicket } from "../mappers";
import { nextOrderRef } from "../order-ref";
import { appendCashEvent } from "../caisse/entries";
import { queueClientReceipt } from "../caisse/receipt";
import { registerSale } from "../caisse/register-order";
import { resolveRateBp, spreadDiscount, type VatRateRow } from "../caisse/vat";
import { targetLabel } from "./plan";
import { deriveTicketStatus, lineToOrderItem, mirrorOrderStatus } from "./rounds";
import { liveLines, settlementPayments, ticketTotalCents } from "./ticket";
import type { CashItem, CashPayment } from "../caisse/chain";
import type { Json } from "@/types/supabase";
import type { OrderItem, RoomPlan, RoomTicket, RoomTicketLine } from "../types";

type Result<T> = { ok: true; data: T } | { ok: false; error: string };

/** Les lignes vendues, au format du registre, avec leur taux résolu. */
async function cashItemsOf(ticket: RoomTicket): Promise<Result<CashItem[]>> {
  const svc = createServiceClient();
  const { data: rateRows } = await svc.from("vat_rate").select("category, mode, rate_bp").is("valid_to", null);
  const rates = (rateRows ?? []) as VatRateRow[];
  if (!rates.length) return { ok: false, error: "Taux de TVA introuvables." };

  // Le mode est « salle » : c'est de la consommation immédiate. Seul ce qui se
  // conserve (catégorie « conditionne ») verrait son taux changer ailleurs.
  const sold: CashItem[] = liveLines(ticket).map((l) => ({
    label: l.size ? `${l.label} (${l.size})` : l.label,
    qty: l.qty,
    unit_cents: l.unitCents,
    rate_bp: resolveRateBp(rates, l.vatCategory, "salle"),
  }));
  return { ok: true, data: [...sold, ...spreadDiscount(sold, ticket.discountCents)] };
}

/** Le détail tel qu'il s'affiche dans la file de commandes et sur le bon de cuisine. */
function orderItemsOf(lines: RoomTicketLine[]): OrderItem[] {
  return lines.map(lineToOrderItem);
}

/**
 * Crée ou met à jour la commande miroir, puis fait partir le bon de cuisine.
 *
 * `sendNo` est le rang de l'envoi qui vient de partir : le bon imprimé ne
 * contient QUE ses lignes — la cuisine n'a pas à retrouver les plats neufs au
 * milieu des entrées déjà servies — et l'idempotence de l'événement porte sur
 * le couple (commande, envoi), sinon le second bon ne sortirait jamais.
 */
export async function syncMirrorOrder(args: {
  pizzeriaId: string;
  ticket: RoomTicket;
  plan: RoomPlan;
  sendNo?: number;
}): Promise<Result<{ orderId: string }>> {
  const svc = createServiceClient();
  const { ticket } = args;
  const lines = liveLines(ticket);
  const items = orderItemsOf(lines);
  const total = ticketTotalCents(ticket) / 100;
  const label = targetLabel(ticket, args.plan);
  const status = mirrorOrderStatus(ticket);
  // Le bon de cuisine de cet envoi-là, quand c'est un envoi qui nous amène ici.
  const round = args.sendNo
    ? { sendNo: args.sendNo, items: orderItemsOf(lines.filter((l) => l.sendNo === args.sendNo)) }
    : undefined;

  // pizza_count se lit du catalogue, pas de l'écran : c'est une statistique.
  const menuIds = lines.map((l) => l.menuItemId).filter((id): id is string => !!id);
  const { data: menuRows } = menuIds.length
    ? await svc.from("menu_item").select("id, type").in("id", menuIds)
    : { data: [] as { id: string; type: string }[] };
  const pizzaIds = new Set((menuRows ?? []).filter((m) => m.type === "pizza").map((m) => m.id));
  const pizzaCount = lines.reduce((n, l) => n + (l.menuItemId && pizzaIds.has(l.menuItemId) ? l.qty : 0), 0);

  if (ticket.orderId) {
    await svc
      .from("pizza_order")
      .update({ client_name: label, items: items as unknown as Json, pizza_count: pizzaCount, total, status })
      .eq("id", ticket.orderId)
      .eq("pizzeria_id", args.pizzeriaId);
    await emitOrderEvent(ticket.orderId, "order.created", round);
    return { ok: true, data: { orderId: ticket.orderId } };
  }

  const { data: existing } = await svc.from("pizza_order").select("public_ref").eq("pizzeria_id", args.pizzeriaId);
  const ref = nextOrderRef((existing ?? []).map((o) => o.public_ref));

  const { data: order, error } = await svc
    .from("pizza_order")
    .insert({
      pizzeria_id: args.pizzeriaId,
      public_ref: ref,
      source: "salle",
      client_name: label,
      items: items as unknown as Json,
      pizza_count: pizzaCount,
      total,
      mode: "salle",
      status,
      payment_status: "unpaid",
      notes: `Ticket ${ticket.publicRef} · ${ticket.seats} couverts`,
    })
    .select("id")
    .single();
  if (error || !order) return { ok: false, error: error?.message || "Commande de salle impossible." };

  await svc.from("room_ticket").update({ order_id: order.id }).eq("id", ticket.id);
  await emitOrderEvent(order.id, "order.created", round);
  return { ok: true, data: { orderId: order.id } };
}

/**
 * Remet le ticket et sa commande miroir d'accord avec leurs envois.
 *
 * C'est le point de passage OBLIGÉ de tout geste qui déplace une ligne — servir
 * un envoi, en annuler une part, en ajouter une. Les deux statuts ne se
 * décrètent plus nulle part ailleurs : ils se déduisent, ici, du même calcul,
 * ce qui rend impossible qu'un écran affiche « prête » et l'autre « en
 * cuisine » pour la même table.
 */
export async function syncTicketAndMirror(pizzeriaId: string, ticketId: string): Promise<void> {
  const svc = createServiceClient();
  const { data: row } = await svc
    .from("room_ticket")
    .select("*")
    .eq("id", ticketId)
    .eq("pizzeria_id", pizzeriaId)
    .maybeSingle();
  if (!row) return;
  const { data: lineRows } = await svc.from("room_ticket_line").select("*").eq("ticket_id", ticketId).order("created_at");
  const ticket = mapRoomTicket(row, lineRows ?? [], []);

  const status = deriveTicketStatus(ticket);
  if (status !== ticket.status) await svc.from("room_ticket").update({ status }).eq("id", ticketId);

  if (!ticket.orderId) return;
  const orderStatus = mirrorOrderStatus(ticket);
  const items = orderItemsOf(liveLines(ticket));
  await svc
    .from("pizza_order")
    .update({ items: items as unknown as Json, total: ticketTotalCents(ticket) / 100, status: orderStatus })
    .eq("id", ticket.orderId)
    .eq("pizzeria_id", pizzeriaId)
    // Une commande annulée reste annulée : elle a son motif au journal de
    // caisse, et un envoi marqué servi après coup ne doit pas la ressusciter.
    .neq("status", "annulee");
}

/**
 * Scelle un ticket soldé : une écriture au registre, la commande passée en
 * payée, le ticket client en file. Si le registre refuse, RIEN n'est modifié —
 * un encaissement hors registre est exactement ce que la conformité interdit.
 */
export async function sealRoomTicket(args: {
  pizzeriaId: string;
  ticket: RoomTicket;
  plan: RoomPlan;
  operator: string;
}): Promise<Result<{ entryId: string | null; text: string | null; queued: boolean }>> {
  const svc = createServiceClient();
  const { ticket } = args;

  const total = ticketTotalCents(ticket);
  const settlement = settlementPayments(ticket);
  if (!settlement.ok) return { ok: false, error: settlement.error };

  // Un ticket entièrement offert ne vend rien : pas d'écriture de vente, juste
  // la trace du geste commercial. Le registre n'accepte pas un total nul, et il
  // a raison — il n'y a pas eu de règlement.
  if (total === 0) {
    await appendCashEvent({
      pizzeriaId: args.pizzeriaId,
      type: "remise.accordee",
      detail: { ticket: ticket.publicRef, cents: ticket.discountCents, motif: ticket.discountReason, integral: true },
      operator: args.operator,
    });
    await closeTicketRows({ pizzeriaId: args.pizzeriaId, ticket, paidOrder: false });
    return { ok: true, data: { entryId: null, text: null, queued: false } };
  }

  const built = await cashItemsOf(ticket);
  if (!built.ok) return built;

  const payments: CashPayment[] = settlement.payments;
  const changeCents = settlement.changeCents;

  const mirror = ticket.orderId ? { ok: true as const, data: { orderId: ticket.orderId } } : await syncMirrorOrder(args);
  if (!mirror.ok) return mirror;

  const sealed = await registerSale({
    pizzeriaId: args.pizzeriaId,
    orderId: mirror.data.orderId,
    mode: "salle",
    items: built.data,
    payments,
    operator: args.operator,
  });
  if (!sealed.ok) return sealed;

  if (ticket.discountCents > 0) {
    await appendCashEvent({
      pizzeriaId: args.pizzeriaId,
      type: "remise.accordee",
      detail: { entry_id: sealed.data.entryId, cents: ticket.discountCents, motif: ticket.discountReason },
      operator: args.operator,
    });
  }

  await closeTicketRows({ pizzeriaId: args.pizzeriaId, ticket, paidOrder: true });

  const receipt = await queueClientReceipt({
    pizzeriaId: args.pizzeriaId,
    entryId: sealed.data.entryId as string,
    orderId: mirror.data.orderId,
    changeCents,
  });

  return {
    ok: true,
    data: {
      entryId: sealed.data.entryId as string,
      text: receipt.ok ? receipt.data.text : null,
      queued: receipt.ok ? receipt.data.queued : false,
    },
  };
}

/**
 * Ferme le ticket et rend la salle : les tables passent « à redresser », le
 * groupe se dissout (il n'a jamais eu vocation à survivre au service), et la
 * commande miroir suit le sort de la caisse.
 */
async function closeTicketRows(args: { pizzeriaId: string; ticket: RoomTicket; paidOrder: boolean }) {
  const svc = createServiceClient();
  const { ticket } = args;

  await svc.from("room_ticket").update({ status: "paye", closed_at: new Date().toISOString() }).eq("id", ticket.id);

  const tableIds = ticket.groupId
    ? ((await svc.from("room_table").select("id").eq("group_id", ticket.groupId)).data ?? []).map((t) => t.id)
    : ticket.tableId
      ? [ticket.tableId]
      : [];
  if (tableIds.length) await svc.from("room_table").update({ dirty: true, group_id: null }).in("id", tableIds);
  if (ticket.groupId) await svc.from("room_group").delete().eq("id", ticket.groupId);

  if (ticket.orderId) {
    await svc
      .from("pizza_order")
      .update(
        args.paidOrder
          ? { status: "remise", payment_status: "paid", payment_provider: "caisse", paid_at: new Date().toISOString() }
          : { status: "remise" },
      )
      .eq("id", ticket.orderId)
      .eq("pizzeria_id", args.pizzeriaId);
  }
}
