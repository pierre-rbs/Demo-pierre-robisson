/**
 * Forneria — dire les créneaux au téléphone.
 *
 * Module PUR, testé. L'outil standard_creneaux rendait les quatre premiers
 * créneaux du jour ; le modèle en déduisait que tout le reste était pris, et
 * refusait 19h30 puis 20h à un client alors qu'ils étaient libres (appel
 * d'essai du 02/10/2026). On rend donc TOUT le jour : au modèle la liste
 * complète des heures libres, et pour l'oreille une phrase courte — un oui/non
 * net sur l'heure demandée, avec la raison et les deux heures les plus proches
 * quand c'est non ; ou, sans heure demandée, la première heure libre puis
 * l'étendue du jour (« jusqu'à 21h45 »). Jamais une liste à réciter : rejoué
 * en texte, le modèle lisait les dix-huit créneaux de la soirée.
 */
import type { SlotErrorCode } from "../availability";
import { minToLabel } from "../format";

export type FreeRange = { from: number; to: number };

/** Regroupe des heures libres (minutes depuis minuit) en plages continues au pas donné. */
export function freeRanges(mins: readonly number[], step: number): FreeRange[] {
  const sorted = [...new Set(mins)].sort((a, b) => a - b);
  const out: FreeRange[] = [];
  for (const m of sorted) {
    const last = out[out.length - 1];
    if (last && m - last.to === step) last.to = m;
    else out.push({ from: m, to: m });
  }
  return out;
}

const joinWith = (xs: string[], word: string) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} ${word} ${xs[xs.length - 1]}`);
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** « de 18h30 à 21h45 », « de 12h00 à 13h30 et de 18h30 à 21h45 », « à 19h00 » pour un créneau isolé. */
export function rangesPhrase(ranges: readonly FreeRange[]): string {
  return joinWith(
    ranges.map((r) => (r.from === r.to ? `à ${minToLabel(r.from)}` : `de ${minToLabel(r.from)} à ${minToLabel(r.to)}`)),
    "et",
  );
}

/** Les n heures libres les plus proches de l'heure voulue, rendues dans l'ordre. */
export function nearestFree(free: readonly number[], wanted: number, n = 2): number[] {
  return [...free]
    .sort((a, b) => Math.abs(a - wanted) - Math.abs(b - wanted) || a - b)
    .slice(0, n)
    .sort((a, b) => a - b);
}

const stepPhrase = (step: number) => (step === 15 ? "tous les quarts d'heure" : step === 30 ? "toutes les demi-heures" : step === 60 ? "toutes les heures" : `toutes les ${step} minutes`);
const gridPhrase = (step: number) => (step === 15 ? "de quart d'heure en quart d'heure" : step === 30 ? "de demi-heure en demi-heure" : step === 60 ? "d'heure en heure" : `de ${step} en ${step} minutes`);

/** Pourquoi l'heure demandée ne passe pas, en une proposition que l'agent peut dire telle quelle. */
function refusal(wanted: number, code: SlotErrorCode | null, lead: number, step: number): string {
  const h = minToLabel(wanted);
  switch (code) {
    case "full":
      return `${h} est complet`;
    case "too_soon":
      return `${h}, c'est trop tôt : il faut ${lead} minutes de préparation`;
    case "outside_hours":
    case "closed_day":
      return `à ${h}, c'est fermé`;
    case "off_grid":
      return `${h} ne tombe pas sur un créneau : ils vont ${gridPhrase(step)}`;
    default:
      return `${h} n'est pas possible`;
  }
}

/**
 * La phrase que l'agent relaie. `dayLabel` en minuscules (« aujourd'hui »,
 * « demain », « samedi 4 octobre »). `wanted` : l'heure demandée par le
 * client, s'il en a donné une ; `wantedCode` : la raison du refus quand elle
 * n'est pas dans `free`.
 */
export function slotsMessage(input: { dayLabel: string; free: readonly number[]; step: number; lead: number; wanted: number | null; wantedCode?: SlotErrorCode | null }): string {
  const { dayLabel, free, step, lead, wanted } = input;
  if (wanted != null) {
    if (free.includes(wanted)) return `${minToLabel(wanted)} est disponible ${dayLabel}.`;
    const near = nearestFree(free, wanted, 2).map(minToLabel);
    return `${cap(refusal(wanted, input.wantedCode ?? null, lead, step))}. ${cap(dayLabel)}, le plus proche : ${joinWith(near, "ou")}.`;
  }
  // Sans heure demandée : la première heure libre d'abord — c'est elle que l'agent propose —,
  // puis l'étendue du jour pour le client qui en veut une autre. Jamais une liste à réciter.
  const sorted = [...free].sort((a, b) => a - b);
  if (sorted.length === 1) return `${cap(dayLabel)}, il ne reste que ${minToLabel(sorted[0])}.`;
  const ranges = freeRanges(sorted, step);
  const span = ranges.length === 1 ? `jusqu'à ${minToLabel(ranges[0].to)}` : rangesPhrase(ranges);
  return `${cap(dayLabel)}, le plus tôt : ${minToLabel(sorted[0])}. Possible ${span}, ${stepPhrase(step)}.`;
}
