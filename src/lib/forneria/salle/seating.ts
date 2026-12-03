/**
 * Forneria — placer les réservations sur les tables.
 *
 * Module PUR, isomorphe : ni "use client" ni server-only. C'est LE MÊME code
 * qui dessine la grille de créneaux dans le navigateur (vitrine, carnet) et
 * qui tranche sur le serveur au moment d'enregistrer — sans quoi la vitrine
 * promettrait un créneau que le serveur refuserait.
 *
 * CE QUE LA JAUGE EN COUVERTS NE SAVAIT PAS DIRE. Trois tables de deux et trois
 * réservations d'une personne : il reste trois couverts et pas une table. Ici
 * une réservation occupe des TABLES, pendant une DURÉE, et deux réservations se
 * gênent quand leurs intervalles se chevauchent (|a − b| < durée) — la même
 * règle que la contrainte d'exclusion en base (migration 20260921120000).
 *
 * LES OPTIONS D'UNE TABLÉE. Une table seule qui a assez de places, ou une suite
 * CONTIGUË d'au moins deux tables d'une liste groupable (RoomCombo) : 2+3 ou
 * 3+4, jamais 2+4 sans la 3 — c'est ce qu'une salle réelle permet. On préfère
 * ce qui gaspille le moins de places, puis le moins de tables, puis la liste
 * la mieux classée, puis le début de la liste.
 *
 * LE PLAN BOUGE, PUIS SE FIGE. Tant que le service n'est pas proche, une
 * nouvelle grande tablée peut faire changer de table les réservations déjà
 * prises (une tablée de 4 passe sur deux autres tables pour libérer trois
 * tables à une tablée de 6). À `freeze` minutes du DÉBUT du service, tout est
 * figé : le pizzaiolo a son plan, et ce qui arrive ensuite se place dans les
 * trous sans rien déplacer. Une réservation placée à la main (`pinned`) ne
 * bouge jamais.
 */
import type { PizzeriaConfig, RoomPlan } from "../types";
import { toMin } from "../format";
import { slotInstantUtc } from "../time";

/* -------------------------------------------------------------------------- */
/* Le vocabulaire — sérialisable, sans la moindre donnée personnelle           */
/* -------------------------------------------------------------------------- */

export type SeatZone = { id: string; name: string; bookable: boolean };
export type SeatTable = { id: string; name: string; zoneId: string; seats: number; bookable: boolean; comboId: string | null; comboPos: number };
export type SeatCombo = { id: string; zoneId: string; position: number };
/** Le plan tel que la vitrine le reçoit : ce qu'il faut pour placer, rien de plus. */
export type SeatPlan = { zones: SeatZone[]; tables: SeatTable[]; combos: SeatCombo[] };

/**
 * Une réservation du jour vue par le solveur. `fixed` = placée à la main ou
 * figée par l'heure : ses tables ne bougent pas. Une réservation libre sans
 * table (ou dont la table a disparu) est « orpheline » : elle ne tient rien et
 * ne bloque personne, on la repose si on peut.
 */
export type SeatBooking = { key: string; party: number; mins: number; zoneId: string | null; fixed: boolean; tableIds: string[] };
export type SeatCandidate = { key: string; party: number; mins: number; zoneId: string | null };
/** Une ligne du carnet expédiée au navigateur : pas de nom, pas de téléphone. */
export type SeatingRow = { key: string; date: string; mins: number; party: number; zoneId: string | null; tableIds: string[]; pinned: boolean };

/**
 * Une façon d'asseoir une tablée. `combo` vaut Infinity pour une table seule ;
 * `loose` vaut 0 pour une table seule qui n'appartient à aucune liste — on
 * la préfère à un membre de liste, qu'on garde pour les grandes tablées.
 */
export type SeatOption = { tableIds: string[]; seats: number; zoneId: string; loose: 0 | 1; combo: number; start: number; order: number };

export type SolveResult =
  | { ok: true; assignment: Map<string, string[]>; moved: string[]; unplaced: string[]; nodes: number }
  | { ok: false; reason: "no-table" | "budget"; unplaced: string[]; nodes: number };

