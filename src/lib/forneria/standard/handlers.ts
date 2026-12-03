import "server-only";
/**
 * Forneria — l'exécution des outils du standard téléphonique.
 *
 * Chaque outil répond en moins d'une seconde ou presque (l'appelant attend
 * au bout du fil) et rend TOUJOURS un ToolResult : un refus est une phrase
 * française que l'agent relaie, jamais une exception. Les règles sont celles
 * de la vitrine — mêmes fonctions de créneaux, même noyau intake, même
 * solveur de salle — le téléphone n'a pas de passe-droit.
 *
 * Rien de lent sur le chemin de la réponse : la carte vient avec le contexte
 * de l'appel, et l'ÉCRITURE de la commande — avec ce qui en découle, ticket
 * cuisine, SumUp, SMS de récap — part après la réponse via after(). Au
 * deuxième appel réel (02/10/2026), enregistrer prenait 2,3 s pendant
 * lesquelles le client, qui venait de dire oui, n'entendait plus rien.
 */
import { after } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/supabase";
import { orderHorizonDays, pickupDays, realPickupSlots, reservationSlots, scheduleOn, validatePickupSlot, type SlotErrorCode } from "../availability";
import { isFrenchMobile, phoneToE164FR } from "../customers";
import { minToLabel } from "../format";
import { placeOrder, quoteOrder, type PlaceOrderOptions } from "../intake/place-order";
import { intakeMessage, resolveLines } from "../intake/rules";
import { smsConfigured } from "../integrations/sms";
import { nextOrderRef } from "../order-ref";
import { getPickupBooked, getReservationBooked, getReservationRows } from "../queries";
import { isFrozen, seatingMode, solveDay, tableCheckFor } from "../salle/seating";
import { NO_TABLE, TAKEN, loadSeatingDay, loadSeatingPlan, seatReservation } from "../salle/seating-store";
import { addDaysToDateKey, dateKeyDiffDays, dateKeyInTz, minutesInTz, relativeDayLabel } from "../time";
import { callerPhoneFR, resolveClientPhone } from "./caller";
import { appendCallEvent, flagUnregisteredOrder, leaveMessage, linkOrder, linkReservation, noteCustomer, type PhoneCallRow } from "./calls";
import { orderCheckPhrase, orderFingerprint, orderLine } from "./order-recap";
import { sendOrderRecapSms } from "./order-sms";
import { freeRanges, slotsMessage } from "./slot-phrases";
import { slotPhrase } from "./sms-texts";
import {
  dowOf,
  normalizeIsoDate,
  parseHourLabel,
  resolveDayWord,
  toIsoDate,
  type CommanderArgs,
  type CreneauxArgs,
  type MessageArgs,
  type ReservationCreneauxArgs,
  type ReserverArgs,
  type StandardToolName,
  type ToolArgsByName,
} from "./tools";
import type { StandardContext, ToolResult } from "./types";

type Svc = SupabaseClient<Database>;

/* ------------------------------------------------------------------ phrases */

const hhmm = (mins: number) => `${String(Math.floor(mins / 60)).padStart(2, "0")}:${String(mins % 60).padStart(2, "0")}`;

/** Au-delà, la liste des heures libres pèse trop pour le modèle : les plages et le pas suffisent. */
const MAX_LISTED = 48;

/** Ce que le modèle reçoit d'un jour : l'heure demandée (oui/non), la première heure libre, toutes les heures libres, les plages et le pas. */
function slotsData(free: number[], step: number, wanted: number | null) {
  return {
    ...(wanted != null ? { heure_souhaitee: { heure: hhmm(wanted), disponible: free.includes(wanted) } } : {}),
    premiere: free.length ? hhmm(Math.min(...free)) : undefined,
    libres: free.length <= MAX_LISTED ? free.map(hhmm) : undefined,
    plages: freeRanges(free, step).map((r) => ({ de: hhmm(r.from), a: hhmm(r.to) })),
    pas_minutes: step,
  };
}

/**
 * Le numéro du client : celui d'où il appelle, sauf s'il en donne un vraiment
 * autre (caller.ts). Les lignes de la pizzeria ne comptent pas — un renvoi
 * d'appel peut présenter le numéro renvoyé.
 */
