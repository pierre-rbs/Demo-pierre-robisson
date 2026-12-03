/**
 * Forneria — la vérification d'une commande prise au téléphone.
 *
 * Module PUR, testé. standard_commander joue en deux temps : le premier appel
 * n'enregistre rien et rend la phrase à faire valider (articles, heure,
 * total) ; le second, identique, enregistre. C'est le serveur qui tient la
 * règle, pas le prompt : rejoué en texte, le modèle enregistrait une fois sur
 * deux AVANT d'avoir demandé « c'est bien ça ? », ou annonçait « deux Reine »
 * pour une seule. La phrase part des lignes relues sur la carte, donc de ce
 * qui sera réellement préparé, et le client entend le total avant de dire oui.
 *
 * L'empreinte reconnaît le second appel. Elle ne porte que ce qui est résolu
 * côté serveur — articles, tailles, quantités, suppléments, mode, créneau — et
 * jamais de texte libre : une remarque reformulée entre deux appels ne doit
 * pas relancer une vérification en boucle.
 */
import type { OrderItem, PhoneCallEvent } from "../types";

/** « 22 euros 50 », « 20 euros » — un montant qui se dit. */
export function eurosSpoken(n: number): string {
  const e = Math.floor(n);
  const c = Math.round((n - e) * 100);
  return c ? `${e} euros ${String(c).padStart(2, "0")}` : `${e} euros`;
}

const joinWith = (xs: string[], word: string) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} ${word} ${xs[xs.length - 1]}`);

/** « 1 Reine et 1 Margherita 26 cm avec burrata » — en chiffres : le modèle accorde « un » ou « une » mieux que nous. */
export function itemsPhrase(items: readonly OrderItem[]): string {
  return joinWith(
    items.map((i) => {
      const sups = (i.supplements ?? []).map((s) => s.name.toLowerCase());
      return `${i.qty} ${i.name}${i.size ? ` ${i.size}` : ""}${sups.length ? ` avec ${joinWith(sups, "et")}` : ""}${i.note ? ` (${i.note})` : ""}`;
    }),
    "et",
  );
}

type CheckInput = { items: readonly OrderItem[]; mode: "emporter" | "livraison"; slot: string; total: number };

/**
 * « 1 Reine et 1 Margherita 26 cm, à emporter à 19h30 : 22 euros 50 » — la
 * commande, en une ligne. Au plus court : neuf secondes de phrase laissaient
 * au client le temps de répondre « oui » par-dessus la fin (deuxième appel
 * réel, 02/10/2026) ; « à régler sur place » se dit après l'enregistrement.
 */
export function orderLine(input: CheckInput): string {
  const where = input.mode === "livraison" ? "en livraison" : "à emporter";
  return `${itemsPhrase(input.items)}, ${where} ${input.slot} : ${eurosSpoken(input.total)}`;
}

/** La phrase à faire valider : la commande en une ligne, puis « C'est bien ça ? ». */
export function orderCheckPhrase(input: CheckInput): string {
  return `${orderLine(input)}. C'est bien ça ?`;
}

/**
 * La commande restée en plan : une vérification a été rendue (devis) et aucun
 * enregistrement n'a suivi — le client a raccroché avant de dire oui, ou
 * l'agent a salué sans rappeler l'outil. Rend la ligne de la dernière commande
 * proposée, que le pizzaiolo retrouve dans « À rappeler » ; null si tout va bien.
 */
export function unfinishedOrder(events: readonly Partial<PhoneCallEvent>[]): string | null {
  const ours = events.filter((e) => e?.name === "standard_commander" && typeof e.code === "string");
  if (ours.some((e) => e.code!.startsWith("commande:"))) return null;
  const quotes = ours.filter((e) => e.code!.startsWith("devis:"));
  return quotes.length ? quotes[quotes.length - 1].note || "une commande" : null;
}

/** Empreinte courte et stable d'une commande résolue : mêmes articles, même mode, même créneau → même empreinte. */
export function orderFingerprint(items: readonly OrderItem[], mode: string, dateKey: string, mins: number): string {
  const lines = items
    .map((i) => [i.id ?? i.name, i.size ?? "", i.qty, (i.supplements ?? []).map((s) => s.id ?? s.name).sort().join("+")].join("|"))
    .sort()
    .join(";");
  const text = `${lines}#${mode}#${dateKey}#${mins}`;
  // FNV-1a 32 bits : il s'agit de reconnaître un second appel dans le journal d'UN appel, pas de résister à une attaque.
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}
