/**
 * Forneria — les SMS du standard téléphonique, en clair.
 *
 * Module PUR. Un SMS tient en 160 caractères s'il reste dans l'alphabet GSM :
 * é, è, à et ù passent, pas ê, î, ô ni ç — d'où « ecrit » là où il faudrait
 * un accent circonflexe, et jamais de tiret cadratin. Le nom de la pizzeria
 * ouvre chaque message : c'est elle qui parle, pas Forneria.
 */
import { minToLabel } from "../format";
import { dateKeyInTz, relativeDayLabel } from "../time";

/** « demain à 19h30 », « mercredi 24 sept. à 19h30 » — le créneau tel qu'on le dit. */
export function slotPhrase(dateKey: string | null | undefined, mins: number | null | undefined, now: Date, timezone?: string | null): string {
  if (!dateKey || mins == null) return "dès que possible";
  const day = relativeDayLabel(dateKey, dateKeyInTz(now, timezone || "Europe/Paris"));
  const lower = day.charAt(0).toLowerCase() + day.slice(1);
  return `${lower} à ${minToLabel(mins)}`;
}

const euros = (n: number) => `${n.toFixed(2).replace(".", ",").replace(",00", "")} €`;

export function orderRecapSms(p: { pizzeriaName: string; ref: string; slot: string; total: number; mode: string; toConfirm: boolean }): string {
  const where = p.mode === "livraison" ? "en livraison" : "à emporter";
  const pay = p.mode === "livraison" ? "à régler à la livraison" : "à régler sur place";
  const tail = p.toConfirm ? " Le restaurant vous confirme par SMS dans quelques minutes." : "";
  return `${p.pizzeriaName} : commande ${p.ref} enregistrée ${where} pour ${p.slot}, ${euros(p.total)} ${pay}.${tail}`;
}

export function orderConfirmedSms(p: { pizzeriaName: string; ref: string; slot: string }): string {
  return `${p.pizzeriaName} : votre commande ${p.ref} est confirmée pour ${p.slot}. À tout à l'heure !`;
}

export function orderRefusedSms(p: { pizzeriaName: string; ref: string; slot: string; phone?: string | null }): string {
  const call = p.phone ? ` Appelez-nous au ${p.phone}.` : "";
  return `${p.pizzeriaName} : désolé, nous ne pouvons pas assurer votre commande ${p.ref} pour ${p.slot}.${call}`;
}
