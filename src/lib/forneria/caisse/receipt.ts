import "server-only";
/**
 * Forneria — la mise en file du ticket client.
 *
 * Le ticket client emprunte la file d'impression déjà en place (order_event →
 * CloudPRNT) : même sondage, même auto-rattrapage d'un job bloqué, même
 * confirmation d'impression. Un type de plus, pas une seconde mécanique.
 *
 * Le document est FIGÉ ici, mentions légales comprises, et non recalculé au
 * moment où l'imprimante vient le chercher : un duplicata tiré six mois plus
 * tard doit rendre le ticket tel qu'il a été remis, même si la raison sociale
 * ou l'adresse ont changé entre-temps.
 *
 * Le texte du ticket repart aussi à l'appelant : sans imprimante configurée, la
 * file ne mène nulle part, et l'écran doit pouvoir sortir le document par le
 * navigateur plutôt que de ne rien faire du tout.
 */
import { createServiceClient } from "@/lib/supabase/service";
import { appendCashEvent } from "./entries";
import { renderReceipt, type Receipt, type ReceiptShop } from "../integrations/ticket";
import type { CashItem, CashPayment, CashVatLine } from "./chain";
import type { Json } from "@/types/supabase";

type Result<T> = { ok: true; data: T } | { ok: false; error: string };

/**
 * Met en file l'impression du ticket d'une écriture de caisse, et rend son
 * texte. `queued` dit si une imprimante l'attend vraiment ; sinon le document
 * n'existe que dans le `text` rendu, à l'appelant d'en faire quelque chose.
 * `duplicate` marque une réimpression — la mention doit se voir sur le papier.
 */
export async function queueClientReceipt(args: {
  pizzeriaId: string;
  entryId: string;
  orderId: string;
  changeCents?: number;
  duplicate?: boolean;
  operator?: string;
}): Promise<Result<{ queued: boolean; text: string }>> {
  const svc = createServiceClient();

  const { data: entry } = await svc
    .from("cash_entry")
    .select("id, ticket_number, type, mode, total_cents, vat_lines, payments, items, operator, created_at")
    .eq("id", args.entryId)
    .eq("pizzeria_id", args.pizzeriaId)
    .maybeSingle();
  if (!entry) return { ok: false, error: "Écriture de caisse introuvable." };

  const { data: pz } = await svc
    .from("pizzeria")
    .select("name, legal_name, siret, vat_number, address, phone, timezone, pos_print")
    .eq("id", args.pizzeriaId)
    .maybeSingle();
  if (!pz) return { ok: false, error: "Pizzeria introuvable." };

  const receipt: Receipt = {
    ticketNumber: entry.ticket_number,
    type: entry.type as Receipt["type"],
    createdAt: entry.created_at,
    mode: entry.mode,
    items: (entry.items ?? []) as unknown as CashItem[],
    vatLines: (entry.vat_lines ?? []) as unknown as CashVatLine[],
    payments: (entry.payments ?? []) as unknown as CashPayment[],
    totalCents: entry.total_cents,
    changeCents: args.changeCents,
    operator: entry.operator || undefined,
    duplicate: args.duplicate,
  };
  const shop: ReceiptShop = {
    name: pz.name,
    legalName: pz.legal_name || undefined,
    address: pz.address || undefined,
    siret: pz.siret || undefined,
    vatNumber: pz.vat_number || undefined,
    phone: pz.phone || undefined,
  };

  const timezone = pz.timezone || "Europe/Paris";
  const { error } = await svc.from("order_event").insert({
    pizzeria_id: args.pizzeriaId,
    order_id: args.orderId,
    cash_entry_id: entry.id,
    type: "ticket.client",
    payload: { receipt, shop, timezone } as unknown as Json,
    // Sans imprimante configurée, le job n'encombre pas la file : il est né classé.
    print_status: pz.pos_print === true ? "pending" : "skipped",
    sumup_status: "skipped",
  });
  if (error) return { ok: false, error: error.message };

  // Un duplicata se journalise : c'est un document de plus en circulation.
  if (args.duplicate) {
    await appendCashEvent({
      pizzeriaId: args.pizzeriaId,
      type: "duplicata.impression",
      detail: { entry_id: entry.id, ticket_number: entry.ticket_number },
      operator: args.operator,
    });
  }

  return { ok: true, data: { queued: pz.pos_print === true, text: renderReceipt(receipt, shop, timezone) } };
}
