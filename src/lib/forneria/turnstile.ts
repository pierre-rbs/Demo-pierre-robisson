import "server-only";
/**
 * Forneria — vérification Cloudflare Turnstile côté serveur.
 *
 * Deux usages : l'inscription passe par le captcha NATIF de Supabase (le jeton
 * part dans options.captchaToken et c'est GoTrue qui vérifie) ; le formulaire
 * de candidature (sans compte) n'a pas d'auth derrière lui, c'est donc ici
 * qu'on interroge siteverify. Sans TURNSTILE_SECRET_KEY, tout passe : le
 * captcha est un rempart optionnel, jamais une condition de fonctionnement.
 */
export function turnstileEnabled(): boolean {
  return !!process.env.TURNSTILE_SECRET_KEY;
}

export async function verifyTurnstile(token: string | null | undefined, ip: string | null): Promise<boolean> {
  const secret = process.env.TURNSTILE_SECRET_KEY;
  if (!secret) return true;
  if (!token) return false;
  try {
    const body = new URLSearchParams({ secret, response: token });
    if (ip) body.set("remoteip", ip);
    const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body,
      signal: AbortSignal.timeout(8000),
    });
    const json = (await res.json()) as { success?: boolean };
    return json.success === true;
  } catch {
    return false;
  }
}
