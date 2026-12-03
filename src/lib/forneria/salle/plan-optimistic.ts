/**
 * Forneria — coller et décoller deux tables, tout de suite à l'écran.
 *
 * Module PUR. Le serveur fait le vrai travail (créer le groupe, fusionner les
 * tickets, recompter les couverts) et cela prend deux à trois secondes, le
 * rafraîchissement de la page compris. Pendant ce temps, les tables ne doivent
 * pas rester où elles étaient : on rejoue ICI ce que `mergeTables` et
 * `detachTable` vont faire, pour que le plan réponde au doigt.
 *
 * Le plan seul ne suffit pas : coller deux tables occupées FUSIONNE aussi leurs
 * tickets. Sans rejouer ce déplacement-là, la table collée s'afficherait une
 * seconde comme libre, ou avec le total d'un seul des deux tickets — pire que
 * l'attente qu'on cherchait à supprimer.
 */
import type { RoomPlan, RoomTable, RoomTicket } from "../types";
import { groupOfTable } from "./plan";

/** L'état de la salle tel qu'il s'affiche : le plan et les tickets ouverts. */
export type RoomState = { plan: RoomPlan; tickets: RoomTicket[] };

/**
 * Un geste sur le plan, en vol.
 *
 * `groupId` est décidé à l'écran pour le cas où le serveur devra créer un
 * groupe : il faut un identifiant stable dès le premier rendu, sinon les
 * tables se regrouperaient sous un nom qui change à chaque image.
 */
export type PlanPatch =
  | { kind: "merge"; dragId: string; dropId: string; groupId: string }
  | { kind: "detach"; tableId: string };

const openTicketOf = (state: RoomState, match: (tk: RoomTicket) => boolean) => state.tickets.find((tk) => tk.status !== "paye" && match(tk));

/** Le ticket ouvert d'une table, prise seule ou par son groupe. */
function ticketOf(state: RoomState, table: RoomTable): RoomTicket | undefined {
  return table.groupId
    ? openTicketOf(state, (tk) => tk.groupId === table.groupId)
    : openTicketOf(state, (tk) => tk.tableId === table.id);
}

/** Les tables que ce geste emmène : le groupe entier, ou la table seule. */
function membersOf(state: RoomState, table: RoomTable): string[] {
  return table.groupId ? state.plan.tables.filter((t) => t.groupId === table.groupId).map((t) => t.id) : [table.id];
}

function applyMerge(state: RoomState, dragId: string, dropId: string, newGroupId: string): RoomState {
  if (dragId === dropId) return state;
  const a = state.plan.tables.find((t) => t.id === dragId);
  const b = state.plan.tables.find((t) => t.id === dropId);
  if (!a || !b) return state;
  if (a.groupId && a.groupId === b.groupId) return state;

  const ids = [...new Set([...membersOf(state, a), ...membersOf(state, b)])];
  const groupId = a.groupId ?? b.groupId ?? newGroupId;
  const absorbed = new Set([a.groupId, b.groupId].filter((g): g is string => !!g && g !== groupId));

  const tables = state.plan.tables.map((t) => (ids.includes(t.id) ? { ...t, groupId } : t));
  // L'ordre du groupe suit celui du plan : « Tables 4 + 5 », jamais « 5 + 4 ».
  const tableIds = tables.filter((t) => ids.includes(t.id)).map((t) => t.id);
  const groups = state.plan.groups.filter((g) => g.id !== groupId && !absorbed.has(g.id)).concat({ id: groupId, tableIds });
  const seats = tables.filter((t) => ids.includes(t.id)).reduce((n, t) => n + t.seats, 0);

  // Le ticket d'accueil est celui de la table sur laquelle on a lâché : c'est
  // celle qui reste en place, et son numéro est déjà annoncé à la cuisine.
  const ta = ticketOf(state, a);
  const tb = ticketOf(state, b);
  const keep = tb ?? ta;
  const drop = tb ? ta : undefined;

  let tickets = state.tickets;
  if (keep) {
    const merged: RoomTicket = {
      ...keep,
      tableId: null,
      groupId,
      seats,
      lines: drop && drop.id !== keep.id ? [...keep.lines, ...drop.lines] : keep.lines,
      payments: drop && drop.id !== keep.id ? [...keep.payments, ...drop.payments] : keep.payments,
    };
    tickets = state.tickets.filter((tk) => tk.id !== drop?.id).map((tk) => (tk.id === keep.id ? merged : tk));
  }

  return { plan: { ...state.plan, tables, groups }, tickets };
}

function applyDetach(state: RoomState, tableId: string): RoomState {
  const table = state.plan.tables.find((t) => t.id === tableId);
  const group = table && groupOfTable(tableId, state.plan.groups);
  if (!table || !group) return state;

  const others = group.tableIds.filter((id) => id !== tableId);

  // À deux, décoller revient à séparer : le groupe disparaît et le ticket
  // redescend sur la table qui reste.
  if (others.length < 2) {
    const keepId = others[0] ?? tableId;
    const keep = state.plan.tables.find((t) => t.id === keepId);
    const tables = state.plan.tables.map((t) => (group.tableIds.includes(t.id) ? { ...t, groupId: null } : t));
    const groups = state.plan.groups.filter((g) => g.id !== group.id);
    const tickets = state.tickets.map((tk) =>
      tk.groupId === group.id && tk.status !== "paye" ? { ...tk, tableId: keepId, groupId: null, seats: keep?.seats ?? tk.seats } : tk,
    );
    return { plan: { ...state.plan, tables, groups }, tickets };
  }

  const tables = state.plan.tables.map((t) => (t.id === tableId ? { ...t, groupId: null } : t));
  const groups = state.plan.groups.map((g) => (g.id === group.id ? { ...g, tableIds: others } : g));
  return { plan: { ...state.plan, tables, groups }, tickets: state.tickets };
}

/**
 * La salle telle qu'elle s'affiche : les données serveur, plus les gestes que
 * le serveur n'a pas encore rendus. Renvoie l'état tel quel quand il n'y a
 * rien à appliquer — l'écran compare les identités d'objet.
 */
export function applyPlanPatches(state: RoomState, patches: PlanPatch[]): RoomState {
  if (!patches.length) return state;
  return patches.reduce(
    (acc, p) => (p.kind === "merge" ? applyMerge(acc, p.dragId, p.dropId, p.groupId) : applyDetach(acc, p.tableId)),
    state,
  );
}
