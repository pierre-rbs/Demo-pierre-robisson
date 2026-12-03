/**
 * Forneria — frais bancaires Stancer affichés sur le site.
 *
 * Message en deux volets, partout où l'on parle d'argent : Forneria ne prend
 * AUCUNE commission sur les ventes ; Stancer (le prestataire de paiement)
 * prélève ses frais bancaires classiques sur chaque paiement en ligne — parmi
 * les moins chers du marché (Stripe : ~1,5 % + 0,25 €).
 *
 * Tarif vérifié en juillet 2026 (stancer.com) : 0,7 % + 0,15 € par transaction
 * carte zone euro, sans abonnement ni frais fixes. Si Stancer change ses prix,
 * ce fichier est le seul endroit à corriger.
 *
 * Pas de "server-only" : consommé par la landing et le dashboard (client)
 * comme par le template du PDF de prospection (serveur).
 */

/** Le taux, tel qu'affiché — ex. « 0,7 % + 0,15 € ». */
export const STANCER_FEE_LABEL = "0,7 % + 0,15 €";

/** Phrase de référence, réutilisable telle quelle dans les textes. */
export const STANCER_FEE_SENTENCE = `Seuls les frais bancaires Stancer s'appliquent : ${STANCER_FEE_LABEL} par paiement en ligne, parmi les moins chers du marché.`;
