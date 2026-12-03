/**
 * Forneria — le numéro du client au standard : celui d'où il appelle.
 *
 * Module PUR, testé. Le fournisseur de voix nous donne le numéro de
 * l'appelant à l'ouverture de l'appel, et c'est lui qu'on retient pour la
 * commande, la réservation ou le rappel. Un numéro dicté passe par la
 * reconnaissance vocale, qui confond « vingt-sept » et « vingt-quatre » :
 * la commande part avec un faux numéro et le SMS de récapitulatif arrive
 * chez un inconnu (appel d'essai du 02/10/2026).
 *
 * Deux cas où le numéro de l'appelant ne vaut rien : il est masqué (ou
 * étranger), ou c'est une ligne de la pizzeria elle-même — certains renvois
 * d'appel présentent le numéro renvoyé à la place de celui du client. Là
 * seulement, l'agent demande un numéro.
 */
import { normalizePhoneFR } from "../customers";

/** Le numéro français de l'appelant (« 0612345678 »), ou null s'il est masqué, étranger, ou si c'est une des lignes `own` de la pizzeria. */
export function callerPhoneFR(callerId: string | null | undefined, own: readonly (string | null | undefined)[] = []): string | null {
  const phone = normalizePhoneFR(callerId);
  if (!phone) return null;
  return own.some((o) => normalizePhoneFR(o) === phone) ? null : phone;
}

/** Nombre de chiffres qui diffèrent entre deux numéros de même longueur. */
function digitDistance(a: string, b: string): number {
  if (a.length !== b.length) return Infinity;
  let d = 0;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) d++;
  return d;
}

export type ClientPhone = { phone: string | null; from: "appelant" | "dicte" | null };

/**
 * Le numéro à retenir pour le client : celui d'où il appelle, par défaut. Un
 * numéro dicté ne le remplace que s'il est franchement différent (« joignez-moi
 * plutôt au… ») ; à un ou deux chiffres près, c'est le même numéro mal entendu.
 */
export function resolveClientPhone(dictated: string | null | undefined, caller: string | null): ClientPhone {
  const said = normalizePhoneFR(dictated);
  if (!said) return caller ? { phone: caller, from: "appelant" } : { phone: null, from: null };
  if (caller && digitDistance(said, caller) <= 2) return { phone: caller, from: "appelant" };
  return { phone: said, from: "dicte" };
}
