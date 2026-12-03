"use server";
/**
 * Forneria — les gestes de la salle : dessiner le plan, tenir les tickets.
 *
 * Deux familles, deux permissions. DESSINER l'établissement est une
 * configuration : elle s'ouvre à qui tient la salle ou les réglages. TENIR un
 * ticket est un geste de service : il demande la section « salle ».
 *
 * Rien ici ne touche au registre de caisse — c'est salle/settle.ts qui fait la
 * jonction, et lui seul.
 */
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getOwnerContext } from "../owner";
import { appendCashEvent } from "../caisse/entries";
import { mapRoomTicket } from "../mappers";
import { nextTableName, normalizeRot, type SeatPreset } from "../salle/plan";
import { liveLines, ticketDueCents, openQty } from "../salle/ticket";
import { roundsOf } from "../salle/rounds";
import { sealRoomTicket, syncMirrorOrder, syncTicketAndMirror } from "../salle/settle";
import { getRoomPlan } from "../queries";
import type { Json } from "@/types/supabase";
import type { PaymentMethod } from "../caisse/labels";
import type { VatCategory } from "../caisse/vat";
import type { OrderItemSupplement, RoomFixtureType, RoomShape, RoomTicket } from "../types";

type Fail = { ok: false; error: string };
const fail = (error: string): Fail => ({ ok: false, error });
const ok = <T extends object>(data?: T) => ({ ok: true as const, ...(data ?? ({} as T)) });

/**
 * Dessiner le plan : la salle OU les réglages suffisent. getOwnerContext exige
 * TOUTES les sections d'un tableau, d'où les deux appels — c'est le « ou » que
 * la policy `has_pizzeria_section(pid, 'salle', 'reglages')` dit déjà en base.
 */
async function planCtx() {
  return (await getOwnerContext("salle")) ?? (await getOwnerContext("reglages"));
}

/**
 * Un gabarit tenu dans les bornes que la base accepte : redimensionner au
 * doigt ne doit pas pouvoir se solder par une contrainte Postgres à l'écran.
 */
const size = (v: number, max: number) => Math.max(2, Math.min(max, Math.round(v)));

function touch() {
  revalidatePath("/dashboard/salle");
  revalidatePath("/dashboard/reglages");
  // Retirer une table du plan retire aussi les réservations qui s'y
  // asseyaient : le carnet doit montrer ses « à placer » tout de suite.
  revalidatePath("/dashboard/reservations");
}

/** Le ticket complet, lignes et règlements compris. */
async function loadTicket(pizzeriaId: string, ticketId: string): Promise<RoomTicket | null> {
  const supabase = await createClient();
  const { data: row } = await supabase
    .from("room_ticket")
    .select("*")
    .eq("id", ticketId)
    .eq("pizzeria_id", pizzeriaId)
    .maybeSingle();
  if (!row) return null;
  const [lines, payments] = await Promise.all([
    supabase.from("room_ticket_line").select("*").eq("ticket_id", ticketId).order("created_at"),
    supabase.from("room_ticket_payment").select("*").eq("ticket_id", ticketId).order("created_at"),
  ]);
  return mapRoomTicket(row, lines.data || [], payments.data || []);
}

/* ========================================================================== */
/* Le plan                                                                    */
/* ========================================================================== */

export async function addZone(name?: string) {
  const ctx = await planCtx();
  if (!ctx) return fail("Non autorisé.");
  const supabase = await createClient();
  const { count } = await supabase
    .from("room_zone")
    .select("id", { count: "exact", head: true })
    .eq("pizzeria_id", ctx.pizzeriaId);
  const { data, error } = await supabase
    .from("room_zone")
    .insert({ pizzeria_id: ctx.pizzeriaId, name: name?.trim() || "Nouvelle zone", position: count ?? 0 })
    .select("id")
    .single();
  if (error || !data) return fail(error?.message || "Zone impossible à créer.");
  touch();
  return ok({ id: data.id });
}

export async function updateZone(id: string, patch: { name?: string; width?: number; height?: number; bookable?: boolean }) {
  const ctx = await planCtx();
  if (!ctx) return fail("Non autorisé.");
  const supabase = await createClient();
  const { error } = await supabase
    .from("room_zone")
    .update({
      ...(patch.name !== undefined ? { name: patch.name } : {}),
      ...(patch.width !== undefined ? { width_dm: Math.max(20, Math.round(patch.width)) } : {}),
      ...(patch.height !== undefined ? { height_dm: Math.max(20, Math.round(patch.height)) } : {}),
      ...(patch.bookable !== undefined ? { bookable: patch.bookable } : {}),
    })
    .eq("id", id)
    .eq("pizzeria_id", ctx.pizzeriaId);
  if (error) return fail(error.message);
  touch();
  return ok();
}

