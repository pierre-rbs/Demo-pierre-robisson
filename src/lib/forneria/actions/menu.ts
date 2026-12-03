"use server";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getOwnerContext } from "../owner";
import { markTourStep } from "../onboarding-tour-server";
import { normalizeAllergens, type AllergenKey } from "../allergens";
import { applyAllergensConvention, applyMenuConventions, defaultView3d, type MenuItemInput } from "../menu-conventions";
import { getPostHogClient } from "@/lib/posthog-server";

export type { MenuItemInput } from "../menu-conventions";

async function revalidate(slug: string) {
  revalidatePath("/dashboard/menu");
  revalidatePath(`/${slug}`);
}

export async function createMenuItem(rawInput: MenuItemInput) {
  const ctx = await getOwnerContext("menu");
  if (!ctx) return { ok: false as const, error: "Non autorisé." };
  const checked = applyMenuConventions(rawInput);
  if ("error" in checked) return { ok: false as const, error: checked.error };
  const input = applyAllergensConvention(checked, ctx.cuisine, true);
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("menu_item")
    .insert({
      pizzeria_id: ctx.pizzeriaId,
      name: input.name,
      type: input.type,
      ingredients: input.ingredients,
      price: input.price,
      was: input.was ?? null,
      sizes: input.sizes ?? [],
      applies_to: input.applies_to ?? null,
      // 'immediat' par défaut : le cas de l'immense majorité d'une carte. Se
      // tromper dans ce sens fait payer 10 % au lieu de 5,5 % sur une canette
      // emportée — on donne à l'État, on ne lui prend rien. Le défaut inverse
      // créerait une sous-déclaration silencieuse.
      vat_category: input.vat_category ?? "immediat",
      badges: input.badges ?? [],
      image_url: input.image_url ?? null,
      source_image_path: input.source_image_path ?? null,
      uploaded_image_url: input.uploaded_image_url ?? null,
      dispo: input.dispo,
      special_from: input.special_from ?? null,
      special_until: input.special_until ?? null,
      // Vue 3D active par défaut (dessinée, elle ne coûte rien) : pizzas, burgers et salades la montrent.
      view3d_enabled: input.view3d_enabled ?? defaultView3d(input.type),
      allergens: input.allergens ?? [],
      allergens_confirmed_at: input.allergens_confirmed_at ?? null,
      position: Math.floor(Date.now() / 1000),
    })
    .select("id")
    .single();
  if (error) return { ok: false as const, error: error.message };
  await markTourStep(ctx, "item_created");
  const posthog = getPostHogClient();
  posthog.capture({
    distinctId: ctx.userId,
    event: "menu_item_saved",
    properties: {
      action: "created",
      item_type: input.type,
      is_special: !!input.special_from,
      allergens_confirmed: input.allergens_confirmed_at != null,
      allergens_count: input.allergens?.length ?? 0,
      pizzeria_id: ctx.pizzeriaId,
    },
  });
  await posthog.flush();
  await revalidate(ctx.slug);
  return { ok: true as const, id: data.id };
}

export async function updateMenuItem(id: string, rawPatch: Partial<MenuItemInput>) {
  const ctx = await getOwnerContext("menu");
  if (!ctx) return { ok: false as const, error: "Non autorisé." };
  const patch = applyMenuConventions(rawPatch);
  if ("error" in patch) return { ok: false as const, error: patch.error };
  const row = applyAllergensConvention(patch, ctx.cuisine, false);
  const supabase = await createClient();
  const { error } = await supabase.from("menu_item").update(row).eq("id", id).eq("pizzeria_id", ctx.pizzeriaId);
  if (error) return { ok: false as const, error: error.message };
  const posthog = getPostHogClient();
  posthog.capture({
    distinctId: ctx.userId,
    event: "menu_item_saved",
    properties: {
      action: "updated",
      item_type: rawPatch.type,
      ...("allergens_confirmed" in rawPatch ? { allergens_confirmed: rawPatch.allergens_confirmed === true, allergens_count: row.allergens?.length ?? 0 } : {}),
      pizzeria_id: ctx.pizzeriaId,
    },
  });
  await posthog.flush();
  await revalidate(ctx.slug);
  return { ok: true as const };
}

