import { NextRequest, NextResponse } from "next/server";
import { findValidInvite, PROSPECT_INVITE_COOKIE } from "@/lib/forneria/prospect-invite";
import { logProspectEventForPizzeria } from "@/lib/forneria/crm-won";
import { createServiceClient } from "@/lib/supabase/service";
import { isPlatformHost } from "@/lib/forneria/domain-resolve";
import { isLinkPreviewBot } from "@/lib/forneria/link-preview-bot";

/**
 * Point d'entrée du QR code du courrier de prospection : valide le token, le
 * mémorise en cookie httpOnly (le bandeau persiste sur toute la navigation)
 * puis redirige vers la page d'accueil de la vitrine. Token invalide/expiré →
 * même redirection, sans cookie : le prospect voit simplement le site.
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ slug: string; token: string }> }) {
  const { slug, token } = await params;

  // Sur un domaine perso, le middleware préfixe déjà le slug → home = "/".
  const host = (req.headers.get("host") || "").split(":")[0].toLowerCase();
  const home = new URL(isPlatformHost(host) ? `/${slug}` : "/", req.url);

  const invite = await findValidInvite(token, slug);
  const res = NextResponse.redirect(home);
  if (invite) {
    // Trace dans le journal CRM du prospect : le courrier a été scanné. Pas
    // pour l'aperçu qu'Instagram, WhatsApp… fabriquent à l'envoi du lien
    // (message pas encore lu), ni pour un HEAD.
    if (req.method === "GET" && !isLinkPreviewBot(req.headers.get("user-agent"))) {
      await logProspectEventForPizzeria(createServiceClient(), invite.pizzeriaId, "QR code scanné — le prospect a ouvert son offre.");
    }
    res.cookies.set(PROSPECT_INVITE_COOKIE, token, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 30 * 86400,
    });
  }
  return res;
}
