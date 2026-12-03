import "server-only";
/**
 * Forneria — diffusion d'une commande vers la caisse SumUp POS Pro.
 * Contrairement à l'impression CloudPRNT (l'imprimante « tire » les tickets),
 * SumUp se « pousse » : on appelle activement Create a Purchase Request, puis
 * on note le résultat dans order_event.sumup_status (sent / failed) pour le
 * suivi et la relance (cron).
 */
import { createServiceClient } from "@/lib/supabase/service";
import { mapOrder } from "../mappers";
import { getSumupAuth } from "../sumup-keys";
import { createPurchaseRequest } from "./sumup";

/** Tente d'injecter la commande dans SumUp. Idempotence portée par l'appelant. */
export async function dispatchOrderToSumup(orderId: string): Promise<boolean> {
  const svc = createServiceClient();
  const { data: row } = await svc.from("pizza_order").select("*").eq("id", orderId).maybeSingle();
  if (!row) return false;
  const order = mapOrder(row);

  // Hors flux : on ne pousse pas un paiement en ligne non confirmé.
  if (order.payment_status === "pending" || order.payment_status === "failed") return false;

  const auth = await getSumupAuth(order.pizzeria_id);
  if (!auth) return false; // caisse non reliée → l'event reste skipped/pending

  const res = await createPurchaseRequest(auth.accessToken, order, { storeId: auth.storeId, locationId: auth.locationId });
  await svc
    .from("order_event")
    .update({ sumup_status: res.ok ? "sent" : "failed" })
    .eq("order_id", orderId)
    .eq("type", "order.created")
    // Une table émet un événement par envoi, mais un seul part à la caisse :
    // les autres sont « skipped » et ne doivent pas passer pour envoyés.
    .eq("sumup_status", "pending");
  return res.ok;
}
