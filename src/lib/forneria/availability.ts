/**
 * Forneria — logique horaires, ouverture auto & créneaux.
 * Portée depuis common.jsx. Les fonctions de créneaux acceptent une fonction
 * `bookedAt` (injectée depuis la DB côté serveur) pour le calcul de capacité ;
 * elles tombent sur 0 par défaut (affichage optimiste).
 */
import type {
  DaySchedule,
  LocationOverride,
  PickupSlot,
  PizzeriaConfig,
  ReservationDay,
  ReservationSlot,
  WeekSchedule,
} from "./types";
import { DAYS, DEFAULT_SCHEDULE, DOW } from "./defaults";
import { fmtTime, minToLabel, toMin } from "./format";
import { addDaysToDateKey, dateKeyDiffDays, dateKeyInTz, minutesInTz, parseDateKey, relativeDayLabel } from "./time";
import { activeClosure, closureOn } from "./closures";

export const getSchedule = (config: Pick<PizzeriaConfig, "schedule">): WeekSchedule =>
  (config && config.schedule) || DEFAULT_SCHEDULE;

/** Les fermetures datées, facultatives dans les signatures : une config partielle n'en a pas. */
type WithClosures = Partial<Pick<PizzeriaConfig, "closures">>;

/**
 * Le planning d'un jour PRÉCIS : celui de la semaine, sauf fermeture datée ce
 * jour-là (congés, « ce soir ») — alors fermé. Toute lecture d'un jour daté
 * passe par ici : vitrine, ajout au comptoir, standard, validation serveur.
 */
export function scheduleOn(config: Pick<PizzeriaConfig, "schedule"> & WithClosures, dateKey: string): DaySchedule | undefined {
  if (closureOn(config, dateKey)) return { closed: true, slots: [] };
  const dow = dowOfDateKey(dateKey);
  return dow ? getSchedule(config)[dow] : undefined;
}

/* ------------------------------------------------------- horizon de commande */

/** « Aujourd'hui + 3 jours » : la fenêtre historique, codée en dur avant le réglage. */
export const DEFAULT_ORDER_HORIZON_DAYS = 3;
export const MAX_ORDER_HORIZON_DAYS = 30;

/**
 * Jusqu'à combien de jours à l'avance on accepte une commande (0 = aujourd'hui
 * seulement). Entier borné : une valeur absente ou aberrante retombe sur le
 * défaut, jamais sur « aucun jour ».
 */
export function orderHorizonDays(config: Partial<Pick<PizzeriaConfig, "orderHorizonDays">> | null | undefined): number {
  const raw = config?.orderHorizonDays;
  if (typeof raw !== "number" || !Number.isFinite(raw)) return DEFAULT_ORDER_HORIZON_DAYS;
  return Math.min(MAX_ORDER_HORIZON_DAYS, Math.max(0, Math.round(raw)));
}

export function fmtSlots(day?: { closed: boolean; slots: [string, string][] }) {
  if (!day || day.closed || !(day.slots || []).length) return "Fermé";
  return day.slots.map(([a, b]) => `${fmtTime(a)}–${fmtTime(b)}`).join(" · ");
}

export function todayHours(config: Pick<PizzeriaConfig, "schedule">, now = new Date()) {
  return fmtSlots(getSchedule(config)[DOW[now.getDay()]]);
}

export function isOpenNow(config: Pick<PizzeriaConfig, "schedule" | "forceClosed"> & WithClosures & Partial<Pick<PizzeriaConfig, "timezone">>, now = new Date()) {
  if (config && config.forceClosed) return false;
  if (config?.closures?.length && activeClosure(config, now)) return false;
  const day = getSchedule(config)[DOW[now.getDay()]];
  if (!day || day.closed) return false;
  const cur = now.getHours() * 60 + now.getMinutes();
  return (day.slots || []).some(([a, b]) => cur >= toMin(a) && cur <= toMin(b));
}

/* ------------------------------------------------- localisation (food trucks) */

