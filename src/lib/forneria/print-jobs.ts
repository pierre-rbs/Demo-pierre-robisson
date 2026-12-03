import "server-only";
/**
 * Forneria — la file d'impression (order_event), commune à toutes les façons
 * d'imprimer : l'imprimante Star qui sonde (CloudPRNT), l'Epson réseau qui
 * sonde (Server Direct Print) et le PC du comptoir qui imprime depuis son
 * navigateur. Chacun prend le plus ancien bon en attente, l'imprime, confirme.
 *
 * Prise d'un bon : pending → sent par un update conditionnel (compare-and-set) —
 * deux postes qui sondent au même instant ne sortent pas deux fois le même bon.
 * Confirmation : sent → acked. Un bon « sent » jamais confirmé repart en file
 * au bout de 3 min (impression ratée : mieux vaut un rare doublon qu'une
 * commande perdue) ; au-delà d'une heure, il est abandonné — on n'imprime pas
 * le service de la veille au réveil de l'imprimante.
 */
import type { createServiceClient } from "@/lib/supabase/service";
import { kitchenTicketDoc, renderReceipt, type Receipt, type ReceiptShop } from "./integrations/ticket";
import { plainToDoc, type TicketDoc } from "./integrations/ticket-doc";
import type { Order } from "./types";

type Svc = ReturnType<typeof createServiceClient>;

export type PrintJob = { id: string; type: string; payload: unknown; print_status: string };

const STUCK_SENT_MS = 3 * 60 * 1000;
const GIVE_UP_MS = 60 * 60 * 1000;

/** L'auto-rattrapage, joué à chaque sondage : les vieux bons abandonnés, les bloqués remis en file. */
export async function sweepPrintQueue(svc: Svc, pizzeriaId: string): Promise<void> {
  const now = Date.now();
  await svc
    .from("order_event")
    .update({ print_status: "failed" })
    .eq("pizzeria_id", pizzeriaId)
    .in("print_status", ["pending", "sent"])
    .lt("created_at", new Date(now - GIVE_UP_MS).toISOString());
  await svc
    .from("order_event")
    .update({ print_status: "pending" })
    .eq("pizzeria_id", pizzeriaId)
    .eq("print_status", "sent")
    .lt("created_at", new Date(now - STUCK_SENT_MS).toISOString());
}

export type PrinterVia = "navigateur" | "epson" | "star";

/**
 * L'imprimante est passée : on note quand et par quel chemin, pour le guide
 * de Réglages (« ton imprimante s'est connectée ») et son statut. Au plus une
 * écriture toutes les 30 s — les sondages toutes les 4-5 s ne réécrivent pas
 * la ligne pizzeria. Best-effort : un raté ne bloque jamais l'impression.
 */
export async function markPrinterSeen(svc: Svc, pizzeriaId: string, via: PrinterVia): Promise<void> {
  const stale = new Date(Date.now() - 30_000).toISOString();
  await svc
    .from("pizzeria")
    .update({ printer_seen_at: new Date().toISOString(), printer_seen_via: via })
    .eq("id", pizzeriaId)
    .or(`printer_seen_at.is.null,printer_seen_at.lt.${stale},printer_seen_via.is.null,printer_seen_via.neq.${via}`);
}

/** Le plus ancien bon en attente, sans le prendre (sondage CloudPRNT). */
export async function peekNextJob(svc: Svc, pizzeriaId: string): Promise<{ id: string } | null> {
  const { data } = await svc
    .from("order_event")
    .select("id")
    .eq("pizzeria_id", pizzeriaId)
    .eq("print_status", "pending")
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();
  return data;
}

/** Prend le plus ancien bon en attente (pending → sent), ou null si la file est vide. */
export async function claimNextJob(svc: Svc, pizzeriaId: string): Promise<PrintJob | null> {
  // Deux essais : si un autre poste a pris le bon entre la lecture et l'update,
  // le suivant en file est peut-être libre.
  for (let attempt = 0; attempt < 2; attempt++) {
    const next = await peekNextJob(svc, pizzeriaId);
    if (!next) return null;
    const { data } = await svc
      .from("order_event")
      .update({ print_status: "sent" })
      .eq("id", next.id)
      .eq("print_status", "pending")
      .select("id, type, payload, print_status")
      .maybeSingle();
    if (data) return data;
  }
  return null;
}

/** Le bon désigné, s'il appartient bien à la pizzeria. */
export async function getJob(svc: Svc, pizzeriaId: string, id: string): Promise<PrintJob | null> {
  const { data } = await svc.from("order_event").select("id, type, payload, print_status").eq("id", id).eq("pizzeria_id", pizzeriaId).maybeSingle();
  return data;
}

/** Imprimé : le bon sort de la file pour de bon. */
export async function ackJob(svc: Svc, pizzeriaId: string, id: string): Promise<void> {
  await svc.from("order_event").update({ print_status: "acked", delivered_at: new Date().toISOString() }).eq("id", id).eq("pizzeria_id", pizzeriaId);
}

/** Pas imprimé (le poste a échoué) : le bon repart en tête de file. */
export async function releaseJob(svc: Svc, pizzeriaId: string, id: string): Promise<void> {
  await svc.from("order_event").update({ print_status: "pending" }).eq("id", id).eq("pizzeria_id", pizzeriaId).eq("print_status", "sent");
}

/** Le document à imprimer pour ce bon, quel que soit son type. */
export async function jobDoc(svc: Svc, pizzeriaId: string, job: PrintJob): Promise<TicketDoc> {
  if (job.type === "ticket.client") {
    // Le ticket client est figé à l'encaissement, mentions légales comprises :
    // un duplicata doit rendre le document tel qu'il a été remis, même si la
    // raison sociale ou le SIRET ont changé depuis.
    const p = job.payload as { receipt: Receipt; shop: ReceiptShop; timezone?: string };
    return plainToDoc(renderReceipt(p.receipt, p.shop, p.timezone || "Europe/Paris"));
  }
  if (job.type === "print.test" || job.type === "ticket.z") {
    // Documents composés à la mise en file : on les imprime tels quels.
    return (job.payload as { doc?: TicketDoc }).doc ?? [];
  }
  const { data: pz } = await svc.from("pizzeria").select("name, timezone").eq("id", pizzeriaId).maybeSingle();
  // Le payload d'un envoi de salle porte son rang : le bon sort en « SUITE N ».
  return kitchenTicketDoc(job.payload as Order & { send_no?: number }, pz?.name || "Pizzeria", {
    timeZone: pz?.timezone || "Europe/Paris",
    reprint: job.type === "order.reprint",
  });
}

/** Titre lisible d'un bon (onglet d'impression, journaux). */
export function jobTitle(job: PrintJob): string {
  if (job.type === "ticket.client") return "Ticket client";
  if (job.type === "print.test") return "Ticket de test";
  if (job.type === "ticket.z") return "Clôture de caisse";
  const ref = (job.payload as { public_ref?: string }).public_ref;
  return `Bon cuisine ${ref ?? ""}`.trim();
}
