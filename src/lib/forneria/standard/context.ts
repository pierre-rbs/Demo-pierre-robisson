import "server-only";
/**
 * Forneria — le contexte d'un appel : la pizzeria et sa carte, en une requête.
 *
 * Le standard lit la config DU MOMENT à chaque appel (horaires, ruptures,
 * consignes) : rien n'est synchronisé à l'avance chez le fournisseur de voix.
 * D'où une seule requête embarquée, sans les « booked » — les créneaux ne
 * se calculent que quand l'agent les demande (outil standard_creneaux).
 *
 * Service role : l'appel est anonyme, comme la vitrine.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/supabase";
import { mapMenuItem, mapPizzeria } from "../mappers";
import type { StandardContext } from "./types";

type Svc = SupabaseClient<Database>;
type MenuRow = Database["public"]["Tables"]["menu_item"]["Row"];

const SELECT = "*, menu_item(*)";

function toContext(row: Database["public"]["Tables"]["pizzeria"]["Row"] & { menu_item: MenuRow[] | null }): StandardContext {
  const { menu_item, ...pizzeria } = row;
  const menu = (menu_item ?? [])
    .map((m) => mapMenuItem(m))
    .sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
  return { config: mapPizzeria(pizzeria), menu };
}

/** Par le numéro appelé (E.164, tel que le fournisseur le donne) — null si aucun standard ne porte ce numéro. */
export async function loadStandardContextByNumber(svc: Svc, calledNumber: string): Promise<StandardContext | null> {
  const number = calledNumber.replace(/[^\d+]/g, "");
  if (!number) return null;
  const { data } = await svc.from("pizzeria").select(SELECT).eq("standard_number", number).maybeSingle();
  return data ? toContext(data) : null;
}

export async function loadStandardContext(svc: Svc, pizzeriaId: string): Promise<StandardContext | null> {
  const { data } = await svc.from("pizzeria").select(SELECT).eq("id", pizzeriaId).maybeSingle();
  return data ? toContext(data) : null;
}
