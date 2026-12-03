"use server";
/**
 * Forneria — écritures du forum par ses membres.
 *
 * Ce fichier n'est qu'un GATE : la logique vit dans ../forum-store.ts. La
 * différence avec le blog, c'est le client passé au store : ici c'est le
 * client de SESSION (cookies), donc Postgres applique RLS, quotas et gardes.
 * Rien n'est réservé à l'interface — un appel forgé butera sur la base.
 *
 * Trois refus possibles avant toute écriture, chacun avec son code pour que
 * l'interface réagisse juste : pas connecté (→ connexion), connecté sans
 * pseudo (→ /forum/bienvenue), banni (message, sans issue).
 */
import { after } from "next/server";
import { createClient, getSessionUser } from "@/lib/supabase/server";
import * as store from "../forum-store";
import { getCategoryBySlug } from "../forum";
import { notifyTopicFollowers } from "../forum-notify";
import { askComptoir, indexTopic, moderatePost, queueForumAi, refreshTopicSummary, suggestTopicsForText, type ComptoirResult, type TopicLink } from "../forum-ai";
import { createHash } from "node:crypto";
import { headers } from "next/headers";
import { topicPath } from "../forum-content";
import type { Db, ForumMemberRow, ForumResult } from "../forum-store";

export type { ForumResult } from "../forum-store";

type Gate =
  | { ok: true; db: Db; userId: string; member: ForumMemberRow }
  | { ok: false; error: string; code: "needs_login" | "needs_member" | "banned" };

async function requireMember(): Promise<Gate> {
  const user = await getSessionUser();
  if (!user) return { ok: false, error: "Connecte-toi pour continuer.", code: "needs_login" };
  const db = await createClient();
  const { data: member } = await db.from("forum_member").select("*").eq("user_id", user.id).maybeSingle();
  if (!member) return { ok: false, error: "Choisis d'abord ton pseudo.", code: "needs_member" };
  if (member.is_banned) return { ok: false, error: "Ce compte ne peut plus publier sur le forum.", code: "banned" };
  return { ok: true, db, userId: user.id, member };
}

/* ------------------------------------------------------------- Compte */

export async function createForumMember(input: {
  username: string;
  displayName?: string;
}): Promise<ForumResult<{ username: string }>> {
  const user = await getSessionUser();
  if (!user) return { ok: false, error: "Connecte-toi pour continuer.", code: "needs_login" };
  const db = await createClient();
  const { data: existing } = await db.from("forum_member").select("username").eq("user_id", user.id).maybeSingle();
  if (existing) return { ok: true, username: existing.username };
  const res = await store.createMember(db, user.id, input);
  if (!res.ok) return res;
  store.revalidateForum({ username: res.member.username });
  return { ok: true, username: res.member.username };
}

export async function updateForumProfile(input: store.ProfileInput): Promise<ForumResult> {
  const gate = await requireMember();
  if (!gate.ok) return gate;
  const res = await store.updateProfile(gate.db, gate.member.id, input);
  if (res.ok) store.revalidateForum({ username: gate.member.username });
  return res;
}

export async function setForumNotifications(notify: boolean): Promise<ForumResult> {
  const gate = await requireMember();
  if (!gate.ok) return gate;
  return store.setNotifications(gate.db, gate.member.id, notify);
}

/* ------------------------------------------------------------- Sujets et messages */

export async function createForumTopic(input: {
  categorySlug: string;
  title: string;
  html: string;
}): Promise<ForumResult<{ path: string }>> {
  const gate = await requireMember();
  if (!gate.ok) return gate;
  const category = await getCategoryBySlug(input.categorySlug);
  if (!category) return { ok: false, error: "Rubrique inconnue." };
  const res = await store.createTopic(gate.db, {
    authorId: gate.member.id,
    categoryId: category.id,
    title: input.title,
    html: input.html,
  });
  if (!res.ok) return res;
  store.revalidateForum({ categorySlug: res.categorySlug, topicSlug: res.slug, username: gate.member.username });
  // IA : le sujet entre dans l'index (anti-doublon, similaires) et son
  // ouverture passe à la modération — après la réponse, jamais bloquant.
  queueForumAi(() => indexTopic(res.id));
  queueForumAi(() => moderatePost(res.openingPostId));
  return { ok: true, path: topicPath(res.categorySlug, res.slug) };
}

