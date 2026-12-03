"use server";
/**
 * Forneria — gestion de la connexion caisse SumUp POS Pro (back-office).
 * La connexion elle-même se fait par OAuth (routes /api/pos/sumup/*). Ici on
 * gère la déconnexion : on oublie les tokens et on coupe l'injection.
 */
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getOwnerContext } from "../owner";

type Result = { ok: true } | { ok: false; error: string };

export async function disconnectSumup(): Promise<Result> {
  const ctx = await getOwnerContext("owner");
  if (!ctx) return { ok: false, error: "Non autorisé." };
  const supabase = await createClient();
  const { error: secErr } = await supabase
    .from("pizzeria_secrets")
    .update({ sumup_access_token_enc: null, sumup_refresh_token_enc: null, sumup_token_expires_at: null })
    .eq("pizzeria_id", ctx.pizzeriaId);
  if (secErr) return { ok: false, error: secErr.message };
  const { error } = await supabase
    .from("pizzeria")
    .update({ sumup_connected: false, sumup_store_id: null, sumup_location_id: null })
    .eq("id", ctx.pizzeriaId);
  if (error) return { ok: false, error: error.message };
  revalidatePath("/dashboard/reglages");
  return { ok: true };
}