function clientPhone(call: PhoneCallRow, ctx: StandardContext, dictated: string | undefined): string | null {
  const caller = callerPhoneFR(call.caller_number, [ctx.config.phone, ctx.config.standardNumber]);
  return resolveClientPhone(dictated, caller).phone;
}

/**
 * Le temps minimum entre la phrase de vérification et le oui du client : en dessous, l'agent n'a pas pu la
 * dire. Un second appel dans la foulée du premier arrive en une seconde et demie ; un vrai oui, même coupant
 * la phrase, en met plus de quatre.
 */
const MIN_VALIDATION_MS = 3000;

const PHONE_REQUIRED = "Il me faut un numéro de téléphone pour enregistrer : demandez-le au client, répétez-le par paires de chiffres, puis rappelez cet outil avec telephone.";

/** Une Date dont getHours()/getMinutes() valent l'heure locale de la pizzeria — pour les fonctions qui lisent l'horloge du navigateur. */
function localClock(now: Date, tz: string): Date {
  const m = minutesInTz(now, tz);
  const d = new Date(now.getTime());
  d.setHours(Math.floor(m / 60), m % 60, 0, 0);
  return d;
}

/* --------------------------------------------------------------- créneaux */

async function creneaux(ctx: StandardContext, a: CreneauxArgs, now: Date): Promise<ToolResult> {
  const { config } = ctx;
  const tz = config.timezone || "Europe/Paris";
  const todayKey = dateKeyInTz(now, tz);
  const dateKey = resolveDayWord(a.jour, now, tz);
  if (!dateKey) return { ok: false, code: "invalid_date", message: `Je n'ai pas compris le jour « ${a.jour} ». Demandez un jour précis : aujourd'hui, demain, un jour de la semaine ou une date.` };
  const offset = dateKeyDiffDays(todayKey, dateKey);
  const horizon = orderHorizonDays(config);
  const lastDay = toIsoDate(addDaysToDateKey(todayKey, horizon));
  if (offset < 0) return { ok: false, code: "past_day", message: intakeMessage("past_day") };
  if (offset > horizon) return { ok: false, code: "beyond_horizon", message: intakeMessage("beyond_horizon", { config, now }), data: { dernier_jour: lastDay } };
  const modes = config.modes || { emporter: true, place: true, livraison: true };
  if (a.mode === "livraison" && modes.livraison === false) return { ok: false, code: "mode_disabled", message: intakeMessage("mode_disabled", { detail: "livraison" }) };
  if (a.mode === "emporter" && modes.emporter === false) return { ok: false, code: "mode_disabled", message: intakeMessage("mode_disabled", { detail: "emporter" }) };
  const label = relativeDayLabel(dateKey, todayKey).toLowerCase();
  if (offset === 0 && config.forceClosed) return { ok: false, code: "force_closed", message: `${intakeMessage("force_closed")} Proposez un autre jour.` };
  const open = pickupDays(config, now).some((d) => d.dateKey === dateKey);
  if (!open) return { ok: false, code: "closed_day", message: `C'est fermé ${label}. Proposez un autre jour.` };

  const booked = await getPickupBooked(config.id);
  const slots = realPickupSlots(config, a.nb_pizzas, booked, 400, now, { dateKey });
  const free = slots.filter((s) => !s.full).map((s) => s.mins);
  const nextDay = () => {
    for (const d of pickupDays(config, now)) {
      if (dateKeyDiffDays(dateKey, d.dateKey) <= 0) continue;
      if (realPickupSlots(config, a.nb_pizzas, booked, 400, now, { dateKey: d.dateKey }).some((s) => !s.full)) return ` Le prochain jour avec de la place : ${relativeDayLabel(d.dateKey, todayKey).toLowerCase()}.`;
    }
    return "";
  };
  if (!slots.length) return { ok: false, code: "no_slot", message: `Il n'y a plus de créneau ${label}.${nextDay()}`, data: { dernier_jour: lastDay } };
  if (!free.length) return { ok: false, code: "full", message: `Tout est complet ${label} pour ${a.nb_pizzas} ${a.nb_pizzas > 1 ? "pizzas" : "pizza"}.${nextDay()}`, data: { dernier_jour: lastDay } };
  // Tout le jour, pas un extrait : le modèle prenait quatre créneaux pour la liste complète
  // et refusait les autres. L'heure demandée reçoit un oui/non, avec la raison du non.
  const step = config.slots?.interval || 15;
  const wanted = parseHourLabel(a.heure_souhaitee);
  let wantedCode: SlotErrorCode | null = null;
  if (wanted != null && !free.includes(wanted)) {
    const check = validatePickupSlot(config, { dateKey, mins: wanted }, a.nb_pizzas, booked, now);
    wantedCode = check.ok ? "too_soon" : check.code;
  }
  return {
    ok: true,
    message: slotsMessage({ dayLabel: label, free, step, lead: config.slots?.lead || 20, wanted, wantedCode }),
    data: { jour: toIsoDate(dateKey), ...slotsData(free, step, wanted), dernier_jour: lastDay },
  };
}

