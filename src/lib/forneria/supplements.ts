/**
 * Forneria — suppléments : logique de ciblage partagée client/serveur.
 * Un supplément (menu_item.type = "supplement") est proposé sur un produit
 * si le type du produit ∈ applies_to.types OU son id ∈ applies_to.item_ids.
 */
import type { MenuItem, SupplementTargets } from "./types";

export function supplementApplies(
  targets: SupplementTargets | null | undefined,
  product: { id: string; type: string },
): boolean {
  if (!targets) return false;
  return (
    (targets.types ?? []).includes(product.type as SupplementTargets["types"][number]) ||
    (targets.item_ids ?? []).includes(product.id)
  );
}

/**
 * Suppléments disponibles applicables à un produit, les plus commandés d'abord
 * (order_count, incrémenté à chaque commande), repli sur l'ordre de la carte à
 * égalité — donc ordre 100 % éditorial tant qu'aucune commande n'est passée.
 */
export function applicableSupplements(product: Pick<MenuItem, "id" | "type">, menu: MenuItem[]): MenuItem[] {
  return menu
    .filter((m) => m.type === "supplement" && m.dispo !== false && supplementApplies(m.applies_to, product))
    .sort((a, b) => (b.order_count ?? 0) - (a.order_count ?? 0) || (a.position ?? 0) - (b.position ?? 0));
}

/**
 * Ids de suppléments à passer à bump_menu_item_order_counts pour une commande :
 * chaque supplément répété qty fois (les doublons encodent les quantités —
 * une burrata sur 3 pizzas compte 3).
 */
export function supplementBumpIds(items: { qty: number; supplements?: { id?: string }[] | null }[]): string[] {
  return items.flatMap((it) =>
    (it.supplements ?? [])
      // id optionnel sur OrderItemSupplement (anciennes commandes snapshotées sans id).
      .filter((s): s is { id: string } => !!s.id)
      .flatMap((s) => Array(Math.max(1, it.qty)).fill(s.id) as string[]),
  );
}
