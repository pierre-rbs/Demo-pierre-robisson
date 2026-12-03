/**
 * Forneria — le vocabulaire de la page « Standard » du back-office.
 *
 * Module PUR (ni "use client" ni server-only) : libellés des issues d'appel,
 * numéros au format français, codes de renvoi d'appel, durées, regroupement
 * par jour et statistiques — tout ce que la page affiche sans toucher au
 * réseau. Les icônes y sont des noms ; le composant les résout en lucide.
 */
import { dateKeyDiffDays, dateKeyInTz } from "./time";
import type { PhoneCall, PhoneCallOutcome, PhoneCallStatus } from "./types";

export type OutcomeIcon = "receipt" | "calendar" | "info" | "message" | "missed" | "alert";

export const CALL_OUTCOMES: Record<PhoneCallOutcome, { label: string; tone: "basil" | "amber" | "tomato" | "neutral"; icon: OutcomeIcon }> = {
  commande: { label: "Commande", tone: "basil", icon: "receipt" },
  reservation: { label: "Réservation", tone: "basil", icon: "calendar" },
  renseignement: { label: "Renseignement", tone: "neutral", icon: "info" },
  message: { label: "Message", tone: "amber", icon: "message" },
  abandon: { label: "Sans suite", tone: "neutral", icon: "missed" },
  echec: { label: "Échec", tone: "tomato", icon: "alert" },
};

export const CALL_STATUS: Record<PhoneCallStatus, string> = { en_cours: "En cours", terminee: "Terminé", echec: "Échec" };

export const OUTCOME_FILTERS: [PhoneCallOutcome | "tous", string][] = [
  ["tous", "Tous"],
  ["commande", "Commandes"],
  ["reservation", "Réservations"],
  ["renseignement", "Renseignements"],
  ["message", "Messages"],
  ["abandon", "Sans suite"],
];

/** « +33612345678 » → « 06 12 34 56 78 » ; un numéro étranger reste tel quel ; vide → « Numéro masqué ». */
export function formatPhoneFR(raw: string | null | undefined): string {
  if (!raw) return "Numéro masqué";
  let s = raw.replace(/[^\d+]/g, "");
  if (s.startsWith("0033")) s = `+${s.slice(2)}`;
  if (s.startsWith("+33")) s = `0${s.slice(3)}`;
  if (/^0\d{9}$/.test(s)) return s.replace(/(\d{2})(?=\d)/g, "$1 ");
  return raw;
}

/**
 * Les « numéros polyvalents vérifiés » (NPV) du plan de numérotation français :
 * les seules tranches d'où un système automatisé a le droit d'APPELER (Arcep,
 * depuis 2023 ; chez Twilio, « Automated Outbound Calling » est un usage
 * interdit sur les 09 et les 01–05 ordinaires). Un 09 ordinaire reçoit, et
 * c'est tout ce qu'on demande à un standard ; les NPV, eux, s'affichent
 * volontiers « démarchage » sur le téléphone de celui qu'on appelle.
 */
const NPV_PREFIXES = ["+33162", "+33163", "+33270", "+33271", "+33377", "+33378", "+33424", "+33425", "+33568", "+33569", "+33948", "+33949"];

export function isVerifiedPolyvalentFR(e164: string | null | undefined): boolean {
  const n = (e164 ?? "").replace(/[^\d+]/g, "");
  return NPV_PREFIXES.some((p) => n.startsWith(p));
}

/**
 * Les codes de renvoi d'appel (GSM, tous opérateurs mobiles) vers le numéro du
 * standard : total, sur non-réponse, sur occupation — et leurs annulations.
 */
export function forwardingCodes(standardNumber: string): { national: string; unconditional: string; noAnswer: string; busy: string; cancelAll: string; cancelNoAnswer: string; cancelBusy: string } {
  let national = standardNumber.replace(/[^\d+]/g, "");
  if (national.startsWith("+33")) national = `0${national.slice(3)}`;
  else if (national.startsWith("+")) national = national.slice(1);
  return {
    national,
    unconditional: `*21*${national}#`,
    noAnswer: `*61*${national}#`,
    busy: `*67*${national}#`,
    cancelAll: "##21#",
    cancelNoAnswer: "##61#",
    cancelBusy: "##67#",
  };
}

/** 130 → « 2 min 10 », 45 → « 45 s », null → « — ». */
export function fmtDuration(s: number | null | undefined): string {
  if (s == null || !Number.isFinite(s)) return "—";
  const m = Math.floor(s / 60);
  const r = Math.round(s % 60);
  if (!m) return `${r} s`;
  return r ? `${m} min ${String(r).padStart(2, "0")}` : `${m} min`;
}

/** Heure locale d'un instant ISO, « 19h42 ». */
export function fmtClock(iso: string, tz: string): string {
  const d = new Date(iso);
  const parts = new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: tz }).formatToParts(d);
  const h = parts.find((p) => p.type === "hour")?.value ?? "00";
  const m = parts.find((p) => p.type === "minute")?.value ?? "00";
  return `${h}h${m}`;
}

export function callDayKey(call: Pick<PhoneCall, "started_at">, tz: string): string {
  return dateKeyInTz(new Date(call.started_at), tz);
}

/** Les appels par jour, les jours les plus récents d'abord (l'ordre des appels dans un jour est conservé). */
export function groupCallsByDay(calls: PhoneCall[], tz: string): { key: string; calls: PhoneCall[] }[] {
  const groups: { key: string; calls: PhoneCall[] }[] = [];
  for (const c of calls) {
    const key = callDayKey(c, tz);
    let g = groups.find((x) => x.key === key);
    if (!g) {
      g = { key, calls: [] };
      groups.push(g);
    }
    g.calls.push(c);
  }
  return groups.sort((a, b) => dateKeyDiffDays(a.key, b.key));
}

export type CallStats = { today: number; week: number; orders7d: number; reservations7d: number; callbacksPending: number };

export function callStats(calls: PhoneCall[], now: Date, tz: string): CallStats {
  const todayKey = dateKeyInTz(now, tz);
  const ageDays = (c: PhoneCall) => dateKeyDiffDays(callDayKey(c, tz), todayKey);
  const done = calls.filter((c) => c.status !== "en_cours");
  return {
    today: done.filter((c) => ageDays(c) === 0).length,
    week: done.filter((c) => ageDays(c) <= 6).length,
    orders7d: done.filter((c) => ageDays(c) <= 6 && c.order_id).length,
    reservations7d: done.filter((c) => ageDays(c) <= 6 && c.reservation_id).length,
    callbacksPending: calls.filter((c) => c.callback_requested && !c.callback_done_at).length,
  };
}

/** Le rappel est à faire tant que personne ne l'a coché. */
export const callbackPending = (c: Pick<PhoneCall, "callback_requested" | "callback_done_at">) => c.callback_requested && !c.callback_done_at;