/* -------------------------------------------------------------- commander */

/** Lance une tâche après la réponse (after() de Next) ; hors contexte de requête, l'exécute tout de suite. */
async function later(task: () => Promise<unknown>): Promise<void> {
  const run = () => task().catch((e) => console.error("[standard] tâche différée en échec", e));
  try {
    after(run);
  } catch {
    await run();
  }
}

/**
 * En deux temps (order-recap.ts). Premier appel : tout est contrôlé comme pour
 * une vraie commande, rien n'est écrit, et l'agent reçoit la phrase à faire
 * valider — articles relus sur la carte, créneau, total. Second appel, pour la
 * même commande : la réponse part aussitôt (« c'est enregistré ») et l'écriture
 * suit, hors du chemin de la voix. Le journal de l'appel fait le lien
 * (devis:<empreinte> puis commande:<empreinte>) ; un troisième appel identique
 * ne crée pas de doublon. Si l'écriture échoue après coup — créneau pris
 * entre-temps, base injoignable —, l'appel passe en « À rappeler » avec la
 * commande : le client a entendu oui, le pizzaiolo doit le savoir.
 */
async function commander(svc: Svc, call: PhoneCallRow, ctx: StandardContext, a: CommanderArgs, now: Date): Promise<ToolResult> {
  const { config } = ctx;
  const tz = config.timezone || "Europe/Paris";
  const dateKey = normalizeIsoDate(a.date) ?? resolveDayWord(a.date, now, tz);
  const mins = parseHourLabel(a.heure);
  if (!dateKey || mins == null) return { ok: false, code: "invalid_date", message: "Je n'ai pas compris le jour ou l'heure du créneau. Redemandez le jour, puis l'heure (par exemple 19h30)." };
  const phone = clientPhone(call, ctx, a.telephone);
  if (!phone) return { ok: false, code: "phone_required", message: PHONE_REQUIRED };

  const input = {
    lines: a.articles.map((it) => ({ name: it.nom, qty: it.quantite, size: it.taille, supplements: it.supplements, note: it.remarque, upsell: it.suggere })),
    mode: a.mode,
    slot: { dateKey, mins },
    firstName: a.prenom,
    lastName: a.nom,
    phone,
    address: a.adresse,
    notes: a.remarques,
  };
  // La carte est celle du contexte, lue une fois pour cet appel d'outil : ni le devis ni l'écriture ne la relisent.
  const opts: PlaceOrderOptions = { source: "standard", byName: true, requireSlot: true, phoneRule: "fr", requireEmail: false, toConfirm: config.standardOrderValidation === true, sideEffects: "inline", now, menu: ctx.menu };
  const refused = (error: { code: string; message: string; suggestions?: string[] }): ToolResult => ({ ok: false, code: error.code, message: error.message, data: error.suggestions ? { suggestions: error.suggestions } : undefined });

  // L'empreinte se calcule en mémoire : au second appel, rien ne retient la réponse.
  const resolved = resolveLines(input.lines, ctx.menu, { byName: true, now, timezone: tz });
  if (!resolved.ok) return refused(resolved.error);
  const fingerprint = orderFingerprint(resolved.items, a.mode, dateKey, mins);
  const events = Array.isArray(call.events) ? (call.events as { name?: string; code?: string; at?: string }[]) : [];
  const first = (state: string) => events.find((e) => e?.name === "standard_commander" && e.code === `${state}:${fingerprint}`);
  // Deux appels coup sur coup ne valent pas un oui : dire la phrase et entendre la réponse prend plusieurs secondes.
  const quotedAt = first("devis")?.at ? Date.parse(first("devis")!.at!) : NaN;
  const heard = Number.isFinite(quotedAt) && now.getTime() - quotedAt >= MIN_VALIDATION_MS;
  const customerName = [a.prenom, a.nom].filter(Boolean).join(" ").trim();
  const today = dateKeyDiffDays(dateKeyInTz(now, tz), dateKey) === 0;
  const slot = today ? `à ${minToLabel(mins)}` : slotPhrase(dateKey, mins, now, tz);
  const articles = resolved.items.map((i) => `${i.qty}× ${i.name}${i.size ? ` (${i.size})` : ""}`);

  const mobile = isFrenchMobile(phoneToE164FR(phone));
  const sms = mobile && (smsConfigured() || process.env.STANDARD_SANDBOX === "1");
  // La phrase à dire, et rien de plus : le client vient d'entendre les articles et le total.
  let saved = `C'est enregistré, à régler ${a.mode === "livraison" ? "à la livraison" : "sur place"}.`;
  if (config.standardOrderValidation) saved += sms ? " Le pizzaiolo confirme par SMS dans quelques minutes." : " Le pizzaiolo rappelle en cas de souci.";
  else if (sms && config.standardSmsRecap !== false) saved += " Le récapitulatif arrive par SMS.";
  const done: ToolResult = { ok: true, code: `commande:${fingerprint}`, message: saved, data: { etat: "enregistree", jour: toIsoDate(dateKey), heure: hhmm(mins), articles, a_confirmer: config.standardOrderValidation === true } };

  // Déjà enregistrée pendant cet appel (outil rappelé une fois de trop) : pas de doublon.
  if (first("commande")) return done;

  if (heard) {
    // Le client a dit oui : on répond, puis on écrit. Tout a été contrôlé au devis, quelques secondes plus tôt.
    await later(async () => {
      const placed = await placeOrder(svc, config, input, opts);
      if (!placed.ok) {
        console.error(`[standard] commande validée mais non enregistrée (${placed.error.code}) — appel ${call.id}`);
        await flagUnregisteredOrder(svc, call.id, `${articles.join(", ")}, ${slot}`, placed.error.message);
        return;
      }
      await linkOrder(svc, call.id, placed.orderId, { name: customerName, phone });
      await sendOrderRecapSms(svc, placed.orderId).catch(() => undefined);
    });
    return done;
  }

  // Le client n'a pas encore entendu cette commande : on la contrôle en entier et on la lui fait valider, total compris.
  const quote = await quoteOrder(svc, config, input, opts);
  if (!quote.ok) return refused(quote.error);
  const check = { items: quote.items, mode: a.mode, slot, total: quote.total };
  // Si l'appel s'arrête ici, le journal garde la commande et le nom : le pizzaiolo rappelle (calls.ts).
  await later(() => noteCustomer(svc, call.id, { name: customerName, phone }));
  return {
    ok: true,
    code: `devis:${fingerprint}`,
    message: `Rien n'est encore enregistré. Fais valider par le client, en une phrase : « ${orderCheckPhrase(check)} » Dès qu'il dit oui, rappelle standard_commander avec les mêmes arguments pour enregistrer.`,
    data: { etat: "a_valider", total: quote.total, jour: toIsoDate(dateKey), heure: hhmm(mins), articles },
    note: orderLine(check),
  };
}

