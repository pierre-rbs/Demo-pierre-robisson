/**
 * Forneria — « Pizza du moment » : articles temporaires à fenêtre de dates.
 *
 * `special_from`/`special_until` sont des jours locaux pizzeria, bornes
 * incluses (l'article vit jusqu'à la fin de journée locale de la date de fin).
 * Le filtrage se fait à l'affichage — jamais de cron, jamais de comparaison
 * lexicale : PostgREST renvoie du zero-paddé ("2026-07-24"), `dateKeyInTz`
 * du non-paddé ("2026-7-24") ; seul `dateKeyDiffDays` compare sûrement.
 */
import { dateKeyDiffDays, dateKeyInTz, parseDateKey } from "./time";
import { vocab } from "./cuisines";
import type { MenuItem, MenuType } from "./types";

export type SpecialStatus = "none" | "scheduled" | "active" | "ended";

type SpecialWindow = Pick<MenuItem, "special_from" | "special_until">;

export function specialStatus(item: SpecialWindow, now: Date, timezone?: string | null): SpecialStatus {
  const from = item.special_from && parseDateKey(item.special_from) ? item.special_from : null;
  const until = item.special_until && parseDateKey(item.special_until) ? item.special_until : null;
  if (!from || !until) return "none";
  const today = dateKeyInTz(now, timezone || "Europe/Paris");
  if (dateKeyDiffDays(today, from) > 0) return "scheduled";
  if (dateKeyDiffDays(until, today) > 0) return "ended";
  return "active";
}

/** Visible côté vente (vitrine, QuickAdd) : article permanent OU fenêtre en cours. */
export function isSpecialVisible(item: SpecialWindow, now: Date, timezone?: string | null): boolean {
  const status = specialStatus(item, now, timezone);
  return status === "none" || status === "active";
}

/**
 * Ce que la vitrine vend : disponible, pas un supplément (ils ne vivent que
 * dans la popup d'options), article permanent ou fenêtre « du moment » en
 * cours. Partagé par la carte et par la page « Allergènes & informations ».
 */
export function storefrontVisibleItems<T extends Pick<MenuItem, "dispo" | "type"> & SpecialWindow>(menu: readonly T[], now: Date, timezone?: string | null): T[] {
  return menu.filter((m) => m.dispo !== false && m.type !== "supplement" && isSpecialVisible(m, now, timezone));
}

/** Label auto affiché sur l'article temporaire, adapté à son type — le
 * produit principal (type technique 'pizza') prend le nom de la cuisine :
 * « Pizza / Burger / Tacos / Bowl du moment ». */
export function specialLabel(type: MenuType | undefined, cuisine?: string | null): string {
  switch (type) {
    case "plat":
      return "Plat du moment";
    case "entree":
      return "Entrée du moment";
    case "side":
      return "Accompagnement du moment";
    case "dessert":
      return "Dessert du moment";
    case "boisson":
      return "Boisson du moment";
    default: {
      const item = vocab(cuisine).item;
      return `${item.charAt(0).toUpperCase()}${item.slice(1)} du moment`;
    }
  }
}

/**
 * Fin de fenêtre affichée sur la vitrine : « Dernier jour », « Jusqu'à demain »,
 * sinon « Jusqu'au dimanche 27 septembre ». Null sans fenêtre valide.
 */
export function specialUntilLabel(item: SpecialWindow, now: Date, timezone?: string | null): string | null {
  const until = item.special_until && parseDateKey(item.special_until) ? item.special_until : null;
  if (!until) return null;
  const today = dateKeyInTz(now, timezone || "Europe/Paris");
  const left = dateKeyDiffDays(today, until);
  if (left <= 0) return "Dernier jour";
  if (left === 1) return "Jusqu'à demain";
  const p = parseDateKey(until)!;
  const day = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(
    new Date(Date.UTC(p.y, p.m - 1, p.d)),
  );
  return `Jusqu'au ${day}`;
}
