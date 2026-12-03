import { getOwnerContext } from "@/lib/forneria/owner";
import { buildAuthorizeUrl, instagramConfigured } from "@/lib/forneria/integrations/instagram";

/**
 * Démarre la liaison OAuth du compte Instagram de la pizzeria.
 * Redirige le pizzaiolo (connecté) vers l'écran d'autorisation Instagram ; au
 * retour, /api/instagram/callback échange le code contre un token long-lived.
 * Le `state` porte l'id de la pizzeria et est revérifié contre la session au
 * callback (anti-CSRF). Le redirect URI (origin + /api/instagram/callback)
 * doit être déclaré tel quel dans l'app Meta — HTTPS obligatoire.
 */
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const ctx = await getOwnerContext("owner");
  if (!ctx) return Response.redirect(new URL("/login", req.url));
  if (!instagramConfigured()) {
    const back = new URL("/dashboard/reglages", req.url);
    back.searchParams.set("instagram", "unconfigured");
    return Response.redirect(back);
  }
  const redirectUri = `${new URL(req.url).origin}/api/instagram/callback`;
  return Response.redirect(buildAuthorizeUrl(redirectUri, ctx.pizzeriaId));
}
