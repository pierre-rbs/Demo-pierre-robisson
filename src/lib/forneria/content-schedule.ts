/**
 * Forneria — calendrier éditorial Instagram : les règles de date et de
 * cadence du planning, en fonctions pures. Aucun I/O, aucun `server-only` :
 * c'est ce qui rend la génération du mois suivant testable sans base.
 *
 * Deux formats de date cohabitent et il ne faut jamais les confondre :
 *  - l'ISO 'YYYY-MM-DD' zero-paddé, celui de la colonne `date` de Postgres ;
 *  - le dateKey 'YYYY-M-D' NON paddé de time.ts, seul format accepté par les
 *    helpers d'arithmétique maison.
 * Tout passe par ces helpers : `new Date("2026-10-05")` est parsé en UTC et
 * décale d'un jour dès qu'on le relit en Europe/Paris.
 */
import { addDaysToDateKey, dateKeyDiffDays, dateKeyInTz, parseDateKey } from "./time";
import type { ContentStatus } from "./content-types";

/** Le fuseau du planning : on publie depuis Paris, pas depuis un datacenter. */
export const CONTENT_TZ = "Europe/Paris";

/** Lundi, mercredi, vendredi (0 = dimanche, convention getUTCDay). */
const PUBLISHING_WEEKDAYS = [1, 3, 5];

/** "2026-09-14" → "2026-9-14" (vers les helpers de time.ts). */
export function isoToDateKey(iso: string): string {
  const p = parseDateKey(iso);
  return p ? `${p.y}-${p.m}-${p.d}` : iso;
}

/** "2026-9-14" → "2026-09-14" (vers la colonne `date`). */
export function dateKeyToIso(dateKey: string): string {
  const p = parseDateKey(dateKey);
  if (!p) return dateKey;
  return `${p.y}-${String(p.m).padStart(2, "0")}-${String(p.d).padStart(2, "0")}`;
}

/** Le jour de Paris auquel tombe un instant, en ISO. */
export function parisDayIso(at: Date): string {
  return dateKeyToIso(dateKeyInTz(at, CONTENT_TZ));
}

/** Le jour courant à Paris, en ISO — le « aujourd'hui » du planning. */
export function todayIso(now: Date): string {
  return parisDayIso(now);
}

/** Écart en jours entre deux dates ISO (b − a). */
export function isoDiffDays(a: string, b: string): number {
  return dateKeyDiffDays(isoToDateKey(a), isoToDateKey(b));
}

/** Date ISO + n jours. */
export function addDaysIso(iso: string, days: number): string {
  return dateKeyToIso(addDaysToDateKey(isoToDateKey(iso), days));
}

/** Le lundi de la semaine d'une date ISO — la clé de regroupement du planning. */
export function weekStartIso(iso: string): string {
  const p = parseDateKey(iso);
  if (!p) return iso;
  const dow = new Date(Date.UTC(p.y, p.m - 1, p.d)).getUTCDay();
  return addDaysIso(iso, -((dow + 6) % 7));
}

/** "octobre 2026" — le libellé du bouton de génération. */
export function monthLabel(year: number, month: number): string {
  return new Intl.DateTimeFormat("fr-FR", { month: "long", year: "numeric", timeZone: "UTC" })
    .format(new Date(Date.UTC(year, month - 1, 1)));
}

/** Les lundis / mercredis / vendredis du mois, en ISO et dans l'ordre. */
export function publishingSlots(year: number, month: number): string[] {
  const out: string[] = [];
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  for (let day = 1; day <= daysInMonth; day++) {
    const dow = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
    if (PUBLISHING_WEEKDAYS.includes(dow)) {
      out.push(`${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`);
    }
  }
  return out;
}

/**
 * Le mois à planifier : celui qui suit le dernier post du planning. On borne
 * par aujourd'hui — sur un planning laissé de côté six mois, « le mois
 * suivant le dernier post » serait un mois déjà passé.
 */
export function nextMonthToPlan(existingIso: string[], today: string): { year: number; month: number } {
  const last = existingIso.reduce((max, iso) => (isoDiffDays(max, iso) > 0 ? iso : max), today);
  const p = parseDateKey(last);
  if (!p) return { year: 0, month: 0 };
  const d = new Date(Date.UTC(p.y, p.m, 1));
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1 };
}

export type PlanTarget = { id: string; monthlyTarget: number; position: number };

/**
 * L'ordre des types sur le mois. Chaque occurrence k d'un type de cadence t
 * prend la position fractionnaire (k + 0,5) / t : trier là-dessus étale
 * chaque type uniformément sur le mois plutôt que de les grouper. Une passe
 * de correction sépare ensuite les doublons voisins que l'étalement laisse
 * passer quand deux cadences coïncident.
 */
