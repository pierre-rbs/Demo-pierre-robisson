import { createClient } from "@/lib/supabase/server";
import { isPlatformAdminEmail } from "@/lib/forneria/platform-admin";
import { exchangeForLongLivedUserToken, exchangeMetaCode, listMetaPages } from "@/lib/forneria/integrations/meta-login";
import { savePlatformMeta } from "@/lib/forneria/platform-meta";

/**
 * Retour de la liaison Meta. Code → jeton utilisateur court → jeton long-lived
 * (~60 j) → la Page et son jeton, découverts par /me/accounts.
 *
 * Une seule Page attendue : l'écran de consentement de Facebook Login for
 * Business demande justement laquelle autoriser. S'il en revient plusieurs, on
 * n'en choisit AUCUNE — mieux vaut redemander que publier sur la mauvaise.
 */
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: Request) {
  const url = new URL(req.url);
  const back = new URL("/dashboard/contenu", req.url);

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return Response.redirect(new URL("/login", req.url));
  if (!isPlatformAdminEmail(user.email)) {
    return Response.json({ ok: false, error: "Non autorisé." }, { status: 403 });
  }

  const flash = (code: string) => {
    back.searchParams.set("meta", code);
    return Response.redirect(back);
  };

  if (url.searchParams.get("error")) {
    return flash(url.searchParams.get("error") === "access_denied" ? "denied" : "error");
  }

  const code = url.searchParams.get("code");
  if (!code || url.searchParams.get("state") !== "platform") return flash("error");

  const redirectUri = `${url.origin}/api/platform/meta/callback`;
  const short = await exchangeMetaCode(code, redirectUri);
  if (!short.ok) return flash("error");

  const long = await exchangeForLongLivedUserToken(short.accessToken);
  if (!long.ok) return flash("error");

  const pages = await listMetaPages(long.accessToken);
  if (!pages.ok) return flash("error");
  if (!pages.pages.length) return flash("nopage");
  if (pages.pages.length > 1) return flash("multi");

  const page = pages.pages[0];
  await savePlatformMeta({
    pageId: page.pageId,
    pageName: page.pageName,
    pageToken: page.pageToken,
    igUserId: page.igUserId,
    igUsername: page.igUsername,
    userToken: long.accessToken,
    userTokenExpiresInSec: long.expiresInSec,
  });

  return flash(page.igUserId ? "connected" : "noinsta");
}
