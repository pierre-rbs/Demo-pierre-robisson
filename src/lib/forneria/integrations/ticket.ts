/**
 * Forneria — les documents imprimés : le bon cuisine (document à tailles,
 * cf. ticket-doc.ts) et le ticket client (texte brut).
 *
 * Deux documents, deux publics, une seule file d'impression :
 *  - `renderTicket` : le ticket CUISINE, ce qu'il faut préparer ;
 *  - `renderReceipt` : le ticket CLIENT, ce qu'il faut lui remettre — mentions
 *    légales, ventilation de TVA par taux, moyens de règlement.
 *
 * Format volontairement simple et large-compatible (text/plain) : il s'imprime
 * sur n'importe quelle imprimante CloudPRNT, quel que soit le modèle. Largeur
 * pensée pour un rouleau 80mm (~42 colonnes), reste lisible en 58mm. Les
 * libellés fixes s'écrivent sans accent, comme le ticket cuisine le fait déjà :
 * toutes les têtes thermiques ne rendent pas l'UTF-8 de la même façon.
 */
import type { CashItem, CashVatLine, CashPayment } from "../caisse/chain";
import { PAYMENT_METHOD_LABELS } from "../caisse/labels";
import { rateLabel } from "../caisse/vat";
import type { Order, OrderSource } from "../types";
import { docToPlain, rule, type TicketDoc } from "./ticket-doc";
import { dateKeyInTz, parseDateKey } from "../time";

const WIDTH = 42;

const line = (ch = "-") => ch.repeat(WIDTH);
const center = (s: string) => {
  const pad = Math.max(0, Math.floor((WIDTH - s.length) / 2));
  return " ".repeat(pad) + s;
};
const eur = (n: number) => n.toFixed(2).replace(".", ",") + " EUR";
const hhmm = (m: number) => String(Math.floor(m / 60)).padStart(2, "0") + "h" + String(m % 60).padStart(2, "0");

const MODE_LABEL: Record<string, string> = {
  emporter: "A EMPORTER",
  livraison: "LIVRAISON",
  salle: "SUR PLACE",
};

const SOURCE_LABEL: Record<OrderSource, string> = {
  ligne: "En ligne",
  tel: "Telephone",
  salle: "Salle",
  comptoir: "Comptoir",
  standard: "Standard",
};

/** Options du bon cuisine. */
export type KitchenTicketOptions = {
  /** Fuseau de la pizzeria : l'heure de réception est celle du comptoir. */
  timeZone?: string;
  /** Bon réimprimé à la demande : il le dit, pour ne pas lancer deux fois la commande. */
  reprint?: boolean;
};

/**
 * Le bon CUISINE d'une commande, en document : ce qu'il faut préparer, en
 * gros, et le reste en petit.
 *
 * Une table commande en plusieurs fois : le payload de l'événement porte alors
 * `send_no`, et le bon ne contient que les lignes de cet envoi-là. On le dit en
 * grand — un bon « SUITE 2 » posé au passe ne doit pas se confondre avec le
 * premier, sans quoi la cuisine referait les entrées.
 */