/** Clé DOW ("lun"…"dim") du jour courant dans le fuseau de la pizzeria. */
export function todayDayKey(config: Pick<PizzeriaConfig, "timezone">, now = new Date()): string {
  const p = parseDateKey(dateKeyInTz(now, config.timezone || "Europe/Paris"));
  return p ? DOW[new Date(Date.UTC(p.y, p.m - 1, p.d)).getUTCDay()] : DOW[now.getDay()];
}

/** Adresse effective d'un jour : adresse spécifique du jour, sinon adresse principale. */
export function dayAddress(config: Pick<PizzeriaConfig, "schedule" | "address">, dayKey: string): string {
  return getSchedule(config)[dayKey]?.address?.trim() || config.address;
}

/** Au moins un jour a une adresse spécifique (pilote l'affichage vitrine). */
export function hasDayAddresses(config: Pick<PizzeriaConfig, "schedule">): boolean {
  return DOW.some((k) => !!getSchedule(config)[k]?.address?.trim());
}

/** Annonce de localisation active aujourd'hui (fuseau pizzeria), sinon null. */
export function activeLocationOverride(
  config: Pick<PizzeriaConfig, "locationOverride" | "timezone">,
  now = new Date(),
): LocationOverride | null {
  const o = config.locationOverride;
  if (!o?.date || (!o.address?.trim() && !o.note?.trim())) return null;
  const todayKey = dateKeyInTz(now, config.timezone || "Europe/Paris");
  return dateKeyDiffDays(o.date, todayKey) === 0 ? o : null;
}

/** Adresse du moment : annonce ponctuelle prioritaire, sinon adresse du jour. */
export function currentAddress(
  config: Pick<PizzeriaConfig, "schedule" | "address" | "locationOverride" | "timezone">,
  now = new Date(),
): string {
  return activeLocationOverride(config, now)?.address?.trim() || dayAddress(config, todayDayKey(config, now));
}

export type OpeningPastille = {
  open: boolean;
  /** « Ouvert · jusqu'à 22:00 » ou « Ouvre demain à 18:30 ». */
  text: string;
  /** Lieu du jour visé — food trucks (adresse par jour) ou annonce ponctuelle ; null sinon. */
  address: string | null;
};

/**
 * Pastille d'ouverture de la vitrine : état réel calculé dans le fuseau de la
 * pizzeria (les pages vitrine sont rendues sur Vercel en UTC — l'heure du
 * serveur mentirait de 1-2 h). En fermeture exceptionnelle, on vise le
 * prochain jour ouvré. null si le planning n'a aucun créneau.
 */
export function openingPastille(
  config: Pick<PizzeriaConfig, "schedule" | "timezone" | "address"> &
    Partial<Pick<PizzeriaConfig, "forceClosed" | "locationOverride" | "closures">>,
  now = new Date(),
): OpeningPastille | null {
  const sch = getSchedule(config);
  const tz = config.timezone || "Europe/Paris";
  const todayKey = dateKeyInTz(now, tz);
  const nowM = minutesInTz(now, tz);
  const foodTruck = hasDayAddresses(config);
  // Lieu du jour visé : annonce ponctuelle prioritaire (aujourd'hui seulement),
  // sinon l'adresse du jour pour les food trucks ; les pizzerias fixes n'ont
  // pas besoin de rappeler leur adresse dans le hero.
  const addressFor = (dayKey: string, isToday: boolean): string | null => {
    const override = isToday ? activeLocationOverride(config, now)?.address?.trim() : null;
    if (override) return override;
    return foodTruck ? dayAddress(config, dayKey) : null;
  };
  for (let d = 0; d < 8; d++) {
    if (d === 0 && config.forceClosed) continue;
    // Congés : on vise le premier jour ouvert après la fermeture.
    if (closureOn(config, addDaysToDateKey(todayKey, d))) continue;
    const p = parseDateKey(addDaysToDateKey(todayKey, d));
    if (!p) return null;
    const dayKey = DOW[new Date(Date.UTC(p.y, p.m - 1, p.d)).getUTCDay()];
    const day = sch[dayKey];
    if (!day || day.closed) continue;
    for (const [a, b] of day.slots || []) {
      if (d === 0 && nowM >= toMin(a) && nowM <= toMin(b)) {
        return { open: true, text: `Ouvert · jusqu'à ${fmtTime(b)}`, address: addressFor(dayKey, true) };
      }
      if (d === 0 && toMin(a) <= nowM) continue;
      const when = d === 0 ? "aujourd'hui" : d === 1 ? "demain" : DAYS.find((x) => x[0] === dayKey)![1].toLowerCase();
      return { open: false, text: `Ouvre ${when} à ${fmtTime(a)}`, address: addressFor(dayKey, d === 0) };
    }
  }
  return null;
}

