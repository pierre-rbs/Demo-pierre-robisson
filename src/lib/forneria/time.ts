/**
 * Forneria — conversion des créneaux « heure locale pizzeria » en instants UTC.
 *
 * Les créneaux (pizza_order.slot_date/slot_mins, reservation.date/mins) sont
 * stockés en heure locale de la pizzeria : dateKey `YYYY-M-D` NON zero-paddé
 * (ex. "2026-7-6") + minutes depuis minuit. Jamais de comparaison lexicale ni
 * de `new Date(dateKey)` (parse ambigu selon les moteurs).
 */

export function parseDateKey(dateKey: string): { y: number; m: number; d: number } | null {
  const parts = (dateKey || "").split("-").map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return null;
  const [y, m, d] = parts;
  if (y < 2000 || m < 1 || m > 12 || d < 1 || d > 31) return null;
  return { y, m, d };
}

/** Offset (ms) du fuseau `timeZone` par rapport à UTC à l'instant donné. */
function tzOffsetMs(utcInstant: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour12: false,
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    second: "numeric",
  }).formatToParts(utcInstant);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value || 0);
  const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour") % 24, get("minute"), get("second"));
  return asUtc - utcInstant.getTime();
}

/** "2026-7-6" → "lundi 6 juillet 2026" (indépendant du fuseau du serveur). */
export function dateKeyLabel(dateKey: string): string {
  const p = parseDateKey(dateKey);
  if (!p) return dateKey;
  return new Intl.DateTimeFormat("fr-FR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(p.y, p.m - 1, p.d)));
}

/** dateKey "YYYY-M-D" (non zero-paddé) de l'instant donné dans le fuseau `timeZone`. */
export function dateKeyInTz(instant: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "numeric",
    day: "numeric",
  }).formatToParts(instant);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value || 0);
  return `${get("year")}-${get("month")}-${get("day")}`;
}

/** Minutes depuis minuit de l'instant donné dans le fuseau `timeZone`. */
export function minutesInTz(instant: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour12: false,
    hour: "numeric",
    minute: "numeric",
  }).formatToParts(instant);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value || 0);
  return (get("hour") % 24) * 60 + get("minute");
}

/** dateKey + n jours (arithmétique Date.UTC, jamais `new Date(dateKey)`). */
export function addDaysToDateKey(dateKey: string, days: number): string {
  const p = parseDateKey(dateKey);
  if (!p) return dateKey;
  const d = new Date(Date.UTC(p.y, p.m - 1, p.d + days));
  return `${d.getUTCFullYear()}-${d.getUTCMonth() + 1}-${d.getUTCDate()}`;
}

/** Nombre de jours entre deux dateKeys (b − a), via Date.UTC — jamais lexical. */
export function dateKeyDiffDays(a: string, b: string): number {
  const pa = parseDateKey(a);
  const pb = parseDateKey(b);
  if (!pa || !pb) return 0;
  return Math.round((Date.UTC(pb.y, pb.m - 1, pb.d) - Date.UTC(pa.y, pa.m - 1, pa.d)) / 86400000);
}

/** « Aujourd'hui » / « Demain » / « Hier » selon l'écart avec `todayKey`, sinon « lundi 6 juil. ». */
export function relativeDayLabel(dateKey: string, todayKey: string): string {
  const p = parseDateKey(dateKey);
  if (!p) return dateKey;
  const diff = dateKeyDiffDays(todayKey, dateKey);
  if (diff === 0) return "Aujourd'hui";
  if (diff === 1) return "Demain";
  if (diff === -1) return "Hier";
  return new Intl.DateTimeFormat("fr-FR", {
    weekday: "long",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(p.y, p.m - 1, p.d)));
}

/**
 * Instant UTC correspondant à « minuit + mins » du jour `dateKey` dans le
 * fuseau `timeZone`. Deux itérations pour converger autour des bascules DST.
 */
export function slotInstantUtc(dateKey: string, mins: number, timeZone: string): Date | null {
  const p = parseDateKey(dateKey);
  if (!p) return null;
  const wallClockUtc = Date.UTC(p.y, p.m - 1, p.d, 0, mins);
  let guess = wallClockUtc - tzOffsetMs(new Date(wallClockUtc), timeZone);
  guess = wallClockUtc - tzOffsetMs(new Date(guess), timeZone);
  return new Date(guess);
}
