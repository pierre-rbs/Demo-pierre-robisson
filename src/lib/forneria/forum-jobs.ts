import "server-only";
/**
 * Forneria — lectures de la section Emploi (service role, pages ISR).
 * Une offre « ouverte » l'est par son statut ET sa date : le cron qui bascule
 * les échues en `expired` ne tourne que toutes les 15 minutes, la lecture
 * tranche donc elle-même avec valid_through.
 */
import { createServiceClient } from "@/lib/supabase/service";
import type { Database } from "@/types/supabase";

type Tables = Database["public"]["Tables"];
export type JobOfferRow = Tables["forum_job_offer"]["Row"];
export type JobApplicationRow = Tables["forum_job_application"]["Row"];

const nowIso = () => new Date().toISOString();

export async function listOpenOffers(filter: { department?: string | null; contract?: string | null; limit?: number } = {}): Promise<JobOfferRow[]> {
  const service = createServiceClient();
  let q = service
    .from("forum_job_offer")
    .select("*")
    .eq("status", "open")
    .gte("valid_through", nowIso())
    .order("published_at", { ascending: false })
    .limit(filter.limit ?? 200);
  if (filter.department) q = q.eq("department", filter.department);
  if (filter.contract) q = q.eq("contract", filter.contract);
  const { data } = await q;
  return data ?? [];
}

export async function countOpenOffers(): Promise<number> {
  const service = createServiceClient();
  const { count } = await service
    .from("forum_job_offer")
    .select("id", { count: "exact", head: true })
    .eq("status", "open")
    .gte("valid_through", nowIso());
  return count ?? 0;
}

/** Départements ayant au moins une offre ouverte, avec leur nombre. */
export async function listOpenDepartments(): Promise<{ code: string; count: number }[]> {
  const service = createServiceClient();
  const { data } = await service
    .from("forum_job_offer")
    .select("department")
    .eq("status", "open")
    .gte("valid_through", nowIso());
  const counts = new Map<string, number>();
  for (const row of data ?? []) {
    if (!row.department) continue;
    counts.set(row.department, (counts.get(row.department) ?? 0) + 1);
  }
  return [...counts.entries()].map(([code, count]) => ({ code, count })).sort((a, b) => a.code.localeCompare(b.code));
}

/** Une offre par slug, quel que soit son statut : l'appelant décide (404 si masquée). */
export async function getOfferBySlug(slug: string): Promise<JobOfferRow | null> {
  const service = createServiceClient();
  const { data } = await service.from("forum_job_offer").select("*").eq("slug", slug).maybeSingle();
  return data ?? null;
}

export async function getOfferById(id: string): Promise<JobOfferRow | null> {
  const service = createServiceClient();
  const { data } = await service.from("forum_job_offer").select("*").eq("id", id).maybeSingle();
  return data ?? null;
}

/** Offres proches (même département, puis les plus récentes), sans l'offre elle-même. */
export async function listSimilarOffers(offer: Pick<JobOfferRow, "id" | "department">, limit = 3): Promise<JobOfferRow[]> {
  const service = createServiceClient();
  const base = () =>
    service.from("forum_job_offer").select("*").eq("status", "open").gte("valid_through", nowIso()).neq("id", offer.id).order("published_at", { ascending: false });
  const { data: same } = offer.department ? await base().eq("department", offer.department).limit(limit) : { data: [] as JobOfferRow[] };
  if ((same?.length ?? 0) >= limit) return same ?? [];
  const { data: rest } = await base().limit(limit + (same?.length ?? 0));
  const seen = new Set((same ?? []).map((o) => o.id));
  return [...(same ?? []), ...(rest ?? []).filter((o) => !seen.has(o.id))].slice(0, limit);
}

export async function listOffersForMember(memberId: string): Promise<JobOfferRow[]> {
  const service = createServiceClient();
  const { data } = await service
    .from("forum_job_offer")
    .select("*")
    .eq("member_id", memberId)
    .neq("status", "hidden")
    .order("created_at", { ascending: false });
  return data ?? [];
}

export async function listApplications(offerId: string): Promise<JobApplicationRow[]> {
  const service = createServiceClient();
  const { data } = await service
    .from("forum_job_application")
    .select("*")
    .eq("offer_id", offerId)
    .order("created_at", { ascending: false });
  return data ?? [];
}

export async function listApplicationsForMember(memberId: string): Promise<Record<string, JobApplicationRow[]>> {
  const offers = await listOffersForMember(memberId);
  if (!offers.length) return {};
  const service = createServiceClient();
  const { data } = await service
    .from("forum_job_application")
    .select("*")
    .in("offer_id", offers.map((o) => o.id))
    .order("created_at", { ascending: false });
  const out: Record<string, JobApplicationRow[]> = {};
  for (const app of data ?? []) (out[app.offer_id] ??= []).push(app);
  return out;
}

/** Une candidature, seulement si le membre est le recruteur de l'offre. */
export async function getApplicationForOwner(
  applicationId: string,
  memberId: string,
): Promise<{ application: JobApplicationRow; offer: JobOfferRow } | null> {
  const service = createServiceClient();
  const { data: application } = await service.from("forum_job_application").select("*").eq("id", applicationId).maybeSingle();
  if (!application) return null;
  const { data: offer } = await service.from("forum_job_offer").select("*").eq("id", application.offer_id).maybeSingle();
  if (!offer || offer.member_id !== memberId) return null;
  return { application, offer };
}

export async function listOffersForAdmin(limit = 100): Promise<(JobOfferRow & { member: { username: string; is_banned: boolean } | null })[]> {
  const service = createServiceClient();
  const { data } = await service
    .from("forum_job_offer")
    .select("*, member:forum_member!forum_job_offer_member_id_fkey(username, is_banned)")
    .order("created_at", { ascending: false })
    .limit(limit);
  return (data ?? []) as unknown as (JobOfferRow & { member: { username: string; is_banned: boolean } | null })[];
}

/** Candidatures jamais ouvertes, toutes offres du compte confondues : la
 *  pastille de l'entrée « Recruter » du back-office. */
export async function countNewApplicationsForUser(userId: string): Promise<number> {
  const service = createServiceClient();
  const { data: member } = await service.from("forum_member").select("id").eq("user_id", userId).maybeSingle();
  if (!member) return 0;
  const { data: offers } = await service.from("forum_job_offer").select("id").eq("member_id", member.id);
  const ids = (offers ?? []).map((o) => o.id);
  if (!ids.length) return 0;
  const { count } = await service
    .from("forum_job_application")
    .select("id", { count: "exact", head: true })
    .in("offer_id", ids)
    .eq("status", "new");
  return count ?? 0;
}
