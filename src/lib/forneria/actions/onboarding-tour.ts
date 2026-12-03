"use server";
/**
 * Forneria — tuto « Bien démarrer » : actions appelées depuis le dashboard.
 * `completeTourStep` ne sert qu'aux étapes sans action métier (la visite de la
 * carte) ; les autres sont cochées par les server actions elles-mêmes.
 */
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getOwnerContext } from "../owner";
import { markTourStep } from "../onboarding-tour-server";
import { countDoneSteps } from "../onboarding-tour";
import type { OnboardingTour, OnboardingTourStep } from "../types";
import { getPostHogClient } from "@/lib/posthog-server";

export async function completeTourStep(step: OnboardingTourStep): Promise<void> {
  const ctx = await getOwnerContext("owner");
  if (!ctx) return;
  await markTourStep(ctx, step);
  revalidatePath("/dashboard", "layout");
}

async function readTour(pizzeriaId: string): Promise<OnboardingTour | null> {
  const supabase = await createClient();
  const { data } = await supabase.from("pizzeria").select("onboarding_tour").eq("id", pizzeriaId).maybeSingle();
  return (data?.onboarding_tour as OnboardingTour | null) ?? null;
}

/** Masque le guide (progression conservée — « Revoir le guide » le fait revenir). */
export async function dismissTour(): Promise<void> {
  const ctx = await getOwnerContext("owner");
  if (!ctx) return;
  const tour = await readTour(ctx.pizzeriaId);
  if (!tour || tour.dismissed_at) return;
  const supabase = await createClient();
  const { error } = await supabase
    .from("pizzeria")
    .update({ onboarding_tour: { ...tour, dismissed_at: new Date().toISOString() } })
    .eq("id", ctx.pizzeriaId);
  if (error) return;
  const posthog = getPostHogClient();
  posthog.capture({
    distinctId: ctx.userId,
    event: "onboarding_tour_dismissed",
    properties: { pizzeria_id: ctx.pizzeriaId, source: tour.source, steps_done: countDoneSteps(tour) },
  });
  await posthog.flush();
  revalidatePath("/dashboard", "layout");
}

/**
 * Réinitialise le guide depuis les réglages : progression remise à zéro et
 * chrono redémarré. Un compte qui n'a jamais eu de tuto (colonne nulle —
 * antérieur à la fonctionnalité) en reçoit un, source self_serve.
 */
export async function resetTour(): Promise<void> {
  const ctx = await getOwnerContext("owner");
  if (!ctx) return;
  const previous = await readTour(ctx.pizzeriaId);
  const tour: OnboardingTour = {
    started_at: new Date().toISOString(),
    source: previous?.source ?? "self_serve",
    dismissed_at: null,
    completed_at: null,
    steps: {},
  };
  const supabase = await createClient();
  const { error } = await supabase.from("pizzeria").update({ onboarding_tour: tour }).eq("id", ctx.pizzeriaId);
  if (error) return;
  const posthog = getPostHogClient();
  posthog.capture({
    distinctId: ctx.userId,
    event: "onboarding_tour_reset",
    properties: { pizzeria_id: ctx.pizzeriaId, source: tour.source, steps_done_before: previous ? countDoneSteps(previous) : 0 },
  });
  await posthog.flush();
  revalidatePath("/dashboard", "layout");
}

/** Fait revenir le guide masqué ou terminé (les étapes cochées le restent). */
export async function restartTour(): Promise<void> {
  const ctx = await getOwnerContext("owner");
  if (!ctx) return;
  const tour = await readTour(ctx.pizzeriaId);
  if (!tour) return;
  const supabase = await createClient();
  const { error } = await supabase
    .from("pizzeria")
    .update({ onboarding_tour: { ...tour, dismissed_at: null, completed_at: null } })
    .eq("id", ctx.pizzeriaId);
  if (error) return;
  const posthog = getPostHogClient();
  posthog.capture({
    distinctId: ctx.userId,
    event: "onboarding_tour_restarted",
    properties: { pizzeria_id: ctx.pizzeriaId, source: tour.source, steps_done: countDoneSteps(tour) },
  });
  await posthog.flush();
  revalidatePath("/dashboard", "layout");
}