export function kitchenTicketDoc(order: Order & { send_no?: number }, pizzeriaName: string, opts: KitchenTicketOptions = {}): TicketDoc {
  const timeZone = opts.timeZone || "Europe/Paris";
  const doc: TicketDoc = [];
  doc.push(rule("="));
  doc.push({ text: pizzeriaName.toUpperCase(), bold: true, center: true });
  doc.push(rule("="));
  if (opts.reprint) doc.push({ text: "*** REIMPRESSION ***", bold: true, center: true });
  doc.push({ text: order.public_ref, size: "huge", center: true });
  if (order.send_no && order.send_no > 1) doc.push({ text: `SUITE ${order.send_no}`, size: "huge", center: true });

  // Pour quand : le mode, l'heure — et le jour s'il ne s'agit pas d'aujourd'hui,
  // sans quoi une commande pour demain midi part au four ce soir.
  const slot = order.slot_mins != null ? hhmm(order.slot_mins) : null;
  const mode = MODE_LABEL[order.mode] || order.mode.toUpperCase();
  const today = dateKeyInTz(new Date(), timeZone);
  const day = order.slot_date && order.slot_date !== today ? `${dayLabel(order.slot_date)} ` : "";
  doc.push({ text: slot ? `${mode} ${day}${slot}` : mode, size: "tall", bold: true, center: true });
  const received = order.created_at ? ` - recue a ${timeIn(order.created_at, timeZone)}` : "";
  doc.push({ text: `${SOURCE_LABEL[order.source] || order.source}${received}`, center: true });
  doc.push(rule());

  for (const it of order.items || []) {
    doc.push({ text: `${it.qty}x ${it.name}${it.size ? ` (${it.size})` : ""}`, size: "tall", bold: true });
    for (const s of it.supplements ?? []) doc.push({ text: `   + ${s.name}` });
    // La consigne se lit sous son article, en capitales : c'est la ligne qu'on
    // rate en coup de feu, et celle qui fait revenir une assiette.
    if (it.note) doc.push({ text: `   >> ${it.note.toUpperCase()}`, bold: true });
  }

  doc.push(rule());
  doc.push({ text: `TOTAL : ${eur(order.total)}` });
  doc.push({
    text: order.payment_status === "paid" ? "PAYE EN LIGNE" : order.payment_status === "refunded" ? "REMBOURSE" : "A ENCAISSER",
    bold: true,
  });
  doc.push(rule());

  doc.push({ text: `Client : ${order.client_name}` });
  if (order.phone) doc.push({ text: `Tel : ${order.phone}` });
  if (order.mode === "livraison" && order.address) doc.push({ text: `Adresse : ${order.address}` });
  if (order.notes) doc.push({ text: `Notes : ${order.notes}`, bold: true });

  doc.push(rule("="));
  doc.push({ text: "" }); // marge avant la découpe
  doc.push({ text: "" });
  return doc;
}

/** Le bon cuisine en texte brut (CloudPRNT). */
export function renderTicket(order: Order & { send_no?: number }, pizzeriaName: string, opts: KitchenTicketOptions = {}): string {
  return docToPlain(kitchenTicketDoc(order, pizzeriaName, opts));
}

/** « VEN 3/10 » : le jour d'un créneau qui n'est pas aujourd'hui (dateKey « 2026-10-3 »). */
function dayLabel(key: string): string {
  const p = parseDateKey(key);
  if (!p) return key;
  const dow = ["DIM", "LUN", "MAR", "MER", "JEU", "VEN", "SAM"][new Date(Date.UTC(p.y, p.m - 1, p.d)).getUTCDay()];
  return `${dow} ${p.d}/${p.m}`;
}

/** « 19h02 » dans le fuseau donné. */
function timeIn(iso: string, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("fr-FR", { timeZone, hour: "2-digit", minute: "2-digit" }).formatToParts(new Date(iso));
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "00";
  return `${get("hour")}h${get("minute")}`;
}

/* --------------------------------------------------------------------------
 * Ticket client
 * ------------------------------------------------------------------------ */

/** Ligne « libellé ......... valeur », valeur collée à droite du rouleau. */
const row = (left: string, right: string) => {
  const space = Math.max(1, WIDTH - left.length - right.length);
  return left + " ".repeat(space) + right;
};

/** Centimes entiers → « 23,50 EUR », la seule écriture des montants du ticket. */
const eurCents = (cents: number) => (cents / 100).toFixed(2).replace(".", ",") + " EUR";

