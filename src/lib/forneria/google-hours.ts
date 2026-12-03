/**
 * Forneria — les horaires d'une fiche Google Maps, tels que SerpAPI les rend en
 * français (hl=fr), convertis au format WeekSchedule de l'app.
 *
 * Module PUR (pas de server-only) : la conversion se teste sur des réponses
 * réelles sans clé d'API. L'appel vit dans integrations/google-place.ts.
 *
 * SerpAPI rend les horaires sous deux formes : `place_results.hours`, un
 * tableau d'objets à une clé ([{ "jeudi": "18:00–22:00" }, …]), et
 * `local_results[].operating_hours`, un objet ({ "lundi": "Fermé", … }). Les
 * valeurs : « 12:00–14:30, 19:00–23:00 », « Fermé », « Ouvert 24h/24 ».
 */
import { DAYS } from "./defaults";
import type { DaySchedule, TimeRange, WeekSchedule } from "./types";

/** « Lundi » → « lun », d'après les libellés de l'app. */
const DAY_BY_NAME = new Map(DAYS.map(([key, label]) => [label.toLowerCase(), key]));

/** Plage « 12:00–14:30 » : tiret demi-cadratin chez Google, simple tiret toléré. */
const RANGE_RE = /(\d{1,2}):(\d{2})\s*[–—-]\s*(\d{1,2}):(\d{2})/g;

/**
 * Dernière minute d'une journée. L'app ne sait pas faire passer un service
 * au-delà de minuit : « 18:30–01:00 » devient 18:30–23:59.
 */
const END_OF_DAY = "23:59";

const hhmm = (h: string, m: string) => `${h.padStart(2, "0")}:${m}`;

/** « jeudi », « Jeudi (Toussaint) » → « jeu » ; un intitulé qui n'est pas un jour → null. */
function dayKey(name: string): string | null {
  const first = name.trim().toLowerCase().split(/[\s(]/)[0];
  return DAY_BY_NAME.get(first) ?? null;
}

/** Une journée de la fiche → DaySchedule, ou null si le texte n'est pas compris. */
function parseDay(text: string): DaySchedule | null {
  const t = text.trim();
  if (/^ferm[ée]/i.test(t)) return { closed: true, slots: [] };
  if (/24\s*h\s*(\/|sur)\s*24/i.test(t)) return { closed: false, slots: [["00:00", END_OF_DAY]] };
  const slots: TimeRange[] = [];
  for (const [, h1, m1, h2, m2] of t.matchAll(RANGE_RE)) {
    if (+h1 > 23 || +m1 > 59 || +h2 > 24 || +m2 > 59) return null;
    const open = hhmm(h1, m1);
    const close = hhmm(h2, m2);
    // HH:MM à zéros : l'ordre des chaînes est celui des heures. Une fermeture
    // qui n'est pas après l'ouverture (00:00, 01:00…) tombe le lendemain.
    slots.push([open, close <= open || close > END_OF_DAY ? END_OF_DAY : close]);
  }
  return slots.length ? { closed: false, slots } : null;
}

/**
 * Les horaires de la fiche → WeekSchedule, ou null s'ils sont absents ou
 * incomplets. Tout ou rien : un jour manquant ou illisible fait rejeter la
 * semaine — des horaires à moitié devinés sur un site seraient pires que les
 * horaires par défaut, que l'on sait être à ajuster.
 */
export function scheduleFromGoogleHours(raw: unknown): WeekSchedule | null {
  const entries: [string, unknown][] = Array.isArray(raw)
    ? raw.flatMap((o) => (o && typeof o === "object" ? Object.entries(o) : []))
    : raw && typeof raw === "object"
      ? Object.entries(raw)
      : [];
  const days: WeekSchedule = {};
  for (const [name, text] of entries) {
    const key = dayKey(name);
    if (!key) continue;
    const day = typeof text === "string" ? parseDay(text) : null;
    if (!day) return null;
    days[key] = day;
  }
  if (!DAYS.every(([key]) => days[key])) return null;
  return Object.fromEntries(DAYS.map(([key]) => [key, days[key]]));
}