/* ----------------------------------------------------------- créneaux retrait */
function hashInt(str: string) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

const dayLabel = (offset: number, date: Date) =>
  offset === 0
    ? "Aujourd'hui"
    : offset === 1
    ? "Demain"
    : `${(DAYS.find((d) => d[0] === DOW[date.getDay()]) || ["", ""])[1].slice(0, 3)}. ${date.getDate()}`;

/** Clé DOW ("lun"…"dim") d'un dateKey, ou null s'il est malformé. */
function dowOfDateKey(dateKey: string): string | null {
  const p = parseDateKey(dateKey);
  return p ? DOW[new Date(Date.UTC(p.y, p.m - 1, p.d)).getUTCDay()] : null;
}

/**
 * Libellé court d'un jour proposé à la commande : « Aujourd'hui », « Demain »,
 * « Mer. 24 » — et « Mer. 24 sept. » au-delà d'une semaine : avec un horizon
 * de quinze jours, « Mer. 24 » seul devient ambigu en fin de mois.
 */
function pickupDayLabel(offset: number, dateKey: string): string {
  if (offset === 0) return "Aujourd'hui";
  if (offset === 1) return "Demain";
  const p = parseDateKey(dateKey);
  if (!p) return dateKey;
  const date = new Date(Date.UTC(p.y, p.m - 1, p.d));
  const day = (DAYS.find((d) => d[0] === DOW[date.getUTCDay()]) || ["", ""])[1].slice(0, 3);
  if (offset < 7) return `${day}. ${p.d}`;
  const month = new Intl.DateTimeFormat("fr-FR", { month: "short", timeZone: "UTC" }).format(date);
  return `${day}. ${p.d} ${month}`;
}

export type BookedLookup = (dateKey: string, mins: number) => number;
/** Un jour ouvert dans l'horizon de commande — la rangée de puces de jour. */
export type PickupDay = { dayOffset: number; dateKey: string; label: string };
/** `dateKey` : ne rendre que ce jour ; `horizonDays` : forcer l'horizon (sinon celui de la config). */
export type PickupOpts = { dateKey?: string; horizonDays?: number };

type SlotConfig = Pick<PizzeriaConfig, "schedule" | "slots"> & Partial<Pick<PizzeriaConfig, "timezone" | "orderHorizonDays" | "closures">>;

function slotParams(config: Pick<PizzeriaConfig, "slots">) {
  const s = config.slots || { interval: 15, capacity: 8, lead: 20 };
  return { interval: s.interval || 15, capacity: s.capacity || 8, lead: s.lead || 20 };
}

/** Les minutes de début de créneau d'un jour : la grille `interval` posée sur chaque plage d'ouverture. */
function dayGrid(day: { closed: boolean; slots: [string, string][] } | undefined, interval: number): number[] {
  if (!day || day.closed) return [];
  const out: number[] = [];
  for (const [a, b] of day.slots || []) {
    const start = toMin(a);
    const end = toMin(b);
    for (let m = Math.ceil(start / interval) * interval; m <= end - 1; m += interval) out.push(m);
  }
  return out;
}

