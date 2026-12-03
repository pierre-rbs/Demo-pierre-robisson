/**
 * Forneria — les fermetures datées : congés, jour férié, « je ferme ce soir ».
 * Module pur (vitrine, dashboard, serveur, standard).
 *
 * Une fermeture couvre des jours ENTIERS, bornes incluses, en heure de la
 * pizzeria : la prise de commande et la réservation en ligne s'arrêtent ces
 * jours-là et reprennent toutes seules le lendemain du dernier jour. C'est ce
 * qui manquait à la fermeture exceptionnelle (pizzeria.force_closed), qui coupe
 * tout de suite mais reste active tant que personne ne la lève.
 *
 * Stockage : pizzeria.closures, jsonb `[{ id, from, until, note }]`, dates ISO
 * complètes (« 2026-08-10 »). Les comparaisons passent par dateKeyDiffDays, qui
 * lit aussi bien « 2026-8-10 » (les dateKey des créneaux, jamais complétés de
 * zéros) : aucune comparaison de chaînes.
 */
import { dateKeyDiffDays, dateKeyInTz, dateKeyLabel, parseDateKey } from "./time";
import type { Closure, PizzeriaConfig } from "./types";

const ISO = /^\d{4}-\d{2}-\d{2}$/;
/** Au-delà, ce n'est plus une fermeture mais une vitrine à mettre hors ligne. */
export const MAX_CLOSURE_DAYS = 120;
export const MAX_CLOSURES = 20;

/** Ce qui vient de la base (ou d'un patch) : des fermetures bien formées, triées. */
export function parseClosures(raw: unknown): Closure[] {
  if (!Array.isArray(raw)) return [];
  const out: Closure[] = [];
  for (const c of raw) {
    if (!c || typeof c !== "object") continue;
    const { id, from, until, note } = c as Record<string, unknown>;
    if (typeof from !== "string" || typeof until !== "string" || !ISO.test(from) || !ISO.test(until)) continue;
    if (!parseDateKey(from) || !parseDateKey(until) || dateKeyDiffDays(from, until) < 0) continue;
    out.push({
      id: typeof id === "string" && id ? id.slice(0, 40) : `${from}_${until}`,
      from,
      until,
      note: typeof note === "string" ? note.trim().slice(0, 160) : "",
    });
  }
  return out.sort((a, b) => dateKeyDiffDays(b.from, a.from)).slice(0, MAX_CLOSURES);
}

/** La fermeture qui couvre ce jour (dateKey, complété de zéros ou non), sinon null. */
export function closureOn(config: Partial<Pick<PizzeriaConfig, "closures">> | null | undefined, dateKey: string): Closure | null {
  for (const c of config?.closures ?? []) {
    if (dateKeyDiffDays(c.from, dateKey) >= 0 && dateKeyDiffDays(dateKey, c.until) >= 0) return c;
  }
  return null;
}

/** La fermeture en cours aujourd'hui (fuseau de la pizzeria). */
export function activeClosure(config: Partial<Pick<PizzeriaConfig, "closures" | "timezone">>, now = new Date()): Closure | null {
  return closureOn(config, dateKeyInTz(now, config.timezone || "Europe/Paris"));
}

/** Les fermetures en cours ou à venir d'ici `withinDays` jours, dans l'ordre. */
export function upcomingClosures(config: Partial<Pick<PizzeriaConfig, "closures" | "timezone">>, now = new Date(), withinDays = 60): Closure[] {
  const today = dateKeyInTz(now, config.timezone || "Europe/Paris");
  return (config.closures ?? []).filter((c) => dateKeyDiffDays(today, c.until) >= 0 && dateKeyDiffDays(today, c.from) <= withinDays);
}

/** Fermetures passées écartées (le jour d'après leur fin). */
export function currentClosures(closures: Closure[], todayKey: string): Closure[] {
  return closures.filter((c) => dateKeyDiffDays(todayKey, c.until) >= 0);
}

/** « le samedi 15 août » ou « du lundi 10 au mardi 25 août ». */
export function closureLabel(c: Pick<Closure, "from" | "until">): string {
  return dateKeyDiffDays(c.from, c.until) === 0 ? `le ${dateKeyLabel(c.from)}` : `du ${dateKeyLabel(c.from)} au ${dateKeyLabel(c.until)}`;
}

/** Nombre de jours couverts, bornes incluses. */
export function closureDays(c: Pick<Closure, "from" | "until">): number {
  return dateKeyDiffDays(c.from, c.until) + 1;
}
