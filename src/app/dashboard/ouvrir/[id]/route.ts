import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { getSessionUser } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { setActivePizzeriaCookie } from "@/lib/forneria/active-pizzeria";
import { adminOpenTarget, isPizzeriaId } from "@/lib/forneria/admin-open";
import { isPlatformAdminEmail, VIEW_AS_OWNER_COOKIE } from "@/lib/forneria/platform-admin";

/**
 * Lien d'ouverture admin (admin-open.ts) : bascule le dashboard de l'admin
 * plateforme sur ce site — démo ou client — puis ouvre `vers`. Même effet que
 * « Ouvrir » sur la page Sites, mais depuis un lien : celui d'un email interne
 * (demande d'activation du standard) mène droit à la bonne pizzeria.
 *
 * Sous /dashboard : le middleware renvoie un visiteur déconnecté au login,
 * qui le ramène ici. Un compte qui n'est pas admin atterrit sur son propre
 * dashboard, sans rien basculer. La vue pizzaiolo se lève en entrant chez un
 * client : elle est réservée aux démos (setViewAsOwner), et le bandeau « site
 * d'un client » ne doit pas pouvoir s'éteindre.
 */
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const to = (path: string) => NextResponse.redirect(new URL(path, req.nextUrl.origin));

  const user = await getSessionUser();
  if (!user) return to(`/login?redirectTo=${encodeURIComponent(`${req.nextUrl.pathname}${req.nextUrl.search}`)}`);
  if (!isPlatformAdminEmail(user.email)) return to("/dashboard");
  if (!isPizzeriaId(id)) return to("/dashboard/sites");

  const { data: site } = await createServiceClient().from("pizzeria").select("id, is_demo").eq("id", id).maybeSingle();
  if (!site) return to("/dashboard/sites");

  await setActivePizzeriaCookie(site.id);
  if (!site.is_demo) (await cookies()).delete(VIEW_AS_OWNER_COOKIE);
  return to(adminOpenTarget(req.nextUrl.searchParams.get("vers")));
}
