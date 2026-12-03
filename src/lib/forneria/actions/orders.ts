"use server";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { createServiceClient } from "@/lib/supabase/service";
import { sendOrderDecisionSms } from "../standard/order-sms";
import { createClient } from "@/lib/supabase/server";
import { getOwnerContext } from "../owner";
import { markTourStep } from "../onboarding-tour-server";
import { registerOrderInCashRegister } from "../caisse/register-order";
import { queueClientReceipt } from "../caisse/receipt";
import { nextOrderRef } from "../order-ref";
import { emitOrderEvent } from "../integrations/events";
import { mapOrder } from "../mappers";
import type { Json } from "@/types/supabase";
import type { PaymentMethod } from "../caisse/chain";
import type { OrderItem, OrderMode, OrderSource, OrderStatus } from "../types";

const FLOW: Record<OrderStatus, OrderStatus> = {
  nouvelle: "en-cours",
  "en-cours": "prete",
  prete: "remise",
  remise: "remise",
  annulee: "annulee",
};

export async function advanceOrder(id: string, current: OrderStatus) {
  const ctx = await getOwnerContext("commandes");
  if (!ctx) return { ok: false as const, error: "Non autorisé." };
  const supabase = await createClient();

  // Une table n'avance pas d'un bloc : elle avance envoi par envoi, et son
  // statut se déduit du moins avancé d'entre eux (salle/rounds.ts). Faire
  // avancer la commande ici l'écraserait au prochain geste de la salle, et les
  // deux écrans se contrediraient — d'où le renvoi vers le bon geste.
  const { data: roomTicket } = await supabase
    .from("room_ticket")
    .select("id")
    .eq("order_id", id)
    .neq("status", "paye")
    .maybeSingle();
  if (roomTicket) return { ok: false as const, error: "Cette table se pilote envoi par envoi, depuis la salle." };

  // Mode « je confirme moi-même » du standard : accepter une commande à
  // confirmer, c'est la confirmer — le drapeau tombe et le client le sait.
  const { data: before } = await supabase.from("pizza_order").select("to_confirm").eq("id", id).eq("pizzeria_id", ctx.pizzeriaId).maybeSingle();
  const confirming = current === "nouvelle" && before?.to_confirm === true;

  const { error } = await supabase
    .from("pizza_order")
    .update({ status: FLOW[current] || "remise", ...(current === "nouvelle" ? { to_confirm: false } : {}) })
    .eq("id", id)
    .eq("pizzeria_id", ctx.pizzeriaId);
  if (error) return { ok: false as const, error: error.message };
  if (confirming) queueDecisionSms(id, "confirmed");
  // Tuto « Bien démarrer » : la transition dit l'étape (accepter → en
  // préparation, puis le cycle jusqu'à la remise au client).
  if (current === "nouvelle") await markTourStep(ctx, "order_accepted");
  if (current === "prete") await markTourStep(ctx, "order_completed");
  revalidatePath("/dashboard/commandes");
  return { ok: true as const };
}

/**
 * Encaissement en caisse d'une commande non payée en ligne.
 *
 * Les règlements ne sont pas un détail d'affichage : c'est ce que la clôture de
 * journée ventile. Un Z qui annonce « tout en CB » alors que la moitié est
 * passée en espèces est un document faux — d'où une LISTE de règlements, un
 * ticket pouvant être soldé en plusieurs fois.
 *
 * Si le registre refuse de sceller, la commande repasse impayée : il ne peut pas
 * exister d'encaissement hors registre, c'est précisément ce que la conformité
 * interdit.
 */
export async function settleOrder(
  id: string,
  payments: { method: PaymentMethod; amount_cents: number }[],
  cashGivenCents = 0,
) {
  const ctx = await getOwnerContext("commandes");
  if (!ctx) return { ok: false as const, error: "Non autorisé." };
  if (!payments.length) return { ok: false as const, error: "Aucun règlement." };

  const supabase = await createClient();
  const { error } = await supabase
    .from("pizza_order")
    .update({ payment_status: "paid", payment_provider: "caisse", paid_at: new Date().toISOString() })
    .eq("id", id)
    .eq("pizzeria_id", ctx.pizzeriaId)
    // garde-fou : ne jamais écraser un paiement en ligne déjà réglé
    .neq("payment_status", "paid");
  if (error) return { ok: false as const, error: error.message };

  const sealed = await registerOrderInCashRegister({ orderId: id, payments });
  if (!sealed.ok) {
    await supabase
      .from("pizza_order")
      .update({ payment_status: "unpaid", payment_provider: null, paid_at: null })
      .eq("id", id)
      .eq("pizzeria_id", ctx.pizzeriaId);
    return { ok: false as const, error: sealed.error };
  }

  // Le ticket client part à l'impression, comme pour toute vente encaissée.
  // `created` est faux quand la commande était déjà au registre (paiement en
  // ligne, ou double clic) : on ne réimprime pas dans ce cas.
  const cashDue = payments.filter((p) => p.method === "especes").reduce((s, p) => s + p.amount_cents, 0);
  if (sealed.data.created && sealed.data.entryId) {
    await queueClientReceipt({
      pizzeriaId: ctx.pizzeriaId,
      entryId: sealed.data.entryId,
      orderId: id,
      changeCents: Math.max(0, cashGivenCents - cashDue),
    });
  }
  revalidatePath("/dashboard/commandes");
  return { ok: true as const };
}