/**
 * Les jours ouverts dans l'horizon de commande, fuseau pizzeria, sans regarder
 * la capacité — c'est la rangée de puces de jour de la vitrine et du QuickAdd.
 */
export function pickupDays(
  config: Pick<PizzeriaConfig, "schedule"> & Partial<Pick<PizzeriaConfig, "timezone" | "orderHorizonDays" | "closures">>,
  now = new Date(),
  opts: Pick<PickupOpts, "horizonDays"> = {},
): PickupDay[] {
  const tz = config.timezone || "Europe/Paris";
  const todayKey = dateKeyInTz(now, tz);
  const horizon = opts.horizonDays ?? orderHorizonDays(config);
  const out: PickupDay[] = [];
  for (let d = 0; d <= horizon; d++) {
    const dateKey = addDaysToDateKey(todayKey, d);
    const day = scheduleOn(config, dateKey);
    if (!day || day.closed || !(day.slots || []).length) continue;
    out.push({ dayOffset: d, dateKey, label: pickupDayLabel(d, dateKey) });
  }
  return out;
}

/**
 * Créneaux de retrait proposés sur la vitrine, capacité-aware. `booked` =
 * pizzas déjà réservées. Une base optimiste déterministe s'ajoute aux
 * réservations réelles pour ne jamais afficher un four vide.
 *
 * Jours et minutes se calculent dans le fuseau de la pizzeria (le serveur
 * valide le créneau dans ce fuseau-là : un client à l'étranger doit voir la
 * même frontière). L'horizon vient de la config (`orderHorizonDays`, défaut
 * « aujourd'hui + 3 ») ; `opts.dateKey` ne rend que ce jour.
 */
export function pickupSlots(
  config: SlotConfig,
  need = 1,
  booked: BookedLookup = () => 0,
  maxOut = 18,
  now = new Date(),
  opts: PickupOpts = {},
): PickupSlot[] {
  const { interval, capacity, lead } = slotParams(config);
  const tz = config.timezone || "Europe/Paris";
  const todayKey = dateKeyInTz(now, tz);
  const nowM = minutesInTz(now, tz);
  const horizon = opts.horizonDays ?? orderHorizonDays(config);
  const out: PickupSlot[] = [];
  for (let d = 0; d <= horizon && out.length < maxOut; d++) {
    const dateKey = addDaysToDateKey(todayKey, d);
    if (opts.dateKey && dateKeyDiffDays(opts.dateKey, dateKey) !== 0) continue;
    const day = scheduleOn(config, dateKey);
    if (!day || day.closed) continue;
    const label = pickupDayLabel(d, dateKey);
    for (const m of dayGrid(day, interval)) {
      if (d === 0 && m < nowM + lead) continue;
      const base = hashInt(dateKey + "_" + m) % Math.max(1, Math.ceil(capacity / 2));
      const remaining = Math.max(0, capacity - base - booked(dateKey, m));
      out.push({ dayOffset: d, dateKey, dayLabel: label, mins: m, t: minToLabel(m), remaining, capacity, full: remaining < need });
      if (out.length >= maxOut) break;
    }
  }
  return out;
}

export type OvenDay = { key: string; label: string; slots: PickupSlot[] };

/**
 * Grille « charge du four » pour le dashboard : chiffres réels (sans la base
 * optimiste de `pickupSlots`), sans cap ni délai mini — le `lead` est un délai
 * de commande client, les pizzas des créneaux imminents restent à produire.
 * Jours et minutes calculés dans le fuseau de la pizzeria, pas celui du
 * navigateur. Pour aujourd'hui, on garde les créneaux non entièrement écoulés
 * (`m + interval > nowM`) et on retourne toujours une entrée, même vide.
 * `span` = nombre de jours rendus, par défaut l'horizon de commande + 1.
 */
