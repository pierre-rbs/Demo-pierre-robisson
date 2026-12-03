import "server-only";
/**
 * Forneria — l'accès au registre de caisse.
 *
 * Tout passe par les fonctions d'ajout de la base (`cash_append_*`) : elles
 * seules allouent le rang, le numéro de ticket et le grand total sous verrou,
 * et scellent la chaîne. Rien n'écrit `cash_entry` en direct — pas même ce
 * fichier — et rien ne la modifie : les triggers d'inaltérabilité refusent tout
 * UPDATE et tout DELETE, y compris au service role.
 *
 * Corollaire assumé : ce module n'expose aucune fonction de correction. Revenir
 * sur un encaissement, c'est `cancelCashEntry`, qui écrit une annulation
 * désignant l'écriture visée.
 */
import { createServiceClient } from "@/lib/supabase/service";
import {
  CAISSE_VERSION,
  entryContentCanon,
  eventContentCanon,
  verifyChain,
  type CashEntryContent,
  type ChainLink,
  type ChainVerdict,
} from "./chain";
import type { Json } from "@/types/supabase";

/** Une écriture telle qu'elle vit dans le registre. */
export type CashEntryRow = {
  id: string;
  seq: number;
  ticket_number: number | null;
  type: string;
  total_cents: number;
  grand_total_cents: number;
  created_at: string;
  hash: string;
};

/** Les types d'événements du journal, tels que la base les accepte. */
export type CashEventType =
  | "caisse.ouverture"
  | "caisse.fermeture"
  | "operateur.connexion"
  | "operateur.deconnexion"
  | "prix.modification"
  | "tva.modification"
  | "ligne.annulation"
  | "ticket.annulation"
  | "remise.accordee"
  | "duplicata.impression"
  | "tiroir.ouverture"
  | "logiciel.version"
  | "cloture.generation"
  | "archive.creation";

type Result<T> = { ok: true; data: T } | { ok: false; error: string };

/** Pizzerias dont la version courante est déjà journalisée (par instance de serveur). */
const versionLogged = new Set<string>();

/**
 * Le changement de version se journalise (`logiciel.version`) : au premier
 * enregistrement d'une pizzeria sous une version qu'elle n'a pas encore vue,
 * l'événement précède l'écriture. Une attestation désigne une version — un
 * contrôle doit pouvoir dire sous laquelle chaque période a été tenue.
 */
export async function ensureVersionLogged(pizzeriaId: string): Promise<void> {
  if (versionLogged.has(pizzeriaId)) return;
  const svc = createServiceClient();
  const { data } = await svc
    .from("cash_event")
    .select("id")
    .eq("pizzeria_id", pizzeriaId)
    .eq("type", "logiciel.version")
    .eq("software_version", CAISSE_VERSION)
    .limit(1)
    .maybeSingle();
  if (!data) {
    const res = await appendCashEvent({ pizzeriaId, type: "logiciel.version", detail: { version: CAISSE_VERSION } });
    if (!res.ok) return; // réessayé à la prochaine écriture
  }
  versionLogged.add(pizzeriaId);
}

/**
 * Ajoute une écriture au registre. `ticket` à false pour une écriture qui
 * n'imprime aucun document client (un mouvement de fond de caisse, demain).
 */
export async function appendCashEntry(args: {
  pizzeriaId: string;
  content: CashEntryContent;
  ticket?: boolean;
}): Promise<Result<CashEntryRow>> {
  await ensureVersionLogged(args.pizzeriaId);
  const c = { ...args.content, software_version: args.content.software_version ?? CAISSE_VERSION };
  const svc = createServiceClient();
  const { data, error } = await svc.rpc("cash_append_entry", {
    p_pizzeria: args.pizzeriaId,
    p_type: c.type,
    p_total_cents: c.total_cents,
    p_canon: entryContentCanon(c),
    p_software_version: c.software_version as string,
    p_order: c.order_id ?? undefined,
    p_cancels: c.cancels_entry_id ?? undefined,
    p_mode: c.mode ?? undefined,
    p_vat_lines: c.vat_lines as unknown as Json,
    p_payments: c.payments as unknown as Json,
    p_items: c.items as unknown as Json,
    p_operator: c.operator ?? "",
    p_ticket: args.ticket ?? true,
  });
  if (error) return { ok: false, error: error.message };
  if (!data) return { ok: false, error: "Registre de caisse : réponse vide." };
  return { ok: true, data: data as unknown as CashEntryRow };
}

