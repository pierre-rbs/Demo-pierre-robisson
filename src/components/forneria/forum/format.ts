/**
 * Forneria — petits formats du forum partagés par les composants serveur et
 * clients (module pur, sans "use client" ni server-only) : nombres à la
 * française, « membre depuis mars 2026 », la ligne sous le pseudo.
 */

const INT = new Intl.NumberFormat("fr-FR");
const MONTH_YEAR = new Intl.DateTimeFormat("fr-FR", { month: "long", year: "numeric", timeZone: "Europe/Paris" });

export function fmtInt(n: number): string {
  return INT.format(n);
}

export function plural(n: number, singular: string, pluralForm = `${singular}s`): string {
  return `${fmtInt(n)} ${n > 1 ? pluralForm : singular}`;
}

/** « membre depuis mars 2026 » — le mois suffit, personne ne compte les jours. */
export function memberSince(iso: string): string {
  return `membre depuis ${MONTH_YEAR.format(new Date(iso))}`;
}

/**
 * La ligne sous le nom d'un membre : sa pizzeria et sa ville quand il les a
 * données, « Pizzeria à Toulon » s'il n'a donné que la ville, et pour
 * l'équipe sans rien de renseigné, « On tient le comptoir ».
 */
export function memberTagline(member: { pizzeria_name: string; city: string; is_staff: boolean }): string | null {
  const name = member.pizzeria_name.trim();
  const city = member.city.trim();
  if (name && city) return `${name} · ${city}`;
  if (name) return name;
  if (city) return `Pizzeria à ${city}`;
  return member.is_staff ? "On tient le comptoir" : null;
}

/** Le nom qu'on affiche : le nom choisi, sinon le pseudo. */
export function memberName(member: { username: string; display_name: string }): string {
  return member.display_name.trim() || member.username;
}

/** Le chemin courant, à renvoyer après connexion (redirectTo / next). */
export function withRedirect(base: string, param: "redirectTo" | "next", path: string): string {
  return `${base}?${param}=${encodeURIComponent(path)}`;
}
