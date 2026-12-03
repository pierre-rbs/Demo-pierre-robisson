import { createServiceClient } from "@/lib/supabase/service";
import { dispatchOrderToSumup } from "@/lib/forneria/integrations/sumup-dispatch";

/**
 * Cron — relance de la diffusion SumUp.
 *
 * Réinjecte les commandes dont la diffusion SumUp a échoué ou est restée en
 * attente (caisse momentanément injoignable au moment de la commande). On borne
 * à la dernière heure pour ne pas réinjecter d'anciennes commandes, et par lot
 * pour garder une exécution courte. Protégé par CRON_SECRET (cf. vercel.json).
 */
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const BATCH = 50;
const MAX_AGE_MS = 60 * 60 * 1000;

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  const auth = request.headers.get("authorization");
  if (!secret || auth !== `Bearer ${secret}`) {
    return Response.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const svc = createServiceClient();
  const { data, error } = await svc
    .from("order_event")
    .select("order_id")
    .eq("type", "order.created")
    .in("sumup_status", ["pending", "failed"])
    .gt("created_at", new Date(Date.now() - MAX_AGE_MS).toISOString())
    .order("created_at", { ascending: true })
    .limit(BATCH);

  if (error) return Response.json({ ok: false, error: error.message }, { status: 500 });

  const rows = data || [];
  let sent = 0;
  let stillFailing = 0;
  for (const r of rows) {
    // Une création porte toujours sa commande ; seuls les tickets de test et
    // les Z de caisse n'en ont pas, et ils ne vont jamais à SumUp.
    if (!r.order_id) continue;
    const ok = await dispatchOrderToSumup(r.order_id);
    if (ok) sent++;
    else stillFailing++;
  }

  return Response.json({ ok: true, scanned: rows.length, sent, stillFailing, batched: rows.length === BATCH });
}