export async function removeZone(id: string) {
  const ctx = await planCtx();
  if (!ctx) return fail("Non autorisé.");
  const supabase = await createClient();
  // Supprimer une zone emporte ses tables : on refuse tant qu'une d'elles
  // travaille encore. Le message le dit, plutôt que d'échouer en silence.
  const { data: zoneTables } = await supabase.from("room_table").select("id, group_id").eq("zone_id", id);
  const tableIds = (zoneTables || []).map((t) => t.id);
  const groupIds = [...new Set((zoneTables || []).map((t) => t.group_id).filter((g): g is string => !!g))];
  if (tableIds.length) {
    const { data: busy } = await supabase
      .from("room_ticket")
      .select("id")
      .eq("pizzeria_id", ctx.pizzeriaId)
      .neq("status", "paye")
      .or(`table_id.in.(${tableIds.join(",")})${groupIds.length ? `,group_id.in.(${groupIds.join(",")})` : ""}`);
    if (busy?.length) return fail("Une table de cette zone est occupée.");
  }
  const { error } = await supabase.from("room_zone").delete().eq("id", id).eq("pizzeria_id", ctx.pizzeriaId);
  if (error) return fail(error.message);
  touch();
  return ok();
}

export async function addTable(zoneId: string, preset: SeatPreset, x: number, y: number) {
  const ctx = await planCtx();
  if (!ctx) return fail("Non autorisé.");
  const supabase = await createClient();
  const { data: tables } = await supabase.from("room_table").select("name").eq("pizzeria_id", ctx.pizzeriaId);
  const name = nextTableName(tables || []);
  const { data, error } = await supabase
    .from("room_table")
    .insert({
      pizzeria_id: ctx.pizzeriaId,
      zone_id: zoneId,
      name,
      shape: preset.shape,
      seats: preset.seats,
      w: preset.w,
      h: preset.h,
      x: Math.round(x),
      y: Math.round(y),
    })
    .select("id")
    .single();
  if (error || !data) return fail(error?.message || "Table impossible à poser.");
  touch();
  return ok({ id: data.id });
}

export async function updateTable(
  id: string,
  patch: { name?: string; shape?: RoomShape; seats?: number; x?: number; y?: number; w?: number; h?: number; rot?: number; bookable?: boolean },
) {
  const ctx = await planCtx();
  if (!ctx) return fail("Non autorisé.");
  const supabase = await createClient();
  const { error } = await supabase
    .from("room_table")
    .update({
      ...(patch.name !== undefined ? { name: patch.name.trim() || "?" } : {}),
      ...(patch.shape !== undefined ? { shape: patch.shape } : {}),
      ...(patch.seats !== undefined ? { seats: Math.max(1, Math.round(patch.seats)) } : {}),
      ...(patch.x !== undefined ? { x: Math.round(patch.x) } : {}),
      ...(patch.y !== undefined ? { y: Math.round(patch.y) } : {}),
      ...(patch.w !== undefined ? { w: size(patch.w, 400) } : {}),
      ...(patch.h !== undefined ? { h: size(patch.h, 400) } : {}),
      ...(patch.rot !== undefined ? { rot: normalizeRot(patch.rot) } : {}),
      ...(patch.bookable !== undefined ? { bookable: patch.bookable } : {}),
    })
    .eq("id", id)
    .eq("pizzeria_id", ctx.pizzeriaId);
  if (error) return fail(error.message.includes("room_table_name_idx") ? "Ce nom de table est déjà pris." : error.message);
  touch();
  return ok();
}

export async function removeTable(id: string) {
  const ctx = await planCtx();
  if (!ctx) return fail("Non autorisé.");
  const supabase = await createClient();
  const { data: open } = await supabase
    .from("room_ticket")
    .select("id")
    .eq("table_id", id)
    .neq("status", "paye")
    .maybeSingle();
  if (open) return fail("Table occupée : impossible de la supprimer.");
  const { error } = await supabase.from("room_table").delete().eq("id", id).eq("pizzeria_id", ctx.pizzeriaId);
  if (error) return fail(error.message);
  touch();
  return ok();
}

export async function duplicateTable(id: string) {
  const ctx = await planCtx();
  if (!ctx) return fail("Non autorisé.");
  const supabase = await createClient();
  const { data: src } = await supabase
    .from("room_table")
    .select("*")
    .eq("id", id)
    .eq("pizzeria_id", ctx.pizzeriaId)
    .maybeSingle();
  if (!src) return fail("Table introuvable.");
  const { data: tables } = await supabase.from("room_table").select("name").eq("pizzeria_id", ctx.pizzeriaId);
  const nums = (tables || []).map((t) => parseInt(t.name, 10)).filter((n) => !Number.isNaN(n));
  const { error } = await supabase.from("room_table").insert({
    pizzeria_id: ctx.pizzeriaId,
    zone_id: src.zone_id,
    name: String(Math.max(0, ...nums) + 1),
    shape: src.shape,
    seats: src.seats,
    w: src.w,
    h: src.h,
    rot: src.rot,
    x: src.x + 6,
    y: src.y + 6,
  });
  if (error) return fail(error.message);
  touch();
  return ok();
}

export async function addFixture(zoneId: string, type: RoomFixtureType, x: number, y: number, w: number, h: number) {
  const ctx = await planCtx();
  if (!ctx) return fail("Non autorisé.");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("room_fixture")
    .insert({ pizzeria_id: ctx.pizzeriaId, zone_id: zoneId, type, x: Math.round(x), y: Math.round(y), w, h })
    .select("id")
    .single();
  if (error || !data) return fail(error?.message || "Décor impossible à poser.");
  touch();
  return ok({ id: data.id });
}

