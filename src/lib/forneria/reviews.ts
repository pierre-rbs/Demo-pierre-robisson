import "server-only";
/**
 * Forneria — logique des avis clients partagée entre le cron d'envoi et les
 * pages : résolution des produits d'une commande et choix des produits à
 * faire noter (ceux qui ont le moins d'avis, pour équilibrer la couverture).
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/supabase";
import type { OrderItem } from "./types";

type Svc = SupabaseClient<Database>;

export type ReviewableItem = { id: string; name: string; rating_count: number | null };

/**
 * Résout les lignes jsonb d'une commande vers les menu_item de la pizzeria.
 * Par id quand il est présent, sinon par nom (anciennes commandes créées
 * avant que l'id soit conservé, saisies manuelles).
 */
export async function resolveOrderMenuItems(
  svc: Svc,
  pizzeriaId: string,
  items: OrderItem[]
): Promise<ReviewableItem[]> {
  const ids = [...new Set(items.map((i) => i.id).filter((v): v is string => !!v))];
  const names = [...new Set(items.filter((i) => !i.id && i.name).map((i) => i.name))];
  const found = new Map<string, ReviewableItem>();
  if (ids.length) {
    const { data } = await svc
      .from("menu_item")
      .select("id, name, rating_count")
      .eq("pizzeria_id", pizzeriaId)
      .in("id", ids);
    for (const m of data || []) found.set(m.id, m);
  }
  if (names.length) {
    const { data } = await svc
      .from("menu_item")
      .select("id, name, rating_count")
      .eq("pizzeria_id", pizzeriaId)
      .in("name", names);
    for (const m of data || []) if (!found.has(m.id)) found.set(m.id, m);
  }
  return [...found.values()];
}

/** Les `n` produits ayant le moins d'avis (aucun avis = prioritaire). */
export function pickLeastReviewed<T extends { rating_count: number | null }>(items: T[], n = 2): T[] {
  return [...items].sort((a, b) => (a.rating_count ?? 0) - (b.rating_count ?? 0)).slice(0, n);
}
