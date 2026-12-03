"use server";
/**
 * Forneria — les gestes de la caisse, côté serveur.
 *
 * Tout ce qui touche au registre passe par ici, derrière `getOwnerContext` :
 * l'écran n'a jamais la main sur la pizzeria qu'il encaisse, il encaisse la
 * sienne. L'appelant est l'écran Commandes — il n'y a pas de caisse à part. Rien dans ce fichier ne modifie une écriture — annuler, c'est écrire
 * une annulation ; réimprimer, c'est mettre un duplicata en file.
 */
import { revalidatePath } from "next/cache";
import { getOwnerContext } from "../owner";
import { createServiceClient } from "@/lib/supabase/service";
import { cancelCashEntry } from "../caisse/entries";
import { closeDay } from "../caisse/closure";
import { printClosureTicket } from "../caisse/accounting-server";
import { queueClientReceipt } from "../caisse/receipt";
import { recordCounterSale, type CounterSaleInput } from "../caisse/sale";

// L'opérateur n'est PAS dans ce que l'écran envoie : c'est la session qui dit
// qui encaisse. Un poste laissé ouvert ne doit pas pouvoir signer au nom d'un
// autre — le journal de caisse doit désigner quelqu'un, pas n'importe qui.
type Input = Omit<CounterSaleInput, "pizzeriaId" | "operator">;

/** Encaisse un ticket au comptoir. */
export async function counterSale(input: Input) {
  const ctx = await getOwnerContext("commandes");
  if (!ctx) return { ok: false as const, error: "Non autorisé." };
  const res = await recordCounterSale({ ...input, pizzeriaId: ctx.pizzeriaId, operator: ctx.operator });
  if (!res.ok) return { ok: false as const, error: res.error };
  revalidatePath("/dashboard/commandes");
  return { ok: true as const, sale: res.data };
}

/**
 * Annule un ticket : écriture d'annulation au registre, commande passée en
 * annulée et remboursée, ticket d'annulation à l'impression.
 */
export async function cancelCashTicket(entryId: string, motif: string) {
  const ctx = await getOwnerContext("commandes");
  if (!ctx) return { ok: false as const, error: "Non autorisé." };
  if (!motif.trim()) return { ok: false as const, error: "Un motif d'annulation est obligatoire." };

  const svc = createServiceClient();
  const { data: src } = await svc
    .from("cash_entry")
    .select("id, order_id")
    .eq("id", entryId)
    .eq("pizzeria_id", ctx.pizzeriaId)
    .maybeSingle();
  if (!src) return { ok: false as const, error: "Ticket introuvable." };

  const res = await cancelCashEntry({ pizzeriaId: ctx.pizzeriaId, entryId, motif: motif.trim(), operator: ctx.operator });
  if (!res.ok) return { ok: false as const, error: res.error };

  if (src.order_id) {
    await svc
      .from("pizza_order")
      .update({ status: "annulee", payment_status: "refunded" })
      .eq("id", src.order_id)
      .eq("pizzeria_id", ctx.pizzeriaId);
    await queueClientReceipt({
      pizzeriaId: ctx.pizzeriaId,
      entryId: res.data.id,
      orderId: src.order_id,
    });
  }
  revalidatePath("/dashboard/commandes");
  return { ok: true as const };
}

/**
 * Réimprime un ticket. Le duplicata se voit sur le papier et au journal.
 * Le texte revient toujours : sans imprimante branchée (`queued: false`),
 * c'est l'écran qui sort le document par la boîte d'impression du navigateur.
 */
export async function reprintReceipt(entryId: string) {
  const ctx = await getOwnerContext("commandes");
  if (!ctx) return { ok: false as const, error: "Non autorisé." };
  const svc = createServiceClient();
  const { data: entry } = await svc
    .from("cash_entry")
    .select("id, order_id")
    .eq("id", entryId)
    .eq("pizzeria_id", ctx.pizzeriaId)
    .maybeSingle();
  if (!entry?.order_id) return { ok: false as const, error: "Ticket introuvable." };

  const res = await queueClientReceipt({
    pizzeriaId: ctx.pizzeriaId,
    entryId: entry.id,
    orderId: entry.order_id,
    duplicate: true,
    operator: ctx.operator,
  });
  if (!res.ok) return { ok: false as const, error: res.error };
  return { ok: true as const, queued: res.data.queued, text: res.data.text };
}

/** Clôture la journée en cours (le « Z »). */
export async function closeCashDay(dateKey?: string) {
  const ctx = await getOwnerContext("commandes");
  if (!ctx) return { ok: false as const, error: "Non autorisé." };
  const res = await closeDay({ pizzeriaId: ctx.pizzeriaId, dateKey, operator: ctx.operator });
  if (!res.ok) return { ok: false as const, error: res.error };
  // Le Z sort à la clôture, comme sur une caisse : sur l'imprimante si elle est
  // reliée (best-effort — la clôture, elle, est faite et scellée).
  const printed = await printClosureTicket(ctx.pizzeriaId, res.data.id, { operator: ctx.operator });
  revalidatePath("/dashboard/commandes");
  return { ok: true as const, closure: res.data, zQueued: printed.ok && printed.data.queued };
}

/**
 * Réimprime le Z d'une clôture (duplicata, journalisé). Sans imprimante, le
 * texte revient à l'écran, qui le sort par le navigateur.
 */
export async function reprintCashClosure(closureId: string) {
  const ctx = await getOwnerContext({ any: ["commandes", "compta"] });
  if (!ctx) return { ok: false as const, error: "Non autorisé." };
  const res = await printClosureTicket(ctx.pizzeriaId, closureId, { duplicate: true, operator: ctx.operator });
  if (!res.ok) return { ok: false as const, error: res.error };
  return { ok: true as const, queued: res.data.queued, text: res.data.text };
}
