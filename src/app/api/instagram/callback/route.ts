import { getOwnerContext } from "@/lib/forneria/owner";
import { createServiceClient } from "@/lib/supabase/service";
import { encryptSecret } from "@/lib/forneria/crypto";
import {
  exchangeCodeForShortToken,
  exchangeForLongLivedToken,
  fetchProfile,
} from "@/lib/forneria/integrations/instagram";
import { syncInstagramPosts } from "@/lib/forneria/instagram-sync";

/**
 * Callback OAuth Instagram : échange le code contre un token long-lived
 * (60 j), enregistre le compte relié et lance la première synchronisation des
 * posts avant de revenir aux réglages. Le token est chiffré (crypto.ts) dans
 * pizzeria_secrets.
 *
 * `?error=access_denied` couvre aussi le cas du compte non professionnel :
 * Instagram refuse l'autorisation en amont pour les comptes personnels.
 */
export const dynamic = "force-dynamic";
export const maxDuration = 60; // première synchro inline (téléchargement des images)

export async function GET(req: Request) {
  const url = new URL(req.url);
  const back = new URL("/dashboard/reglages", req.url);

  const ctx = await getOwnerContext("owner");
  if (!ctx) return Response.redirect(new URL("/login", req.url));

  if (url.searchParams.get("error")) {
    back.searchParams.set("instagram", url.searchParams.get("error") === "access_denied" ? "denied" : "error");
    return Response.redirect(back);
  }

  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  // Anti-CSRF : le state doit correspondre à la pizzeria de la session.
  if (!code || state !== ctx.pizzeriaId) {
    back.searchParams.set("instagram", "error");
    return Response.redirect(back);
  }

  const redirectUri = `${url.origin}/api/instagram/callback`;
  const short = await exchangeCodeForShortToken(code, redirectUri);
  if (!short.ok) {
    back.searchParams.set("instagram", "error");
    return Response.redirect(back);
  }
  const long = await exchangeForLongLivedToken(short.accessToken);
  if (!long.ok) {
    back.searchParams.set("instagram", "error");
    return Response.redirect(back);
  }
  const profile = await fetchProfile(long.accessToken);

  const svc = createServiceClient();
  await svc.from("pizzeria_secrets").upsert(
    {
      pizzeria_id: ctx.pizzeriaId,
      instagram_access_token_enc: encryptSecret(long.accessToken),
      instagram_token_expires_at: new Date(Date.now() + long.expiresInSec * 1000).toISOString(),
    },
    { onConflict: "pizzeria_id" },
  );
  await svc
    .from("pizzeria")
    .update({
      instagram_connected: true,
      instagram_username: profile.ok ? profile.username : null,
      instagram_user_id: profile.ok ? profile.userId : short.userId,
    })
    .eq("id", ctx.pizzeriaId);

  // Première synchro inline : la page de retour affiche directement les posts.
  await syncInstagramPosts(ctx.pizzeriaId);

  back.searchParams.set("instagram", "connected");
  return Response.redirect(back);
}