export async function updateFixture(id: string, patch: { x?: number; y?: number; w?: number; h?: number; rot?: number }) {
  const ctx = await planCtx();
  if (!ctx) return fail("Non autorisé.");
  const supabase = await createClient();
  const { error } = await supabase
    .from("room_fixture")
    .update({
      ...(patch.x !== undefined ? { x: Math.round(patch.x) } : {}),
      ...(patch.y !== undefined ? { y: Math.round(patch.y) } : {}),
      ...(patch.w !== undefined ? { w: size(patch.w, 2000) } : {}),
      ...(patch.h !== undefined ? { h: size(patch.h, 2000) } : {}),
      ...(patch.rot !== undefined ? { rot: normalizeRot(patch.rot) } : {}),
    })
    .eq("id", id)
    .eq("pizzeria_id", ctx.pizzeriaId);
  if (error) return fail(error.message);
  touch();
  return ok();
}

export async function removeFixture(id: string) {
  const ctx = await planCtx();
  if (!ctx) return fail("Non autorisé.");
  const supabase = await createClient();
  const { error } = await supabase.from("room_fixture").delete().eq("id", id).eq("pizzeria_id", ctx.pizzeriaId);
  if (error) return fail(error.message);
  touch();
  return ok();
}

/* ========================================================================== */
/* Le service                                                                 */
/* ========================================================================== */

/** La cible d'un ticket : une table, ou un groupe de tables collées. */
export type RoomTarget = { tableId: string } | { groupId: string };
const targetColumns = (t: RoomTarget) =>
  "tableId" in t ? { table_id: t.tableId, group_id: null } : { table_id: null, group_id: t.groupId };

export async function openRoomTicket(target: RoomTarget, seats: number) {
  const ctx = await getOwnerContext("salle");
  if (!ctx) return fail("Non autorisé.");
  const supabase = await createClient();

  const cols = targetColumns(target);
  const { data: existing } = await supabase
    .from("room_ticket")
    .select("*")
    .eq("pizzeria_id", ctx.pizzeriaId)
    .neq("status", "paye")
    .eq("tableId" in target ? "table_id" : "group_id", "tableId" in target ? target.tableId : target.groupId)
    .maybeSingle();
  if (existing) return ok({ id: existing.id, existing: true });

  const { data: refs } = await supabase.from("room_ticket").select("public_ref").eq("pizzeria_id", ctx.pizzeriaId);
  const nums = (refs || []).map((r) => parseInt(r.public_ref.replace(/\D/g, ""), 10) || 0);
  const ref = "T" + String(Math.max(0, ...nums) + 1).padStart(4, "0");

  const { data, error } = await supabase
    .from("room_ticket")
    .insert({
      pizzeria_id: ctx.pizzeriaId,
      public_ref: ref,
      ...cols,
      seats: Math.max(1, Math.round(seats)),
      opened_by: ctx.operator,
    })
    .select("id")
    .single();
  if (error || !data) return fail(error?.message || "Ticket impossible à ouvrir.");

  // La table repart propre : ouvrir un ticket, c'est l'avoir redressée.
  if (cols.table_id) await supabase.from("room_table").update({ dirty: false }).eq("id", cols.table_id);
  touch();
  return ok({ id: data.id, existing: false });
}

export type NewLine = {
  menuItemId?: string | null;
  label: string;
  size?: string | null;
  supplements?: OrderItemSupplement[];
  unitCents: number;
  vatCategory: VatCategory;
  seat?: number | null;
};

export async function addTicketLine(ticketId: string, line: NewLine) {
  const ctx = await getOwnerContext("salle");
  if (!ctx) return fail("Non autorisé.");
  const ticket = await loadTicket(ctx.pizzeriaId, ticketId);
  if (!ticket) return fail("Ticket introuvable.");
  const supabase = await createClient();

  // Deuxième tap sur la même tuile : on incrémente plutôt que d'empiler deux
  // lignes identiques — mais seulement tant que rien n'est parti en cuisine.
  const same = ticket.lines.find(
    (l) =>
      l.status === "saisie" &&
      l.menuItemId === (line.menuItemId ?? null) &&
      (l.size ?? null) === (line.size ?? null) &&
      l.unitCents === line.unitCents &&
      !l.note &&
      (l.seat ?? null) === (line.seat ?? null),
  );
  if (same) {
    const { error } = await supabase.from("room_ticket_line").update({ qty: same.qty + 1 }).eq("id", same.id);
    if (error) return fail(error.message);
  } else {
    const { error } = await supabase.from("room_ticket_line").insert({
      ticket_id: ticketId,
      menu_item_id: line.menuItemId ?? null,
      label: line.label,
      size: line.size ?? null,
      supplements: (line.supplements ?? []) as unknown as Json,
      unit_cents: line.unitCents,
      vat_category: line.vatCategory,
      seat: line.seat ?? null,
      created_by: ctx.operator,
    });
    if (error) return fail(error.message);
  }

  // Ajouter un dessert ne renvoie pas la table à la case saisie : les envois
  // déjà partis gardent leur état, et c'est la pastille « non envoyé » du plan
  // qui signale ce qui attend. Une addition demandée, elle, se rouvre — on ne
  // présente pas une note à laquelle il manque le dernier café.
  if (ticket.status === "addition") await supabase.from("room_ticket").update({ status: "saisie" }).eq("id", ticketId);
  await syncTicketAndMirror(ctx.pizzeriaId, ticketId);
  touch();
  return ok();
}

