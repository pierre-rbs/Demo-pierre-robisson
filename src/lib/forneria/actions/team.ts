"use server";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getOwnerContext } from "../owner";

export type TeamInput = { name: string; role: string; bio: string; photo_url?: string | null };

async function revalidate(slug: string) {
  revalidatePath("/dashboard/pages");
  revalidatePath(`/${slug}/equipe`);
}

export async function createTeamMember(input: TeamInput) {
  const ctx = await getOwnerContext("pages");
  if (!ctx) return { ok: false as const, error: "Non autorisé." };
  const supabase = await createClient();
  const { error } = await supabase.from("team_member").insert({
    pizzeria_id: ctx.pizzeriaId,
    name: input.name,
    role: input.role,
    bio: input.bio,
    photo_url: input.photo_url ?? null,
    position: Math.floor(Date.now() / 1000),
  });
  if (error) return { ok: false as const, error: error.message };
  await revalidate(ctx.slug);
  return { ok: true as const };
}

export async function updateTeamMember(id: string, patch: Partial<TeamInput>) {
  const ctx = await getOwnerContext("pages");
  if (!ctx) return { ok: false as const, error: "Non autorisé." };
  const supabase = await createClient();
  const { error } = await supabase.from("team_member").update(patch).eq("id", id).eq("pizzeria_id", ctx.pizzeriaId);
  if (error) return { ok: false as const, error: error.message };
  await revalidate(ctx.slug);
  return { ok: true as const };
}

export async function deleteTeamMember(id: string) {
  const ctx = await getOwnerContext("pages");
  if (!ctx) return { ok: false as const, error: "Non autorisé." };
  const supabase = await createClient();
  const { error } = await supabase.from("team_member").delete().eq("id", id).eq("pizzeria_id", ctx.pizzeriaId);
  if (error) return { ok: false as const, error: error.message };
  await revalidate(ctx.slug);
  return { ok: true as const };
}
