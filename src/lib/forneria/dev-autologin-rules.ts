/**
 * Forneria — connexion automatique de développement (/api/dev/login) : les
 * verrous, en fonction pure pour être testés un par un. Il suffit qu'UN seul
 * manque pour que la route réponde 404, comme si elle n'existait pas :
 *
 * 1. `next dev` : NODE_ENV vaut "development" — `next build` / `next start`
 *    (donc toute prod, Vercel ou non) imposent "production" ;
 * 2. hors Vercel : ni VERCEL ni VERCEL_ENV (preview et prod les posent) ;
 * 3. base Supabase LOCALE : l'URL pointe sur la machine — même mal réglée
 *    ailleurs, la route ne pourrait ouvrir une session que sur une base locale ;
 * 4. requête adressée à la machine : l'en-tête Host est localhost / 127.0.0.1
 *    / [::1] (bloque l'accès depuis le réseau local et le DNS rebinding) ;
 * 5. activation explicite : DEV_AUTOLOGIN_EMAIL posé dans .env.local, qui
 *    n'est jamais commité ni envoyé sur Vercel.
 */

const LOOPBACK = new Set(["localhost", "127.0.0.1", "::1"]);

/** Hostname d'une URL ou d'un en-tête Host (« localhost:3100 », « [::1]:3100 »). */
function hostnameOf(value: string | null | undefined, isUrl: boolean): string | null {
  if (!value) return null;
  try {
    return new URL(isUrl ? value : `http://${value}`).hostname.replace(/^\[|\]$/g, "").toLowerCase();
  } catch {
    return null;
  }
}

export type DevAutoLoginEnv = {
  NODE_ENV?: string;
  VERCEL?: string;
  VERCEL_ENV?: string;
  NEXT_PUBLIC_SUPABASE_URL?: string;
  DEV_AUTOLOGIN_EMAIL?: string;
};

/** La raison du refus, ou null si tous les verrous sont ouverts. */
export function devAutoLoginRefusal(env: DevAutoLoginEnv, requestHost: string | null): string | null {
  if (env.NODE_ENV !== "development") return "pas en next dev";
  if (env.VERCEL || env.VERCEL_ENV) return "environnement Vercel";
  const db = hostnameOf(env.NEXT_PUBLIC_SUPABASE_URL, true);
  if (!db || !LOOPBACK.has(db)) return "base Supabase non locale";
  const host = hostnameOf(requestHost, false);
  if (!host || !LOOPBACK.has(host)) return "requête hors de la machine";
  if (!env.DEV_AUTOLOGIN_EMAIL?.trim()) return "DEV_AUTOLOGIN_EMAIL absent de .env.local";
  return null;
}
