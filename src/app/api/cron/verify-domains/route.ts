import { revalidatePath } from "next/cache";
import { createServiceClient } from "@/lib/supabase/service";
import { getProjectDomainState, VercelConfigError } from "@/lib/vercel/domains";

/**
 * Cron — re-vérification des domaines personnalisés en attente.
 *
 * Balaye toutes les pizzerias `domain_status = 'pending'` et bascule en `active`
 * celles dont le DNS pointe désormais correctement vers Vercel. Un seul cron
 * couvre tous les tenants (cf. vercel.json → crons).
 *
 * Protégé par CRON_SECRET : Vercel injecte automatiquement le header
 * `Authorization: Bearer <CRON_SECRET>` sur les invocations planifiées.
 */

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// On borne le travail par passe pour garder une exécution courte et prévisible.
const BATCH = 50;

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  const auth = request.headers.get("authorization");
  if (!secret || auth !== `Bearer ${secret}`) {
    return Response.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const supabase = createServiceClient();
  const { data, error } = await supabase
    .from("pizzeria")
    .select("id, slug, custom_domain")
    .eq("domain_status", "pending")
    .not("custom_domain", "is", null)
    .limit(BATCH);

  if (error) {
    return Response.json({ ok: false, error: error.message }, { status: 500 });
  }

  const pending = data || [];
  let activated = 0;
  let stillPending = 0;
  let failed = 0;

  for (const p of pending) {
    const domain = p.custom_domain;
    if (!domain) continue;
    try {
      const state = await getProjectDomainState(domain);
      if (!state.ready) {
        stillPending++;
        continue;
      }
      const { error: upErr } = await supabase
        .from("pizzeria")
        .update({ domain_status: "active" })
        .eq("id", p.id);
      if (upErr) {
        failed++;
        continue;
      }
      activated++;
      revalidatePath("/dashboard", "layout");
      revalidatePath(`/${p.slug}`, "layout");
    } catch (e) {
      // Config Vercel absente : inutile de continuer la passe.
      if (e instanceof VercelConfigError) {
        return Response.json(
          { ok: false, error: "Configuration Vercel manquante (VERCEL_TOKEN / VERCEL_PROJECT_ID)." },
          { status: 503 },
        );
      }
      failed++;
    }
  }

  return Response.json({
    ok: true,
    scanned: pending.length,
    activated,
    stillPending,
    failed,
    batched: pending.length === BATCH,
  });
}
