/**
 * Forneria — l'ajout optimiste au ticket de salle.
 *
 * Module PUR. L'écran de prise de commande pose l'article sur le ticket AVANT
 * que le serveur l'ait écrit : sans cela, chaque tap coûte un aller-retour et
 * la caisse donne l'impression de ramer — le serveur tape deux fois, et on se
 * retrouve avec deux tacos.
 *
 * Tout le sel est dans le regroupement : `addTicketLine` incrémente une ligne
 * identique non envoyée plutôt que d'en empiler une seconde. On rejoue ICI la
 * même règle, sinon l'affichage sauterait au retour du serveur — deux lignes
 * « Birria » qui se recollent en une sous les yeux du serveur.
 */
import type { OrderItemSupplement, RoomTicket, RoomTicketLine } from "../types";

/**
 * Une ligne telle qu'elle s'AFFICHE. `optimistic` marque celle qu'on a posée
 * nous-mêmes : elle se lit, elle ne se corrige pas encore — son identifiant
 * n'existe pas de l'autre côté.
 */
export type ViewLine = RoomTicketLine & { optimistic?: boolean };
export type ViewTicket = Omit<RoomTicket, "lines"> & { lines: ViewLine[] };

/** Ce qu'on demande au serveur d'écrire, et ce qu'on affiche en attendant. */
export type Draft = {
  menuItemId: string;
  label: string;
  size: string | null;
  supplements: OrderItemSupplement[];
  unitCents: number;
  vatCategory: RoomTicketLine["vatCategory"];
  seat: number | null;
};

/**
 * Un geste posé à l'écran avant que le serveur l'ait écrit.
 *
 * `add` — un article tapé dans la carte ; `matchId` porte la ligne existante
 * qu'il incrémente, là où le serveur regroupera plutôt que d'empiler.
 * `qty` — un − ou un + sur une ligne déjà écrite, EN DELTA : deux taps rapides
 * s'additionnent au lieu de s'écraser, et l'écran suit le doigt.
 */
export type TicketPatch =
  | { kind: "add"; matchId: string | null; draft: Draft; line: ViewLine }
  | { kind: "qty"; lineId: string; delta: number };

/**
 * La règle de regroupement de `addTicketLine`, côté écran : même article, même
 * format, même prix, même convive, sans note, et rien de parti en cuisine.
 */
export function sameDraft(line: Pick<RoomTicketLine, "status" | "menuItemId" | "size" | "unitCents" | "note" | "seat">, d: Draft): boolean {
  return (
    line.status === "saisie" &&
    line.menuItemId === d.menuItemId &&
    (line.size ?? null) === d.size &&
    line.unitCents === d.unitCents &&
    !line.note &&
    (line.seat ?? null) === d.seat
  );
}

/** La ligne provisoire, plausible au point que le ticket se lit sans accroc. */
export function synthLine(key: number, d: Draft, now = new Date()): ViewLine {
  return {
    id: `optimistic-${key}`,
    menuItemId: d.menuItemId,
    label: d.label,
    size: d.size,
    supplements: d.supplements,
    unitCents: d.unitCents,
    qty: 1,
    paidQty: 0,
    vatCategory: d.vatCategory,
    seat: d.seat,
    note: "",
    status: "saisie",
    cancelReason: "",
    sendNo: null,
    sentAt: null,
    createdBy: "",
    createdAt: now.toISOString(),
    optimistic: true,
  };
}

/**
 * Le ticket serveur augmenté des gestes encore en vol.
 *
 * Renvoie le ticket tel quel quand il n'y a rien à appliquer : l'écran compare
 * les identités d'objet pour savoir quelles données sont neuves.
 */
export function applyTicketPatches(ticket: RoomTicket, patches: TicketPatch[]): ViewTicket {
  if (!patches.length) return ticket;

  const lines: ViewLine[] = ticket.lines.map((l) => ({ ...l }));
  for (const p of patches) {
    if (p.kind === "qty") {
      // La quantité seule avance. `optimistic` reste réservé aux lignes que le
      // serveur ne connaît pas encore : le marquer ici retirerait les − / + de
      // la ligne à l'instant précis où on vient de les taper.
      const target = lines.find((l) => l.id === p.lineId);
      if (target) target.qty += p.delta;
      continue;
    }
    if (p.matchId) {
      const target = lines.find((l) => l.id === p.matchId);
      if (target) {
        target.qty += 1;
        continue;
      }
    }
    // Deux taps sur la même tuile ne font pas deux lignes : ils s'empilent,
    // comme le fera le serveur.
    const twin = lines.find((l) => l.optimistic && sameDraft(l, p.draft));
    if (twin) twin.qty += 1;
    else lines.push({ ...p.line });
  }
  // Descendre à zéro efface la ligne côté serveur : elle doit donc quitter
  // l'écran au même instant, pas au retour de l'action.
  return { ...ticket, lines: lines.filter((l) => l.qty > 0) };
}
