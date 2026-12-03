import { createClient } from "@/lib/supabase/server";
import { isPlatformAdminEmail } from "@/lib/forneria/platform-admin";
import { buildMetaAuthorizeUrl, metaConfigured } from "@/lib/forneria/integrations/meta-login";

/**
 * Démarre la liaison du compte Meta de FORNERIA : la Page Facebook et, à
 * travers elle, le compte Instagram qui lui est rattaché. À ne pas confondre
 * avec /api/instagram/connect, qui relie le compte Instagram d'une PIZZERIA en
 * lecture seule, par un tout autre parcours.
 *
 * `state` = "platform" ; le vrai anti-CSRF ici est le cookie de session, dont
 * le gate admin est revérifié au callback.
 *
 * `?messagerie=non` relie SANS les permissions de messagerie (lecture des DM
 * de prospection) : la sortie de secours quand la fenêtre Meta les refuse
 * (« Invalid Scopes », tant que l'app ne les a pas déclarées dans son
 * tableau de bord) — la publication ne doit pas en dépendre.
 */
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return Response.redirect(new URL("/login", req.url));
  if (!isPlatformAdminEmail(user.email)) {
    return Response.json({ ok: false, error: "Non autorisé." }, { status: 403 });
  }

  const back = new URL("/dashboard/contenu", req.url);
  if (!metaConfigured()) {
    back.searchParams.set("meta", "unconfigured");
    return Response.redirect(back);
  }

  const url = new URL(req.url);
  const redirectUri = `${url.origin}/api/platform/meta/callback`;
  const messaging = url.searchParams.get("messagerie") !== "non";
  return Response.redirect(buildMetaAuthorizeUrl(redirectUri, "platform", { messaging }));
}