export async function setLineQty(ticketId: string, lineId: string, qty: number) {
  const ctx = await getOwnerContext("salle");
  if (!ctx) return fail("Non autorisé.");
  const ticket = await loadTicket(ctx.pizzeriaId, ticketId);
  const line = ticket?.lines.find((l) => l.id === lineId);
  if (!line) return fail("Ligne introuvable.");
  const supabase = await createClient();
  // Descendre à zéro supprime — mais seulement une ligne jamais envoyée.
  // Ce qui est parti en cuisine s'annule avec un motif, ça ne s'efface pas.
  if (qty <= 0 && line.status === "saisie") {
    const { error } = await supabase.from("room_ticket_line").delete().eq("id", lineId);
    if (error) return fail(error.message);
  } else {
    const { error } = await supabase
      .from("room_ticket_line")
      .update({ qty: Math.max(1, Math.round(qty)) })
      .eq("id", lineId);
    if (error) return fail(error.message);
  }
  // Le total de la commande miroir suit la quantité : c'est lui que la file
  // affiche, et lui qu'un encaissement au comptoir lirait.
  await syncTicketAndMirror(ctx.pizzeriaId, ticketId);
  touch();
  return ok();
}

export async function patchTicketLine(ticketId: string, lineId: string, patch: { note?: string; seat?: number | null }) {
  const ctx = await getOwnerContext("salle");
  if (!ctx) return fail("Non autorisé.");
  const ticket = await loadTicket(ctx.pizzeriaId, ticketId);
  if (!ticket?.lines.some((l) => l.id === lineId)) return fail("Ligne introuvable.");
  const supabase = await createClient();
  const { error } = await supabase
    .from("room_ticket_line")
    .update({
      ...(patch.note !== undefined ? { note: patch.note } : {}),
      ...(patch.seat !== undefined ? { seat: patch.seat } : {}),
    })
    .eq("id", lineId);
  if (error) return fail(error.message);
  // Une consigne ajoutée après le départ en cuisine doit arriver en cuisine :
  // elle voyage avec l'article jusqu'à l'écran cuisine et la file de commandes.
  await syncTicketAndMirror(ctx.pizzeriaId, ticketId);
  touch();
  revalidatePath("/dashboard/commandes");
  return ok();
}

/**
 * Annuler une ligne déjà partie en cuisine. Réservé au patron, motif
 * obligatoire, et journalisé au registre : c'est précisément le geste qu'un
 * contrôle veut pouvoir retracer. La ligne reste, barrée.
 */
export async function cancelTicketLine(ticketId: string, lineId: string, motif: string) {
  const ctx = await getOwnerContext("salle");
  if (!ctx) return fail("Non autorisé.");
  if (!motif.trim()) return fail("Un motif d'annulation est obligatoire.");
  const ticket = await loadTicket(ctx.pizzeriaId, ticketId);
  const line = ticket?.lines.find((l) => l.id === lineId);
  if (!ticket || !line) return fail("Ligne introuvable.");
  if (line.status !== "saisie" && ctx.role !== "owner") return fail("Ligne envoyée : seul le responsable peut l'annuler.");

  const supabase = await createClient();
  const { error } = await supabase
    .from("room_ticket_line")
    .update({ status: "annulee", cancel_reason: motif.trim() })
    .eq("id", lineId);
  if (error) return fail(error.message);

  if (line.status !== "saisie") {
    await appendCashEvent({
      pizzeriaId: ctx.pizzeriaId,
      type: "ligne.annulation",
      detail: { ticket: ticket.publicRef, label: line.label, qty: line.qty, cents: line.unitCents * line.qty, motif: motif.trim() },
      operator: ctx.operator,
    });
  }
  // Annuler la dernière pizza d'un envoi peut le rendre entièrement servi : le
  // ticket et la commande doivent s'en apercevoir.
  await syncTicketAndMirror(ctx.pizzeriaId, ticketId);
  touch();
  revalidatePath("/dashboard/commandes");
  return ok();
}

/** Tout ce qui est en attente part d'un coup, et se verrouille. */
export async function sendTicket(ticketId: string) {
  const ctx = await getOwnerContext("salle");
  if (!ctx) return fail("Non autorisé.");
  const ticket = await loadTicket(ctx.pizzeriaId, ticketId);
  if (!ticket) return fail("Ticket introuvable.");
  const fresh = liveLines(ticket).filter((l) => l.status === "saisie");
  if (!fresh.length) return fail("Rien à envoyer.");

  const supabase = await createClient();
  const sendNo = ticket.sendCount + 1;
  const { error } = await supabase
    .from("room_ticket_line")
    .update({ status: "envoyee", send_no: sendNo, sent_at: new Date().toISOString() })
    .in(
      "id",
      fresh.map((l) => l.id),
    );
  if (error) return fail(error.message);
  await supabase.from("room_ticket").update({ status: "envoye", send_count: sendNo }).eq("id", ticketId);

  const after = await loadTicket(ctx.pizzeriaId, ticketId);
  const plan = await getRoomPlan(ctx.pizzeriaId);
  if (after) {
    const mirrored = await syncMirrorOrder({ pizzeriaId: ctx.pizzeriaId, ticket: after, plan, sendNo });
    if (!mirrored.ok) return fail(mirrored.error);
  }
  touch();
  revalidatePath("/dashboard/commandes");
  return ok({ sendNo, lineIds: fresh.map((l) => l.id) });
}