/* ---------------------------------------------------------- réservations */

function reservationGate(ctx: StandardContext, party: number): ToolResult | null {
  const r = ctx.config.reservation;
  if (!r || r.enabled === false) return { ok: false, code: "reservation_disabled", message: "Les réservations de table ne se prennent pas par téléphone. Proposez une commande à emporter ou prenez un message." };
  const max = r.maxParty || 8;
  if (party > max) return { ok: false, code: "party_too_large", message: `Au-delà de ${max} personnes, c'est l'équipe qui organise : prenez un message avec le nom, le numéro et le nombre de personnes.` };
  return null;
}

async function reservationCreneaux(svc: Svc, ctx: StandardContext, a: ReservationCreneauxArgs, now: Date): Promise<ToolResult> {
  const { config } = ctx;
  const tz = config.timezone || "Europe/Paris";
  const gate = reservationGate(ctx, a.nb_personnes);
  if (gate) return gate;
  const todayKey = dateKeyInTz(now, tz);
  const dateKey = resolveDayWord(a.jour, now, tz);
  if (!dateKey) return { ok: false, code: "invalid_date", message: `Je n'ai pas compris le jour « ${a.jour} ». Demandez un jour précis.` };
  const offset = dateKeyDiffDays(todayKey, dateKey);
  if (offset < 0) return { ok: false, code: "past_day", message: intakeMessage("past_day") };
  if (offset > 13) return { ok: false, code: "beyond_horizon", message: "Les réservations se prennent jusqu'à deux semaines à l'avance." };
  const label = relativeDayLabel(dateKey, todayKey).toLowerCase();
  const day = scheduleOn(config, dateKey);
  if (!day || day.closed) return { ok: false, code: "closed_day", message: `C'est fermé ${label}. Proposez un autre jour.` };
  if (offset === 0 && config.forceClosed) return { ok: false, code: "force_closed", message: `${intakeMessage("force_closed")} Proposez un autre jour.` };

  const plan = await loadSeatingPlan(svc, config.id);
  const tableMode = seatingMode(plan) === "tables";
  const [bookedSeats, rows] = await Promise.all([getReservationBooked(config.id, config.reservation.duration || 90), tableMode ? getReservationRows(config.id, { withIds: true }) : Promise.resolve([])]);
  const tableCheck = tableMode ? tableCheckFor(plan, rows, config, a.nb_personnes, null, now) : undefined;
  const services = reservationSlots(config, dateKey, offset, a.nb_personnes, bookedSeats, localClock(now, tz), tableCheck);
  const free = services.flatMap((s) => s.slots.filter((x) => !x.full).map((x) => x.mins));
  if (!free.length) return { ok: false, code: "full", message: `Plus de table ${label} pour ${a.nb_personnes} ${a.nb_personnes > 1 ? "personnes" : "personne"}. Proposez un autre jour.` };
  // Même règle que pour les commandes : tout le jour, et un oui/non sur l'heure demandée.
  const step = config.reservation.interval || 30;
  const wanted = parseHourLabel(a.heure_souhaitee);
  return {
    ok: true,
    message: slotsMessage({ dayLabel: label, free, step, lead: 0, wanted }),
    data: { jour: toIsoDate(dateKey), ...slotsData(free, step, wanted) },
  };
}

