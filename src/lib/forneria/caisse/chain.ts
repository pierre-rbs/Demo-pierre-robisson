/**
 * Forneria — la canonique et le chaînage du registre de caisse.
 *
 * Une écriture de caisse est scellée par un SHA-256 qui couvre son contenu ET
 * le sceau de l'écriture précédente. Retirer une ligne, en réécrire une, en
 * intercaler une : la chaîne casse, et `verifyChain` le voit.
 *
 * Le travail est partagé avec la base (migration 20260911120000) :
 *  - ici, la représentation canonique du CONTENU métier — c'est la partie
 *    subtile (ordre des champs, format des nombres), donc la partie testée ;
 *  - là-bas, sous verrou de ligne, le préfixe que seule la base peut allouer
 *    sans course : rang dans la chaîne, numéro de ticket, grand total, instant.
 *
 * La canonique complète (préfixe + contenu) est stockée dans `payload_canon` :
 * un contrôle fiscal rejoue le hash avec `chainHash` sans avoir à exécuter la
 * version du code de l'époque. Ces deux formats sont donc un CONTRAT — les
 * changer invalide toutes les chaînes existantes. Si un champ doit entrer dans
 * la canonique un jour, il entre par une nouvelle version de la caisse, et les
 * écritures anciennes restent vérifiables avec l'ancienne.
 *
 * Aucun montant en flottant : tout est en centimes entiers, les taux de TVA en
 * points de base (1000 = 10 %, 550 = 5,5 %, 2000 = 20 %).
 */
import { createHash } from "node:crypto";
import type { PaymentMethod } from "./labels";

/**
 * Version du logiciel de caisse, figée dans chaque écriture et désignée par
 * l'attestation de conformité (docs/conformite-caisse/). Elle change dès que le
 * périmètre caisse change — et ce changement se journalise (`logiciel.version`).
 */
export const CAISSE_VERSION = "1.4.0";

// Les moyens de règlement vivent dans labels.ts, client-safe : le dashboard les
// affiche, le registre les scelle.
export { PAYMENT_METHODS, type PaymentMethod } from "./labels";

/** Une ligne vendue, figée telle qu'encaissée (la carte peut bouger ensuite). */
export type CashItem = {
  label: string;
  qty: number;
  /** Prix unitaire TTC, en centimes. */
  unit_cents: number;
  /** Taux de TVA applicable, en points de base. */
  rate_bp: number;
};

/** La ventilation d'un ticket pour un taux donné. */
export type CashVatLine = {
  rate_bp: number;
  base_cents: number;
  vat_cents: number;
};

/** Un règlement — plusieurs peuvent solder un même ticket. */
export type CashPayment = {
  method: PaymentMethod;
  amount_cents: number;
};

export type CashEntryType = "vente" | "annulation" | "remboursement";
export type CashMode = "emporter" | "livraison" | "salle";

/** Le contenu métier d'une écriture, avant allocation par la base. */
export type CashEntryContent = {
  type: CashEntryType;
  /** TTC signé : négatif pour une annulation ou un remboursement. */
  total_cents: number;
  mode?: CashMode | null;
  order_id?: string | null;
  cancels_entry_id?: string | null;
  vat_lines: CashVatLine[];
  payments: CashPayment[];
  items: CashItem[];
  operator?: string;
  software_version?: string;
};

/**
 * Sérialisation déterministe : clés triées, aucun espace, pas de dépendance à
 * l'ordre d'insertion des propriétés. `JSON.stringify` seul ne suffirait pas —
 * il conserve l'ordre de création, qui n'a rien de stable d'une version à
 * l'autre du code.
 */
export function canonicalJson(value: unknown): string {
  if (value === null || value === undefined) return "null";
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new Error("Canonique : nombre non fini.");
    if (!Number.isInteger(value)) throw new Error(`Canonique : montant non entier (${value}).`);
    return String(value);
  }
  if (typeof value === "boolean") return value ? "true" : "false";
  if (typeof value === "string") return JSON.stringify(value);
  if (Array.isArray(value)) return "[" + value.map(canonicalJson).join(",") + "]";
  if (typeof value === "object") {
    const obj = value as Record<string, unknown>;
    const keys = Object.keys(obj).sort();
    return "{" + keys.map((k) => JSON.stringify(k) + ":" + canonicalJson(obj[k])).join(",") + "}";
  }
  throw new Error(`Canonique : type non sérialisable (${typeof value}).`);
}

