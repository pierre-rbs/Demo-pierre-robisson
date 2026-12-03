import { createServiceClient } from "@/lib/supabase/service";
import { getPosApiKey } from "@/lib/forneria/pos-keys";
import { ackJob, getJob, jobDoc, peekNextJob, sweepPrintQueue, markPrinterSeen } from "@/lib/forneria/print-jobs";
import { docToPlain } from "@/lib/forneria/integrations/ticket-doc";

/**
 * Endpoint d'impression CloudPRNT (Star).
 *
 * L'imprimante de la pizzeria interroge cette URL en boucle (URL fixe collée
 * dans sa configuration, jeton d'accès en query `?key=`). On lui sert le plus
 * ancien ticket en attente issu du journal `order_event` (file commune à toutes
 * les façons d'imprimer : print-jobs.ts).
 *
 * Protocole CloudPRNT :
 *  - POST   : sondage → { jobReady, mediaTypes, jobToken }
 *  - GET     : récupération du job ?token=<id> → corps text/plain (le ticket)
 *  - DELETE  : confirmation d'impression ?token=<id> → on marque le job « acked »
 *
 * Tout passe par le service client (service_role) : la table order_event est en
 * RLS owner-only, et l'imprimante n'est pas un utilisateur authentifié.
 */

export const dynamic = "force-dynamic";

async function authorize(pizzeriaId: string, req: Request): Promise<boolean> {
  const url = new URL(req.url);
  const key = url.searchParams.get("key");
  if (!key) return false;
  const expected = await getPosApiKey(pizzeriaId);
  return !!expected && key === expected;
}

// POST — sondage : y a-t-il un ticket à imprimer ?
export async function POST(req: Request, { params }: { params: Promise<{ pizzeriaId: string }> }) {
  const { pizzeriaId } = await params;
  if (!(await authorize(pizzeriaId, req))) {
    return Response.json({ jobReady: false }, { status: 401 });
  }
  const svc = createServiceClient();

  // Auto-rattrapage, exécuté quand l'imprimante est joignable (elle sonde).
  await sweepPrintQueue(svc, pizzeriaId);
  await markPrinterSeen(svc, pizzeriaId, "star");
  const data = await peekNextJob(svc, pizzeriaId);
  if (!data) return Response.json({ jobReady: false });
  return Response.json({ jobReady: true, mediaTypes: ["text/plain"], jobToken: data.id });
}

// GET — récupération du ticket désigné par le jeton de job.
export async function GET(req: Request, { params }: { params: Promise<{ pizzeriaId: string }> }) {
  const { pizzeriaId } = await params;
  if (!(await authorize(pizzeriaId, req))) {
    return new Response("Unauthorized", { status: 401 });
  }
  const token = new URL(req.url).searchParams.get("token");
  if (!token) return new Response("Missing token", { status: 400 });

  const svc = createServiceClient();
  const ev = await getJob(svc, pizzeriaId, token);
  if (!ev) return new Response("Not found", { status: 404 });
  // text/plain : les tailles du document s'y perdent, le contenu reste.
  const ticket = docToPlain(await jobDoc(svc, pizzeriaId, ev));

  // Job remis à l'imprimante : on le sort de la file (confirmé via DELETE ensuite).
  if (ev.print_status === "pending") {
    await svc.from("order_event").update({ print_status: "sent" }).eq("id", ev.id);
  }

  return new Response(ticket, {
    status: 200,
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
}

// DELETE — l'imprimante confirme l'impression du job.
export async function DELETE(req: Request, { params }: { params: Promise<{ pizzeriaId: string }> }) {
  const { pizzeriaId } = await params;
  if (!(await authorize(pizzeriaId, req))) {
    return new Response("Unauthorized", { status: 401 });
  }
  const token = new URL(req.url).searchParams.get("token");
  if (!token) return new Response("Missing token", { status: 400 });

  await ackJob(createServiceClient(), pizzeriaId, token);

  return new Response("OK", { status: 200 });
}