async function reserver(svc: Svc, call: PhoneCallRow, ctx: StandardContext, a: ReserverArgs, now: Date): Promise<ToolResult> {
  const { config } = ctx;
  const tz = config.timezone || "Europe/Paris";
  const gate = reservationGate(ctx, a.nb_personnes);
  if (gate) return gate;
  const dateKey = normalizeIsoDate(a.date) ?? resolveDayWord(a.date, now, tz);
  const mins = parseHourLabel(a.heure);
  if (!dateKey || mins == null) return { ok: false, code: "invalid_date", message: "Je n'ai pas compris le jour ou l'heure. Redemandez-les au client." };
  const todayKey = dateKeyInTz(now, tz);
  const offset = dateKeyDiffDays(todayKey, dateKey);
  if (offset < 0) return { ok: false, code: "past_day", message: intakeMessage("past_day") };
  const phone = clientPhone(call, ctx, a.telephone);
  if (!phone) return { ok: false, code: "phone_required", message: PHONE_REQUIRED };
  const name = a.prenom_nom.trim();

  const plan = await loadSeatingPlan(svc, config.id);
  const tableMode = seatingMode(plan) === "tables";
  if (tableMode) {
    const bookings = await loadSeatingDay(svc, config.id, dateKey, config, now);
    const stable = isFrozen({ date: dateKey, mins }, config, now);
    const probe = solveDay(plan, config.reservation.duration || 90, bookings, { key: " candidat", party: a.nb_personnes, mins, zoneId: null }, { stable });
    if (!probe.ok) return { ok: false, code: "no_table", message: `${NO_TABLE(a.nb_personnes)} Proposez une autre heure.` };
  }
  const { data: existing } = await svc.from("reservation").select("public_ref").eq("pizzeria_id", config.id);
  const ref = nextOrderRef((existing || []).map((r) => r.public_ref), "R");
  const { data: inserted, error } = await svc
    .from("reservation")
    .insert({
      pizzeria_id: config.id,
      public_ref: ref,
      source: "standard",
      name,
      phone,
      email: "",
      party: a.nb_personnes,
      date: dateKey,
      mins,
      status: "confirmee",
      notes: a.remarques?.trim() || null,
      zone_id: null,
    })
    .select("id")
    .single();
  if (error || !inserted) return { ok: false, code: "error", message: "Je n'ai pas réussi à enregistrer la réservation. Proposez de prendre un message." };
  if (tableMode) {
    const seated = await seatReservation(svc, { pizzeriaId: config.id, config, plan, id: inserted.id, dateKey, mins, party: a.nb_personnes, zoneId: null, now });
    if (!seated.ok) {
      await svc.from("reservation").delete().eq("id", inserted.id);
      return { ok: false, code: seated.code === "taken" ? "taken" : "no_table", message: `${seated.code === "taken" ? TAKEN : seated.error} Proposez une autre heure.` };
    }
  }
  await linkReservation(svc, call.id, inserted.id, { name, phone });
  return {
    ok: true,
    message: `C'est réservé : ${a.nb_personnes} ${a.nb_personnes > 1 ? "personnes" : "personne"} ${slotPhrase(dateKey, mins, now, tz)}, au nom de ${name}.`,
    data: { reference: ref, jour: toIsoDate(dateKey), heure: hhmm(mins), personnes: a.nb_personnes },
  };
}

