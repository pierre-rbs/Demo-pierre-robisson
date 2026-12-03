/**
 * Forneria — la référence publique d'une commande (« #1043 »).
 *
 * Trois chemins créent des commandes — le checkout de la vitrine, la saisie
 * manuelle du dashboard, la caisse — et tous doivent tirer leur numéro de la
 * même suite : deux commandes de la même pizzeria ne peuvent pas porter la même
 * référence, quel que soit le guichet qui les a saisies.
 */

/** Prochaine référence disponible, à partir de celles déjà attribuées. */
export function nextOrderRef(refs: string[], prefix = "#", base = 1042): string {
  const nums = refs.map((r) => parseInt(String(r).replace(/\D/g, ""), 10) || 0);
  return prefix + (Math.max(base, ...nums, base) + 1);
}
