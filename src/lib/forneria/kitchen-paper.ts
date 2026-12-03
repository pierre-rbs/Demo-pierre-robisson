/**
 * Forneria — le mode ticket papier (réglage pizzeria.kitchen_paper_mode) : la
 * cuisine travaille au bon imprimé, l'écran ne sert qu'à encaisser.
 *
 * À l'entrée : le bon imprimé vaut acceptation (emitOrderEvent). À la sortie :
 * une commande en préparation quitte seule l'écran passé son heure de retrait,
 * plus une marge — c'est l'heure à laquelle le sac est, en pratique, parti.
 * Une commande encore à encaisser reste visible (elle n'est « terminée » qu'une
 * fois réglée) : il ne reste plus sur elle que le geste d'encaisser.
 *
 * Le balayage se fait à la lecture (page Commandes, écran cuisine), toutes les
 * 15 s tant qu'un écran est ouvert : aucun cron, et personne n'a besoin que
 * l'état change quand aucun écran ne le montre.
 */
import type { createServiceClient } from "@/lib/supabase/service";
import { dateKeyInTz, minutesInTz, parseDateKey } from "./time";

type Svc = ReturnType<typeof createServiceClient>;

/** La marge après l'heure de retrait avant que la commande quitte l'écran. */
export const PAPER_MODE_GRACE_MINS = 30;

const keyValue = (key: string) => {
  const p = parseDateKey(key);
  return p ? p.y * 10000 + p.m * 100 + p.d : 0;
};

/**
 * La commande a-t-elle passé son heure (retrait + marge) ? Sans créneau, on
 * compte depuis sa saisie, avec la marge d'une préparation en plus.
 */
export function paperOrderIsPast(
  o: { slot_date?: string | null; slot_mins?: number | null; created_at: string },
  timeZone: string,
  now: Date = new Date(),
): boolean {
  if (o.slot_mins == null) {
    return now.getTime() - Date.parse(o.created_at) >= (PAPER_MODE_GRACE_MINS + 15) * 60_000;
  }
  const day = o.slot_date || dateKeyInTz(new Date(o.created_at), timeZone);
  const today = dateKeyInTz(now, timeZone);
  if (keyValue(day) !== keyValue(today)) return keyValue(day) < keyValue(today);
  return o.slot_mins + PAPER_MODE_GRACE_MINS <= minutesInTz(now, timeZone);
}

/** Passe en « remise » les commandes en préparation dont l'heure est passée (mode papier seulement). */
export async function sweepPaperOrders(svc: Svc, pizzeriaId: string): Promise<void> {
  try {
    const { data: pz } = await svc.from("pizzeria").select("kitchen_paper_mode, timezone").eq("id", pizzeriaId).maybeSingle();
    if (!pz?.kitchen_paper_mode) return;
    const since = new Date(Date.now() - 3 * 86_400_000).toISOString();
    const { data: rows } = await svc
      .from("pizza_order")
      .select("id, slot_date, slot_mins, created_at, source")
      .eq("pizzeria_id", pizzeriaId)
      .in("status", ["en-cours", "prete"])
      .neq("source", "salle")
      .gte("created_at", since);
    const due = (rows ?? []).filter((o) => paperOrderIsPast(o, pz.timezone || "Europe/Paris")).map((o) => o.id);
    if (!due.length) return;
    await svc.from("pizza_order").update({ status: "remise" }).in("id", due).in("status", ["en-cours", "prete"]);
  } catch (e) {
    // Le balayage ne doit jamais empêcher d'afficher les commandes.
    console.warn("[kitchen-paper] balayage échoué", e);
  }
}