/**
 * Relecture d'un article depuis la modale « Allergènes à confirmer » : la
 * liste relue est écrite et datée en un geste, sans passer par la fiche.
 */
export async function confirmMenuItemAllergens(id: string, allergens: AllergenKey[]) {
  const ctx = await getOwnerContext("menu");
  if (!ctx) return { ok: false as const, error: "Non autorisé." };
  const list = normalizeAllergens(allergens);
  const supabase = await createClient();
  const { error } = await supabase
    .from("menu_item")
    .update({ allergens: list, allergens_confirmed_at: new Date().toISOString() })
    .eq("id", id)
    .eq("pizzeria_id", ctx.pizzeriaId);
  if (error) return { ok: false as const, error: error.message };
  const posthog = getPostHogClient();
  posthog.capture({
    distinctId: ctx.userId,
    event: "menu_item_allergens_confirmed",
    properties: { source: "review", allergens_count: list.length, pizzeria_id: ctx.pizzeriaId },
  });
  await posthog.flush();
  await revalidate(ctx.slug);
  return { ok: true as const };
}

/**
 * Dispo / épuisé. Couper un article en rupture se fait aussi depuis la page du
 * standard téléphonique : la section « standard » suffit (la policy menu_write
 * l'admet), sans ouvrir le reste de l'édition de la carte. Le standard relit
 * `dispo` à l'appel suivant, la vitrine à la prochaine requête.
 */
export async function toggleMenuItem(id: string, dispo: boolean) {
  const ctx = await getOwnerContext({ any: ["menu", "standard"] });
  if (!ctx) return { ok: false as const, error: "Non autorisé." };
  const supabase = await createClient();
  const { error } = await supabase.from("menu_item").update({ dispo }).eq("id", id).eq("pizzeria_id", ctx.pizzeriaId);
  if (error) return { ok: false as const, error: error.message };
  await revalidate(ctx.slug);
  revalidatePath("/dashboard/standard");
  return { ok: true as const };
}

/**
 * Réordonnancement d'un groupe de la carte (drag & drop) : réécrit
 * position = index pour les ids fournis. Les positions ne sont comparées
 * qu'à l'intérieur d'un type (dashboard et vitrine regroupent d'abord),
 * donc réindexer un seul groupe en 0..n-1 suffit — un article créé ensuite
 * (position = epoch secondes) arrive naturellement en fin de groupe.
 */
export async function reorderMenuItems(orderedIds: string[]) {
  const ctx = await getOwnerContext("menu");
  if (!ctx) return { ok: false as const, error: "Non autorisé." };
  const supabase = await createClient();
  const results = await Promise.all(
    orderedIds.map((id, i) =>
      supabase.from("menu_item").update({ position: i }).eq("id", id).eq("pizzeria_id", ctx.pizzeriaId),
    ),
  );
  const failed = results.find((r) => r.error);
  if (failed?.error) return { ok: false as const, error: failed.error.message };
  await revalidate(ctx.slug);
  return { ok: true as const };
}

/**
 * Point focal de l'image (en % de largeur/hauteur, 50/50 = centre) : le point
 * de la photo à garder visible quand elle est recadrée sur la vitrine.
 */
export async function setMenuItemImageFocus(id: string, x: number, y: number) {
  const ctx = await getOwnerContext("menu");
  if (!ctx) return { ok: false as const, error: "Non autorisé." };
  const clamp = (v: number) => Math.min(100, Math.max(0, Math.round(v)));
  const supabase = await createClient();
  const { error } = await supabase
    .from("menu_item")
    .update({ image_focus_x: clamp(x), image_focus_y: clamp(y) })
    .eq("id", id)
    .eq("pizzeria_id", ctx.pizzeriaId);
  if (error) return { ok: false as const, error: error.message };
  await revalidate(ctx.slug);
  return { ok: true as const };
}

export async function deleteMenuItem(id: string) {
  const ctx = await getOwnerContext("menu");
  if (!ctx) return { ok: false as const, error: "Non autorisé." };
  const supabase = await createClient();
  const { error } = await supabase.from("menu_item").delete().eq("id", id).eq("pizzeria_id", ctx.pizzeriaId);
  if (error) return { ok: false as const, error: error.message };
  await revalidate(ctx.slug);
  return { ok: true as const };
}