export function ovenLoadDays(
  config: Pick<PizzeriaConfig, "schedule" | "slots" | "timezone"> & Partial<Pick<PizzeriaConfig, "orderHorizonDays" | "closures">>,
  booked: BookedLookup = () => 0,
  now = new Date(),
  span?: number,
): OvenDay[] {
  const tz = config.timezone || "Europe/Paris";
  const { interval, capacity } = slotParams(config);
  const todayKey = dateKeyInTz(now, tz);
  const nowM = minutesInTz(now, tz);
  const days = span ?? orderHorizonDays(config) + 1;
  const out: OvenDay[] = [];
  for (let d = 0; d < days; d++) {
    const dateKey = addDaysToDateKey(todayKey, d);
    const dow = dowOfDateKey(dateKey);
    if (!dow) continue;
    const label = relativeDayLabel(dateKey, todayKey);
    const slots: PickupSlot[] = [];
    const day = scheduleOn(config, dateKey);
    for (const m of dayGrid(day, interval)) {
      if (d === 0 && m + interval <= nowM) continue;
      const remaining = Math.max(0, capacity - booked(dateKey, m));
      slots.push({ dayOffset: d, dateKey, dayLabel: label, mins: m, t: minToLabel(m), remaining, capacity, full: remaining <= 0 });
    }
    if (d === 0 || slots.length) out.push({ key: dateKey, label, slots });
  }
  return out;
}

/**
 * Créneaux sélectionnables côté admin (QuickAdd) et par le standard
 * téléphonique : capacité réelle (sans la base optimiste vitrine), `lead`
 * appliqué — le four a quand même besoin du délai de préparation pour une
 * commande prise au téléphone. `opts.dateKey` ne rend que ce jour.
 */
export function realPickupSlots(
  config: Pick<PizzeriaConfig, "schedule" | "slots" | "timezone"> & Partial<Pick<PizzeriaConfig, "orderHorizonDays" | "closures">>,
  need = 1,
  booked: BookedLookup = () => 0,
  maxOut = 10,
  now = new Date(),
  opts: Pick<PickupOpts, "dateKey"> = {},
): PickupSlot[] {
  const tz = config.timezone || "Europe/Paris";
  const { lead } = slotParams(config);
  const nowM = minutesInTz(now, tz);
  const out: PickupSlot[] = [];
  for (const day of ovenLoadDays(config, booked, now)) {
    if (opts.dateKey && dateKeyDiffDays(opts.dateKey, day.key) !== 0) continue;
    for (const sl of day.slots) {
      if (sl.dayOffset === 0 && sl.mins < nowM + lead) continue;
      out.push({ ...sl, full: sl.remaining < need });
      if (out.length >= maxOut) return out;
    }
  }
  return out;
}

export type SlotErrorCode =
  | "invalid_date"
  | "past_day"
  | "beyond_horizon"
  | "force_closed"
  | "closed_day"
  | "outside_hours"
  | "off_grid"
  | "too_soon"
  | "full";

/**
 * LE point de contrôle serveur d'un créneau demandé — vitrine, ajout au
 * comptoir et standard téléphonique passent tous par ici avant d'insérer.
 * Tout se lit dans le fuseau de la pizzeria. La fermeture exceptionnelle ne
 * bloque que le jour même ; le délai mini tolère deux minutes (le temps du
 * checkout) ; la capacité est la capacité honnête, donc jamais plus stricte
 * que ce que la vitrine a montré.
 */
