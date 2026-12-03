/**
 * Forneria — le vocabulaire du plan de salle.
 *
 * Module PUR : ni "use client" ni server-only, il se lit des deux côtés (RSC,
 * server actions, composants client) — même posture que sections.ts et
 * marketing.ts. Rien ici ne touche à la base : ce sont les catalogues d'objets
 * qu'on pose sur le plan, et la géométrie qui va avec.
 *
 * L'UNITÉ EST LE DÉCIMÈTRE ENTIER (1 unité = 10 cm). Les dimensions ci-dessous
 * sont donc des tailles réelles de mobilier : une ronde 4 fait 100 cm, un
 * rectangle 8 fait 220 × 90. C'est ce qui permet à un pizzaiolo de reconnaître
 * sa salle du premier coup d'œil au lieu de dessiner des rectangles abstraits.
 */
import type { RoomFixtureType, RoomGroup, RoomShape, RoomTable, RoomTableState, RoomTicket } from "../types";

/** 1 unité de plan = 10 cm. La grille est aimantée à l'unité. */
export const GRID = 1;

export const SHAPE_LABELS: Record<RoomShape, string> = {
  round: "Ronde",
  square: "Carrée",
  rect: "Rectangle",
};

export type SeatPreset = { shape: RoomShape; seats: number; w: number; h: number; label: string };

/** Les tables qu'on pose d'un doigt depuis la palette. */
export const SEAT_PRESETS: SeatPreset[] = [
  { shape: "round", seats: 2, w: 8, h: 8, label: "Ronde 2" },
  { shape: "round", seats: 4, w: 10, h: 10, label: "Ronde 4" },
  { shape: "square", seats: 2, w: 8, h: 8, label: "Carrée 2" },
  { shape: "square", seats: 4, w: 11, h: 11, label: "Carrée 4" },
  { shape: "rect", seats: 6, w: 17, h: 9, label: "Rect. 6" },
  { shape: "rect", seats: 8, w: 22, h: 9, label: "Rect. 8" },
];

export type FixtureSpec = { label: string; w: number; h: number; fill: string; showLabel: boolean };

/**
 * Le décor : il se dessine, il ne se tape pas. `fill` est la teinte de fond du
 * dessin — une variable CSS, pour que le plan suive l'univers actif.
 *
 * `showLabel` distingue ce qui a besoin d'être nommé de ce que son dessin dit
 * déjà : personne n'a besoin de lire « porte » sous un quart de cercle.
 */
export const FIXTURES: Record<RoomFixtureType, FixtureSpec> = {
  mur: { label: "Mur", w: 40, h: 2, fill: "var(--ink-900)", showLabel: false },
  porte: { label: "Porte", w: 12, h: 2, fill: "var(--cream-50)", showLabel: false },
  fenetre: { label: "Fenêtre", w: 20, h: 2, fill: "var(--cream-50)", showLabel: false },
  bar: { label: "Bar", w: 60, h: 16, fill: "var(--cream-200)", showLabel: true },
  comptoir: { label: "Comptoir", w: 30, h: 8, fill: "var(--cream-200)", showLabel: true },
  escalier: { label: "Escalier", w: 12, h: 24, fill: "var(--cream-200)", showLabel: false },
  plante: { label: "Plante", w: 7, h: 7, fill: "var(--basil-100)", showLabel: false },
  wc: { label: "WC", w: 14, h: 14, fill: "var(--cream-200)", showLabel: true },
};

export const FIXTURE_TYPES = Object.keys(FIXTURES) as RoomFixtureType[];

export type TableStateStyle = { label: string; bg: string; fg: string; ring: string };

/** Les couleurs d'état d'une table — lisibles à deux mètres, c'est tout l'enjeu. */
export const TABLE_STATES: Record<RoomTableState, TableStateStyle> = {
  libre: { label: "Libre", bg: "#fff", fg: "var(--ink-900)", ring: "var(--stone-400)" },
  saisie: { label: "Commande en cours", bg: "var(--amber-400)", fg: "var(--ink-900)", ring: "var(--amber-500)" },
  envoye: { label: "Envoyée en cuisine", bg: "var(--basil-500)", fg: "var(--cream-50)", ring: "var(--basil-700)" },
  // Le seul état où la table appelle le serveur : il se voit de l'autre bout
  // de la salle, sinon les plats refroidissent au passe.
  prete: { label: "Prête à servir", bg: "var(--tomato-400)", fg: "var(--ink-900)", ring: "var(--basil-500)" },
  servi: { label: "Servie", bg: "var(--ink-900)", fg: "var(--cream-50)", ring: "var(--basil-500)" },
  addition: { label: "Addition demandée", bg: "var(--tomato-500)", fg: "#fff", ring: "var(--tomato-700)" },
  nettoyer: { label: "À redresser", bg: "var(--stone-200)", fg: "var(--stone-600)", ring: "var(--stone-400)" },
};