/**
 * Faire avancer UN envoi — le geste central du service, et le même des trois
 * écrans : la cuisine le marque prêt, le serveur le marque servi.
 *
 * « Servi » en salle et « Remise » dans la file de commandes sont le même
 * moment : le plat est devant le client. C'est pourquoi ce geste se tape aussi
 * bien depuis la salle que depuis l'écran Commandes ou l'écran cuisine, et
 * pourquoi il repasse toujours par le recalcul commun — les deux écrans ne
 * peuvent plus diverger.
 */
export async function setRoundStatus(ticketId: string, sendNo: number, next: "prete" | "servie") {
  const ctx = await getOwnerContext({ any: ["salle", "commandes", "kds"] });
  if (!ctx) return fail("Non autorisé.");
  const ticket = await loadTicket(ctx.pizzeriaId, ticketId);
  if (!ticket) return fail("Ticket introuvable.");
  const round = roundsOf(ticket).find((r) => r.sendNo === sendNo);
  if (!round) return fail("Envoi introuvable.");

  // On n'avance que ce qui est en retard : re-marquer prêt un envoi déjà servi
  // le ferait revenir en arrière, et deux écrans qui tapent en même temps ne
  // doivent pas se contredire.
  const from = next === "prete" ? ["envoyee"] : ["envoyee", "prete"];
  const supabase = await createClient();
  const { error } = await supabase
    .from("room_ticket_line")
    .update({ status: next })
    .eq("ticket_id", ticketId)
    .in("status", from)
    .eq("send_no", sendNo);
  if (error) return fail(error.message);

  await syncTicketAndMirror(ctx.pizzeriaId, ticketId);
  touch();
  revalidatePath("/dashboard/commandes");
  return ok();
}

/** Tout ce qui est parti en cuisine est arrivé sur la table, d'un seul geste. */
export async function markTicketServed(ticketId: string) {
  const ctx = await getOwnerContext({ any: ["salle", "commandes", "kds"] });
  if (!ctx) return fail("Non autorisé.");
  const supabase = await createClient();
  const { data: row } = await supabase
    .from("room_ticket")
    .select("id")
    .eq("id", ticketId)
    .eq("pizzeria_id", ctx.pizzeriaId)
    .maybeSingle();
  if (!row) return fail("Ticket introuvable.");
  await supabase
    .from("room_ticket_line")
    .update({ status: "servie" })
    .eq("ticket_id", ticketId)
    .in("status", ["envoyee", "prete"]);
  await syncTicketAndMirror(ctx.pizzeriaId, ticketId);
  touch();
  revalidatePath("/dashboard/commandes");
  return ok();
}

export async function askBill(ticketId: string) {
  const ctx = await getOwnerContext("salle");
  if (!ctx) return fail("Non autorisé.");
  const supabase = await createClient();
  const { error } = await supabase
    .from("room_ticket")
    .update({ status: "addition" })
    .eq("id", ticketId)
    .eq("pizzeria_id", ctx.pizzeriaId);
  if (error) return fail(error.message);
  touch();
  return ok();
}

/**
 * Un règlement — pas forcément le dernier. Il attend hors registre jusqu'à ce
 * que le solde tombe à zéro ; `lineQtys` note au passage ce qui vient d'être
 * payé, pour que le partage par article sache ce qu'il reste.
 */
export async function payTicket(
  ticketId: string,
  payment: { method: PaymentMethod; amountCents: number; partLabel?: string; cashGivenCents?: number; lineQtys?: Record<string, number> },
) {
  const ctx = await getOwnerContext("salle");
  if (!ctx) return fail("Non autorisé.");
  const ticket = await loadTicket(ctx.pizzeriaId, ticketId);
  if (!ticket) return fail("Ticket introuvable.");
  if (payment.amountCents <= 0) return fail("Montant invalide.");
  const due = ticketDueCents(ticket);
  if (due <= 0) return fail("Ce ticket est déjà soldé.");

  const supabase = await createClient();
  const { error } = await supabase.from("room_ticket_payment").insert({
    ticket_id: ticketId,
    method: payment.method,
    amount_cents: Math.min(payment.amountCents, due),
    part_label: payment.partLabel ?? "",
    cash_given_cents: payment.cashGivenCents ?? 0,
    created_by: ctx.operator,
  });
  if (error) return fail(error.message);

  for (const [lineId, qty] of Object.entries(payment.lineQtys ?? {})) {
    const line = ticket.lines.find((l) => l.id === lineId);
    if (!line) continue;
    await supabase
      .from("room_ticket_line")
      .update({ paid_qty: line.paidQty + Math.min(qty, openQty(line)) })
      .eq("id", lineId);
  }
  if (ticket.status !== "addition") await supabase.from("room_ticket").update({ status: "addition" }).eq("id", ticketId);

  const after = await loadTicket(ctx.pizzeriaId, ticketId);
  touch();
  return ok({ dueCents: after ? ticketDueCents(after) : 0 });
}

