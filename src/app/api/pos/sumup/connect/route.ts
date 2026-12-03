import { getOwnerContext } from "@/lib/forneria/owner";
import { buildAuthorizeUrl, sumupConfigured } from "@/lib/forneria/integrations/sumup";

/**
 * Démarre la connexion OAuth de la caisse SumUp POS Pro.
 * Redirige le pizzaiolo (connecté) vers l'écran d'autorisation SumUp ; au retour,
 * /api/pos/sumup/callback échange le code contre des tokens. Le `state` porte
 * l'id de la pizzeria et est revérifié contre la session au callback (anti-CSRF).
 */
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const ctx = await getOwnerContext("owner");
  if (!ctx) return Response.redirect(new URL("/login", req.url));
  if (!sumupConfigured()) {
    const back = new URL("/dashboard/reglages", req.url);
    back.searchParams.set("sumup", "unconfigured");
    return Response.redirect(back);
  }
  const redirectUri = `${new URL(req.url).origin}/api/pos/sumup/callback`;
  return Response.redirect(buildAuthorizeUrl(redirectUri, ctx.pizzeriaId));
}
