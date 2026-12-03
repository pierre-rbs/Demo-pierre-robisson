/**
 * Forneria — synchro de l'agent ElevenLabs partagé (admin plateforme).
 *
 * POST, réservé à un admin connecté OU au porteur de CRON_SECRET (pour la
 * ligne de commande : `curl -X POST …/api/platform/standard/sync -H
 * "Authorization: Bearer $CRON_SECRET"`). Rend le rapport ligne par ligne.
 */
import { createClient } from "@/lib/supabase/server";
import { isPlatformAdminEmail } from "@/lib/forneria/platform-admin";
import { syncStandardAgent } from "@/lib/forneria/standard/agent-sync";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(request: Request) {
  const secret = process.env.CRON_SECRET;
  const auth = request.headers.get("authorization");
  let allowed = !!secret && auth === `Bearer ${secret}`;
  if (!allowed) {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    allowed = !!user && isPlatformAdminEmail(user.email);
  }
  if (!allowed) return Response.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  const report = await syncStandardAgent();
  return Response.json(report, { status: report.ok ? 200 : 502 });
}
