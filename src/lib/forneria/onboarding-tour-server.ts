import "server-only";
/**
 * Forneria — tuto « Bien démarrer » : écritures de la progression.
 *
 * `startTour` pose la colonne au moment où un pizzaiolo « réel » obtient sa
 * pizzeria (transfert d'invitation QR ou création self-serve) — en service
 * role, comme le transfert lui-même. `markTourStep` coche une étape depuis les
 * server actions métier, via le client user (policy update owner existante) ;
 * best-effort : un échec du tuto ne doit jamais faire échouer l'action métier.
 */
import { createClient } from "@/lib/supabase/server";
import type { createServiceClient } from "@/lib/supabase/service";
import { getPostHogClient } from "@/lib/posthog-server";
import { isTourActive, withStepDone } from "./onboarding-tour";
import type { OnboardingTour, OnboardingTourStep } from "./types";

/**
 * Démarre le tuto (colonne posée seulement si elle est encore nulle : un
 * re-claim ne remet pas la progression à zéro). `force` écrase un tour
 * existant — cas du transfert de propriété entre pizzaiolos : la pizzeria a
 * déjà vécu son tuto, mais le repreneur, lui, découvre le dashboard.
 */
export async function startTour(
  service: ReturnType<typeof createServiceClient>,
  pizzeriaId: string,
  source: OnboardingTour["source"],
  userId: string,
  opts?: { force?: boolean },
): Promise<void> {
  try {
    const tour: OnboardingTour = {
      started_at: new Date().toISOString(),
      source,
      dismissed_at: null,
      completed_at: null,
      steps: {},
    };
    let query = service.from("pizzeria").update({ onboarding_tour: tour }).eq("id", pizzeriaId);
    if (!opts?.force) query = query.is("onboarding_tour", null);
    const { error } = await query;
    if (error) throw error;
    const posthog = getPostHogClient();
    posthog.capture({
      distinctId: userId,
      event: "onboarding_tour_started",
      properties: { pizzeria_id: pizzeriaId, source },
    });
    await posthog.flush();
  } catch (e) {
    console.warn("[onboarding-tour] démarrage du tuto échoué", e);
  }
}

/** Coche une étape si le tuto est actif — no-op silencieux sinon. */
export async function markTourStep(
  ctx: { userId: string; pizzeriaId: string },
  step: OnboardingTourStep,
): Promise<void> {
  try {
    const supabase = await createClient();
    const { data: row } = await supabase
      .from("pizzeria")
      .select("onboarding_tour")
      .eq("id", ctx.pizzeriaId)
      .maybeSingle();
    const tour = (row?.onboarding_tour as OnboardingTour | null) ?? null;
    if (!isTourActive(tour) || tour.steps[step]) return;

    const now = new Date().toISOString();
    const next = withStepDone(tour, step, now);
    const { error } = await supabase.from("pizzeria").update({ onboarding_tour: next }).eq("id", ctx.pizzeriaId);
    if (error) throw error;

    const posthog = getPostHogClient();
    posthog.capture({
      distinctId: ctx.userId,
      event: "onboarding_step_completed",
      properties: { pizzeria_id: ctx.pizzeriaId, step, source: tour.source },
    });
    if (next.completed_at) {
      posthog.capture({
        distinctId: ctx.userId,
        event: "onboarding_tour_completed",
        properties: {
          pizzeria_id: ctx.pizzeriaId,
          source: tour.source,
          duration_seconds: Math.round((Date.parse(now) - Date.parse(tour.started_at)) / 1000),
        },
      });
    }
    await posthog.flush();
  } catch (e) {
    console.warn("[onboarding-tour] étape non enregistrée", step, e);
  }
}
