/**
 * Forneria — le calcul « ce que ça donne chez toi » de la lettre de
 * prospection. Module pur et client-safe : le CRM (placeholders des champs)
 * et le template PDF (rendu du calcul) partagent les mêmes défauts et la
 * même arithmétique. Les défauts sont des moyennes du secteur ; chaque champ
 * est surchargeable sur la carte prospect.
 */

/** Moyennes du secteur, utilisées quand la carte prospect n'a rien renseigné. */
export const LETTER_DEFAULTS = {
  /** Commandes par soir. */
  ordersPerNight: 35,
  /** Soirs d'ouverture par mois. */
  nightsPerMonth: 22,
  /** « 1 client sur N commande en ligne ». */
  onlineRatio: 2,
  /** Panier moyen supplémentaire en ligne (desserts, boissons, suppléments), en €. */
  basketUplift: 3.3,
} as const;

export type LetterMetricsInput = {
  ordersPerNight?: number | null;
  nightsPerMonth?: number | null;
  onlineRatio?: number | null;
  basketUplift?: number | null;
};

export type LetterMath = {
  ordersPerNight: number;
  nightsPerMonth: number;
  onlineRatio: number;
  basketUplift: number;
  /** commandes/soir × soirs/mois. */
  ordersPerMonth: number;
  /** Commandes basculées en ligne par mois (arrondi). */
  onlineOrders: number;
  /** CA supplémentaire annuel (commandes en ligne × panier × 12), arrondi à la centaine. */
  annualExtra: number;
};

const positive = (v: number | null | undefined, fallback: number): number =>
  typeof v === "number" && Number.isFinite(v) && v > 0 ? v : fallback;

export function letterMath(input: LetterMetricsInput = {}): LetterMath {
  const ordersPerNight = positive(input.ordersPerNight, LETTER_DEFAULTS.ordersPerNight);
  const nightsPerMonth = positive(input.nightsPerMonth, LETTER_DEFAULTS.nightsPerMonth);
  const onlineRatio = positive(input.onlineRatio, LETTER_DEFAULTS.onlineRatio);
  const basketUplift = positive(input.basketUplift, LETTER_DEFAULTS.basketUplift);
  const ordersPerMonth = ordersPerNight * nightsPerMonth;
  const onlineOrders = Math.round(ordersPerMonth / onlineRatio);
  const annualExtra = Math.round((onlineOrders * basketUplift * 12) / 100) * 100;
  return { ordersPerNight, nightsPerMonth, onlineRatio, basketUplift, ordersPerMonth, onlineOrders, annualExtra };
}

/** 15246 → « 15 246 » (espace insécable — toLocaleString rend une fine U+202F absente de certaines polices). */
export function fmtInt(n: number): string {
  return Math.round(n)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, " ");
}

/** 3.3 → « 3,30 » (affichage € à la française). */
export function fmtEuros(n: number): string {
  return n.toFixed(2).replace(".", ",");
}
