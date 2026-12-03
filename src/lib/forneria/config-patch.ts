/**
 * Forneria — patchs de config minimaux pour l'autosave.
 *
 * Réglages, Mes pages et Standard autosauvent un brouillon de la config. Ils
 * envoyaient TOUT le brouillon à chaque frappe, d'où deux bugs :
 *  - un changement venu d'ailleurs pendant que l'écran était ouvert
 *    (l'interrupteur « Fermeture except. » de l'en-tête, l'assistant) était
 *    écrasé à la frappe suivante par la valeur périmée du brouillon ;
 *  - sectionsForConfigPatch exige la section de CHAQUE clé envoyée : un
 *    collaborateur à qui il en manquait une se voyait refuser toute sauvegarde.
 *
 * Deux gestes, purs :
 *  - diffPatch(base, next) : seules les clés dont la valeur a bougé partent ;
 *  - mergeExternal(base, server, project) : les clés que le serveur a vu
 *    changer sans nous — elles gagnent, sur le brouillon comme sur la base.
 */

/** JSON à clés triées : deux valeurs égales donnent la même chaîne, quel que soit
 * l'ordre de leurs clés. `undefined` se comporte comme en JSON (clé omise dans
 * un objet, `null` ailleurs) — un champ absent et un champ vide ne diffèrent pas. */
export function stableStringify(value: unknown): string {
  if (value === undefined || value === null) return "null";
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  if (typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableStringify(v)}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

/** Les clés de `next` dont la valeur diffère de `base` (comparaison profonde). */
export function diffPatch<P extends Record<string, unknown>>(base: P, next: P): Partial<P> {
  const out: Partial<P> = {};
  const keys = new Set([...Object.keys(base), ...Object.keys(next)]);
  for (const key of keys) {
    if (stableStringify(base[key]) !== stableStringify(next[key])) out[key as keyof P] = next[key as keyof P];
  }
  return out;
}

/**
 * Une valeur fraîche du serveur face à la base de l'autosave (le dernier état
 * qu'on sait persisté). `project` réduit une valeur aux clés sauvegardées, sous
 * leur forme envoyée — chaque clé du projet est aussi un champ de `T`. Rend null
 * quand le serveur n'a rien changé dans notre dos ; sinon les champs changés
 * ailleurs (`pick`, pris tels que le serveur les tient) et la nouvelle base.
 */
export function mergeExternal<T extends object>(
  base: T,
  server: T,
  project: (value: T) => Record<string, unknown>,
): { base: T; pick: Partial<T> } | null {
  const changed = Object.keys(diffPatch(project(base), project(server)));
  if (!changed.length) return null;
  const pick = Object.fromEntries(changed.map((k) => [k, (server as Record<string, unknown>)[k]])) as Partial<T>;
  return { base: { ...base, ...pick }, pick };
}