/** Ordre d'affichage de la légende. */
export const TABLE_STATE_ORDER: RoomTableState[] = ["libre", "saisie", "envoye", "prete", "servi", "addition", "nettoyer"];

/* -------------------------------------------------------------------------- */
/* Géométrie                                                                   */
/* -------------------------------------------------------------------------- */

/** Aimante une coordonnée à la grille, en la gardant dans la zone. */
export function snapToGrid(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Math.round(value / GRID) * GRID));
}

export type Bounds = { x: number; y: number; w: number; h: number };

/* --- orientation ---------------------------------------------------------- */

/**
 * Le pas d'orientation. 15° s'attrape au doigt sans viser, et suffit à ranger
 * une table le long d'un mur en biais — ce que le pas de 90° interdisait.
 */
export const ROT_STEP = 15;

/** Ramène un angle dans [0, 360[, aimanté au pas. */
export function normalizeRot(deg: number, step: number = ROT_STEP): number {
  const n = step > 0 ? Math.round(deg / step) * step : Math.round(deg);
  return ((n % 360) + 360) % 360;
}

/**
 * L'empreinte au sol d'un objet pivoté : la boîte DROITE qui l'englobe.
 *
 * Tout le reste du plan raisonne en boîtes droites — le contour d'un groupe, la
 * détection du dépôt, le maintien dans la zone. Plutôt que de leur apprendre la
 * trigonométrie, on leur donne ici la boîte qu'un objet de biais occupe
 * vraiment. Le pivot est le centre : la rotation ne déplace jamais un objet.
 */
export function rotatedBounds(b: Bounds, rot: number): Bounds {
  const a = ((rot % 180) + 180) % 180;
  if (a === 0) return b;
  const r = (a * Math.PI) / 180;
  const c = Math.abs(Math.cos(r));
  const s = Math.abs(Math.sin(r));
  const w = b.w * c + b.h * s;
  const h = b.w * s + b.h * c;
  return { x: b.x + (b.w - w) / 2, y: b.y + (b.h - h) / 2, w, h };
}

/** L'empreinte d'une table, orientation comprise. */
export function tableBounds(t: Pick<RoomTable, "x" | "y" | "w" | "h" | "rot">): Bounds {
  return rotatedBounds({ x: t.x, y: t.y, w: t.w, h: t.h }, t.rot);
}

/**
 * Rentre un objet dans sa zone sans le faire tourner : c'est son EMPREINTE
 * qu'on contraint, pas sa boîte droite, sinon une table de biais dépasserait
 * du plan d'un coin.
 */
export function clampToZone(b: Bounds, rot: number, zone: { width: number; height: number }): { x: number; y: number } {
  const a = rotatedBounds(b, rot);
  const nx = Math.max(0, Math.min(zone.width - a.w, a.x));
  const ny = Math.max(0, Math.min(zone.height - a.h, a.y));
  return { x: Math.round(b.x + (nx - a.x)), y: Math.round(b.y + (ny - a.y)) };
}

/* --- les chaises ---------------------------------------------------------- */

/** Une chaise vue de dessus : 40 cm de large, 22 cm de profondeur, 6 cm de jeu. */
export const SEAT_W = 4;
export const SEAT_D = 2.2;
export const SEAT_GAP = 0.6;
/** Ce que les chaises débordent du plateau, de chaque côté. */
export const SEAT_PAD = SEAT_GAP + SEAT_D;

/** Une place à table : le centre de la chaise, et l'angle de son dossier. */
export type SeatSlot = { x: number; y: number; a: number };

