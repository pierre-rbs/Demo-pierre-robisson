/**
 * Forneria — le vocabulaire de la caisse, côté écran.
 *
 * Module volontairement sans dépendance : `chain.ts` importe `node:crypto` et
 * ne peut donc pas être tiré dans un composant client. Les moyens de règlement,
 * eux, s'affichent dans le dashboard autant qu'ils se scellent au registre —
 * ils vivent ici, et chain.ts les ré-exporte.
 */

/** Moyens de règlement acceptés sur un ticket. */
export const PAYMENT_METHODS = ["cb", "especes", "ticket-resto", "cheque", "en-ligne"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

/** Le moyen tel qu'il se lit à l'écran et s'imprime sur un ticket. */
export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  cb: "Carte bancaire",
  especes: "Espèces",
  "ticket-resto": "Titre-restaurant",
  cheque: "Chèque",
  "en-ligne": "Payé en ligne",
};

/**
 * Ce que le pizzaiolo peut choisir au comptoir. « en-ligne » n'y est pas : il
 * n'est pas un geste de caisse, c'est ce que Stancer a déjà encaissé.
 */
export const COUNTER_PAYMENT_METHODS: PaymentMethod[] = ["cb", "especes", "ticket-resto", "cheque"];