export type SolveOptions = {
  /** Nombre de nœuds explorés avant d'abandonner la recherche avec déplacements. */
  budget?: number;
  /** Re-valide les affectations courantes (table réservable, zone ouverte) : sert au replacement d'une journée. */
  strict?: boolean;
  /** Le candidat est figé dès sa naissance : on le place dans les trous, on ne déplace personne. */
  stable?: boolean;
};

/* -------------------------------------------------------------------------- */
/* Le mode                                                                     */
/* -------------------------------------------------------------------------- */

/**
 * Dès qu'une salle est dessinée, les tables font foi. Sans plan, la jauge en
 * couverts (`reservation.seats`) continue comme avant. Un plan dont toutes les
 * zones sont fermées reste en mode tables : la réservation est alors complète,
 * ce n'est pas un retour à la jauge — fermer la terrasse l'hiver ne doit pas
 * rouvrir trente couverts imaginaires.
 */
export function seatingMode(plan: Pick<SeatPlan, "tables">): "seats" | "tables" {
  return plan.tables.length > 0 ? "tables" : "seats";
}

/** Deux réservations à `a` et `b` minutes se gênent-elles pour une table ? */
export function conflicts(a: number, b: number, duration: number): boolean {
  return Math.abs(a - b) < duration;
}

/* -------------------------------------------------------------------------- */
/* Les options                                                                 */
/* -------------------------------------------------------------------------- */

function offerableIds(plan: SeatPlan): Set<string> {
  const zoneOk = new Set(plan.zones.filter((z) => z.bookable).map((z) => z.id));
  return new Set(plan.tables.filter((t) => t.bookable && zoneOk.has(t.zoneId)).map((t) => t.id));
}

const byNumberThenName = (a: { name: string }, b: { name: string }) => {
  const na = parseInt(a.name, 10);
  const nb = parseInt(b.name, 10);
  if (!Number.isNaN(na) && !Number.isNaN(nb) && na !== nb) return na - nb;
  return a.name.localeCompare(b.name);
};

/**
 * Toutes les façons d'asseoir quelqu'un : chaque table réservable seule, et
 * chaque suite contiguë d'au moins deux tables réservables d'une liste. Une
 * table non réservable (ou d'une zone fermée) COUPE la suite : on ne colle pas
 * par-dessus une table qu'on ne propose pas.
 */
export function seatingOptions(plan: SeatPlan): SeatOption[] {
  const offer = offerableIds(plan);
  const out: SeatOption[] = [];
  let order = 0;
  for (const t of [...plan.tables].sort(byNumberThenName)) {
    if (offer.has(t.id)) out.push({ tableIds: [t.id], seats: t.seats, zoneId: t.zoneId, loose: t.comboId ? 1 : 0, combo: Infinity, start: 0, order: order++ });
  }
  const combos = [...plan.combos].sort((a, b) => a.position - b.position || a.id.localeCompare(b.id));
  for (const c of combos) {
    const members = plan.tables.filter((t) => t.comboId === c.id).sort((a, b) => a.comboPos - b.comboPos || byNumberThenName(a, b));
    let seg: { t: SeatTable; at: number }[] = [];
    const flush = () => {
      for (let i = 0; i < seg.length; i++) {
        for (let j = i + 1; j < seg.length; j++) {
          const run = seg.slice(i, j + 1);
          out.push({
            tableIds: run.map((r) => r.t.id),
            seats: run.reduce((n, r) => n + r.t.seats, 0),
            zoneId: run[0].t.zoneId,
            loose: 1,
            combo: c.position,
            start: seg[i].at,
            order: order++,
          });
        }
      }
      seg = [];
    };
    members.forEach((t, at) => {
      if (offer.has(t.id)) seg.push({ t, at });
      else flush();
    });
    flush();
  }
  return out;
}

const compareNum = (a: number, b: number) => (a === b ? 0 : a < b ? -1 : 1);

/**
 * Le classement d'une option pour une tablée donnée : le moins de places
 * perdues, puis le moins de tables collées, puis une table hors liste plutôt
 * qu'un membre de liste, puis la liste la mieux classée et son début.
 */