/**
 * Où s'assoient les convives autour d'un plateau — en coordonnées LOCALES,
 * l'origine au coin haut-gauche du plateau, `a` à 0 quand le dossier regarde
 * vers le haut.
 *
 * Ce n'est pas de la décoration : des chaises dessinées disent d'un coup d'œil
 * si la table est une deux-places ou une six-places, là où « 6 cv » demande de
 * lire. La répartition suit l'usage d'une salle — on remplit les longs côtés,
 * et on ne met quelqu'un en bout que si le compte est impair.
 */
export function seatSlots(shape: RoomShape, seats: number, w: number, h: number): SeatSlot[] {
  // Au-delà d'une douzaine, les chaises se chevaucheraient et n'apprendraient
  // plus rien : la table de banquet se lit à son gabarit et à son chiffre.
  const n = Math.max(0, Math.min(14, Math.round(seats)));
  if (!n) return [];
  const off = SEAT_GAP + SEAT_D / 2;

  if (shape === "round") {
    const rx = w / 2 + off;
    const ry = h / 2 + off;
    return Array.from({ length: n }, (_, i) => {
      const a = (360 / n) * i;
      const r = (a * Math.PI) / 180;
      return { x: w / 2 + Math.sin(r) * rx, y: h / 2 - Math.cos(r) * ry, a };
    });
  }

  const horiz = w >= h;
  const ratio = horiz ? w / h : h / w;
  const counts = { top: 0, right: 0, bottom: 0, left: 0 };
  if (ratio < 1.35) {
    // Presque carrée : on tourne autour, un côté après l'autre.
    const order = ["top", "bottom", "left", "right"] as const;
    for (let i = 0; i < n; i++) counts[order[i % 4]] += 1;
  } else {
    const ends = n % 2;
    const perSide = (n - ends) / 2;
    if (horiz) {
      counts.top = perSide;
      counts.bottom = perSide;
      counts.right = ends;
    } else {
      counts.left = perSide;
      counts.right = perSide;
      counts.bottom = ends;
    }
  }

  const slots: SeatSlot[] = [];
  const spread = (k: number, i: number, span: number) => (span * (i + 0.5)) / k;
  for (let i = 0; i < counts.top; i++) slots.push({ x: spread(counts.top, i, w), y: -off, a: 0 });
  for (let i = 0; i < counts.right; i++) slots.push({ x: w + off, y: spread(counts.right, i, h), a: 90 });
  for (let i = 0; i < counts.bottom; i++) slots.push({ x: spread(counts.bottom, i, w), y: h + off, a: 180 });
  for (let i = 0; i < counts.left; i++) slots.push({ x: -off, y: spread(counts.left, i, h), a: 270 });
  return slots;
}

/**
 * Le contour englobant d'un groupe, avec 2 unités (20 cm) de marge : c'est lui
 * qu'on trace en pointillé tomate autour des tables collées.
 */
export function groupBounds(tables: RoomTable[]): Bounds | null {
  if (tables.length < 2) return null;
  const bs = tables.map(tableBounds);
  const x1 = Math.min(...bs.map((b) => b.x));
  const y1 = Math.min(...bs.map((b) => b.y));
  const x2 = Math.max(...bs.map((b) => b.x + b.w));
  const y2 = Math.max(...bs.map((b) => b.y + b.h));
  return { x: x1 - 2, y: y1 - 2, w: x2 - x1 + 4, h: y2 - y1 + 4 };
}

/**
 * La table glissée est-elle sortie du groupe ? On tolère 30 cm : coller deux
 * tables n'est pas un geste au millimètre, mais s'en éloigner est délibéré.
 */
export function isOutsideGroup(moved: Bounds, others: RoomTable[], gap = 3): boolean {
  if (!others.length) return false;
  const bs = others.map(tableBounds);
  const x1 = Math.min(...bs.map((b) => b.x));
  const y1 = Math.min(...bs.map((b) => b.y));
  const x2 = Math.max(...bs.map((b) => b.x + b.w));
  const y2 = Math.max(...bs.map((b) => b.y + b.h));
  return moved.x > x2 + gap || moved.x + moved.w < x1 - gap || moved.y > y2 + gap || moved.y + moved.h < y1 - gap;
}

/** Le centre de la table glissée tombe-t-il sur une autre table ? */
export function hitTable(cx: number, cy: number, target: RoomTable, slack = 1): boolean {
  const b = tableBounds(target);
  return cx > b.x - slack && cx < b.x + b.w + slack && cy > b.y - slack && cy < b.y + b.h + slack;
}

