import { runCaissePass } from "@/lib/forneria/caisse/accounting-server";

/**
 * Cron — la passe quotidienne de la caisse, au petit matin : clôture les
 * journées passées restées ouvertes (31 jours en arrière), le mois et l'année
 * écoulés, puis envoie le mois clôturé aux comptables qui l'ont demandé.
 * Idempotente : une période ne se clôture qu'une fois (contrainte en base), un
 * mois ne s'envoie qu'une fois (pizzeria.accountant_last_sent).
 *
 * Protégé par CRON_SECRET : Vercel injecte `Authorization: Bearer <CRON_SECRET>`.
 */
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return Response.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }
  try {
    const report = await runCaissePass();
    return Response.json({ ok: true, ...report });
  } catch (e) {
    return Response.json({ ok: false, error: e instanceof Error ? e.message : "caisse pass failed" }, { status: 500 });
  }
}
