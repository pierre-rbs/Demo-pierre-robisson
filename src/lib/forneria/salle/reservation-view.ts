/**
 * Forneria — ce que les écrans lisent du placement des réservations.
 *
 * Module PUR, partagé par la vitrine, le carnet, les réglages et le poste de
 * salle. Le solveur (seating.ts) décide ; ici on nomme, on compte, on étiquette.
 */
import type { PizzeriaReservation, Reservation } from "../types";
import { minToLabel, toMin } from "../format";
import { tableLabel } from "./plan";
import { conflicts, type SeatCombo, type SeatPlan, type SeatTable, type SeatZone } from "./seating";

/** Le plan tel que les écrans le tiennent : le plan de salle complet convient, le plan public aussi. */
type ViewPlan = { zones: (SeatZone & { position?: number })[]; tables: SeatTable[]; combos: SeatCombo[] };

/** Au moins une table proposée en ligne quelque part. */
export function hasBookableTables(plan: Pick<SeatPlan, "zones" | "tables">): boolean {
  const open = new Set(plan.zones.filter((z) => z.bookable).map((z) => z.id));
  return plan.tables.some((t) => t.bookable && open.has(t.zoneId));
}

/** Les zones ouvertes qui ont au moins une table réservable, dans l'ordre du plan. */
export function bookableZones<Z extends SeatZone & { position?: number }>(plan: { zones: Z[]; tables: SeatTable[] }): Z[] {
  return plan.zones
    .filter((z) => z.bookable && plan.tables.some((t) => t.zoneId === z.id && t.bookable))
    .sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
}

/** Ce que la salle offre à la réservation : les couverts et les tables réservables. */
export function bookableCapacity(plan: Pick<SeatPlan, "zones" | "tables">): { seats: number; tables: number } {
  const open = new Set(plan.zones.filter((z) => z.bookable).map((z) => z.id));
  const ts = plan.tables.filter((t) => t.bookable && open.has(t.zoneId));
  return { seats: ts.reduce((n, t) => n + t.seats, 0), tables: ts.length };
}

/* -------------------------------------------------------------------------- */
/* Les tables groupables                                                       */
/* -------------------------------------------------------------------------- */

export function combosOfZone<C extends SeatCombo>(plan: { combos: C[] }, zoneId: string): C[] {
  return plan.combos.filter((c) => c.zoneId === zoneId).sort((a, b) => a.position - b.position || a.id.localeCompare(b.id));
}

/** « A », « B »… : le nom court d'une liste, par rang dans sa zone. */
export function comboLetter(index: number): string {
  return index < 26 ? String.fromCharCode(65 + index) : String(index + 1);
}

export function comboTables<T extends SeatTable>(plan: { tables: T[] }, comboId: string): T[] {
  return plan.tables.filter((t) => t.comboId === comboId).sort((a, b) => a.comboPos - b.comboPos);
}

/**
 * La liste dont une table fait partie, avec sa lettre et son rang — null si
 * elle est seule. Générique sur la liste : depuis le plan de salle complet,
 * on récupère un RoomCombo avec son nom.
 */
export function comboOfTable<C extends SeatCombo>(plan: { tables: SeatTable[]; combos: C[] }, tableId: string): { combo: C; letter: string; pos: number; size: number } | null {
  const t = plan.tables.find((x) => x.id === tableId);
  if (!t?.comboId) return null;
  const combos = combosOfZone(plan, t.zoneId);
  const index = combos.findIndex((c) => c.id === t.comboId);
  if (index < 0) return null;
  const members = comboTables(plan, t.comboId);
  return { combo: combos[index], letter: comboLetter(index), pos: members.findIndex((m) => m.id === tableId) + 1, size: members.length };
}

/** La lettre de chaque table qui appartient à une liste, pour la pastille du plan. */
export function comboLetters(plan: ViewPlan, zoneId: string): Record<string, string> {
  const out: Record<string, string> = {};
  combosOfZone(plan, zoneId).forEach((c, i) => {
    for (const t of comboTables(plan, c.id)) out[t.id] = comboLetter(i);
  });
  return out;
}

