import "server-only";
/**
 * Forneria — avancement d'un dossier d'onboarding Stancer (API Partenaire).
 *
 * Logique partagée entre la server action « Actualiser » du back-office et le
 * cron de suivi : on relit la progression du dossier chez Stancer, on met la
 * ligne `stancer_onboarding` à jour, et quand le dossier est prêt on récupère
 * les clés API du marchand pour les stocker chiffrées (pizzeria_secrets) —
 * exactement ce que faisait la pizzeria à la main en collant ses clés.
 *
 * Idempotence : le statut « available » n'est écrit en base qu'une fois les
 * clés stockées et `stancer_connected` posé (available = terminal pour le
 * cron). Si Stancer annonce le dossier prêt mais que la récupération des clés
 * échoue, la ligne garde son statut précédent et sera retentée à la passe
 * suivante.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/supabase";
import { encryptSecret } from "./crypto";
import { getMerchantKeys, getRegistrationProgress, type StancerOnboardingStatus } from "./stancer-partner";

export type OnboardingRow = {
  pizzeria_id: string;
  company_id: string;
  status: StancerOnboardingStatus;
};

export type AdvanceResult =
  | { ok: true; status: StancerOnboardingStatus; connected: boolean }
  | { ok: false; error: string };

/** Relit la progression chez Stancer et connecte le compte si le dossier est prêt. */
export async function advanceStancerOnboarding(
  svc: SupabaseClient<Database>,
  row: OnboardingRow,
): Promise<AdvanceResult> {
  const touch = { last_checked_at: new Date().toISOString() };

  // Déjà connecté lors d'une passe précédente : rien à faire.
  if (row.status === "available") return { ok: true, status: "available", connected: true };

  const progress = await getRegistrationProgress(row.company_id);
  if (!progress.ok) {
    await svc.from("stancer_onboarding").update(touch).eq("pizzeria_id", row.pizzeria_id);
    return { ok: false, error: progress.error };
  }

  if (progress.status !== "available") {
    await svc
      .from("stancer_onboarding")
      .update({ ...touch, status: progress.status })
      .eq("pizzeria_id", row.pizzeria_id);
    return { ok: true, status: progress.status, connected: false };
  }

  // Dossier prêt : les clés API du marchand sont activées → on les récupère
  // et on les stocke comme le faisait connectStancer (collage manuel).
  const keys = await getMerchantKeys(row.company_id);
  if (!keys.ok) {
    await svc.from("stancer_onboarding").update(touch).eq("pizzeria_id", row.pizzeria_id);
    return { ok: false, error: keys.error };
  }

  // Le préfixe des clés fait foi (sandbox partenaire → clés de test).
  const mode = keys.publicKey.startsWith("ptest_") ? "test" : "live";

  const { error: secErr } = await svc.from("pizzeria_secrets").upsert(
    {
      pizzeria_id: row.pizzeria_id,
      stancer_public_key: keys.publicKey,
      stancer_secret_key_enc: encryptSecret(keys.secretKey),
    },
    { onConflict: "pizzeria_id" },
  );
  if (secErr) return { ok: false, error: secErr.message };

  const { error } = await svc
    .from("pizzeria")
    .update({ stancer_connected: true, stancer_mode: mode })
    .eq("id", row.pizzeria_id);
  if (error) return { ok: false, error: error.message };

  await svc
    .from("stancer_onboarding")
    .update({ ...touch, status: "available" })
    .eq("pizzeria_id", row.pizzeria_id);

  return { ok: true, status: "available", connected: true };
}