export async function addTip(ticketId: string, cents: number) {
  const ctx = await getOwnerContext("salle");
  if (!ctx) return fail("Non autorisé.");
  const ticket = await loadTicket(ctx.pizzeriaId, ticketId);
  if (!ticket) return fail("Ticket introuvable.");
  const supabase = await createClient();
  const { error } = await supabase
    .from("room_ticket")
    .update({ tip_cents: ticket.tipCents + Math.max(0, Math.round(cents)) })
    .eq("id", ticketId);
  if (error) return fail(error.message);
  touch();
  return ok();
}

/**
 * Remise ou geste commercial. « Offert » n'est pas un moyen de paiement — la
 * nomenclature du registre n'en connaît pas — c'est une remise de 100 % avec
 * son motif : c'est ce qui le fait sortir du chiffre d'affaires proprement.
 */
export async function applyTicketDiscount(ticketId: string, cents: number, reason: string) {
  const ctx = await getOwnerContext("salle");
  if (!ctx) return fail("Non autorisé.");
  if (ctx.role !== "owner") return fail("Une remise demande le code responsable.");
  if (!reason.trim()) return fail("Un motif est obligatoire.");
  const ticket = await loadTicket(ctx.pizzeriaId, ticketId);
  if (!ticket) return fail("Ticket introuvable.");
  const gross = liveLines(ticket).reduce((s, l) => s + l.unitCents * l.qty, 0);
  const supabase = await createClient();
  const { error } = await supabase
    .from("room_ticket")
    .update({ discount_cents: Math.max(0, Math.min(Math.round(cents), gross)), discount_reason: reason.trim() })
    .eq("id", ticketId)
    .eq("pizzeria_id", ctx.pizzeriaId);
  if (error) return fail(error.message);
  touch();
  return ok();
}

/** Solde nul : le ticket part au registre, la table passe à redresser. */
export async function closeTicket(ticketId: string) {
  const ctx = await getOwnerContext("salle");
  if (!ctx) return fail("Non autorisé.");
  const ticket = await loadTicket(ctx.pizzeriaId, ticketId);
  if (!ticket) return fail("Ticket introuvable.");
  const plan = await getRoomPlan(ctx.pizzeriaId);
  const sealed = await sealRoomTicket({ pizzeriaId: ctx.pizzeriaId, ticket, plan, operator: ctx.operator });
  if (!sealed.ok) return fail(sealed.error);
  touch();
  revalidatePath("/dashboard/commandes");
  return ok({ text: sealed.data.text, queued: sealed.data.queued });
}

export async function cleanTable(tableId: string) {
  const ctx = await getOwnerContext("salle");
  if (!ctx) return fail("Non autorisé.");
  const supabase = await createClient();
  const { error } = await supabase
    .from("room_table")
    .update({ dirty: false })
    .eq("id", tableId)
    .eq("pizzeria_id", ctx.pizzeriaId);
  if (error) return fail(error.message);
  touch();
  return ok();
}

export async function transferTicket(ticketId: string, tableId: string) {
  const ctx = await getOwnerContext("salle");
  if (!ctx) return fail("Non autorisé.");
  const supabase = await createClient();
  const { data: busy } = await supabase
    .from("room_ticket")
    .select("id")
    .eq("table_id", tableId)
    .neq("status", "paye")
    .maybeSingle();
  if (busy) return fail("Table occupée.");
  const { error } = await supabase
    .from("room_ticket")
    .update({ table_id: tableId, group_id: null })
    .eq("id", ticketId)
    .eq("pizzeria_id", ctx.pizzeriaId);
  if (error) return fail(error.message);
  touch();
  return ok();
}

/* ========================================================================== */
/* Grouper, séparer                                                           */
/* ========================================================================== */

/**
 * Glisser une table sur une autre les colle. Si les deux avaient déjà un
 * ticket, les deux additions n'en font plus qu'une — c'est ce que le geste
 * promet, et une table de huit ne se paie pas en deux fois par accident.
 */
