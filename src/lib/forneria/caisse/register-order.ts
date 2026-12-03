import "server-only";
/**
 * Forneria — l'entrée d'une commande dans le registre de caisse.
 *
 * Deux chemins mènent à un encaissement, et tous deux passent ici :
 *  - le paiement en ligne confirmé par Stancer (page de retour) ;
 *  - l'encaissement au comptoir d'une commande « à régler sur place »
 *    (settleOrder, dashboard).
 *
 * L'opération est IDEMPOTENTE : la page de retour est ré-entrante au
 * rechargement, et un ticket ne doit pas s'écrire deux fois. La garde est le
 * order_id déjà présent au registre — pas un drapeau posé ailleurs, qui
 * pourrait mentir.
 *
 * Ventilation : chaque ligne prend le taux de sa catégorie fiscale croisée au
 * mode de consommation. Les frais de livraison suivent le taux du repas livré,
 * en tant qu'accessoire de la vente principale — la doctrine usuelle pour de
 * l'alimentaire ; ils apparaissent donc en ligne 'food'. Une commande ancienne,
 * sans prix unitaire snapshoté, ne se ventile pas au détail : elle entre en une
 * ligne unique à son total, ce qui reste exact au centime et honnête sur ce que
 * l'on sait.
 */
import { createServiceClient } from "@/lib/supabase/service";
import { appendCashEntry } from "./entries";
import { buildVatLines, resolveRateBp, toCents, totalCents, type VatCategory, type VatMode, type VatRateRow } from "./vat";
import type { CashItem, CashPayment, PaymentMethod } from "./chain";
import type { OrderItem } from "../types";

type Result<T> = { ok: true; data: T } | { ok: false; error: string };

/** Les taux en vigueur, tels que la migration les a posés. */
async function loadRates(): Promise<VatRateRow[]> {
  const svc = createServiceClient();
  const { data } = await svc.from("vat_rate").select("category, mode, rate_bp").is("valid_to", null);
  return (data ?? []) as VatRateRow[];
}

/** La catégorie fiscale de chaque article cité par la commande. */
async function loadCategories(ids: string[]): Promise<Map<string, VatCategory>> {
  if (!ids.length) return new Map();
  const svc = createServiceClient();
  const { data } = await svc.from("menu_item").select("id, vat_category").in("id", ids);
  return new Map((data ?? []).map((r) => [r.id, (r.vat_category || "immediat") as VatCategory]));
}

/**
 * Traduit les lignes d'une commande en lignes de caisse. Exporté pour être
 * testable seul : c'est ici que se joue la justesse de la ventilation.
 */
export function buildCashItems(args: {
  items: OrderItem[];
  mode: VatMode;
  deliveryFeeCents: number;
  categories: Map<string, VatCategory>;
  rates: VatRateRow[];
}): CashItem[] {
  const out: CashItem[] = [];
  for (const item of args.items) {
    if (item.unit_price === undefined || item.unit_price === null) continue;
    const category = (item.id && args.categories.get(item.id)) || "immediat";
    out.push({
      label: item.size ? `${item.name} (${item.size})` : item.name,
      qty: item.qty,
      unit_cents: toCents(item.unit_price),
      rate_bp: resolveRateBp(args.rates, category, args.mode),
    });
  }
  if (args.deliveryFeeCents > 0) {
    // La livraison est l'accessoire de la vente principale : elle suit le taux
    // du repas livré, donc 10 % — jamais un taux à elle.
    out.push({
      label: "Frais de livraison",
      qty: 1,
      unit_cents: args.deliveryFeeCents,
      rate_bp: resolveRateBp(args.rates, "immediat", args.mode),
    });
  }
  return out;
}

/**
 * Inscrit une commande payée au registre. `method` dit comment elle a été
 * réglée ; par défaut « en-ligne », le cas du paiement Stancer.
 */