/** Ce que la caisse remet au client. */
export type Receipt = {
  /** Numéro du document. Null si l'écriture n'imprime pas de ticket. */
  ticketNumber: number | null;
  type: "vente" | "annulation" | "remboursement";
  /** Instant de l'encaissement (ISO). */
  createdAt: string;
  mode?: string | null;
  items: CashItem[];
  vatLines: CashVatLine[];
  payments: CashPayment[];
  totalCents: number;
  /** Rendu de monnaie, quand le client a donné plus que le dû en especes. */
  changeCents?: number;
  operator?: string;
  /** Réimpression : la loi veut que le duplicata se voie. */
  duplicate?: boolean;
};

/** L'émetteur, tel qu'il doit apparaître en tête de ticket. */
export type ReceiptShop = {
  name: string;
  legalName?: string;
  address?: string;
  siret?: string;
  vatNumber?: string;
  phone?: string;
};

const TYPE_TITLE: Record<Receipt["type"], string> = {
  vente: "TICKET",
  annulation: "ANNULATION",
  remboursement: "REMBOURSEMENT",
};

/**
 * Construit le ticket client, prêt à imprimer.
 *
 * Le fuseau est celui de la pizzeria : l'heure imprimée est celle du comptoir,
 * pas celle du serveur.
 */
export function renderReceipt(receipt: Receipt, shop: ReceiptShop, timeZone = "Europe/Paris"): string {
  const rows: string[] = [];

  // En-tete : qui encaisse. La raison sociale prime sur l'enseigne quand elle
  // existe ; un artisan en nom propre n'a que la seconde.
  rows.push(line("="));
  rows.push(center((shop.legalName || shop.name).toUpperCase()));
  if (shop.legalName && shop.legalName !== shop.name) rows.push(center(shop.name));
  if (shop.address) rows.push(center(shop.address));
  if (shop.phone) rows.push(center(`Tel ${shop.phone}`));
  if (shop.siret) rows.push(center(`SIRET ${shop.siret}`));
  if (shop.vatNumber) rows.push(center(`TVA ${shop.vatNumber}`));
  rows.push(line("="));

  // Le document lui-meme.
  const num = receipt.ticketNumber != null ? ` N${receipt.ticketNumber}` : "";
  rows.push(center(`${TYPE_TITLE[receipt.type]}${num}`));
  if (receipt.duplicate) rows.push(center("*** DUPLICATA ***"));
  const stamp = new Intl.DateTimeFormat("fr-FR", {
    timeZone,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(receipt.createdAt));
  rows.push(center(stamp.replace(" ", " a ")));
  if (receipt.mode) rows.push(center(MODE_LABEL[receipt.mode] || receipt.mode.toUpperCase()));
  rows.push(line());

  // Le detail vendu.
  for (const item of receipt.items) {
    const label = item.qty > 1 ? `${item.qty}x ${item.label}` : item.label;
    rows.push(row(label.slice(0, 30), eurCents(item.unit_cents * item.qty)));
  }
  rows.push(line());
  rows.push(row("TOTAL", eurCents(receipt.totalCents)));
  rows.push(line());

  // La ventilation de TVA : la raison d'etre du ticket au regard du fisc.
  rows.push("DETAIL TVA");
  rows.push(row("Taux        Base HT", "TVA"));
  for (const v of receipt.vatLines) {
    rows.push(row(`${rateLabel(v.rate_bp).padEnd(8)}${eurCents(v.base_cents)}`, eurCents(v.vat_cents)));
  }
  rows.push(line());

  // Comment le client a paye.
  for (const p of receipt.payments) {
    rows.push(row(PAYMENT_METHOD_LABELS[p.method] || p.method, eurCents(p.amount_cents)));
  }
  if (receipt.changeCents && receipt.changeCents > 0) {
    rows.push(row("Rendu", eurCents(receipt.changeCents)));
  }

  rows.push(line("="));
  rows.push(center("Merci et a bientot !"));
  if (receipt.operator) rows.push(center(`Servi par ${receipt.operator}`));
  rows.push(""); // marge avant la découpe
  rows.push("");

  return rows.join("\n");
}