function byCost(party: number) {
  return (a: SeatOption, b: SeatOption) =>
    compareNum(a.seats - party, b.seats - party) ||
    compareNum(a.tableIds.length, b.tableIds.length) ||
    compareNum(a.loose, b.loose) ||
    compareNum(a.combo, b.combo) ||
    compareNum(a.start, b.start) ||
    compareNum(a.order, b.order);
}

/**
 * Les options qui conviennent à une tablée, les meilleures d'abord. Une zone
 * demandée mais FERMÉE ne limite plus rien : on assoit le client ailleurs et
 * le carnet garde trace de son souhait.
 */
export function optionsFor(options: SeatOption[], party: number, zoneId: string | null, plan: SeatPlan): SeatOption[] {
  const zoneOpen = !!zoneId && plan.zones.some((z) => z.id === zoneId && z.bookable);
  const pool = zoneOpen ? options.filter((o) => o.zoneId === zoneId) : options;
  return pool.filter((o) => o.seats >= party).sort(byCost(party));
}

/** La plus grande tablée qu'on sait asseoir — en tout, ou dans une zone. */
export function maxBookableParty(plan: SeatPlan, zoneId?: string | null): number {
  const options = seatingOptions(plan).filter((o) => !zoneId || o.zoneId === zoneId);
  return options.reduce((m, o) => Math.max(m, o.seats), 0);
}

/* -------------------------------------------------------------------------- */
/* Le placement d'une journée                                                  */
/* -------------------------------------------------------------------------- */

const sameSet = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));

/**
 * Place une journée entière, et un éventuel candidat.
 *
 *  1. Les réservations figées occupent leurs tables, point.
 *  2. Les libres gardent leur affectation si elle tient encore ; le candidat
 *     prend la meilleure option libre. Si ça passe, personne n'a bougé.
 *  3. Sinon, recherche avec retour arrière : le candidat et les libres, les
 *     grandes tablées d'abord, chacun essayant d'abord ses tables actuelles
 *     puis les options qui délogent le moins de monde. Un budget de nœuds
 *     borne la recherche — une journée de trente couverts se résout en
 *     quelques dizaines de nœuds, un cas pathologique s'arrête net.
 *  4. Les orphelines se reposent en glouton, sans jamais bloquer le candidat.
 */