export function rotationOrder(targets: PlanTarget[]): string[] {
  const spread = targets
    .filter((t) => t.monthlyTarget > 0)
    .flatMap((t) =>
      Array.from({ length: t.monthlyTarget }, (_, k) => ({
        id: t.id,
        at: (k + 0.5) / t.monthlyTarget,
        position: t.position,
      })),
    )
    .sort((a, b) => a.at - b.at || a.position - b.position)
    .map((x) => x.id);

  // Deux fois le même type d'affilée casse le rythme de la grille : on
  // échange avec le premier suivant qui ne recrée pas le problème.
  for (let i = 1; i < spread.length; i++) {
    if (spread[i] !== spread[i - 1]) continue;
    const j = spread.findIndex(
      (id, k) => k > i && id !== spread[i - 1] && id !== spread[i + 1],
    );
    if (j > i) [spread[i], spread[j]] = [spread[j], spread[i]];
  }
  return spread;
}

/**
 * Les lignes à créer : les cadences (lues en base) posées sur les créneaux
 * encore libres. Une date déjà occupée n'est jamais écrasée — le post glisse
 * sur le créneau suivant. Si le mois manque de créneaux, on pose ce qu'on peut.
 */
export function planMonth(
  targets: PlanTarget[],
  slots: string[],
  takenIso: string[],
): { scheduledFor: string; typeId: string }[] {
  const taken = new Set(takenIso);
  const free = slots.filter((iso) => !taken.has(iso));
  const order = rotationOrder(targets);
  return free.slice(0, order.length).map((iso, i) => ({ scheduledFor: iso, typeId: order[i] }));
}

/**
 * L'invariant `published_at` ⟺ `status = 'publie'`. Tenu ici plutôt que par
 * un trigger : la règle reste lisible et testable côté applicatif.
 */
export function resolvePublishedAt(
  status: ContentStatus,
  current: string | null,
  nowIso: string,
): string | null {
  if (status !== "publie") return null;
  return current || nowIso;
}

/* ------------------------------------------ Calendrier annuel du planning */

/**
 * L'état d'une case du calendrier. `retard` n'existe pas en base : c'est un
 * « à faire » dont la date est passée — la seule chose que le calendrier dit
 * de plus que la colonne `status`.
 */
export type ContentDayState = "vide" | "retard" | "a_faire" | "pret" | "publie" | "abandonne";

/** Du plus « à traiter » au plus classé : l'ordre qui décide de la couleur
 * d'un jour qui porte plusieurs posts. */
const DAY_STATE_RANK: ContentDayState[] = ["retard", "a_faire", "pret", "publie", "abandonne"];

/** La couleur d'un jour, à partir des statuts des posts qui y sont posés. */
export function dayCellState(statuses: ContentStatus[], iso: string, today: string): ContentDayState {
  if (!statuses.length) return "vide";
  const past = isoDiffDays(today, iso) < 0;
  const states = statuses.map<ContentDayState>((s) => (s === "a_faire" && past ? "retard" : s));
  return DAY_STATE_RANK.find((r) => states.includes(r)) ?? "vide";
}

/**
 * Les mois affichés, du plus ancien au plus récent : la fenêtre du calendrier
 * est ancrée sur aujourd'hui, pas sur les posts. Elle ne bouge donc pas quand
 * on ajoute un mois au planning — la grille reste là où on l'a laissée.
 */
export function calendarMonths(
  today: string,
  { back = 2, forward = 9 }: { back?: number; forward?: number } = {},
): { year: number; month: number }[] {
  const p = parseDateKey(today);
  if (!p) return [];
  return Array.from({ length: back + forward + 1 }, (_, i) => {
    const d = new Date(Date.UTC(p.y, p.m - 1 - back + i, 1));
    return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1 };
  });
}

/**
 * Les 31 cases d'une ligne de mois. `null` là où le mois s'arrête : la ligne
 * de février se termine visiblement plus tôt, plutôt que d'emprunter des
 * jours au mois suivant.
 */
export function monthRowDays(year: number, month: number): (string | null)[] {
  const days = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const mm = String(month).padStart(2, "0");
  return Array.from({ length: 31 }, (_, i) =>
    i < days ? `${year}-${mm}-${String(i + 1).padStart(2, "0")}` : null,
  );
}

/** Samedi ou dimanche — la trame creuse de la frise. */
export function isWeekendIso(iso: string): boolean {
  const p = parseDateKey(iso);
  if (!p) return false;
  const dow = new Date(Date.UTC(p.y, p.m - 1, p.d)).getUTCDay();
  return dow === 0 || dow === 6;
}

/**
 * Les posts dont le jour est passé sans qu'ils soient partis ni classés. La
 * règle est celle de `dayCellState` — un « prêt » en retard reste ambre —
 * pour que le chiffre annoncé compte exactement les cases rouges de la frise.
 */
export function latePostCount(posts: { scheduledFor: string; status: ContentStatus }[], today: string): number {
  return posts.filter((p) => p.status === "a_faire" && isoDiffDays(today, p.scheduledFor) < 0).length;
}

/**
 * Jusqu'où le planning est rempli : la dernière date posée et les jours
 * d'avance qu'elle laisse. `days` tombe à zéro dès que le planning est à sec —
 * c'est le moment de générer le mois suivant.
 */
export function planningRunway(scheduledIso: string[], today: string): { last: string | null; days: number } {
  if (!scheduledIso.length) return { last: null, days: 0 };
  const last = scheduledIso.reduce((max, iso) => (isoDiffDays(max, iso) > 0 ? iso : max));
  return { last, days: Math.max(0, isoDiffDays(today, last)) };
}