/**
 * Les tables choisies d'une même liste sont-elles voisines ? Deux tables de
 * listes différentes ou hors liste ne se jugent pas : le placement à la main
 * a le droit de tout, on prévient seulement.
 */
export function isContiguousRun(plan: { tables: SeatTable[] }, tableIds: string[]): boolean {
  const byCombo = new Map<string, number[]>();
  for (const id of tableIds) {
    const t = plan.tables.find((x) => x.id === id);
    if (!t?.comboId) continue;
    byCombo.set(t.comboId, [...(byCombo.get(t.comboId) ?? []), t.comboPos]);
  }
  for (const positions of byCombo.values()) {
    const sorted = [...positions].sort((a, b) => a - b);
    for (let i = 1; i < sorted.length; i++) if (sorted[i] !== sorted[i - 1] + 1) return false;
  }
  return true;
}

/* -------------------------------------------------------------------------- */
/* Les réservations                                                            */
/* -------------------------------------------------------------------------- */

const byNumberThenName = (a: { name: string }, b: { name: string }) => {
  const na = parseInt(a.name, 10);
  const nb = parseInt(b.name, 10);
  if (!Number.isNaN(na) && !Number.isNaN(nb) && na !== nb) return na - nb;
  return a.name.localeCompare(b.name);
};

/** « Table 4 · Terrasse », « Tables 4 + 5 · Salle » — vide quand rien n'est attribué. */
export function assignmentLabel(resa: Pick<Reservation, "table_ids">, plan: ViewPlan): string {
  const tables = resa.table_ids.map((id) => plan.tables.find((t) => t.id === id)).filter((t): t is SeatTable => !!t).sort(byNumberThenName);
  if (!tables.length) return "";
  const zone = plan.zones.find((z) => z.id === tables[0].zoneId);
  const names = tables.length === 1 ? tableLabel(tables[0].name) : `Tables ${tables.map((t) => t.name).join(" + ")}`;
  return zone ? `${names} · ${zone.name}` : names;
}

/** La réservation qui tient déjà cette table à cette heure-là — pour griser un choix à la main. */
export function conflictingReservation(tableId: string, mins: number, others: Reservation[], selfId: string, duration: number): Reservation | undefined {
  return others.find((o) => o.id !== selfId && o.status !== "annulee" && o.table_ids.includes(tableId) && conflicts(o.mins, mins, duration));
}

export type ReservedTag = { id: string; label: string; name: string; party: number; mins: number };

/**
 * Ce que le poste de salle affiche sur les tables : la prochaine réservation
 * du service en cours (ou du suivant), tant qu'elle n'est pas passée. « 19:30
 * · 4 » suffit sur le plan ; le nom ne sort qu'en liste.
 */
export function reservedTags(reservations: Reservation[], cfg: Pick<PizzeriaReservation, "services" | "duration">, nowMins: number): Record<string, ReservedTag> {
  const duration = cfg.duration || 90;
  const services = [...(cfg.services || [])].sort((a, b) => toMin(a.start) - toMin(b.start));
  const current = services.find((s) => toMin(s.start) <= nowMins && nowMins <= toMin(s.end));
  const next = services.find((s) => toMin(s.start) > nowMins);
  const window = current ?? next;
  const upcoming = reservations
    .filter((r) => r.status === "confirmee" && r.mins + duration > nowMins)
    .filter((r) => !window || (r.mins >= toMin(window.start) && r.mins <= toMin(window.end)))
    .sort((a, b) => a.mins - b.mins);
  const out: Record<string, ReservedTag> = {};
  for (const r of upcoming) {
    for (const id of r.table_ids) {
      if (!out[id]) out[id] = { id: r.id, label: `${minToLabel(r.mins)} · ${r.party}`, name: r.name, party: r.party, mins: r.mins };
    }
  }
  return out;
}
