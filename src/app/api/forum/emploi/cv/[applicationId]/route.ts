import { getSessionUser } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { getApplicationForOwner } from "@/lib/forneria/forum-jobs";
import { PRIVATE_BUCKET } from "@/lib/forneria/forum-jobs-store";
import { isPlatformAdminEmail } from "@/lib/forneria/platform-admin";

/**
 * Forneria — le CV d'une candidature, pour le recruteur de l'offre (ou
 * l'admin). Le préfixe forum/cv/ du bucket privé n'a aucune policy de
 * lecture : c'est cette route, et elle seule, qui signe une URL (60 s).
 */
export const dynamic = "force-dynamic";

export async function GET(_request: Request, ctx: { params: Promise<{ applicationId: string }> }) {
  const { applicationId } = await ctx.params;
  const user = await getSessionUser();
  if (!user) return new Response("Connexion requise.", { status: 401 });
  const service = createServiceClient();

  const { data: application } = await service
    .from("forum_job_application")
    .select("id, cv_path, offer_id")
    .eq("id", applicationId)
    .maybeSingle();
  if (!application?.cv_path) return new Response("Pas de CV pour cette candidature.", { status: 404 });

  if (!isPlatformAdminEmail(user.email)) {
    const { data: member } = await service.from("forum_member").select("id").eq("user_id", user.id).maybeSingle();
    const owned = member ? await getApplicationForOwner(applicationId, member.id) : null;
    if (!owned) return new Response("Non autorisé.", { status: 403 });
  }

  const { data: signed, error } = await service.storage.from(PRIVATE_BUCKET).createSignedUrl(application.cv_path, 60, {
    download: true,
  });
  if (error || !signed) return new Response("CV indisponible.", { status: 404 });
  return Response.redirect(signed.signedUrl, 302);
}
