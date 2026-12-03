import "server-only";
/**
 * Forneria — journal des événements de commande (fondation des intégrations POS).
 *
 * `emitOrderEvent` enregistre un événement dans `order_event`, qui sert de file
 * d'attente fiable aux canaux de sortie (impression CloudPRNT aujourd'hui,
 * Deliverect / webhooks demain). On n'émet une commande que lorsqu'elle entre
 * réellement dans le flux cuisine — même règle que `getOrders` : un paiement en
 * ligne `pending`/`failed` ne déclenche aucun ticket.
 */
import { createServiceClient } from "@/lib/supabase/service";
import { mapOrder } from "../mappers";
import { dispatchOrderToSumup } from "./sumup-dispatch";
import type { Json } from "@/types/supabase";
import type { Order, OrderItem } from "../types";

export type OrderEventType = "order.created" | "order.status_changed";

/**
 * Émet un événement pour la commande donnée. Idempotent pour `order.created`
 * (sûr à rappeler depuis la page de retour paiement, ré-entrante au rechargement).
 *
 * UNE TABLE COMMANDE EN PLUSIEURS FOIS. `sendNo` dit de quel envoi il s'agit :
 * l'idempotence porte alors sur le couple (commande, envoi), et non plus sur la
 * commande seule — sans quoi le bon des plats ne partirait jamais, la commande
 * ayant déjà été « créée » quand les boissons sont parties. `items` limite le
 * bon à ce qui vient d'être demandé : la cuisine n'a pas à relire les entrées
 * déjà servies pour trouver ce qu'elle doit préparer.
 */
export async function emitOrderEvent(
  orderId: string,
  type: OrderEventType,
  round?: { sendNo: number; items: OrderItem[] },
): Promise<void> {
  const svc = createServiceClient();
  const { data: row } = await svc.from("pizza_order").select("*").eq("id", orderId).maybeSingle();
  if (!row) return;
  const full: Order = mapOrder(row);
  // Le bon d'un envoi ne porte que ses lignes ; le reste de la commande (table,
  // couverts, mode) l'accompagne pour que la cuisine sache où ça va.
  const order: Order = round ? { ...full, items: round.items } : full;

  // Hors flux : on ne journalise pas un paiement en ligne non confirmé.
  if (order.payment_status === "pending" || order.payment_status === "failed") return;

  // Idempotence : une création n'est émise qu'une fois par commande — ou, pour
  // une table, une fois par envoi.
  if (type === "order.created") {
    const query = svc.from("order_event").select("id").eq("order_id", orderId).eq("type", "order.created");
    const { data: prev } = await (round ? query.eq("payload->>send_no", String(round.sendNo)) : query).limit(1);
    if (prev && prev.length) return;
  }

  // Un canal ne reçoit un job que s'il est activé pour cette pizzeria.
  const { data: pz } = await svc
    .from("pizzeria")
    .select("pos_print, sumup_connected, kitchen_paper_mode")
    .eq("id", order.pizzeria_id)
    .maybeSingle();
  const printEnabled = pz?.pos_print === true;
  const sumupEnabled = pz?.sumup_connected === true;

  // Mode ticket papier : le bon qui sort vaut acceptation — la commande entre
  // directement en préparation, personne n'a à cliquer « Accepter ». Sauf une
  // commande du standard « à confirmer » (le client attend une réponse) et la
  // salle, qui avance envoi par envoi depuis son propre écran.
  if (type === "order.created" && !round && printEnabled && pz?.kitchen_paper_mode === true && order.status === "nouvelle" && !order.to_confirm && order.source !== "salle") {
    const { error } = await svc.from("pizza_order").update({ status: "en-cours" }).eq("id", order.id).eq("status", "nouvelle");
    if (!error) order.status = "en-cours";
  }

  // Une suite ne se pousse pas à SumUp : la caisse a déjà la demande de
  // paiement de cette table, et en créer une par envoi ferait payer trois fois.
  const firstRound = !round || round.sendNo <= 1;
  const pushSumup = sumupEnabled && firstRound;

  await svc.from("order_event").insert({
    pizzeria_id: order.pizzeria_id,
    order_id: order.id,
    type,
    payload: { ...order, ...(round ? { send_no: round.sendNo } : {}) } as unknown as Json,
    print_status: printEnabled ? "pending" : "skipped",
    sumup_status: pushSumup ? "pending" : "skipped",
  });

  // SumUp se pousse : on tente l'injection tout de suite (la relance d'échec est
  // assurée par le cron). L'impression, elle, est tirée par l'imprimante.
  if (pushSumup) await dispatchOrderToSumup(order.id);
}
