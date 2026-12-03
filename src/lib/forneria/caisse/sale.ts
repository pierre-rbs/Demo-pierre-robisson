import "server-only";
/**
 * Forneria — la vente au comptoir.
 *
 * Une vente de caisse est une COMMANDE comme les autres, plus son écriture au
 * registre. Ce choix n'est pas anodin : il fait que tout ce qui existe déjà
 * continue de marcher — le ticket cuisine, l'écran de préparation, les
 * statistiques, l'historique client — au lieu de vivre une seconde vie à côté.
 * `pizza_order.source` connaissait d'ailleurs 'comptoir' depuis le premier jour.
 *
 * La commande démarre « en-cours », comme une saisie manuelle : elle est payée,
 * mais elle reste à préparer et à remettre. Le pizzaiolo la fait avancer depuis
 * l'écran Commandes, ou depuis la caisse.
 *
 * Deux documents sortent de l'imprimante : le ticket CUISINE (par la file
 * order_event habituelle) et le ticket CLIENT, qui ventile la TVA. Le second
 * est figé à l'encaissement, mentions légales comprises, pour qu'un duplicata
 * rende exactement ce qui a été remis.
 */
import { createServiceClient } from "@/lib/supabase/service";
import { emitOrderEvent } from "../integrations/events";
import { nextOrderRef } from "../order-ref";
import { registerSale } from "./register-order";
import { resolveRateBp, spreadDiscount, totalCents, type VatCategory, type VatMode, type VatRateRow } from "./vat";
import { appendCashEvent } from "./entries";
import { queueClientReceipt } from "./receipt";
import type { CashItem, CashPayment } from "./chain";
import type { Json } from "@/types/supabase";
import type { OrderItem } from "../types";

/** Une ligne saisie à la caisse, telle que l'écran l'envoie. */
export type CounterLine = {
  /** menu_item.id, absent pour une ligne libre. */
  menuItemId?: string | null;
  label: string;
  qty: number;
  /** Prix unitaire TTC, en centimes. */
  unitCents: number;
  vatCategory: VatCategory;
  size?: string | null;
};

export type CounterSaleInput = {
  pizzeriaId: string;
  mode: VatMode;
  lines: CounterLine[];
  payments: CashPayment[];
  /** Remise en centimes, répartie au prorata des taux présents. */
  discountCents?: number;
  discountReason?: string;
  /** Espèces remises par le client, pour calculer et imprimer le rendu. */
  cashGivenCents?: number;
  operator?: string;
  clientName?: string;
  notes?: string;
};

type Result<T> = { ok: true; data: T } | { ok: false; error: string };

export type CounterSaleResult = {
  orderId: string;
  orderRef: string;
  entryId: string;
  ticketNumber: number | null;
  totalCents: number;
  changeCents: number;
};

