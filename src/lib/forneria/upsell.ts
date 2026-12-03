/**
 * Forneria — suggestions sides/boissons/desserts au checkout (« Et avec ça ? »).
 *
 * Sélection automatique depuis la carte, aucun réglage pizzaiolo : il pilote
 * déjà via la dispo et l'ordre de ses articles. Règles (littérature upsell :
 * peu de suggestions, pertinentes, jamais ce que le client a déjà) :
 * - sides, desserts et boissons disponibles, fenêtre « du moment » respectée ;
 * - jamais un article déjà au panier ; si le panier contient déjà une boisson,
 *   on ne suggère plus cette famille (idem side et dessert) ;
 * - entrelacement side/dessert/boisson en commençant par un side (« des frites
 *   avec ça ? » est l'argument, le tiramisu suit — une carte sans sides
 *   retombe sur le comportement historique), dans l'ordre de la carte,
 *   plafonné à UPSELL_MAX.
 */
import { isSpecialVisible } from "./menu-special";
import type { MenuItem, MenuSize, OrderItem } from "./types";

export const UPSELL_MAX = 4;

/** Taille la moins chère d'un article — celle sélectionnée/ajoutée par défaut. */
export function cheapestSize(item: Pick<MenuItem, "sizes">): MenuSize | undefined {
  const sizes = item.sizes ?? [];
  return sizes.length ? sizes.reduce((min, s) => (s.price < min.price ? s : min)) : undefined;
}

/**
 * Cross-sell de la popup d'options : sides puis boissons, disponibles et dans
 * leur fenêtre « du moment », dans l'ordre de la carte. Les sides sont le type
 * "side" d'abord, puis "entree" — les cartes d'avant le type "side" y
 * rangeaient leurs frites. Proposé pour TOUS les articles (produit principal,
 * dessert, side, boisson…), moins la famille de l'article lui-même : une
 * boisson ne propose pas de boissons, un side ne propose pas de sides.
 */
export function crossSellItems(
  item: Pick<MenuItem, "type">,
  menu: MenuItem[],
  now: Date,
  timezone?: string | null,
): { sides: MenuItem[]; drinks: MenuItem[] } {
  if (item.type === "supplement") return { sides: [], drinks: [] };
  const pool = (t: MenuItem["type"]) =>
    menu
      .filter((m) => m.type === t && m.dispo !== false && isSpecialVisible(m, now, timezone))
      .sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
  const isSideFamily = item.type === "side" || item.type === "entree";
  return {
    sides: isSideFamily ? [] : [...pool("side"), ...pool("entree")],
    drinks: item.type === "boisson" ? [] : pool("boisson"),
  };
}

const UPSELL_TYPES = ["side", "dessert", "boisson"] as const;

export function pickUpsellItems(
  menu: MenuItem[],
  cartLines: { id: string }[],
  now: Date,
  timezone?: string | null,
  max = UPSELL_MAX,
): MenuItem[] {
  const inCart = new Set(cartLines.map((l) => l.id));
  const byId = new Map(menu.map((m) => [m.id, m]));
  const families = UPSELL_TYPES.filter((t) => !cartLines.some((l) => byId.get(l.id)?.type === t));
  const pools = families.map((t) =>
    menu
      .filter((m) => m.type === t && m.dispo !== false && !inCart.has(m.id) && isSpecialVisible(m, now, timezone))
      .sort((a, b) => (a.position ?? 0) - (b.position ?? 0)),
  );
  const out: MenuItem[] = [];
  for (let i = 0; out.length < max; i++) {
    const before = out.length;
    for (const pool of pools) {
      if (pool[i] && out.length < max) out.push(pool[i]);
    }
    if (out.length === before) break; // toutes les listes épuisées
  }
  return out;
}

/* ------------------------------------------------------------- mesure */

/** Commande réduite au nécessaire pour mesurer l'upsell (sous-ensemble d'InsightOrder). */
export type UpsellOrder = { items: OrderItem[]; source?: string; status: string };

export type UpsellStats = {
  /** CA des lignes ajoutées via « Et avec ça ? » (prix suppléments inclus). */
  revenue: number;
  /** Nombre d'articles upsellés (somme des quantités). */
  itemCount: number;
  /** Commandes en ligne (source "ligne"), base du taux d'upsell. */
  onlineOrderCount: number;
  /** Commandes en ligne contenant au moins une ligne upsell. */
  ordersWithUpsell: number;
  /** Articles upsellés les plus vendus. */
  top: { name: string; qty: number; revenue: number }[];
};

/** Agrège les lignes `upsell: true` des commandes (annulées exclues). */
export function upsellStats(orders: UpsellOrder[], topN = 3): UpsellStats {
  const stats: UpsellStats = { revenue: 0, itemCount: 0, onlineOrderCount: 0, ordersWithUpsell: 0, top: [] };
  const tally = new Map<string, { qty: number; revenue: number }>();
  for (const o of orders) {
    if (o.status === "annulee") continue;
    const online = o.source === "ligne";
    if (online) stats.onlineOrderCount += 1;
    let has = false;
    for (const it of o.items || []) {
      if (it.upsell !== true) continue;
      has = true;
      const revenue = (it.unit_price ?? 0) * it.qty;
      stats.revenue += revenue;
      stats.itemCount += it.qty;
      const t = tally.get(it.name) ?? { qty: 0, revenue: 0 };
      tally.set(it.name, { qty: t.qty + it.qty, revenue: t.revenue + revenue });
    }
    if (has && online) stats.ordersWithUpsell += 1;
  }
  stats.top = [...tally.entries()]
    .map(([name, t]) => ({ name, ...t }))
    .sort((a, b) => b.qty - a.qty || b.revenue - a.revenue)
    .slice(0, topN);
  return stats;
}