/* -------------------------------------------------------------------------- */
/* Groupes et libellés                                                         */
/* -------------------------------------------------------------------------- */

export function tablesOfGroup(group: RoomGroup, tables: RoomTable[]): RoomTable[] {
  return group.tableIds.map((id) => tables.find((t) => t.id === id)).filter((t): t is RoomTable => !!t);
}

/** « 4 + 5 » — le nom que le serveur lit sur le contour. */
export function groupName(group: RoomGroup, tables: RoomTable[]): string {
  return tablesOfGroup(group, tables)
    .map((t) => t.name)
    .join(" + ");
}

export function groupSeats(group: RoomGroup, tables: RoomTable[]): number {
  return tablesOfGroup(group, tables).reduce((n, t) => n + t.seats, 0);
}

export function groupOfTable(tableId: string, groups: RoomGroup[]): RoomGroup | undefined {
  return groups.find((g) => g.tableIds.includes(tableId));
}

/**
 * Ce qu'une table OFFRE réellement : ses couverts, ou ceux du groupe entier si
 * elle est collée à d'autres. Deux tables de 4 poussées l'une contre l'autre
 * font huit places, et c'est ce chiffre-là qui doit s'afficher — sur le plan,
 * dans la liste, et au moment de dire combien de couverts on installe.
 */
export function seatsOfTable(table: RoomTable, plan: { tables: RoomTable[]; groups: RoomGroup[] }): number {
  const g = groupOfTable(table.id, plan.groups);
  return g ? groupSeats(g, plan.tables) : table.seats;
}

/**
 * « Table 7 » quand le nom est un nombre, le nom tel quel sinon — « Bar 2 » ne
 * gagne rien à devenir « Table Bar 2 ».
 */
export function tableLabel(name: string): string {
  return /^\d+$/.test(name) ? `Table ${name}` : name;
}

/** Ce que porte l'en-tête du ticket : « Table 7 » ou « Tables 4 + 5 ». */
export function targetLabel(ticket: Pick<RoomTicket, "tableId" | "groupId">, plan: { tables: RoomTable[]; groups: RoomGroup[] }): string {
  if (ticket.groupId) {
    const g = plan.groups.find((x) => x.id === ticket.groupId);
    return g ? `Tables ${groupName(g, plan.tables)}` : "Groupe";
  }
  const t = plan.tables.find((x) => x.id === ticket.tableId);
  return t ? tableLabel(t.name) : "Table";
}

/**
 * Le nom sous lequel on ouvre cette table. Grouper rend les tables
 * interchangeables : taper la 4 ou la 5 mène au même « Tables 4 + 5 ».
 */
export function tableTargetLabel(table: RoomTable, plan: { tables: RoomTable[]; groups: RoomGroup[] }): string {
  const g = groupOfTable(table.id, plan.groups);
  return targetLabel({ tableId: g ? null : table.id, groupId: g ? g.id : null }, plan);
}

/** Le prochain numéro proposé à la création : le plus grand entier + 1. */
export function nextTableName(tables: { name: string }[]): string {
  const nums = tables.map((t) => parseInt(t.name, 10)).filter((n) => !Number.isNaN(n));
  return String(Math.max(0, ...nums) + 1);
}

/* -------------------------------------------------------------------------- */
/* État d'une table                                                            */
/* -------------------------------------------------------------------------- */

/**
 * L'état se déduit du ticket ouvert, jamais d'une colonne : c'est ce qui rend
 * impossible qu'une table paraisse libre alors qu'une addition court dessus.
 * Seul « à redresser » est stocké — il survit à la fermeture du ticket.
 */
export function tableStateOf(table: Pick<RoomTable, "dirty">, ticket: Pick<RoomTicket, "status"> | undefined): RoomTableState {
  if (ticket && ticket.status !== "paye") return ticket.status;
  if (table.dirty) return "nettoyer";
  return "libre";
}

/** Le ticket ouvert qui couvre cette table — directement, ou par son groupe. */
export function ticketOfTable(tableId: string, tickets: RoomTicket[], groups: RoomGroup[]): RoomTicket | undefined {
  return tickets.find((tk) => {
    if (tk.status === "paye") return false;
    if (tk.tableId === tableId) return true;
    if (!tk.groupId) return false;
    const g = groups.find((x) => x.id === tk.groupId);
    return !!g && g.tableIds.includes(tableId);
  });
}
