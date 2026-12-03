import "server-only";
/**
 * Forneria — lire et écrire le placement des réservations.
 *
 * Le solveur (seating.ts) ne connaît pas la base ; ce module lui apporte la
 * journée et rapporte sa décision. Il reçoit le client Supabase en paramètre
 * parce qu'il sert deux mondes : la vitrine anonyme (service role) et le
 * carnet du pizzaiolo (compte authentifié, la RLS fait le tri).
 *
 * L'écriture passe par la RPC apply_seating : le candidat et les tablées qu'il
 * fait bouger se posent en UNE transaction, et la contrainte d'exclusion de
 * reservation_table tranche les courses — deux clients sur la dernière table
 * au même instant, un seul l'obtient, l'autre reçoit `taken`.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/types/supabase";
import { DEFAULT_CONFIG } from "../defaults";
import type { PizzeriaConfig, PizzeriaReservation } from "../types";
import { isFrozen, solveDay, type SeatBooking, type SeatPlan, type SolveResult } from "./seating";

export type Db = SupabaseClient<Database>;
export type SeatingConfig = Pick<PizzeriaConfig, "reservation" | "timezone">;
export type SeatAssign = { id: string; tables: string[] };

/** Les réglages de réservation d'un établissement, défauts compris. */
export async function loadSeatingConfig(db: Db, pizzeriaId: string): Promise<SeatingConfig | null> {
  const { data } = await db.from("pizzeria").select("reservation, timezone").eq("id", pizzeriaId).maybeSingle();
  if (!data) return null;
  return {
    reservation: { ...DEFAULT_CONFIG.reservation, ...((data.reservation as Partial<PizzeriaReservation> | null) || {}) },
    timezone: data.timezone || "Europe/Paris",
  };
}

/** Le plan réduit à ce qui sert à placer — sans décor, sans groupes de service. */
export async function loadSeatingPlan(db: Db, pizzeriaId: string): Promise<SeatPlan> {
  const [zones, tables, combos] = await Promise.all([
    db.from("room_zone").select("id, name, bookable").eq("pizzeria_id", pizzeriaId).order("position").order("created_at"),
    db.from("room_table").select("id, name, zone_id, seats, bookable, combo_id, combo_pos").eq("pizzeria_id", pizzeriaId).order("created_at"),
    db.from("room_combo").select("id, zone_id, position").eq("pizzeria_id", pizzeriaId).order("position"),
  ]);
  return {
    zones: (zones.data || []).map((z) => ({ id: z.id, name: z.name, bookable: z.bookable })),
    tables: (tables.data || []).map((t) => ({ id: t.id, name: t.name, zoneId: t.zone_id, seats: t.seats, bookable: t.bookable, comboId: t.combo_id, comboPos: t.combo_pos })),
    combos: (combos.data || []).map((c) => ({ id: c.id, zoneId: c.zone_id, position: c.position })),
  };
}

/** Les réservations d'un jour telles que le solveur les lit, la clé étant l'id. */
export async function loadSeatingDay(db: Db, pizzeriaId: string, dateKey: string, config: SeatingConfig, now = new Date(), excludeId?: string): Promise<SeatBooking[]> {
  const { data } = await db
    .from("reservation")
    .select("id, party, mins, zone_id, pinned, date, reservation_table(table_id)")
    .eq("pizzeria_id", pizzeriaId)
    .eq("date", dateKey)
    .neq("status", "annulee");
  return (data || [])
    .filter((r) => r.id !== excludeId)
    .map((r) => ({
      key: r.id,
      party: r.party,
      mins: r.mins,
      zoneId: r.zone_id,
      fixed: r.pinned || isFrozen({ date: r.date, mins: r.mins }, config, now),
      tableIds: (r.reservation_table ?? []).map((x) => x.table_id),
    }));
}

/**
 * Ce qu'il faut écrire pour passer de l'état courant à la décision du
 * solveur : le candidat, les tablées déplacées, les orphelines reposées — et
 * les orphelines qu'on n'a pas su reposer perdent leurs lignes, sinon la base
 * les croirait encore assises là où le solveur vient d'installer quelqu'un.
 */
export function seatingDiff(result: SolveResult, bookings: SeatBooking[], candidateKey?: string): SeatAssign[] {
  if (!result.ok) return [];
  const same = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));
  const out: SeatAssign[] = [];
  const cand = candidateKey ? result.assignment.get(candidateKey) : undefined;
  if (candidateKey && cand) out.push({ id: candidateKey, tables: cand });
  for (const b of bookings) {
    if (b.fixed) continue;
    const next = result.assignment.get(b.key);
    if (next) {
      if (!same(next, b.tableIds)) out.push({ id: b.key, tables: next });
    } else if (b.tableIds.length) out.push({ id: b.key, tables: [] });
  }
  return out;
}

export type ApplyResult = { ok: true } | { ok: false; taken: boolean; error: string };

export async function applySeating(db: Db, pizzeriaId: string, duration: number, assign: SeatAssign[]): Promise<ApplyResult> {
  if (!assign.length) return { ok: true };
  const { error } = await db.rpc("apply_seating", { p_pizzeria: pizzeriaId, p_dur: duration, p_assign: assign as unknown as Json });
  if (!error) return { ok: true };
  return { ok: false, taken: error.code === "23P01", error: error.message };
}

export type SeatResult = { ok: true; tableIds: string[]; moved: string[] } | { ok: false; code: "no-table" | "taken"; error: string };

export const NO_TABLE = (party: number) => `Plus de table disponible à cet horaire pour ${party} ${party > 1 ? "personnes" : "personne"}.`;
export const TAKEN = "Ce créneau vient d'être pris, choisis-en un autre.";

/**
 * Place une réservation déjà enregistrée : charge la journée sans elle,
 * résout avec elle en candidate, écrit la différence. Une réservation prise
 * après le gel de son service est figée dès sa naissance — elle se glisse
 * dans les trous sans déplacer personne, comme la vitrine l'avait promis.
 */
export async function seatReservation(
  db: Db,
  args: { pizzeriaId: string; config: SeatingConfig; plan?: SeatPlan; id: string; dateKey: string; mins: number; party: number; zoneId: string | null; now?: Date },
): Promise<SeatResult> {
  const now = args.now ?? new Date();
  const duration = args.config.reservation.duration || 90;
  const plan = args.plan ?? (await loadSeatingPlan(db, args.pizzeriaId));
  const stable = isFrozen({ date: args.dateKey, mins: args.mins }, args.config, now);
  for (let attempt = 0; attempt < 2; attempt++) {
    const bookings = await loadSeatingDay(db, args.pizzeriaId, args.dateKey, args.config, now, args.id);
    const result = solveDay(plan, duration, bookings, { key: args.id, party: args.party, mins: args.mins, zoneId: args.zoneId }, { stable });
    if (!result.ok) return { ok: false, code: "no-table", error: NO_TABLE(args.party) };
    const applied = await applySeating(db, args.pizzeriaId, duration, seatingDiff(result, bookings, args.id));
    if (applied.ok) return { ok: true, tableIds: result.assignment.get(args.id) ?? [], moved: result.moved };
    // Quelqu'un a écrit entre notre lecture et notre écriture : on relit une
    // fois. Si ça coince encore, c'est que la table est vraiment partie.
    if (!applied.taken) return { ok: false, code: "taken", error: applied.error };
  }
  return { ok: false, code: "taken", error: TAKEN };
}
