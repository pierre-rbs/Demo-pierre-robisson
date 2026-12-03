"use server";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getOwnerContext } from "../owner";
import { isGrowthStepId } from "../growth";

/** Coche/décoche une étape de la checklist de mise en place (page Stats). */
export async function setGrowthStep(step: string, done: boolean): Promise<void> {
  if (!isGrowthStepId(step)) return;
  const ctx = await getOwnerContext("owner");
  if (!ctx) return;
  const supabase = await createClient();
  const { data } = await supabase.from("pizzeria").select("growth_checklist").eq("id", ctx.pizzeriaId).single();
  const current = (data?.growth_checklist as Record<string, boolean> | null) ?? {};
  const next = { ...current };
  if (done) next[step] = true;
  else delete next[step];
  await supabase.from("pizzeria").update({ growth_checklist: next }).eq("id", ctx.pizzeriaId);
  revalidatePath("/dashboard/stats");
}
