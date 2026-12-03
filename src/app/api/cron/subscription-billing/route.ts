import { runBillingPass } from "@/lib/forneria/subscription-billing";

/**
 * Cron — la passe quotidienne de facturation des abonnements.
 *
 * Prélève les cartes enregistrées dont le mois est dû (fin d'essai, fin de
 * période, nouvelle tentative après refus), fait prendre effet les
 * résiliations, envoie le rappel de fin d'essai, et résout les paiements
 * laissés en suspens sur la page Stancer. Un seul cron pour tous les tenants
 * (cf. vercel.json → crons). Idempotent : relancer la passe ne prélève rien
 * deux fois (subscription-billing.ts).
 *
 * Protégé par CRON_SECRET : Vercel injecte automatiquement le header
 * `Authorization: Bearer <CRON_SECRET>` sur les invocations planifiées.
 */

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  const auth = request.headers.get("authorization");
  if (!secret || auth !== `Bearer ${secret}`) {
    return Response.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }
  try {
    const report = await runBillingPass();
    return Response.json({ ok: true, ...report });
  } catch (e) {
    return Response.json({ ok: false, error: e instanceof Error ? e.message : "billing pass failed" }, { status: 500 });
  }
}