/** Journalise un événement de caisse (tout ce qui n'est pas une vente). */
export async function appendCashEvent(args: {
  pizzeriaId: string;
  type: CashEventType;
  detail?: Record<string, unknown>;
  operator?: string;
}): Promise<Result<{ id: string; seq: number }>> {
  if (args.type !== "logiciel.version") await ensureVersionLogged(args.pizzeriaId);
  const svc = createServiceClient();
  const content = {
    type: args.type,
    detail: args.detail ?? {},
    operator: args.operator ?? "",
    software_version: CAISSE_VERSION,
  };
  const { data, error } = await svc.rpc("cash_append_event", {
    p_pizzeria: args.pizzeriaId,
    p_type: args.type,
    p_canon: eventContentCanon(content),
    p_software_version: CAISSE_VERSION,
    p_detail: (args.detail ?? {}) as Json,
    p_operator: args.operator ?? "",
  });
  if (error) return { ok: false, error: error.message };
  if (!data) return { ok: false, error: "Journal de caisse : réponse vide." };
  return { ok: true, data: data as unknown as { id: string; seq: number } };
}

/**
 * Annule une écriture : une nouvelle écriture de signe opposé qui désigne la
 * précédente, plus la trace au journal. L'originale, elle, ne bouge pas.
 */
export async function cancelCashEntry(args: {
  pizzeriaId: string;
  entryId: string;
  operator?: string;
  motif?: string;
}): Promise<Result<CashEntryRow>> {
  const svc = createServiceClient();
  const { data: src, error } = await svc
    .from("cash_entry")
    .select("*")
    .eq("id", args.entryId)
    .eq("pizzeria_id", args.pizzeriaId)
    .maybeSingle();
  if (error) return { ok: false, error: error.message };
  if (!src) return { ok: false, error: "Écriture introuvable." };
  if (src.type !== "vente") return { ok: false, error: "Seule une vente s'annule." };

  const vatLines = (src.vat_lines ?? []) as unknown as CashEntryContent["vat_lines"];
  const payments = (src.payments ?? []) as unknown as CashEntryContent["payments"];
  const items = (src.items ?? []) as unknown as CashEntryContent["items"];

  const appended = await appendCashEntry({
    pizzeriaId: args.pizzeriaId,
    content: {
      type: "annulation",
      total_cents: -src.total_cents,
      mode: src.mode as CashEntryContent["mode"],
      order_id: src.order_id,
      cancels_entry_id: src.id,
      vat_lines: vatLines.map((v) => ({ ...v, base_cents: -v.base_cents, vat_cents: -v.vat_cents })),
      payments: payments.map((p) => ({ ...p, amount_cents: -p.amount_cents })),
      items,
      operator: args.operator ?? "",
    },
  });
  if (!appended.ok) return appended;

  await appendCashEvent({
    pizzeriaId: args.pizzeriaId,
    type: "ticket.annulation",
    detail: {
      entry_id: src.id,
      ticket_number: src.ticket_number,
      total_cents: src.total_cents,
      motif: args.motif ?? "",
    },
    operator: args.operator,
  });
  return appended;
}

/** Relit la chaîne des écritures, dans l'ordre, pour vérification ou archivage. */
export async function readEntryChain(
  pizzeriaId: string,
  range?: { from?: number; to?: number },
): Promise<ChainLink[]> {
  const svc = createServiceClient();
  let q = svc
    .from("cash_entry")
    .select("seq, payload_canon, hash_prev, hash")
    .eq("pizzeria_id", pizzeriaId)
    .order("seq", { ascending: true });
  if (range?.from !== undefined) q = q.gte("seq", range.from);
  if (range?.to !== undefined) q = q.lte("seq", range.to);
  const { data } = await q;
  return (data ?? []) as ChainLink[];
}

/**
 * La preuve à produire lors d'un contrôle : la chaîne du registre est-elle
 * intacte de bout en bout ? À rejouer aussi après toute intervention en base.
 */
export async function verifyEntryChain(pizzeriaId: string): Promise<ChainVerdict> {
  return verifyChain(await readEntryChain(pizzeriaId));
}
