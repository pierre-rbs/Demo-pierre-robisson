import "server-only";
/**
 * Forneria — le journal des appels (table phone_call), côté serveur.
 *
 * Un appel s'OUVRE au webhook d'initiation (ou au départ d'un appel de test),
 * se remplit au fil des outils (commande liée, réservation liée, message),
 * et se FERME au compte rendu de fin d'appel du fournisseur — idempotent :
 * un compte rendu rejoué ne réécrit pas un appel déjà terminé. Service role
 * partout : ces écritures viennent de webhooks anonymes.
 *
 * L'appel est le PARENT de ses issues (order_id, reservation_id) ; la commande
 * ne sait rien de lui sinon sa source « standard ».
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/types/supabase";
import type { PhoneCallDirection, PhoneCallEvent, PhoneCallOutcome } from "../types";
import { unfinishedOrder } from "./order-recap";
import type { CallReport } from "./types";

type Svc = SupabaseClient<Database>;
export type PhoneCallRow = Database["public"]["Tables"]["phone_call"]["Row"];

export async function openCall(
  svc: Svc,
  input: {
    pizzeriaId: string;
    conversationId: string;
    callSid?: string | null;
    callerNumber?: string | null;
    calledNumber?: string | null;
    direction?: PhoneCallDirection;
    /** Un appel refusé dès l'initiation (standard coupé, plafond) : ouvert et fermé d'un coup, pour que l'admin le voie. */
    refused?: boolean;
  },
): Promise<PhoneCallRow | null> {
  const { data, error } = await svc
    .from("phone_call")
    .insert({
      pizzeria_id: input.pizzeriaId,
      provider: "elevenlabs",
      provider_call_id: input.conversationId,
      provider_call_sid: input.callSid ?? null,
      caller_number: input.callerNumber ?? null,
      called_number: input.calledNumber ?? null,
      direction: input.direction ?? "entrant",
      status: input.refused ? "echec" : "en_cours",
      outcome: input.refused ? "echec" : null,
      ended_at: input.refused ? new Date().toISOString() : null,
    })
    .select("*")
    .single();
  if (!error && data) return data;
  // Même conversation présentée deux fois (rejeu du fournisseur) : on reprend la ligne.
  if (error?.code === "23505") {
    const { data: existing } = await svc.from("phone_call").select("*").eq("provider", "elevenlabs").eq("provider_call_id", input.conversationId).maybeSingle();
    return existing ?? null;
  }
  console.error("[standard] ouverture d'appel impossible", error);
  return null;
}

/** L'appel en cours d'une conversation — null s'il n'existe pas ou s'il est déjà terminé. */
export async function findOpenCall(svc: Svc, conversationId: string): Promise<PhoneCallRow | null> {
  const { data } = await svc.from("phone_call").select("*").eq("provider", "elevenlabs").eq("provider_call_id", conversationId).eq("status", "en_cours").maybeSingle();
  return data ?? null;
}

function eventsOf(row: Pick<PhoneCallRow, "events">): PhoneCallEvent[] {
  return Array.isArray(row.events) ? (row.events as PhoneCallEvent[]) : [];
}

/** Journalise un appel d'outil sur la ligne (les outils d'une conversation s'enchaînent, pas de course). */
export async function appendCallEvent(svc: Svc, call: PhoneCallRow, event: { name: string; ok: boolean; code?: string; note?: string }): Promise<void> {
  const events: PhoneCallEvent[] = [...eventsOf(call), { name: event.name, ok: event.ok, code: event.code, ...(event.note ? { note: event.note } : {}), at: new Date().toISOString() }];
  call.events = events as unknown as Json;
  await svc.from("phone_call").update({ events: events as unknown as Json }).eq("id", call.id);
}

type Customer = { name?: string | null; phone?: string | null };

/** Qui appelle, dès qu'on le sait (la vérification d'une commande) : si l'appel s'arrête là, le pizzaiolo sait qui rappeler. */
export async function noteCustomer(svc: Svc, callId: string, customer: Customer): Promise<void> {
  const patch = { ...(customer.name ? { customer_name: customer.name } : {}), ...(customer.phone ? { customer_phone: customer.phone } : {}) };
  if (Object.keys(patch).length) await svc.from("phone_call").update(patch).eq("id", callId);
}

/**
 * La commande que le client a validée n'a pas pu être écrite après coup :
 * elle devient un rappel à faire tout de suite — le client croit sa commande
 * passée. Le compte rendu de fin d'appel préviendra le pizzaiolo (rappel demandé).
 */
export async function flagUnregisteredOrder(svc: Svc, callId: string, line: string, reason: string): Promise<void> {
  const { data: row } = await svc.from("phone_call").select("callback_note").eq("id", callId).maybeSingle();
  const note = [row?.callback_note?.trim(), `Commande validée par le client mais NON enregistrée (${reason}) : ${line}. À rappeler tout de suite.`].filter(Boolean).join("\n");
  await svc.from("phone_call").update({ callback_requested: true, callback_note: note.slice(0, 2000) }).eq("id", callId);
}

export async function linkOrder(svc: Svc, callId: string, orderId: string, customer: Customer = {}): Promise<void> {
  await svc
    .from("phone_call")
    .update({ order_id: orderId, outcome: "commande", ...(customer.name ? { customer_name: customer.name } : {}), ...(customer.phone ? { customer_phone: customer.phone } : {}) })
    .eq("id", callId);
}

