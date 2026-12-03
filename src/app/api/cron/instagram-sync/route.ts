import { createServiceClient } from "@/lib/supabase/service";
import { syncInstagramPosts } from "@/lib/forneria/instagram-sync";

/**
 * Cron — synchronisation des feeds Instagram (page « Actualités »).
 *
 * Toutes les 6 h (un feed de pizzeria bouge peu ; ~2 requêtes API par compte
 * et par passage, très loin du rate limit Instagram). Batch trié par ancienneté
 * de synchro : si plus de BATCH pizzerias sont connectées, les suivantes
 * passent au prochain tick. Chaque passage rafraîchit aussi le token long-lived
 * quand il approche de son expiration (60 j) — voir instagram-keys.ts.
 * Protégé par CRON_SECRET (cf. vercel.json).
 */
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const BATCH = 20;

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  const auth = request.headers.get("authorization");
  if (!secret || auth !== `Bearer ${secret}`) {
    return Response.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const svc = createServiceClient();
  const { data, error } = await svc
    .from("pizzeria")
    .select("id")
    .eq("instagram_connected", true)
    .order("instagram_last_sync_at", { ascending: true, nullsFirst: true })
    .limit(BATCH);

  if (error) return Response.json({ ok: false, error: error.message }, { status: 500 });

  const rows = data || [];
  let synced = 0;
  let failed = 0;
  for (const r of rows) {
    const res = await syncInstagramPosts(r.id);
    if (res.ok) synced++;
    else failed++;
  }

  return Response.json({ ok: true, scanned: rows.length, synced, failed, batched: rows.length === BATCH });
}