export async function mergeTables(dragId: string, dropId: string) {
  const ctx = await getOwnerContext("salle");
  if (!ctx) return fail("Non autorisé.");
  if (dragId === dropId) return fail("Même table.");
  const supabase = await createClient();

  const { data: tables } = await supabase.from("room_table").select("id, seats, group_id").eq("pizzeria_id", ctx.pizzeriaId);
  const all = tables || [];
  const a = all.find((t) => t.id === dragId);
  const b = all.find((t) => t.id === dropId);
  if (!a || !b) return fail("Table introuvable.");
  if (a.group_id && a.group_id === b.group_id) return ok({ groupId: a.group_id });

  const membersOf = (t: { id: string; group_id: string | null }) =>
    t.group_id ? all.filter((x) => x.group_id === t.group_id).map((x) => x.id) : [t.id];
  const ids = [...new Set([...membersOf(a), ...membersOf(b)])];

  let groupId = a.group_id ?? b.group_id;
  if (!groupId) {
    const { data: g, error } = await supabase
      .from("room_group")
      .insert({ pizzeria_id: ctx.pizzeriaId })
      .select("id")
      .single();
    if (error || !g) return fail(error?.message || "Groupe impossible à créer.");
    groupId = g.id;
  }

  const openOf = async (t: { id: string; group_id: string | null }) => {
    const q = supabase.from("room_ticket").select("id, seats").eq("pizzeria_id", ctx.pizzeriaId).neq("status", "paye");
    const { data } = t.group_id ? await q.eq("group_id", t.group_id).maybeSingle() : await q.eq("table_id", t.id).maybeSingle();
    return data;
  };
  const [ta, tb] = await Promise.all([openOf(a), openOf(b)]);
  const seats = all.filter((t) => ids.includes(t.id)).reduce((n, t) => n + t.seats, 0);

  // Le ticket d'accueil est celui de la table sur laquelle on a lâché : c'est
  // celle qui reste en place, et son numéro est déjà annoncé à la cuisine.
  const keep = tb ?? ta;
  const drop = tb ? ta : null;
  if (drop && keep && drop.id !== keep.id) {
    await supabase.from("room_ticket_line").update({ ticket_id: keep.id }).eq("ticket_id", drop.id);
    await supabase.from("room_ticket_payment").update({ ticket_id: keep.id }).eq("ticket_id", drop.id);
    await supabase.from("room_ticket").delete().eq("id", drop.id);
  }
  if (keep) {
    const { error } = await supabase
      .from("room_ticket")
      .update({ table_id: null, group_id: groupId, seats })
      .eq("id", keep.id);
    if (error) return fail(error.message);
  }

  const { error } = await supabase.from("room_table").update({ group_id: groupId }).in("id", ids);
  if (error) return fail(error.message);
  touch();
  return ok({ groupId });
}

/** Séparer un groupe : le ticket reste sur la table qu'on désigne. */
export async function splitGroup(groupId: string, keepTableId?: string) {
  const ctx = await getOwnerContext("salle");
  if (!ctx) return fail("Non autorisé.");
  const supabase = await createClient();
  const { data: members } = await supabase
    .from("room_table")
    .select("id, seats")
    .eq("pizzeria_id", ctx.pizzeriaId)
    .eq("group_id", groupId);
  if (!members?.length) return fail("Groupe introuvable.");
  const keep = members.find((t) => t.id === keepTableId) ?? members[0];

  const { data: ticket } = await supabase
    .from("room_ticket")
    .select("id")
    .eq("group_id", groupId)
    .neq("status", "paye")
    .maybeSingle();

  await supabase.from("room_table").update({ group_id: null }).eq("group_id", groupId);
  if (ticket) {
    const { error } = await supabase
      .from("room_ticket")
      .update({ table_id: keep.id, group_id: null, seats: keep.seats })
      .eq("id", ticket.id);
    if (error) return fail(error.message);
  }
  await supabase.from("room_group").delete().eq("id", groupId).eq("pizzeria_id", ctx.pizzeriaId);
  touch();
  return ok();
}

/** Sortir une table du groupe. À deux, dégrouper revient à séparer. */
export async function detachTable(tableId: string) {
  const ctx = await getOwnerContext("salle");
  if (!ctx) return fail("Non autorisé.");
  const supabase = await createClient();
  const { data: table } = await supabase
    .from("room_table")
    .select("id, group_id")
    .eq("id", tableId)
    .eq("pizzeria_id", ctx.pizzeriaId)
    .maybeSingle();
  if (!table?.group_id) return ok();

  const { data: members } = await supabase.from("room_table").select("id").eq("group_id", table.group_id);
  const others = (members || []).filter((t) => t.id !== tableId);
  if (others.length < 2) return splitGroup(table.group_id, others[0]?.id ?? tableId);

  const { error } = await supabase.from("room_table").update({ group_id: null }).eq("id", tableId);
  if (error) return fail(error.message);
  touch();
  return ok();
}

/* ========================================================================== */
/* Depuis l'écran Commandes                                                   */
/* ========================================================================== */

/**
 * « Nouvelle commande » avec une table choisie : les articles rejoignent le
 * ticket de cette table s'il en existe un, sinon on l'ouvre. C'est le pont
 * entre la file de commandes et la salle — saisir une commande de salle depuis
 * l'écran Commandes ne doit pas créer une seconde vérité.
 */
export async function intakeRoomOrder(input: { tableId: string; seats: number; lines: (NewLine & { qty: number })[] }) {
  const ctx = await getOwnerContext("salle");
  if (!ctx) return fail("Non autorisé.");
  const supabase = await createClient();
  const { data: table } = await supabase
    .from("room_table")
    .select("id, group_id, seats")
    .eq("id", input.tableId)
    .eq("pizzeria_id", ctx.pizzeriaId)
    .maybeSingle();
  if (!table) return fail("Table introuvable.");

  const target: RoomTarget = table.group_id ? { groupId: table.group_id } : { tableId: table.id };
  const opened = await openRoomTicket(target, input.seats || table.seats);
  if (!opened.ok) return opened;

  for (const line of input.lines) {
    for (let i = 0; i < line.qty; i++) {
      const added = await addTicketLine(opened.id, line);
      if (!added.ok) return added;
    }
  }
  touch();
  revalidatePath("/dashboard/commandes");
  return ok({ id: opened.id });
}

