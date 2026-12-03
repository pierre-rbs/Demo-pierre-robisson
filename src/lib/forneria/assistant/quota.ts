/**
 * Forneria — le budget de l'assistant : un plafond en euros par pizzeria et par
 * mois calendaire (heure de Paris), plus un garde-fou de débit par heure.
 * Module pur : la dépense se lit en base (assistant_turn.cost_eur), le calcul
 * se fait ici.
 *
 * 5 € par défaut (décision du 24/09/2026) : une centaine de questions par mois,
 * au plus ~6 % de l'abonnement. Au plafond, l'assistant se met en pause jusqu'au
 * 1er du mois suivant — sans appeler le modèle.
 */
import { dateKeyInTz, parseDateKey, slotInstantUtc } from "../time";

export const DEFAULT_MONTHLY_CAP_EUR = 5;
export const HOURLY_MESSAGE_CAP = 30;
const BUDGET_TZ = "Europe/Paris";

const MONTHS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];

/** Plafond mensuel (ASSISTANT_MONTHLY_CAP_EUR), défaut 5 € ; une valeur illisible retombe sur le défaut. */
export function monthlyCapEur(fromEnv: string | undefined = process.env.ASSISTANT_MONTHLY_CAP_EUR): number {
  const n = Number.parseFloat((fromEnv ?? "").replace(",", "."));
  return Number.isFinite(n) && n >= 0 ? n : DEFAULT_MONTHLY_CAP_EUR;
}

/** Début du mois en cours, heure de Paris, en instant UTC. */
export function monthStart(now: Date): Date {
  const key = parseDateKey(dateKeyInTz(now, BUDGET_TZ));
  if (!key) return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  return slotInstantUtc(`${key.y}-${key.m}-1`, 0, BUDGET_TZ) ?? new Date(Date.UTC(key.y, key.m - 1, 1));
}

/** « 1er octobre » : le jour où l'assistant reprend. */
export function nextMonthLabel(now: Date): string {
  const key = parseDateKey(dateKeyInTz(now, BUDGET_TZ));
  const month = key ? key.m % 12 : (now.getUTCMonth() + 1) % 12;
  return `1er ${MONTHS[month]}`;
}

export function budgetExhausted(spentEur: number, capEur: number): boolean {
  return spentEur >= capEur;
}

/** Le message de pause, dans la voix de l'assistant. */
export function budgetPauseMessage(now: Date): string {
  return `J'ai beaucoup travaillé pour toi ce mois-ci : je fais une pause jusqu'au ${nextMonthLabel(now)}. D'ici là, Pierre répond à tes questions — écris-lui avec le lien juste en dessous.`;
}
