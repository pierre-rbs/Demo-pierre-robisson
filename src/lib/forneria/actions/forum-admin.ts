"use server";
/**
 * Forneria — modération du forum et outils de l'admin plateforme.
 * Gate isPlatformAdminEmail PUIS service role (même posture que actions/blog.ts) :
 * « admin plateforme » n'existe pas côté RLS, et forum_is_moderator() ne sert
 * qu'aux lectures — les écritures de modération passent toutes par ici.
 */
import { createClient } from "@/lib/supabase/server";
import { isPlatformAdminEmail } from "../platform-admin";
import * as store from "../forum-store";
import * as jobs from "../forum-jobs-store";
import { reindexOpenOffers } from "../forum-jobs-indexing";
import { indexingConfigured } from "../integrations/google-indexing";
import { deleteTopicSummary, queueForumAi, rebuildForumIndex, refreshTopicSummary } from "../forum-ai";
import type { ForumFail, ForumResult } from "../forum-store";

async function requireAdmin() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user && isPlatformAdminEmail(user.email) ? user : null;
}

const denied = (): ForumFail => ({ ok: false, error: "Non autorisé." });

export async function moderateForumPost(
  postId: string,
  status: "visible" | "hidden" | "deleted",
  note = "",
): Promise<ForumResult> {
  if (!(await requireAdmin())) return denied();
  return store.moderatePost(postId, status, note);
}

export async function setForumTopicFlags(
  topicId: string,
  flags: { locked?: boolean; pinned?: boolean; status?: "visible" | "hidden" | "deleted" },
): Promise<ForumResult> {
  if (!(await requireAdmin())) return denied();
  return store.setTopicFlags(topicId, flags);
}

export async function moveForumTopic(topicId: string, categoryId: string): Promise<ForumResult> {
  if (!(await requireAdmin())) return denied();
  return store.moveTopic(topicId, categoryId);
}

export async function banForumMember(memberId: string, reason: string, hidePosts: boolean): Promise<ForumResult> {
  if (!(await requireAdmin())) return denied();
  return store.banMember(memberId, reason, hidePosts);
}

export async function unbanForumMember(memberId: string): Promise<ForumResult> {
  if (!(await requireAdmin())) return denied();
  return store.unbanMember(memberId);
}

export async function resolveForumReport(reportId: string, status: "resolved" | "dismissed"): Promise<ForumResult> {
  if (!(await requireAdmin())) return denied();
  return store.resolveReport(reportId, status);
}

export async function postAsForneria(
  target: { topicId: string } | { categoryId: string; title: string },
  html: string,
): Promise<ForumResult<{ path: string }>> {
  if (!(await requireAdmin())) return denied();
  const res = await store.postAsForneria(target, html);
  if (res.ok) queueForumAi(() => rebuildForumIndex());
  return res;
}

export async function installForumSeedTopics(): Promise<
  ForumResult<{ inserted: number; skipped: number; errors: string[] }>
> {
  if (!(await requireAdmin())) return denied();
  const res = await store.installForumSeed();
  // Les sujets installés entrent dans l'index sémantique dans la foulée.
  if (res.inserted) queueForumAi(() => rebuildForumIndex());
  return { ok: true, ...res };
}

export async function syncBlogForumTopics(): Promise<
  ForumResult<{ created: number; existing: number; errors: string[] }>
> {
  if (!(await requireAdmin())) return denied();
  const res = await store.syncBlogForumTopics();
  queueForumAi(() => rebuildForumIndex());
  return { ok: true, ...res };
}

export async function hideJobOffer(offerId: string, hidden: boolean): Promise<ForumResult> {
  if (!(await requireAdmin())) return denied();
  return jobs.setOfferHidden(offerId, hidden);
}

/** Renvoie les offres ouvertes à l'API Indexing de Google (une fois, après
 *  avoir posé GOOGLE_INDEXING_CREDENTIALS). */
export async function reindexJobOffers(): Promise<
  ForumResult<{ sent: number; failed: number; skipped: number; errors: string[] }>
> {
  if (!(await requireAdmin())) return denied();
  if (!indexingConfigured()) return { ok: false, error: "GOOGLE_INDEXING_CREDENTIALS n'est pas défini sur ce déploiement." };
  return { ok: true, ...(await reindexOpenOffers()) };
}

/* ------------------------------------------------------------- IA */

/** (Ré)indexe tout le forum et le blog pour la recherche par le sens. */
export async function rebuildForumAiIndex(): Promise<
  ForumResult<{ topics: { indexed: number; unchanged: number; failed: number }; blog: { indexed: number; unchanged: number; failed: number } }>
> {
  if (!(await requireAdmin())) return denied();
  return { ok: true, ...(await rebuildForumIndex()) };
}

/** Refait la synthèse d'un fil maintenant (8 réponses au moins). */
export async function refreshForumSummary(topicId: string): Promise<ForumResult> {
  if (!(await requireAdmin())) return denied();
  const res = await refreshTopicSummary(topicId, true);
  return res.ok ? { ok: true } : { ok: false, error: res.reason ?? "Synthèse impossible." };
}

/** Retire la synthèse d'un fil (erreur d'attribution, fil sensible). */
export async function removeForumSummary(topicId: string): Promise<ForumResult> {
  if (!(await requireAdmin())) return denied();
  await deleteTopicSummary(topicId);
  return { ok: true };
}