/* ---------------------------------------------------------------- message */

async function message(svc: Svc, call: PhoneCallRow, ctx: StandardContext, a: MessageArgs): Promise<ToolResult> {
  await leaveMessage(svc, call.id, { motif: a.motif, message: a.message, name: a.prenom_nom?.trim() || null, phone: clientPhone(call, ctx, a.telephone) });
  return {
    ok: true,
    message: a.motif === "rappel" || a.motif === "reclamation" ? "C'est noté, l'équipe rappelle dès que possible." : "C'est noté, je transmets à l'équipe.",
  };
}

/* ------------------------------------------------------------- dispatcher */

export async function runStandardTool<N extends StandardToolName>(
  svc: Svc,
  call: PhoneCallRow,
  ctx: StandardContext,
  name: N,
  args: ToolArgsByName[N],
  now = new Date(),
): Promise<ToolResult> {
  let result: ToolResult;
  try {
    switch (name) {
      case "standard_creneaux":
        result = await creneaux(ctx, args as CreneauxArgs, now);
        break;
      case "standard_commander":
        result = await commander(svc, call, ctx, args as CommanderArgs, now);
        break;
      case "standard_reservation_creneaux":
        result = await reservationCreneaux(svc, ctx, args as ReservationCreneauxArgs, now);
        break;
      case "standard_reserver":
        result = await reserver(svc, call, ctx, args as ReserverArgs, now);
        break;
      case "standard_message":
        result = await message(svc, call, ctx, args as MessageArgs);
        break;
      default:
        result = { ok: false, code: "unknown_tool", message: "Outil inconnu." };
    }
  } catch (e) {
    console.error(`[standard] outil ${name} en échec`, e);
    result = { ok: false, code: "error", message: "Je n'ai pas réussi à enregistrer, pouvez-vous répéter ?" };
  }
  await appendCallEvent(svc, call, { name, ok: result.ok, code: result.code, note: result.note }).catch(() => undefined);
  // La note est pour le journal : le modèle ne reçoit que la réponse.
  const { note: _note, ...sent } = result;
  return sent;
}