export function solveDay(plan: SeatPlan, duration: number, bookings: SeatBooking[], candidate?: SeatCandidate | null, opts: SolveOptions = {}): SolveResult {
  const budget = opts.budget ?? 5000;
  const byId = new Map(plan.tables.map((t) => [t.id, t]));
  const options = seatingOptions(plan);
  const offer = offerableIds(plan);
  const zoneOpen = (id: string) => plan.zones.some((z) => z.id === id && z.bookable);

  const occ = new Map<string, number[]>();
  const isFree = (tableIds: string[], mins: number) => tableIds.every((id) => !(occ.get(id) ?? []).some((m) => conflicts(m, mins, duration)));
  const take = (tableIds: string[], mins: number) => tableIds.forEach((id) => occ.set(id, [...(occ.get(id) ?? []), mins]));
  const release = (tableIds: string[]) => tableIds.forEach((id) => occ.get(id)?.pop());

  const fixed = bookings.filter((b) => b.fixed);
  const seed = () => {
    occ.clear();
    for (const b of fixed) take(b.tableIds.filter((id) => byId.has(id)), b.mins);
  };
  seed();

  const valid = (b: SeatBooking) => {
    if (!b.tableIds.length || !b.tableIds.every((id) => byId.has(id))) return false;
    if (!opts.strict) return true;
    if (!b.tableIds.every((id) => offer.has(id))) return false;
    if (!b.zoneId || !zoneOpen(b.zoneId)) return true;
    return b.tableIds.every((id) => byId.get(id)!.zoneId === b.zoneId);
  };

  const free = bookings.filter((b) => !b.fixed).sort((a, b) => a.mins - b.mins || a.key.localeCompare(b.key));
  const kept: SeatBooking[] = [];
  const orphans: SeatBooking[] = [];
  for (const b of free) {
    if (valid(b) && isFree(b.tableIds, b.mins)) {
      take(b.tableIds, b.mins);
      kept.push(b);
    } else orphans.push(b);
  }

  const assignment = new Map<string, string[]>();
  for (const b of kept) assignment.set(b.key, b.tableIds);
  let nodes = 0;

  /* --- 2. sans rien déplacer --- */
  let placed = !candidate;
  if (candidate) {
    const c = candidate;
    const first = optionsFor(options, c.party, c.zoneId, plan).find((o) => isFree(o.tableIds, c.mins));
    if (first) {
      take(first.tableIds, c.mins);
      assignment.set(c.key, first.tableIds);
      placed = true;
    }
  }

  /* --- 3. en déplaçant --- */
  if (!placed && candidate && !opts.stable) {
    seed();
    const list: { key: string; party: number; mins: number; zoneId: string | null; current: string[] | null }[] = [
      { ...candidate, current: null },
      ...kept.map((b) => ({ key: b.key, party: b.party, mins: b.mins, zoneId: b.zoneId, current: b.tableIds })),
    ].sort((a, b) => b.party - a.party || a.mins - b.mins || a.key.localeCompare(b.key));

    const candidatesOf = (item: (typeof list)[number]): string[][] => {
      const displaced = (tableIds: string[]) =>
        kept.filter((k) => k.key !== item.key && conflicts(k.mins, item.mins, duration) && k.tableIds.some((id) => tableIds.includes(id))).length;
      const ranked = optionsFor(options, item.party, item.zoneId, plan)
        .map((o) => ({ o, d: displaced(o.tableIds) }))
        .sort((a, b) => compareNum(a.d, b.d) || byCost(item.party)(a.o, b.o))
        .map((x) => x.o.tableIds);
      if (!item.current) return ranked;
      return [item.current, ...ranked.filter((ids) => !sameSet(ids, item.current!))];
    };

    const chosen = new Map<string, string[]>();
    let aborted = false;
    const dfs = (i: number): boolean => {
      if (i === list.length) return true;
      const item = list[i];
      for (const tableIds of candidatesOf(item)) {
        if (++nodes > budget) {
          aborted = true;
          return false;
        }
        if (!isFree(tableIds, item.mins)) continue;
        take(tableIds, item.mins);
        chosen.set(item.key, tableIds);
        if (dfs(i + 1)) return true;
        release(tableIds);
        chosen.delete(item.key);
        if (aborted) return false;
      }
      return false;
    };

    if (dfs(0)) {
      assignment.clear();
      for (const [k, v] of chosen) assignment.set(k, v);
      placed = true;
    } else {
      return { ok: false, reason: aborted ? "budget" : "no-table", unplaced: [...orphans.map((o) => o.key), candidate.key], nodes };
    }
  }
  if (!placed && candidate) return { ok: false, reason: "no-table", unplaced: [...orphans.map((o) => o.key), candidate.key], nodes };

  /* --- 4. les orphelines --- */
  const unplaced: string[] = [];
  for (const o of [...orphans].sort((a, b) => b.party - a.party || a.mins - b.mins)) {
    const opt = optionsFor(options, o.party, o.zoneId, plan).find((x) => isFree(x.tableIds, o.mins));
    if (opt) {
      take(opt.tableIds, o.mins);
      assignment.set(o.key, opt.tableIds);
    } else unplaced.push(o.key);
  }

  // « Déplacée » : elle avait des tables, elle en a d'autres. Une orpheline
  // qu'on vient d'asseoir n'a pas bougé, elle a été placée.
  const moved = free.filter((b) => b.tableIds.length > 0 && assignment.has(b.key) && !sameSet(assignment.get(b.key)!, b.tableIds)).map((b) => b.key);
  return { ok: true, assignment, moved, unplaced, nodes };
}

/** Une tablée de `party` à `mins` trouve-t-elle sa place ce jour-là ? */
export function slotFeasible(plan: SeatPlan, duration: number, bookings: SeatBooking[], party: number, mins: number, zoneId: string | null, opts?: SolveOptions): boolean {
  return solveDay(plan, duration, bookings, { key: " candidat", party, mins, zoneId }, opts).ok;
}

