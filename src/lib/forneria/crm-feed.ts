/**
 * Forneria — composition du fil d'activité d'une carte prospect.
 * Module pur (client-safe, testable sans DOM) : le journal (prospect_contact)
 * et les emails (prospect_email) arrivent séparément, le fil les fusionne.
 *
 * Un email lié à une entrée du journal (contactId) n'ajoute PAS de ligne :
 * il habille sa carte (objet, extrait, livraison). Un email ORPHELIN
 * (contactId null — entrée journal supprimée, ou consigne best-effort du
 * webhook échouée) devient une ligne autonome, sinon il serait invisible.
 */
import type { ProspectEntryRow, ProspectEmailRow } from "./crm-stages";
import { emailHtmlToText } from "./crm-email-format";

export type FeedItem =
  | { kind: "entry"; entry: ProspectEntryRow; faded: boolean }
  | { kind: "orphanEmail"; email: ProspectEmailRow };

/** Extrait texte d'un email pour la carte du fil : text_body sinon HTML
 * converti, blancs normalisés, tronqué (le clamp visuel 2 lignes est en CSS). */
export function emailExcerpt(email: Pick<ProspectEmailRow, "text" | "html">, maxLength = 180): string {
  const raw = email.text?.trim() || emailHtmlToText(email.html ?? "");
  const normalized = raw.replace(/\s+/g, " ").trim();
  return normalized.length > maxLength ? `${normalized.slice(0, maxLength - 1).trimEnd()}…` : normalized;
}

/**
 * Fil unifié : tâches en cours épinglées en tête (échéance la plus proche
 * d'abord, y compris en retard — elles réclament une action, pas d'estompe),
 * puis tout le reste — contacts, événements, tâches validées (estompées) et
 * emails orphelins — du plus récent au plus ancien.
 */
export function mergeFeed(entries: ProspectEntryRow[], emails: ProspectEmailRow[]): FeedItem[] {
  const pinned = (e: ProspectEntryRow) => e.kind === "reminder" && !e.doneAt;
  const open = entries.filter(pinned).sort((a, b) => a.at.localeCompare(b.at));

  const rest: { at: string; item: FeedItem }[] = [
    ...entries
      .filter((e) => !pinned(e))
      .map((e) => ({ at: e.at, item: { kind: "entry", entry: e, faded: e.kind === "reminder" } as FeedItem })),
    ...emails
      .filter((m) => m.contactId === null)
      .map((m) => ({ at: m.createdAt, item: { kind: "orphanEmail", email: m } as FeedItem })),
  ].sort((a, b) => b.at.localeCompare(a.at));

  return [...open.map((e) => ({ kind: "entry", entry: e, faded: false }) as FeedItem), ...rest.map((r) => r.item)];
}
