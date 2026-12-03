import { NextRequest, NextResponse } from "next/server";
import { createClient, getSessionUser } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { getMembership } from "@/lib/forneria/staff";
import { ackJob, claimNextJob, jobDoc, jobTitle, releaseJob, sweepPrintQueue, markPrinterSeen } from "@/lib/forneria/print-jobs";
import { docToHtml } from "@/lib/forneria/integrations/ticket-doc";

/**
 * Poste d'impression navigateur : le PC du comptoir, tableau de bord ouvert,
 * imprime les bons sur l'imprimante installée sur la machine — n'importe quelle
 * marque, USB comprise. Il sonde ici toutes les quelques secondes :
 * - GET  ?pizzeriaId= : prend le plus ancien bon en attente et le rend en HTML ;
 * - POST { pizzeriaId, id, printed } : imprimé → confirmé ; raté → remis en file.
 *
 * Réservé aux comptes de l'établissement (patron, salarié, admin) : la file est
 * lue en service role, l'accès se juge ici.
 */
export const dynamic = "force-dynamic";

async function allowed(pizzeriaId: string): Promise<{ posPrint: boolean } | null> {
  if (!pizzeriaId || !(await getSessionUser())) return null;
  const supabase = await createClient();
  const { data: pz } = await supabase.from("pizzeria").select("id, owner_id, pos_print").eq("id", pizzeriaId).maybeSingle();
  if (!pz || !(await getMembership(pz.id, pz.owner_id))) return null;
  return { posPrint: pz.pos_print === true };
}

export async function GET(req: NextRequest) {
  const pizzeriaId = req.nextUrl.searchParams.get("pizzeriaId") || "";
  const access = await allowed(pizzeriaId);
  if (!access) return NextResponse.json({ error: "Non autorisé." }, { status: 403 });
  const svc = createServiceClient();
  // Le poste est là, même impression coupée : le guide de Réglages le voit.
  await markPrinterSeen(svc, pizzeriaId, "navigateur");
  // Impression coupée dans les réglages : le poste reste branché, il attend.
  if (!access.posPrint) return NextResponse.json({ job: null, enabled: false });
  await sweepPrintQueue(svc, pizzeriaId);
  const job = await claimNextJob(svc, pizzeriaId);
  if (!job) return NextResponse.json({ job: null, enabled: true });
  const title = jobTitle(job);
  const html = docToHtml(await jobDoc(svc, pizzeriaId, job), title);
  return NextResponse.json({ job: { id: job.id, title, html }, enabled: true });
}

export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => null)) as { pizzeriaId?: string; id?: string; printed?: boolean } | null;
  const pizzeriaId = body?.pizzeriaId || "";
  if (!(await allowed(pizzeriaId)) || !body?.id) return NextResponse.json({ error: "Non autorisé." }, { status: 403 });
  const svc = createServiceClient();
  if (body.printed === false) await releaseJob(svc, pizzeriaId, body.id);
  else await ackJob(svc, pizzeriaId, body.id);
  return NextResponse.json({ ok: true });
}