/* ========================================================================== */
/* Les tables groupables                                                      */
/* ========================================================================== */

/**
 * Une liste ORDONNÉE de tables qu'on peut coller pour une grande tablée — le
 * paramétrage, à ne pas confondre avec le groupe éphémère d'un service. La
 * réservation en ligne y prend des suites contiguës (salle/seating.ts) ; la
 * première liste est essayée d'abord.
 */
export async function addCombo(zoneId: string, name = "") {
  const ctx = await planCtx();
  if (!ctx) return fail("Non autorisé.");
  const supabase = await createClient();
  const { count } = await supabase.from("room_combo").select("id", { count: "exact", head: true }).eq("pizzeria_id", ctx.pizzeriaId);
  const { data, error } = await supabase
    .from("room_combo")
    .insert({ pizzeria_id: ctx.pizzeriaId, zone_id: zoneId, name: name.trim(), position: count ?? 0 })
    .select("id")
    .single();
  if (error || !data) return fail(error?.message || "Liste impossible à créer.");
  touch();
  return ok({ id: data.id });
}

export async function updateCombo(id: string, patch: { name?: string; position?: number }) {
  const ctx = await planCtx();
  if (!ctx) return fail("Non autorisé.");
  const supabase = await createClient();
  const { error } = await supabase
    .from("room_combo")
    .update({
      ...(patch.name !== undefined ? { name: patch.name.trim() } : {}),
      ...(patch.position !== undefined ? { position: Math.max(0, Math.round(patch.position)) } : {}),
    })
    .eq("id", id)
    .eq("pizzeria_id", ctx.pizzeriaId);
  if (error) return fail(error.message);
  touch();
  return ok();
}

/** L'ordre de préférence : la première liste est essayée d'abord. */
export async function reorderCombos(ids: string[]) {
  const ctx = await planCtx();
  if (!ctx) return fail("Non autorisé.");
  const supabase = await createClient();
  for (const [position, id] of ids.entries()) {
    const { error } = await supabase.from("room_combo").update({ position }).eq("id", id).eq("pizzeria_id", ctx.pizzeriaId);
    if (error) return fail(error.message);
  }
  touch();
  return ok();
}

/**
 * Les tables d'une liste, dans l'ordre où elles se touchent. Toutes dans la
 * zone de la liste, aucune dans une autre liste : une table ne se colle que
 * d'un côté à la fois, sinon le plan mentirait.
 */
export async function setComboTables(comboId: string, tableIds: string[]) {
  const ctx = await planCtx();
  if (!ctx) return fail("Non autorisé.");
  const supabase = await createClient();
  const { data: combo } = await supabase.from("room_combo").select("id, zone_id").eq("id", comboId).eq("pizzeria_id", ctx.pizzeriaId).maybeSingle();
  if (!combo) return fail("Liste introuvable.");
  const ids = [...new Set(tableIds)];
  const { data: tables } = await supabase.from("room_table").select("id, name, zone_id, combo_id").eq("pizzeria_id", ctx.pizzeriaId).in("id", ids.length ? ids : ["00000000-0000-0000-0000-000000000000"]);
  const found = tables || [];
  if (found.length !== ids.length) return fail("Table introuvable.");
  const elsewhere = found.find((t) => t.zone_id !== combo.zone_id);
  if (elsewhere) return fail(`La table ${elsewhere.name} n'est pas dans cette zone.`);
  const taken = found.find((t) => t.combo_id && t.combo_id !== comboId);
  if (taken) return fail(`La table ${taken.name} fait déjà partie d'une autre liste.`);

  const { error: clear } = await supabase.from("room_table").update({ combo_id: null, combo_pos: 0 }).eq("combo_id", comboId).eq("pizzeria_id", ctx.pizzeriaId);
  if (clear) return fail(clear.message);
  for (const [pos, id] of ids.entries()) {
    const { error } = await supabase.from("room_table").update({ combo_id: comboId, combo_pos: pos }).eq("id", id).eq("pizzeria_id", ctx.pizzeriaId);
    if (error) return fail(error.message);
  }
  touch();
  return ok();
}

export async function removeCombo(id: string) {
  const ctx = await planCtx();
  if (!ctx) return fail("Non autorisé.");
  const supabase = await createClient();
  // Les tables restent au plan : elles cessent seulement d'être groupables ensemble.
  await supabase.from("room_table").update({ combo_id: null, combo_pos: 0 }).eq("combo_id", id).eq("pizzeria_id", ctx.pizzeriaId);
  const { error } = await supabase.from("room_combo").delete().eq("id", id).eq("pizzeria_id", ctx.pizzeriaId);
  if (error) return fail(error.message);
  touch();
  return ok();
}
