import { createServiceClient } from "@/lib/supabase/service";
import { getPosApiKey } from "@/lib/forneria/pos-keys";
import { ackJob, claimNextJob, jobDoc, releaseJob, sweepPrintQueue, markPrinterSeen } from "@/lib/forneria/print-jobs";
import { docToEposXml } from "@/lib/forneria/integrations/ticket-doc";

/**
 * Endpoint d'impression Epson « Server Direct Print » — l'équivalent Epson de
 * CloudPRNT, sur les modèles réseau qui le proposent (TM-m30II/III, TM-T88VI/VII,
 * TM-i…). L'imprimante poste ici en boucle (URL collée dans sa page de
 * configuration, jeton en query `?key=`), en formulaire :
 *  - ConnectionType=GetRequest : « as-tu un ticket ? » → PrintRequestInfo (XML
 *    ePOS-Print) avec le plus ancien bon en attente, ou une réponse vide ;
 *  - ConnectionType=SetResponse : le résultat (ResponseFile) → imprimé, le bon
 *    est confirmé ; échec, il repart en file.
 * Même file que CloudPRNT et le poste navigateur (print-jobs.ts).
 */
export const dynamic = "force-dynamic";

const xml = (body: string) => new Response(body, { status: 200, headers: { "Content-Type": "text/xml; charset=utf-8" } });

export async function POST(req: Request, { params }: { params: Promise<{ pizzeriaId: string }> }) {
  const { pizzeriaId } = await params;
  const key = new URL(req.url).searchParams.get("key");
  const expected = key ? await getPosApiKey(pizzeriaId) : null;
  if (!key || !expected || key !== expected) return new Response("Unauthorized", { status: 401 });

  const form = new URLSearchParams(await req.text());
  const svc = createServiceClient();

  if (form.get("ConnectionType") === "SetResponse") {
    const response = form.get("ResponseFile") || "";
    const jobId = /<printjobid>([^<]+)<\/printjobid>/.exec(response)?.[1];
    if (jobId) {
      if (/success="true"/.test(response)) await ackJob(svc, pizzeriaId, jobId);
      else await releaseJob(svc, pizzeriaId, jobId);
    }
    return xml("");
  }

  // GetRequest : auto-rattrapage, puis le plus ancien bon en attente.
  await sweepPrintQueue(svc, pizzeriaId);
  await markPrinterSeen(svc, pizzeriaId, "epson");
  const job = await claimNextJob(svc, pizzeriaId);
  if (!job) return xml("");
  const epos = docToEposXml(await jobDoc(svc, pizzeriaId, job));
  return xml(
    `<?xml version="1.0" encoding="utf-8"?><PrintRequestInfo Version="2.00"><ePOSPrint><Parameter><devid>local_printer</devid><timeout>10000</timeout><printjobid>${job.id}</printjobid></Parameter><PrintData>${epos}</PrintData></ePOSPrint></PrintRequestInfo>`,
  );
}
