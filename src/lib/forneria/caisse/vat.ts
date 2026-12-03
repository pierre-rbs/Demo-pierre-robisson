/**
 * Forneria — la TVA d'un ticket.
 *
 * Deux règles, et elles ne sont pas interchangeables :
 *
 *  1. Le taux se résout par (catégorie fiscale de l'article, mode de
 *     consommation). Attention au contresens qui a coûté une correction ici :
 *     le critère légal n'est pas le LIEU mais la CONSOMMATION — immédiate ou
 *     différée. Une pizza chaude est à 10 % qu'on la mange sur place, qu'on
 *     l'emporte ou qu'on se la fasse livrer ; le carton ne conserve rien. Seul
 *     ce qui SE CONSERVE (canette fermée, produit conditionné) descend à 5,5 %,
 *     et seulement s'il part de l'établissement. L'alcool est à 20 % partout.
 *  2. La ventilation se calcule PAR TAUX sur le total TTC de ce taux, jamais
 *     ligne à ligne. Arrondir chaque ligne puis sommer fait dériver le ticket
 *     d'un ou deux centimes dès qu'il y a trois articles — un écart qui se voit
 *     à la clôture et qu'aucun contrôleur n'aime.
 *
 * Les prix de la carte sont TTC (c'est ce que lit le client) ; le HT est
 * déduit, jamais l'inverse.
 */
import type { CashItem, CashVatLine } from "./chain";

/**
 * La catégorie fiscale d'un article :
 *  · `immediat`    — préparé pour être consommé tout de suite : pizzas, plats,
 *                    desserts servis, boissons au verre ou à la pression.
 *  · `conditionne` — ce qui se conserve : bouteille, canette ou brique fermée,
 *                    produit sous vide, surgelé, pain et pâtisseries.
 *  · `alcool`      — bières, vins, spiritueux.
 *  · `autre`       — non alimentaire.
 */
export type VatCategory = "immediat" | "conditionne" | "alcool" | "autre";
export type VatMode = "emporter" | "livraison" | "salle";

/** Une ligne de la table `vat_rate`. `mode` nul = quel que soit le mode. */
export type VatRateRow = {
  category: VatCategory;
  mode: VatMode | null;
  rate_bp: number;
};

/**
 * Le taux applicable. Le mode exact l'emporte sur la ligne générique : c'est ce
 * qui permet à `conditionne` de distinguer l'emporté du sur place, pendant que
 * les trois autres catégories ignorent la question.
 */
export function resolveRateBp(rates: VatRateRow[], category: VatCategory, mode: VatMode): number {
  const exact = rates.find((r) => r.category === category && r.mode === mode);
  if (exact) return exact.rate_bp;
  const generic = rates.find((r) => r.category === category && r.mode === null);
  if (generic) return generic.rate_bp;
  throw new Error(`Aucun taux de TVA pour ${category} / ${mode}.`);
}

/**
 * Décompose un TTC en base HT et TVA. `Math.round` (et non un troncage) :
 * l'arrondi au centime le plus proche est la règle usuelle, et il garantit
 * base + tva === ttc à l'unité près puisque la TVA est le reste.
 */
export function splitVat(ttcCents: number, rateBp: number): { base_cents: number; vat_cents: number } {
  const base = Math.round(ttcCents / (1 + rateBp / 10000));
  return { base_cents: base, vat_cents: ttcCents - base };
}

/**
 * La ventilation d'un panier : un TTC par taux, décomposé une seule fois.
 * Trié par taux pour que la canonique d'une écriture ne dépende pas de l'ordre
 * dans lequel le pizzaiolo a scanné les articles.
 */
export function buildVatLines(items: CashItem[]): CashVatLine[] {
  const ttcByRate = new Map<number, number>();
  for (const item of items) {
    ttcByRate.set(item.rate_bp, (ttcByRate.get(item.rate_bp) ?? 0) + item.unit_cents * item.qty);
  }
  return [...ttcByRate.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([rate_bp, ttc]) => ({ rate_bp, ...splitVat(ttc, rate_bp) }));
}

/** Le TTC d'un panier, en centimes. */
export function totalCents(items: CashItem[]): number {
  return items.reduce((sum, i) => sum + i.unit_cents * i.qty, 0);
}

/** Euros de la carte (numeric(7,2)) → centimes entiers de la caisse. */
export function toCents(euros: number): number {
  return Math.round(euros * 100);
}

/** « 5,5 % », « 10 % » — le taux tel qu'il s'imprime sur un ticket. */
export function rateLabel(rateBp: number): string {
  return (rateBp / 100).toString().replace(".", ",") + " %";
}

/**
 * Répartit une remise sur les taux présents dans le panier, au prorata de leur
 * TTC. Une remise globale posée en bloc sur un seul taux fausserait la
 * ventilation dès qu'un panier mêle une pizza à 10 % et une bière à 20 % —
 * l'État y perdrait ou y gagnerait selon le taux choisi.
 *
 * Renvoie une ligne négative par taux. Le reste de l'arrondi va sur le taux qui
 * pèse le plus lourd, de sorte que la somme des remises égale EXACTEMENT la
 * remise demandée.
 */
export function spreadDiscount(items: CashItem[], discountCents: number): CashItem[] {
  if (discountCents <= 0) return [];
  const total = totalCents(items);
  if (total <= 0) return [];
  const capped = Math.min(discountCents, total);

  const ttcByRate = new Map<number, number>();
  for (const item of items) {
    ttcByRate.set(item.rate_bp, (ttcByRate.get(item.rate_bp) ?? 0) + item.unit_cents * item.qty);
  }
  const rates = [...ttcByRate.entries()].sort((a, b) => a[0] - b[0]);

  const parts = rates.map(([rate_bp, ttc]) => ({ rate_bp, ttc, cents: Math.round((capped * ttc) / total) }));
  // Le reste d'arrondi atterrit sur le taux le plus lourd : un centime doit
  // aller quelque part, autant que ce soit là où il pèse le moins.
  const drift = capped - parts.reduce((s, p) => s + p.cents, 0);
  if (drift !== 0) {
    const heaviest = parts.reduce((a, b) => (b.ttc > a.ttc ? b : a));
    heaviest.cents += drift;
  }

  return parts
    .filter((p) => p.cents > 0)
    .map((p) => ({ label: "Remise", qty: 1, unit_cents: -p.cents, rate_bp: p.rate_bp }));
}