export async function setOrderStatus(id: string, status: OrderStatus) {
  const ctx = await getOwnerContext("commandes");
  if (!ctx) return { ok: false as const, error: "Non autorisé." };
  const supabase = await createClient();
  // Annuler une commande du standard encore « à confirmer », c'est la refuser :
  // le client attend une réponse, il la reçoit par SMS.
  const { data: before } = await supabase.from("pizza_order").select("to_confirm, status").eq("id", id).eq("pizzeria_id", ctx.pizzeriaId).maybeSingle();
  const refusing = status === "annulee" && before?.to_confirm === true && before.status === "nouvelle";
  const { error } = await supabase
    .from("pizza_order")
    .update({ status })
    .eq("id", id)
    .eq("pizzeria_id", ctx.pizzeriaId);
  if (error) return { ok: false as const, error: error.message };
  if (refusing) queueDecisionSms(id, "refused");
  revalidatePath("/dashboard/commandes");
  return { ok: true as const };
}

/** Le SMS de décision part après la réponse ; hors contexte de requête, tout de suite (best-effort). */
function queueDecisionSms(orderId: string, decision: "confirmed" | "refused") {
  const run = () => sendOrderDecisionSms(createServiceClient(), orderId, decision).catch(() => undefined);
  try {
    after(run);
  } catch {
    void run();
  }
}

export async function addManualOrder(input: {
  source: OrderSource;
  client_name: string;
  items: OrderItem[];
  pizza_count: number;
  total: number;
  mode: OrderMode;
  slot_date?: string | null;
  slot_mins?: number | null;
  notes?: string;
}) {
  const ctx = await getOwnerContext("commandes");
  if (!ctx) return { ok: false as const, error: "Non autorisé." };
  const supabase = await createClient();
  const { data: existing } = await supabase
    .from("pizza_order")
    .select("public_ref")
    .eq("pizzeria_id", ctx.pizzeriaId);
  const ref = nextOrderRef((existing || []).map((o) => o.public_ref));
  const { data: inserted, error } = await supabase.from("pizza_order").insert({
    pizzeria_id: ctx.pizzeriaId,
    public_ref: ref,
    source: input.source,
    client_name: input.client_name || "Client",
    items: input.items,
    pizza_count: input.pizza_count,
    total: input.total,
    mode: input.mode,
    slot_date: input.slot_date ?? null,
    slot_mins: input.slot_mins ?? null,
    // Saisie manuelle par le pizzaiolo : la commande est déjà acceptée,
    // elle démarre donc directement en préparation (pas d'étape « à accepter »).
    status: "en-cours",
    notes: input.notes ?? null,
  }).select("id").single();
  if (error) return { ok: false as const, error: error.message };
  // Une commande prise au téléphone part en cuisine comme les autres : sans
  // son bon, l'équipe au ticket papier ne la verrait jamais.
  await emitOrderEvent(inserted.id, "order.created");
  revalidatePath("/dashboard/commandes");
  return { ok: true as const };
}

/**
 * Réimprime le bon cuisine d'une commande (bon perdu, taché, parti au
 * mauvais poste). Il sort marqué « REIMPRESSION » : la cuisine ne relance pas
 * la commande une seconde fois. Jamais poussé à SumUp.
 */
export async function reprintKitchenTicket(orderId: string) {
  const ctx = await getOwnerContext("commandes");
  if (!ctx) return { ok: false as const, error: "Non autorisé." };
  const svc = createServiceClient();
  const [{ data: row }, { data: pz }] = await Promise.all([
    svc.from("pizza_order").select("*").eq("id", orderId).eq("pizzeria_id", ctx.pizzeriaId).maybeSingle(),
    svc.from("pizzeria").select("pos_print").eq("id", ctx.pizzeriaId).maybeSingle(),
  ]);
  if (!row) return { ok: false as const, error: "Commande introuvable." };
  if (!pz?.pos_print) return { ok: false as const, error: "Active l'impression des bons dans Réglages › Caisse & cuisine." };
  const { error } = await svc.from("order_event").insert({
    pizzeria_id: ctx.pizzeriaId,
    order_id: orderId,
    type: "order.reprint",
    payload: mapOrder(row) as unknown as Json,
    print_status: "pending",
    sumup_status: "skipped",
  });
  if (error) return { ok: false as const, error: error.message };
  return { ok: true as const };
}