/**
 * La canonique du contenu métier d'une écriture. Les champs sont énumérés
 * explicitement — jamais l'objet reçu tel quel : une propriété ajoutée en amont
 * ne doit pas modifier en silence le sceau d'un ticket.
 */
export function entryContentCanon(c: CashEntryContent): string {
  return canonicalJson({
    type: c.type,
    total_cents: c.total_cents,
    mode: c.mode ?? null,
    order_id: c.order_id ?? null,
    cancels_entry_id: c.cancels_entry_id ?? null,
    vat_lines: c.vat_lines.map((v) => ({
      rate_bp: v.rate_bp,
      base_cents: v.base_cents,
      vat_cents: v.vat_cents,
    })),
    payments: c.payments.map((p) => ({ method: p.method, amount_cents: p.amount_cents })),
    items: c.items.map((i) => ({
      label: i.label,
      qty: i.qty,
      unit_cents: i.unit_cents,
      rate_bp: i.rate_bp,
    })),
    operator: c.operator ?? "",
    software_version: c.software_version ?? CAISSE_VERSION,
  });
}

/** La canonique d'un événement du journal. */
export function eventContentCanon(c: {
  type: string;
  detail?: Record<string, unknown>;
  operator?: string;
  software_version?: string;
}): string {
  return canonicalJson({
    type: c.type,
    detail: c.detail ?? {},
    operator: c.operator ?? "",
    software_version: c.software_version ?? CAISSE_VERSION,
  });
}

/** La canonique d'une clôture. */
export function closureContentCanon(c: {
  kind: string;
  label: string;
  period_start: string;
  period_end: string;
  entry_seq_from: number | null;
  entry_seq_to: number | null;
  ticket_count: number;
  total_cents: number;
  vat_lines: CashVatLine[];
  payment_lines: CashPayment[];
  software_version?: string;
}): string {
  return canonicalJson({
    kind: c.kind,
    label: c.label,
    period_start: c.period_start,
    period_end: c.period_end,
    entry_seq_from: c.entry_seq_from,
    entry_seq_to: c.entry_seq_to,
    ticket_count: c.ticket_count,
    total_cents: c.total_cents,
    vat_lines: c.vat_lines.map((v) => ({
      rate_bp: v.rate_bp,
      base_cents: v.base_cents,
      vat_cents: v.vat_cents,
    })),
    payment_lines: c.payment_lines.map((p) => ({ method: p.method, amount_cents: p.amount_cents })),
    software_version: c.software_version ?? CAISSE_VERSION,
  });
}

/**
 * Le sceau : SHA-256 du sceau précédent concaténé à la canonique complète.
 * Doit reproduire, au caractère près, ce que calcule la base — c'est le point
 * de vérification d'un contrôle.
 */
export function chainHash(prevHash: string | null, canon: string): string {
  return createHash("sha256")
    .update((prevHash ?? "") + canon, "utf8")
    .digest("hex");
}

/** Un maillon, tel qu'on le relit du registre. */
export type ChainLink = {
  seq: number;
  payload_canon: string;
  hash_prev: string | null;
  hash: string;
};

export type ChainVerdict =
  | { ok: true; count: number }
  | { ok: false; count: number; seq: number; reason: string };

/**
 * Vérifie une chaîne entière : rangs continus et sans trou, sceau précédent
 * conforme, et sceau recalculé identique. C'est la preuve à produire lors d'un
 * contrôle, et le test de non-régression du registre.
 */
export function verifyChain(links: ChainLink[], startSeq = 1, startHash: string | null = null): ChainVerdict {
  let prev = startHash;
  let expected = startSeq;
  for (const link of links) {
    if (link.seq !== expected) {
      return { ok: false, count: links.length, seq: link.seq, reason: `Rang attendu ${expected}, trouvé ${link.seq}.` };
    }
    if ((link.hash_prev ?? null) !== prev) {
      return { ok: false, count: links.length, seq: link.seq, reason: "Le sceau précédent ne correspond pas." };
    }
    const recomputed = chainHash(prev, link.payload_canon);
    if (recomputed !== link.hash) {
      return { ok: false, count: links.length, seq: link.seq, reason: "Sceau invalide : le contenu a changé." };
    }
    prev = link.hash;
    expected += 1;
  }
  return { ok: true, count: links.length };
}