export function validatePickupSlot(
  config: Pick<PizzeriaConfig, "schedule" | "slots"> & Partial<Pick<PizzeriaConfig, "timezone" | "orderHorizonDays" | "forceClosed" | "closures">>,
  slot: { dateKey: string; mins: number },
  need = 1,
  booked: BookedLookup = () => 0,
  now = new Date(),
): { ok: true; remaining: number; dayOffset: number } | { ok: false; code: SlotErrorCode } {
  const { interval, capacity, lead } = slotParams(config);
  const tz = config.timezone || "Europe/Paris";
  const todayKey = dateKeyInTz(now, tz);
  const nowM = minutesInTz(now, tz);
  if (!parseDateKey(slot.dateKey) || !Number.isInteger(slot.mins) || slot.mins < 0 || slot.mins >= 24 * 60) return { ok: false, code: "invalid_date" };
  const offset = dateKeyDiffDays(todayKey, slot.dateKey);
  if (offset < 0) return { ok: false, code: "past_day" };
  if (offset > orderHorizonDays(config)) return { ok: false, code: "beyond_horizon" };
  if (offset === 0 && config.forceClosed) return { ok: false, code: "force_closed" };
  // Fermeture datée (congés) : le jour entier est fermé.
  const day = scheduleOn(config, slot.dateKey);
  if (!day || day.closed || !(day.slots || []).length) return { ok: false, code: "closed_day" };
  if (!(day.slots || []).some(([a, b]) => slot.mins >= toMin(a) && slot.mins <= toMin(b) - 1)) return { ok: false, code: "outside_hours" };
  if (slot.mins % interval !== 0) return { ok: false, code: "off_grid" };
  if (offset === 0 && slot.mins < nowM + lead - 2) return { ok: false, code: "too_soon" };
  const remaining = Math.max(0, capacity - booked(slot.dateKey, slot.mins));
  if (remaining < need) return { ok: false, code: "full" };
  return { ok: true, remaining, dayOffset: offset };
}

/* ----------------------------------------------------------- réservation */
export function reservationDays(
  config: Pick<PizzeriaConfig, "schedule"> & WithClosures,
  n = 7,
  now = new Date(),
): ReservationDay[] {
  const out: ReservationDay[] = [];
  for (let d = 0; d < 14 && out.length < n; d++) {
    const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() + d);
    const dateKey = `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
    const day = scheduleOn(config, dateKey);
    if (!day || day.closed) continue;
    out.push({
      offset: d,
      dateKey,
      label: dayLabel(d, date),
    });
  }
  return out;
}

/** Créneaux de réservation par service, capacité de salle-aware. */
export function reservationSlots(
  config: Pick<PizzeriaConfig, "reservation"> & WithClosures,
  dateKey: string,
  dayOffset: number,
  party = 2,
  bookedSeats: BookedLookup = () => 0,
  now = new Date(),
  // Une salle dessinée : c'est la table qui décide, pas la jauge. Le créneau
  // est complet quand aucune table ne convient, et `remaining` compte des
  // tables libres — sans la base optimiste, qui n'a plus de sens ici.
  tableCheck?: (dateKey: string, mins: number) => { ok: boolean; freeTables: number },
): { name: string; slots: ReservationSlot[] }[] {
  // Fermeture datée ce jour-là : aucune table à proposer.
  if (closureOn(config, dateKey)) return [];
  const r = config.reservation || ({} as PizzeriaConfig["reservation"]);
  const interval = r.interval || 30;
  const seats = r.seats || 30;
  const lead = r.lead || 60;
  const nowM = now.getHours() * 60 + now.getMinutes();
  const out: { name: string; slots: ReservationSlot[] }[] = [];
  (r.services || []).forEach((svc) => {
    const slots: ReservationSlot[] = [];
    for (let m = toMin(svc.start); m <= toMin(svc.end); m += interval) {
      if (dayOffset === 0 && m < nowM + lead) continue;
      if (tableCheck) {
        const c = tableCheck(dateKey, m);
        slots.push({ svc: svc.name, mins: m, t: minToLabel(m), remaining: c.freeTables, full: !c.ok });
        continue;
      }
      const base = hashInt(dateKey + "_r_" + m) % Math.max(1, Math.ceil(seats / 3));
      const booked = base + bookedSeats(dateKey, m);
      const remaining = Math.max(0, seats - booked);
      slots.push({ svc: svc.name, mins: m, t: minToLabel(m), remaining, full: remaining < party });
    }
    if (slots.length) out.push({ name: svc.name, slots });
  });
  return out;
}