export async function registerOrderInCashRegister(args: {
  orderId: string;
  method?: PaymentMethod;
  /** Règlements multiples — prime sur `method` quand le ticket est soldé en plusieurs fois. */
  payments?: CashPayment[];
  operator?: string;
}): Promise<Result<{ created: boolean; entryId?: string; ticketNumber?: number | null }>> {
  const svc = createServiceClient();
  const { data: order, error } = await svc
    .from("pizza_order")
    .select("id, pizzeria_id, public_ref, items, total, mode, payment_status")
    .eq("id", args.orderId)
    .maybeSingle();
  if (error) return { ok: false, error: error.message };
  if (!order) return { ok: false, error: "Commande introuvable." };
  if (order.payment_status !== "paid") return { ok: false, error: "Commande non réglée : rien à inscrire." };

  // Idempotence : le registre lui-même dit si le ticket existe déjà.
  const { data: already } = await svc
    .from("cash_entry")
    .select("id")
    .eq("order_id", order.id)
    .eq("type", "vente")
    .limit(1);
  if (already && already.length) return { ok: true, data: { created: false } };

  const items = (order.items ?? []) as unknown as OrderItem[];
  const mode = (order.mode || "emporter") as VatMode;
  const totalOrderCents = toCents(Number(order.total));

  const rates = await loadRates();
  const categories = await loadCategories(items.map((i) => i.id).filter((id): id is string => !!id));

  const itemsCents = items.reduce(
    (sum, i) => sum + (i.unit_price ? toCents(i.unit_price) * i.qty : 0),
    0,
  );
  // Ce qui reste entre le total de la commande et ses lignes, ce sont les frais
  // de livraison — la seule autre composante que le checkout y ajoute.
  const deliveryFeeCents = Math.max(0, totalOrderCents - itemsCents);

  let cashItems = buildCashItems({ items, mode, deliveryFeeCents, categories, rates });
  // Commande ancienne, sans prix unitaire : une ligne unique, juste au centime.
  if (!cashItems.length || totalCents(cashItems) !== totalOrderCents) {
    cashItems = [
      {
        label: `Commande ${order.public_ref}`,
        qty: 1,
        unit_cents: totalOrderCents,
        rate_bp: resolveRateBp(rates, "immediat", mode),
      },
    ];
  }

  const total = totalCents(cashItems);
  return registerSale({
    pizzeriaId: order.pizzeria_id,
    orderId: order.id,
    mode,
    items: cashItems,
    payments: args.payments ?? [{ method: args.method ?? "en-ligne", amount_cents: total }],
    operator: args.operator,
  });
}

/**
 * Inscrit une vente au registre — le SEUL point d'écriture d'un encaissement.
 * La vente au comptoir fournit ses lignes déjà construites (elle les connaît,
 * remise comprise) ; une commande en ligne passe par la reconstruction
 * ci-dessus. Dans les deux cas, une seule fonction scelle.
 */
export async function registerSale(args: {
  pizzeriaId: string;
  orderId?: string | null;
  mode: VatMode;
  items: CashItem[];
  payments: CashPayment[];
  operator?: string;
}): Promise<Result<{ created: boolean; entryId?: string; ticketNumber?: number | null }>> {
  const total = totalCents(args.items);
  const paid = args.payments.reduce((s, p) => s + p.amount_cents, 0);
  // Un ticket dont les règlements ne soldent pas le total est un ticket faux :
  // on refuse de le sceller plutôt que de le corriger en silence.
  if (paid !== total) {
    return { ok: false, error: `Règlements (${paid} c) et total (${total} c) ne concordent pas.` };
  }

  const appended = await appendCashEntry({
    pizzeriaId: args.pizzeriaId,
    content: {
      type: "vente",
      total_cents: total,
      mode: args.mode,
      order_id: args.orderId ?? null,
      vat_lines: buildVatLines(args.items),
      payments: args.payments,
      items: args.items,
      operator: args.operator ?? "",
    },
  });
  if (!appended.ok) return appended;
  return {
    ok: true,
    data: { created: true, entryId: appended.data.id, ticketNumber: appended.data.ticket_number },
  };
}