export async function recordCounterSale(input: CounterSaleInput): Promise<Result<CounterSaleResult>> {
  if (!input.lines.length) return { ok: false, error: "Ticket vide." };
  if (input.lines.some((l) => l.qty <= 0)) return { ok: false, error: "Quantité invalide." };

  const svc = createServiceClient();
  const { data: rateRows } = await svc.from("vat_rate").select("category, mode, rate_bp").is("valid_to", null);
  const rates = (rateRows ?? []) as VatRateRow[];
  if (!rates.length) return { ok: false, error: "Taux de TVA introuvables." };

  // Les lignes vendues, puis la remise éclatée par taux — jamais posée en bloc
  // sur un seul, ce qui fausserait la ventilation d'un panier mixte.
  const sold: CashItem[] = input.lines.map((l) => ({
    label: l.size ? `${l.label} (${l.size})` : l.label,
    qty: l.qty,
    unit_cents: l.unitCents,
    rate_bp: resolveRateBp(rates, l.vatCategory, input.mode),
  }));
  const discounts = spreadDiscount(sold, input.discountCents ?? 0);
  const items = [...sold, ...discounts];
  const total = totalCents(items);
  if (total <= 0) return { ok: false, error: "Le total d'un ticket doit être positif." };

  const paid = input.payments.reduce((s, p) => s + p.amount_cents, 0);
  if (paid !== total) return { ok: false, error: "Les règlements ne soldent pas le ticket." };

  // Le rendu de monnaie n'entre pas au registre : ce n'est pas un règlement,
  // c'est de la monnaie qui repart. Il s'imprime, et c'est tout.
  const cashDue = input.payments.filter((p) => p.method === "especes").reduce((s, p) => s + p.amount_cents, 0);
  const changeCents = Math.max(0, (input.cashGivenCents ?? 0) - cashDue);

  // La commande. `pizza_count` se lit du catalogue plutôt que de l'écran :
  // c'est une statistique, elle ne doit pas dépendre de ce que le client envoie.
  const menuIds = input.lines.map((l) => l.menuItemId).filter((id): id is string => !!id);
  const { data: menuRows } = menuIds.length
    ? await svc.from("menu_item").select("id, type").in("id", menuIds)
    : { data: [] as { id: string; type: string }[] };
  const pizzaIds = new Set((menuRows ?? []).filter((m) => m.type === "pizza").map((m) => m.id));
  const pizzaCount = input.lines.reduce((n, l) => n + (l.menuItemId && pizzaIds.has(l.menuItemId) ? l.qty : 0), 0);

  const orderItems: OrderItem[] = items.map((i) => ({
    id: undefined,
    name: i.label,
    qty: i.qty,
    unit_price: i.unit_cents / 100,
  }));

  const { data: existing } = await svc.from("pizza_order").select("public_ref").eq("pizzeria_id", input.pizzeriaId);
  const ref = nextOrderRef((existing ?? []).map((o) => o.public_ref));

  const { data: order, error } = await svc
    .from("pizza_order")
    .insert({
      pizzeria_id: input.pizzeriaId,
      public_ref: ref,
      source: "comptoir",
      client_name: input.clientName?.trim() || "Client",
      items: orderItems as unknown as Json,
      pizza_count: pizzaCount,
      total: total / 100,
      mode: input.mode,
      status: "en-cours",
      payment_status: "paid",
      payment_provider: "caisse",
      paid_at: new Date().toISOString(),
      notes: input.notes?.trim() || null,
    })
    .select("id")
    .single();
  if (error || !order) return { ok: false, error: error?.message || "Enregistrement de la vente impossible." };

  // Le registre. S'il refuse, la vente n'a pas eu lieu : on retire la commande
  // plutôt que de laisser un encaissement hors registre — c'est exactement ce
  // que la conformité interdit.
  const sealed = await registerSale({
    pizzeriaId: input.pizzeriaId,
    orderId: order.id,
    mode: input.mode,
    items,
    payments: input.payments,
    operator: input.operator,
  });
  if (!sealed.ok) {
    await svc.from("pizza_order").delete().eq("id", order.id);
    return { ok: false, error: sealed.error };
  }

  // La remise consentie se journalise, avec son motif : c'est précisément le
  // geste qu'un contrôle veut pouvoir retracer.
  if (discounts.length) {
    await appendCashEvent({
      pizzeriaId: input.pizzeriaId,
      type: "remise.accordee",
      detail: {
        entry_id: sealed.data.entryId,
        cents: input.discountCents ?? 0,
        motif: input.discountReason ?? "",
      },
      operator: input.operator,
    });
  }

  await emitOrderEvent(order.id, "order.created"); // ticket cuisine
  await queueClientReceipt({
    pizzeriaId: input.pizzeriaId,
    orderId: order.id,
    entryId: sealed.data.entryId as string,
    changeCents,
  });

  return {
    ok: true,
    data: {
      orderId: order.id,
      orderRef: ref,
      entryId: sealed.data.entryId as string,
      ticketNumber: sealed.data.ticketNumber ?? null,
      totalCents: total,
      changeCents,
    },
  };
}