export async function createForumReply(input: {
  topicId: string;
  html: string;
  replyToPostId?: string | null;
}): Promise<ForumResult<{ path: string; postId: string }>> {
  const gate = await requireMember();
  if (!gate.ok) return gate;
  const res = await store.createReply(gate.db, {
    topicId: input.topicId,
    authorId: gate.member.id,
    html: input.html,
    replyToPostId: input.replyToPostId ?? null,
  });
  if (!res.ok) return res;
  const loc = await store.getTopicLocation(input.topicId);
  store.revalidateForum({ ...loc, username: gate.member.username });
  after(() => notifyTopicFollowers(res.postId));
  queueForumAi(() => moderatePost(res.postId));
  queueForumAi(() => refreshTopicSummary(input.topicId));
  return {
    ok: true,
    postId: res.postId,
    path: topicPath(loc.categorySlug ?? "", loc.topicSlug ?? "", res.page, res.postId),
  };
}

export async function editForumPost(postId: string, html: string): Promise<ForumResult> {
  const gate = await requireMember();
  if (!gate.ok) return gate;
  const res = await store.editPost(gate.db, postId, html);
  if (res.ok) {
    const topicId = await revalidateForPost(postId, gate.member.username);
    queueForumAi(() => moderatePost(postId));
    if (topicId) queueForumAi(() => indexTopic(topicId));
  }
  return res;
}

export async function deleteForumPost(postId: string): Promise<ForumResult> {
  const gate = await requireMember();
  if (!gate.ok) return gate;
  const res = await store.deleteOwnPost(gate.db, postId);
  if (res.ok) await revalidateForPost(postId, gate.member.username);
  return res;
}

export async function toggleForumLike(postId: string): Promise<ForumResult<{ liked: boolean; count: number }>> {
  const gate = await requireMember();
  if (!gate.ok) return gate;
  const res = await store.toggleLike(gate.db, postId, gate.member.id);
  if (res.ok) await revalidateForPost(postId, null);
  return res;
}

export async function acceptForumAnswer(topicId: string, postId: string | null): Promise<ForumResult> {
  const gate = await requireMember();
  if (!gate.ok) return gate;
  const res = await store.setAcceptedAnswer(gate.db, topicId, postId);
  if (res.ok) {
    store.revalidateForum(await store.getTopicLocation(topicId));
    // La réponse acceptée fait partie du texte indexé du sujet.
    queueForumAi(() => indexTopic(topicId));
  }
  return res;
}

export async function followForumTopic(topicId: string): Promise<ForumResult> {
  const gate = await requireMember();
  if (!gate.ok) return gate;
  return store.followTopic(gate.db, topicId, gate.member.id);
}

export async function unfollowForumTopic(topicId: string): Promise<ForumResult> {
  const gate = await requireMember();
  if (!gate.ok) return gate;
  return store.unfollowTopic(gate.db, topicId, gate.member.id);
}

export async function reportForumPost(input: { postId: string; reason: string; note: string }): Promise<ForumResult> {
  const gate = await requireMember();
  if (!gate.ok) return gate;
  return store.reportPost(gate.db, { ...input, reporterId: gate.member.id });
}

async function revalidateForPost(postId: string, username: string | null): Promise<string | null> {
  const db = await createClient();
  const { data: post } = await db.from("forum_post").select("topic_id").eq("id", postId).maybeSingle();
  if (!post) return null;
  store.revalidateForum({ ...(await store.getTopicLocation(post.topic_id)), username });
  return post.topic_id;
}

/* ------------------------------------------------------------- IA */

/**
 * Anti-doublon : pendant qu'un membre tape son titre, les sujets qui en
 * parlent déjà. Réservé aux membres (c'est eux qui ouvrent des sujets) : un
 * appel d'embedding par frappe posée, rien d'ouvert aux robots.
 */
export async function suggestSimilarTopics(text: string): Promise<TopicLink[]> {
  const user = await getSessionUser();
  if (!user) return [];
  return suggestTopicsForText(String(text ?? "").slice(0, 400), 4);
}

/**
 * « Demande au comptoir » depuis la recherche. Public : les quotas (par
 * adresse, et un plafond global par jour) sont tenus dans askComptoir, sur
 * une empreinte de l'IP — l'adresse elle-même n'est jamais stockée.
 */
export async function askComptoirAction(question: string): Promise<ComptoirResult> {
  const h = await headers();
  const ip = (h.get("x-forwarded-for") ?? "").split(",")[0].trim();
  const ipHash = ip ? createHash("sha256").update(`${process.env.FORUM_HASH_SALT || "forneria"}|${ip}`).digest("hex") : null;
  const user = await getSessionUser();
  let memberId: string | null = null;
  if (user) {
    const db = await createClient();
    const { data } = await db.from("forum_member").select("id").eq("user_id", user.id).maybeSingle();
    memberId = data?.id ?? null;
  }
  return askComptoir(String(question ?? ""), { ipHash, memberId });
}
