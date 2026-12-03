import { revalidatePath } from "next/cache";
import { createServiceClient } from "@/lib/supabase/service";
import { isPartnerConfigured, type StancerOnboardingStatus } from "@/lib/forneria/stancer-partner";
import { advanceStancerOnboarding } from "@/lib/forneria/stancer-onboarding";

/**
 * Cron — suivi des dossiers d'onboarding Stancer (API Partenaire).
 *
 * Balaye les dossiers non terminaux dont le dernier polling date d'au moins
 * une heure et relit leur progression chez Stancer ; au statut « available »,
 * les clés API du marchand sont récupérées et le compte connecté — même si la
 * pizzeria ne rouvre jamais ses réglages. Un seul cron couvre tous les tenants
 * (cf. vercel.json → crons).
 *
 * Protégé par CRON_SECRET : Vercel injecte automatiquement le header
 * `Authorization: Bearer <CRON_SECRET>` sur les invocations planifiées.
 */

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// On borne le travail par passe pour garder une exécution courte et prévisible.
const BATCH = 25;
const RECHECK_AFTER_MS = 60 * 60 * 1000;

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  const auth = request.headers.get("authorization");
  if (!secret || auth !== `Bearer ${secret}`) {
    return Response.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }
  if (!isPartnerConfigured()) {
    return Response.json({ ok: true, skipped: "STANCER_PARTNER_SECRET absent" });
  }

  const svc = createServiceClient();
  const staleBefore = new Date(Date.now() - RECHECK_AFTER_MS).toISOString();
  const { data, error } = await svc
    .from("stancer_onboarding")
    .select("pizzeria_id, company_id, status, pizzeria(slug)")
    .not("status", "in", "(available,deactivate,failed)")
    .or(`last_checked_at.is.null,last_checked_at.lt.${staleBefore}`)
    .limit(BATCH);

  if (error) {
    return Response.json({ ok: false, error: error.message }, { status: 500 });
  }

  const pending = data || [];
  let connected = 0;
  let advanced = 0;
  let failed = 0;

  for (const row of pending) {
    const res = await advanceStancerOnboarding(svc, {
      pizzeria_id: row.pizzeria_id,
      company_id: row.company_id,
      status: row.status as StancerOnboardingStatus,
    });
    if (!res.ok) {
      failed++;
      continue;
    }
    advanced++;
    if (res.connected) {
      connected++;
      revalidatePath("/dashboard", "layout");
      const slug = (row.pizzeria as { slug: string } | null)?.slug;
      if (slug) revalidatePath(`/${slug}`, "layout");
    }
  }

  return Response.json({
    ok: true,
    scanned: pending.length,
    advanced,
    connected,
    failed,
    batched: pending.length === BATCH,
  });
}
