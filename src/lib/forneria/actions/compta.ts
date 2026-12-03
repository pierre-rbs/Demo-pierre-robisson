"use server";
/**
 * Forneria — la section Compta : l'email du comptable, l'envoi automatique, et
 * l'envoi d'un mois à la demande. Section « compta » : le patron l'a d'office,
 * un salarié seulement si elle lui est cochée.
 */
import { revalidatePath } from "next/cache";
import { createServiceClient } from "@/lib/supabase/service";
import { getOwnerContext } from "../owner";
import { sendAccountantExport } from "../caisse/accounting-server";

type Result = { ok: true } | { ok: false; error: string };

export async function saveAccountantSettings(input: { email: string; auto: boolean }): Promise<Result> {
  const ctx = await getOwnerContext("compta");
  if (!ctx) return { ok: false, error: "Non autorisé." };
  const email = input.email.trim().toLowerCase();
  if (email && !/^\S+@\S+\.\S+$/.test(email)) return { ok: false, error: "Email invalide." };
  if (input.auto && !email) return { ok: false, error: "Renseigne l'email du comptable pour l'envoi automatique." };
  const { error } = await createServiceClient()
    .from("pizzeria")
    .update({ accountant_email: email, accountant_auto: input.auto && !!email })
    .eq("id", ctx.pizzeriaId);
  if (error) return { ok: false, error: error.message };
  revalidatePath("/dashboard/compta");
  return { ok: true };
}

/** Envoie tout de suite un mois (« 2026-09 ») au comptable — clôturé d'abord s'il est terminé. */
export async function sendMonthToAccountant(label: string): Promise<{ ok: true; to: string } | { ok: false; error: string }> {
  const ctx = await getOwnerContext("compta");
  if (!ctx) return { ok: false, error: "Non autorisé." };
  if (!/^\d{4}-\d{2}$/.test(label)) return { ok: false, error: "Mois invalide." };
  const res = await sendAccountantExport(ctx.pizzeriaId, label, { operator: ctx.operator });
  if (!res.ok) return res;
  revalidatePath("/dashboard/compta");
  return { ok: true, to: res.data.to };
}