export async function linkReservation(svc: Svc, callId: string, reservationId: string, customer: Customer = {}): Promise<void> {
  // Une commande prime sur une réservation dans l'issue affichée : on ne l'écrase pas.
  const { data: row } = await svc.from("phone_call").select("order_id").eq("id", callId).maybeSingle();
  await svc
    .from("phone_call")
    .update({ reservation_id: reservationId, ...(row?.order_id ? {} : { outcome: "reservation" }), ...(customer.name ? { customer_name: customer.name } : {}), ...(customer.phone ? { customer_phone: customer.phone } : {}) })
    .eq("id", callId);
}

export async function leaveMessage(svc: Svc, callId: string, m: { motif: string; message: string; name?: string | null; phone?: string | null }): Promise<void> {
  const { data: row } = await svc.from("phone_call").select("order_id, reservation_id, callback_note").eq("id", callId).maybeSingle();
  const note = [row?.callback_note?.trim(), `[${m.motif}] ${m.message.trim()}`].filter(Boolean).join("\n");
  await svc
    .from("phone_call")
    .update({
      callback_requested: m.motif === "rappel" || m.motif === "reclamation",
      callback_note: note.slice(0, 2000),
      ...(row?.order_id || row?.reservation_id ? {} : { outcome: "message" }),
      ...(m.name ? { customer_name: m.name } : {}),
      ...(m.phone ? { customer_phone: m.phone } : {}),
    })
    .eq("id", callId);
}

/** L'issue d'un appel terminé, déduite de ce qu'il a produit puis de sa transcription. */
export function deriveOutcome(row: Pick<PhoneCallRow, "order_id" | "reservation_id" | "callback_requested" | "outcome">, report: CallReport): PhoneCallOutcome {
  if (row.order_id) return "commande";
  if (row.reservation_id) return "reservation";
  if (row.outcome === "message" || row.callback_requested) return "message";
  if (report.status === "failed") return "echec";
  const userTurns = report.transcript.filter((l) => l.role === "user" && l.text.trim().length > 0).length;
  return userTurns >= 2 ? "renseignement" : "abandon";
}

export type CloseResult = { result: "closed" | "duplicate" | "created" | "ignored"; row: PhoneCallRow | null };

/**
 * Ferme l'appel avec le compte rendu du fournisseur. Idempotent : un appel
 * déjà terminé n'est pas retouché (rejeu). Une conversation inconnue (appel
 * sortant dont l'ouverture a échoué) est créée si le compte rendu porte la
 * pizzeria — sinon elle est ignorée, elle ne nous concerne pas.
 */
export async function closeCallFromReport(svc: Svc, report: CallReport, costEur: number | null): Promise<CloseResult> {
  const { data: row } = await svc.from("phone_call").select("*").eq("provider", "elevenlabs").eq("provider_call_id", report.conversationId).maybeSingle();
  const endedAt = report.startedAt && report.durationS != null ? new Date(report.startedAt.getTime() + report.durationS * 1000) : new Date();
  const patch = {
    status: (report.status === "failed" ? "echec" : "terminee") as "echec" | "terminee",
    ended_at: endedAt.toISOString(),
    duration_s: report.durationS,
    ended_reason: report.endedReason,
    summary: report.summary,
    transcript: report.transcript as unknown as Json,
    cost_credits: report.costCredits,
    cost_eur: costEur,
  };
  if (row) {
    if (row.status !== "en_cours") return { result: "duplicate", row };
    // Une commande vérifiée mais jamais enregistrée ne doit pas se perdre : elle devient un rappel à faire.
    const pending = row.order_id ? null : unfinishedOrder(eventsOf(row));
    const callback = pending
      ? { callback_requested: true, callback_note: [row.callback_note?.trim(), `Commande commencée, pas enregistrée : ${pending}. À rappeler.`].filter(Boolean).join("\n").slice(0, 2000) }
      : {};
    const outcome = deriveOutcome({ ...row, callback_requested: row.callback_requested || !!pending }, report);
    const { data: updated, error } = await svc.from("phone_call").update({ ...patch, ...callback, outcome }).eq("id", row.id).eq("status", "en_cours").select("*").maybeSingle();
    // Une erreur d'écriture doit remonter : le fournisseur rejoue sur 5xx, pas sur 200.
    if (error) throw new Error(`phone_call: fermeture impossible (${error.message})`);
    return updated ? { result: "closed", row: updated } : { result: "duplicate", row };
  }
  if (!report.pizzeriaId) return { result: "ignored", row: null };
  const outcome = deriveOutcome({ order_id: null, reservation_id: null, callback_requested: false, outcome: null }, report);
  const { data: created, error: insertError } = await svc
    .from("phone_call")
    .insert({
      pizzeria_id: report.pizzeriaId,
      provider: "elevenlabs",
      provider_call_id: report.conversationId,
      started_at: (report.startedAt ?? new Date()).toISOString(),
      ...patch,
      outcome,
    })
    .select("*")
    .maybeSingle();
  if (insertError && insertError.code !== "23505") throw new Error(`phone_call: création impossible (${insertError.message})`);
  return created ? { result: "created", row: created } : { result: "ignored", row: null };
}
