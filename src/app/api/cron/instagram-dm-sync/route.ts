import { syncInstagramDms } from "@/lib/forneria/instagram-dm";

/**
 * Cron — la synchro des DM Instagram, toutes les cinq minutes : les réponses
 * des pizzerias démarchées atterrissent dans le journal de leur carte, avec
 * une tâche « répondre dans l'heure » et un email à Pierre. Un seul appel à
 * l'API Meta par passage. Sans compte Meta relié ou sans la permission de
 * messagerie, le passage rend sa raison en 200 : rien à alerter, c'est de la
 * configuration, et le rapport le dit.
 */
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  const auth = request.headers.get("authorization");
  if (!secret || auth !== `Bearer ${secret}`) {
    return Response.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }
  const report = await syncInstagramDms();
  return Response.json(report);
}
