import "server-only";
/**
 * Forneria — les trois passes de fond de la section Emploi, greffées sur le
 * cron des emails (pas de nouveau cron dans vercel.json) :
 *  1. les offres échues passent en `expired` (la lecture les cache déjà) ;
 *  2. rappel au recruteur trois jours avant l'échéance, une fois ;
 *  3. purge des CV de plus de 90 jours (promesse faite au candidat).
 */
import { revalidatePath } from "next/cache";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/supabase";
import { jobExpiryReminderEmail, sendEmail } from "./integrations/email";
import { platformBaseUrl } from "./public-url";
import { PRIVATE_BUCKET } from "./forum-jobs-store";
import { notifyGoogleIndexing } from "./integrations/google-indexing";
import { offerUrl } from "./forum-jobs-indexing";

const DAY = 86400e3;

export async function runJobBoardPasses(
  svc: SupabaseClient<Database>,
  now: Date,
): Promise<{ expired: number; reminders: number; purgedCvs: number }> {
  const iso = now.toISOString();

  // 1. Expiration.
  const { data: expired } = await svc
    .from("forum_job_offer")
    .update({ status: "expired" })
    .eq("status", "open")
    .lt("valid_through", iso)
    .select("slug");
  for (const o of expired ?? []) revalidatePath(`/forum/emploi/${o.slug}`);
  // Google relit les offres échues : le balisage JobPosting a disparu.
  await Promise.allSettled((expired ?? []).map((o) => notifyGoogleIndexing(offerUrl(o.slug), "URL_UPDATED")));
  if (expired?.length) {
    revalidatePath("/forum/emploi");
    revalidatePath("/forum");
    revalidatePath("/sitemap.xml");
    revalidatePath("/forum/emploi/departement/[dep]", "page");
  }

  // 2. Rappels J-3.
  const { data: soon } = await svc
    .from("forum_job_offer")
    .select("id, title, valid_through, member_id")
    .eq("status", "open")
    .is("reminder_sent_at", null)
    .gte("valid_through", iso)
    .lte("valid_through", new Date(now.getTime() + 3 * DAY).toISOString());
  let reminders = 0;
  for (const offer of soon ?? []) {
    const { data: member } = await svc.from("forum_member").select("user_id").eq("id", offer.member_id).maybeSingle();
    const { data: profile } = member?.user_id
      ? await svc.from("profiles").select("email").eq("id", member.user_id).maybeSingle()
      : { data: null };
    if (!profile?.email) continue;
    const res = await sendEmail({
      to: profile.email,
      ...jobExpiryReminderEmail({
        offerTitle: offer.title,
        validThroughLabel: new Date(offer.valid_through).toLocaleDateString("fr-FR", { day: "numeric", month: "long" }),
        renewUrl: `${platformBaseUrl()}/forum/emploi/mes-annonces`,
      }),
    });
    if (res.ok) {
      reminders++;
      await svc.from("forum_job_offer").update({ reminder_sent_at: iso }).eq("id", offer.id);
    }
  }

  // 3. Purge des CV.
  const { data: old } = await svc
    .from("forum_job_application")
    .select("id, cv_path")
    .not("cv_path", "is", null)
    .lt("created_at", new Date(now.getTime() - 90 * DAY).toISOString())
    .limit(100);
  let purgedCvs = 0;
  const paths = (old ?? []).map((a) => a.cv_path).filter((p): p is string => !!p);
  if (paths.length) {
    const { error } = await svc.storage.from(PRIVATE_BUCKET).remove(paths);
    if (!error) {
      await svc.from("forum_job_application").update({ cv_path: null }).in("id", (old ?? []).map((a) => a.id));
      purgedCvs = paths.length;
    }
  }

  return { expired: expired?.length ?? 0, reminders, purgedCvs };
}