/** Combien de tables réservables sont libres à `mins`, sans rien déplacer. */
export function freeTablesAt(plan: SeatPlan, duration: number, bookings: SeatBooking[], mins: number, zoneId: string | null): number {
  const offer = offerableIds(plan);
  const zoneOpen = !!zoneId && plan.zones.some((z) => z.id === zoneId && z.bookable);
  const busy = new Set(bookings.filter((b) => conflicts(b.mins, mins, duration)).flatMap((b) => b.tableIds));
  return plan.tables.filter((t) => offer.has(t.id) && (!zoneOpen || t.zoneId === zoneId) && !busy.has(t.id)).length;
}

/* -------------------------------------------------------------------------- */
/* Le gel                                                                      */
/* -------------------------------------------------------------------------- */

type FreezeConfig = Pick<PizzeriaConfig, "reservation"> & Partial<Pick<PizzeriaConfig, "timezone">>;

/**
 * L'instant où une réservation se fige : `freeze` minutes avant le DÉBUT du
 * service qui la contient (à défaut, avant sa propre heure). Une réservation à
 * 21 h 30 se fige à 18 h comme celle de 19 h : c'est le plan du SERVICE qui
 * est remis au pizzaiolo, pas une table à la fois.
 */
export function freezeInstant(resa: { date: string; mins: number }, config: FreezeConfig): Date | null {
  const r = config.reservation;
  const svc = (r.services || []).find((s) => toMin(s.start) <= resa.mins && resa.mins <= toMin(s.end));
  const anchor = svc ? toMin(svc.start) : resa.mins;
  const at = slotInstantUtc(resa.date, anchor, config.timezone || "Europe/Paris");
  if (!at) return null;
  return new Date(at.getTime() - (r.freeze ?? 60) * 60_000);
}

export function isFrozen(resa: { date: string; mins: number }, config: FreezeConfig, now: Date = new Date()): boolean {
  const at = freezeInstant(resa, config);
  return !!at && now.getTime() >= at.getTime();
}

/* -------------------------------------------------------------------------- */
/* Les ponts                                                                   */
/* -------------------------------------------------------------------------- */

/** Le plan de salle, réduit à ce qui sert à placer. */
export function toSeatPlan(plan: RoomPlan): SeatPlan {
  return {
    zones: plan.zones.map((z) => ({ id: z.id, name: z.name, bookable: z.bookable })),
    tables: plan.tables.map((t) => ({ id: t.id, name: t.name, zoneId: t.zoneId, seats: t.seats, bookable: t.bookable, comboId: t.comboId, comboPos: t.comboPos })),
    combos: plan.combos.map((c) => ({ id: c.id, zoneId: c.zoneId, position: c.position })),
  };
}

/** Les réservations d'un jour telles que le solveur les lit — figées selon l'heure qu'il est. */
export function toSeatBookings(rows: SeatingRow[], dateKey: string, config: FreezeConfig, now: Date = new Date(), excludeKey?: string): SeatBooking[] {
  return rows
    .filter((r) => r.date === dateKey && r.key !== excludeKey)
    .map((r) => ({
      key: r.key,
      party: r.party,
      mins: r.mins,
      zoneId: r.zoneId,
      fixed: r.pinned || isFrozen({ date: r.date, mins: r.mins }, config, now),
      tableIds: r.tableIds,
    }));
}

export type TableCheck = (dateKey: string, mins: number) => { ok: boolean; freeTables: number };

/**
 * La fonction que `reservationSlots` interroge créneau par créneau. Le
 * candidat est figé quand son service l'est déjà : on le place dans les trous,
 * exactement comme le serveur le fera.
 */
export function tableCheckFor(plan: SeatPlan, rows: SeatingRow[], config: FreezeConfig, party: number, zoneId: string | null, now: Date = new Date(), excludeKey?: string): TableCheck {
  const duration = config.reservation.duration || 90;
  const days = new Map<string, SeatBooking[]>();
  return (dateKey, mins) => {
    let bookings = days.get(dateKey);
    if (!bookings) {
      bookings = toSeatBookings(rows, dateKey, config, now, excludeKey);
      days.set(dateKey, bookings);
    }
    const stable = isFrozen({ date: dateKey, mins }, config, now);
    return {
      ok: slotFeasible(plan, duration, bookings, party, mins, zoneId, { stable }),
      freeTables: freeTablesAt(plan, duration, bookings, mins, zoneId),
    };
  };
}
