import "server-only";
/**
 * Forneria — le NOYAU d'écriture du forum et de ses sujets système.
 *
 * Même posture que blog-store.ts : ce module ne vérifie AUCUN droit. La
 * différence, c'est que le forum est le premier endroit du dépôt où des
 * utilisateurs qui ne possèdent rien écrivent à travers RLS. Chaque fonction
 * « membre » reçoit donc le client Supabase de l'appelant (`db`) : depuis une
 * server action c'est le client de session, et Postgres applique les policies
 * et les gardes (quotas, sujet verrouillé, colonnes protégées). Depuis
 * l'admin, le seed ou le pont blog, c'est le service role.
 *
 * Les invariants qui ne se délèguent pas à la base vivent ici : HTML assaini
 * AVANT toute écriture (jamais de dangerouslySetInnerHTML sur autre chose que
 * la sortie du sanitizer), slug unique global, ouverture d'un sujet en deux
 * écritures (le sujet puis son message de position 0), revalidation des pages
 * ISR touchées.
 */
import { revalidatePath } from "next/cache";
import type { PostgrestError, SupabaseClient } from "@supabase/supabase-js";
import { createServiceClient } from "@/lib/supabase/service";
import type { Database } from "@/types/supabase";
import { slugify } from "./slug";
import { sanitizeForumHtml } from "./forum-html";
import { POSTS_PER_PAGE, pageOf } from "./forum-content";
import { isValidUsername, normalizeUsername, usernameError } from "./forum-username";
import { FORUM_SEED_TOPICS } from "./forum-seed";
import { queueJobIndexing } from "./forum-jobs-indexing";

export type Db = SupabaseClient<Database>;
type Tables = Database["public"]["Tables"];
export type ForumMemberRow = Tables["forum_member"]["Row"];
export type ForumTopicRow = Tables["forum_topic"]["Row"];
export type ForumPostRow = Tables["forum_post"]["Row"];
export type ForumCategoryRow = Tables["forum_category"]["Row"];
export type ForumReportRow = Tables["forum_report"]["Row"];

/** Le membre système : sujets de départ, fils du blog, réponses officielles. */
export const SYSTEM_MEMBER_ID = "00000000-0000-0000-0000-00000000f000";
export const BLOG_CATEGORY_ID = "00000000-0000-0000-0000-00000000f014";
export const BLOG_CATEGORY_SLUG = "le-blog-en-discussion";

export type ForumFail = { ok: false; error: string; code?: string };
export type ForumResult<T = Record<never, never>> = ({ ok: true } & T) | ForumFail;

const fail = (error: string, code?: string): ForumFail => ({ ok: false, error, code });

/**
 * Le sanitizer accepte toute image dont le CHEMIN est celui du stockage
 * Forneria, quel que soit l'hôte (il ne lit pas l'environnement). Sur un
 * forum public, un hôte sosie servirait un pixel de suivi : on ne garde que
 * les images de NOTRE Supabase. Le HTML assaini a une forme fixe
 * (<img src="…" alt="…" loading="lazy">), d'où la regex.
 */
const MEDIA_PREFIX = `${(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").replace(/\/$/, "")}/storage/v1/object/public/pizzeria-media/`;
export function onlyForneriaImages(html: string): string {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL) return html;
  return html.replace(/<img src="([^"]*)"[^>]*>/g, (tag, src: string) => (src.startsWith(MEDIA_PREFIX) ? tag : ""));
}

/* ------------------------------------------------------------- Erreurs */

// Les triggers lèvent des CODES (raise exception 'forum_…') : c'est ici, et
// nulle part ailleurs, qu'ils deviennent des phrases pour le pizzaiolo.
const DB_MESSAGES: Record<string, string> = {
  forum_rate_limited: "Tu postes trop vite. Le temps de lire les réponses, et tu pourras continuer.",
  forum_topic_locked: "Ce sujet est fermé : on ne peut plus y répondre.",
  forum_topic_missing: "Ce sujet n'existe plus.",
  forum_protected_column: "Cette modification n'est pas autorisée.",
  forum_edit_window_closed: "Un message ne se modifie que dans les 30 minutes qui suivent sa publication.",
  forum_banned: "Ce compte ne peut plus publier sur le forum.",
  forum_job_quota: "Tu as déjà 5 offres ouvertes. Marque-en une comme pourvue avant d'en publier une nouvelle.",
};

export function mapForumDbError(
  error: PostgrestError | null | undefined,
  fallback = "Une erreur est survenue. Réessaie.",
): ForumFail {
  if (!error) return fail(fallback);
  for (const [code, message] of Object.entries(DB_MESSAGES)) {
    if (error.message.includes(code)) return fail(message, code);
  }
  if (error.code === "42501") return fail("Non autorisé.", "forbidden");
  if (error.code === "23505") return fail("Déjà existant.", "duplicate");
  return fail(error.message || fallback);
}

/* ------------------------------------------------------------- Cache */

/**
 * Tout ce qu'une écriture peut avoir changé. Les segments paginés sont
 * invalidés par motif de route (revalidatePath(…, "page")) : Next ne sait
 * pas cibler « toutes les pages de CE sujet », et au démarrage le coût est
 * nul. views_count n'est jamais un motif de revalidation.
 */
export function revalidateForum(opts: {
  categorySlug?: string | null;
  topicSlug?: string | null;
  username?: string | null;
  blogSlug?: string | null;
  all?: boolean;
} = {}) {
  revalidatePath("/forum");
  revalidatePath("/forum/feed.xml");
  revalidatePath("/sitemap.xml");
  revalidatePath("/dashboard/forum");
  if (opts.all) {
    revalidatePath("/forum/[categorie]", "page");
    revalidatePath("/forum/[categorie]/[sujet]", "page");
    revalidatePath("/forum/membres/[pseudo]", "page");
  }
  if (opts.categorySlug) {
    revalidatePath(`/forum/${opts.categorySlug}`);
    revalidatePath("/forum/[categorie]/page/[n]", "page");
  }
  if (opts.categorySlug && opts.topicSlug) {
    revalidatePath(`/forum/${opts.categorySlug}/${opts.topicSlug}`);
    revalidatePath("/forum/[categorie]/[sujet]/page/[n]", "page");
  }
  if (opts.username) revalidatePath(`/forum/membres/${opts.username}`);
  if (opts.blogSlug) revalidatePath(`/blog/${opts.blogSlug}`);
}

/* ------------------------------------------------------------- Membres */

export async function getMemberForUser(userId: string): Promise<ForumMemberRow | null> {
  const service = createServiceClient();
  const { data } = await service.from("forum_member").select("*").eq("user_id", userId).maybeSingle();
  return data ?? null;
}

/** Le premier pseudo libre à partir d'une base (suggestion de bienvenue). */
export async function ensureUniqueUsername(base: string): Promise<string> {
  const service = createServiceClient();
  const root = normalizeUsername(base) || "pizzaiolo";
  const { data } = await service.from("forum_member").select("username").like("username", `${root}%`);
  const taken = new Set((data ?? []).map((r) => r.username));
  if (!taken.has(root) && isValidUsername(root)) return root;
  for (let i = 2; i < 500; i++) {
    const candidate = `${root.slice(0, 27)}-${i}`;
    if (!taken.has(candidate) && isValidUsername(candidate)) return candidate;
  }
  return `${root.slice(0, 22)}-${Math.random().toString(36).slice(2, 8)}`;
}

export async function createMember(
  db: Db,
  userId: string,
  input: { username: string; displayName?: string },
): Promise<ForumResult<{ member: ForumMemberRow }>> {
  const username = normalizeUsername(input.username);
  const problem = usernameError(username);
  if (problem) return fail(problem);
  const display_name = (input.displayName ?? "").trim().slice(0, 60);
  const { data, error } = await db
    .from("forum_member")
    .insert({ user_id: userId, username, display_name })
    .select("*")
    .single();
  if (error || !data) {
    if (error?.code === "23505") {
      return fail(error.message.includes("user_id") ? "Tu as déjà un pseudo." : "Ce pseudo est déjà pris.", "duplicate");
    }
    return mapForumDbError(error);
  }
  return { ok: true, member: data };
}

export type ProfileInput = {
  displayName: string;
  bio: string;
  city: string;
  pizzeriaName: string;
  website: string;
  avatarUrl?: string | null;
};

export async function updateProfile(db: Db, memberId: string, input: ProfileInput): Promise<ForumResult> {
  const website = input.website.trim();
  if (website && !/^https?:\/\/[^\s/$.?#].[^\s]*$/i.test(website)) {
    return fail("L'adresse du site doit commencer par http:// ou https://.");
  }
  const bio = input.bio.trim().slice(0, 600);
  const patch: Tables["forum_member"]["Update"] = {
    display_name: input.displayName.trim().slice(0, 60),
    bio,
    city: input.city.trim().slice(0, 80),
    pizzeria_name: input.pizzeriaName.trim().slice(0, 120),
    website: website || null,
  };
  if (input.avatarUrl !== undefined) patch.avatar_url = input.avatarUrl;
  const { data, error } = await db.from("forum_member").update(patch).eq("id", memberId).select("id");
  if (error) return mapForumDbError(error);
  if (!data?.length) return fail("Non autorisé.", "forbidden");
  return { ok: true };
}

export async function setNotifications(db: Db, memberId: string, notify: boolean): Promise<ForumResult> {
  const { error } = await db.from("forum_member_private").update({ notify_replies: notify }).eq("member_id", memberId);
  if (error) return mapForumDbError(error);
  return { ok: true };
}

/* ------------------------------------------------------------- Sujets */

/**
 * Slug unique global. Lu en service role : un sujet masqué occupe toujours
 * son slug, et un utilisateur ne le verrait pas à travers RLS. « page » est
 * interdit : c'est le segment statique de la pagination.
 */
export async function ensureUniqueTopicSlug(title: string, preferred?: string | null): Promise<string> {
  let base = slugify(preferred || title) || "sujet";
  if (base === "page") base = "page-sujet";
  const service = createServiceClient();
  const { data } = await service.from("forum_topic").select("slug").like("slug", `${base}%`);
  const taken = new Set((data ?? []).map((r) => r.slug));
  if (!taken.has(base)) return base;
  for (let i = 2; i < 1000; i++) {
    const candidate = `${base}-${i}`;
    if (!taken.has(candidate)) return candidate;
  }
  return `${base}-${Math.random().toString(36).slice(2, 8)}`;
}

export type CreateTopicInput = {
  authorId: string;
  categoryId: string;
  title: string;
  html: string;
  /** Slug souhaité (seed, pont blog) ; sinon dérivé du titre. */
  preferredSlug?: string | null;
  blogPostId?: string | null;
  pinned?: boolean;
};

export async function createTopic(
  db: Db,
  input: CreateTopicInput,
): Promise<ForumResult<{ id: string; slug: string; categorySlug: string; openingPostId: string }>> {
  const title = input.title.trim().replace(/\s+/g, " ");
  if (title.length < 8) return fail("Le titre est trop court : huit caractères au moins.");
  if (title.length > 160) return fail("Le titre est trop long : 160 caractères au plus.");
  const clean = sanitizeForumHtml(input.html);
  if ("error" in clean) return fail(clean.error);

  const service = createServiceClient();
  const { data: category } = await service
    .from("forum_category")
    .select("id, slug")
    .eq("id", input.categoryId)
    .maybeSingle();
  if (!category) return fail("Rubrique inconnue.");

  let topic: { id: string; slug: string } | null = null;
  for (let attempt = 0; attempt < 2 && !topic; attempt++) {
    const slug = await ensureUniqueTopicSlug(title, input.preferredSlug);
    const { data, error } = await db
      .from("forum_topic")
      .insert({
        category_id: category.id,
        author_id: input.authorId,
        slug,
        title,
        blog_post_id: input.blogPostId ?? null,
        is_pinned: input.pinned ?? false,
      })
      .select("id, slug")
      .single();
    if (data) topic = data;
    // Course sur le slug (deux sujets au même titre à la même seconde) : un
    // second tour repart d'une lecture fraîche.
    else if (!(error?.code === "23505" && attempt === 0)) return mapForumDbError(error);
  }
  if (!topic) return fail("Impossible de créer le sujet. Réessaie.");

  const { data: opening, error: postError } = await db
    .from("forum_post")
    .insert({
      topic_id: topic.id,
      author_id: input.authorId,
      body_html: onlyForneriaImages(clean.html),
      body_text: clean.text,
    })
    .select("id")
    .single();
  if (postError || !opening) {
    // Le sujet sans son ouverture n'a pas de sens : on le retire (service
    // role, l'utilisateur n'a pas le delete).
    await service.from("forum_topic").delete().eq("id", topic.id);
    return mapForumDbError(postError);
  }
  return { ok: true, id: topic.id, slug: topic.slug, categorySlug: category.slug, openingPostId: opening.id };
}

export async function createReply(
  db: Db,
  input: { topicId: string; authorId: string; html: string; replyToPostId?: string | null },
): Promise<ForumResult<{ postId: string; position: number; page: number }>> {
  const clean = sanitizeForumHtml(input.html);
  if ("error" in clean) return fail(clean.error);

  let replyTo: string | null = null;
  if (input.replyToPostId) {
    const service = createServiceClient();
    const { data: parent } = await service
      .from("forum_post")
      .select("id")
      .eq("id", input.replyToPostId)
      .eq("topic_id", input.topicId)
      .eq("status", "visible")
      .maybeSingle();
    replyTo = parent?.id ?? null;
  }

  const { data, error } = await db
    .from("forum_post")
    .insert({
      topic_id: input.topicId,
      author_id: input.authorId,
      body_html: onlyForneriaImages(clean.html),
      body_text: clean.text,
      reply_to_post_id: replyTo,
    })
    .select("id, position")
    .single();
  if (error || !data) return mapForumDbError(error);
  return { ok: true, postId: data.id, position: data.position, page: pageOf(data.position, POSTS_PER_PAGE) };
}

export async function editPost(db: Db, postId: string, html: string): Promise<ForumResult> {
  const clean = sanitizeForumHtml(html);
  if ("error" in clean) return fail(clean.error);
  const { data, error } = await db
    .from("forum_post")
    .update({ body_html: onlyForneriaImages(clean.html), body_text: clean.text })
    .eq("id", postId)
    .select("id");
  if (error) return mapForumDbError(error);
  if (!data?.length) return fail("Non autorisé.", "forbidden");
  return { ok: true };
}

export async function deleteOwnPost(db: Db, postId: string): Promise<ForumResult> {
  const { data, error } = await db.from("forum_post").update({ status: "deleted" }).eq("id", postId).select("id");
  if (error) return mapForumDbError(error);
  if (!data?.length) return fail("Non autorisé.", "forbidden");
  return { ok: true };
}

export async function toggleLike(
  db: Db,
  postId: string,
  memberId: string,
): Promise<ForumResult<{ liked: boolean; count: number }>> {
  const { data: existing } = await db
    .from("forum_post_like")
    .select("post_id")
    .eq("post_id", postId)
    .eq("member_id", memberId)
    .maybeSingle();
  if (existing) {
    const { error } = await db.from("forum_post_like").delete().eq("post_id", postId).eq("member_id", memberId);
    if (error) return mapForumDbError(error);
  } else {
    const { error } = await db.from("forum_post_like").insert({ post_id: postId, member_id: memberId });
    if (error && error.code !== "23505") return mapForumDbError(error);
  }
  const service = createServiceClient();
  const { data: post } = await service.from("forum_post").select("likes_count").eq("id", postId).maybeSingle();
  return { ok: true, liked: !existing, count: post?.likes_count ?? 0 };
}

export async function setAcceptedAnswer(db: Db, topicId: string, postId: string | null): Promise<ForumResult> {
  const { data, error } = await db
    .from("forum_topic")
    .update({ accepted_post_id: postId })
    .eq("id", topicId)
    .select("id");
  if (error) return mapForumDbError(error);
  if (!data?.length) return fail("Seul l'auteur du sujet peut marquer une réponse.", "forbidden");
  return { ok: true };
}

export async function followTopic(db: Db, topicId: string, memberId: string): Promise<ForumResult> {
  const { error } = await db
    .from("forum_topic_follow")
    .upsert({ topic_id: topicId, member_id: memberId }, { onConflict: "topic_id,member_id", ignoreDuplicates: true });
  if (error) return mapForumDbError(error);
  return { ok: true };
}

export async function unfollowTopic(db: Db, topicId: string, memberId: string): Promise<ForumResult> {
  const { error } = await db.from("forum_topic_follow").delete().eq("topic_id", topicId).eq("member_id", memberId);
  if (error) return mapForumDbError(error);
  return { ok: true };
}

export const REPORT_REASONS = ["spam", "abuse", "offtopic", "other"] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];

export async function reportPost(
  db: Db,
  input: { postId: string; reporterId: string; reason: string; note: string },
): Promise<ForumResult> {
  if (!(REPORT_REASONS as readonly string[]).includes(input.reason)) return fail("Motif inconnu.");
  const { error } = await db.from("forum_report").insert({
    post_id: input.postId,
    reporter_id: input.reporterId,
    reason: input.reason,
    note: input.note.trim().slice(0, 500),
  });
  if (error?.code === "23505") return fail("Tu as déjà signalé ce message. Merci, on regarde.");
  if (error) return mapForumDbError(error);
  return { ok: true };
}

/* ------------------------------------------------------------- Modération (service role) */

/** Où vit un sujet (slugs de rubrique, de sujet, d'article lié) : ce que revalidateForum attend. */
export async function getTopicLocation(topicId: string) {
  return topicLocation(createServiceClient(), topicId);
}

async function topicLocation(service: Db, topicId: string) {
  const { data } = await service
    .from("forum_topic")
    .select("slug, blog_post:blog_post(slug), category:forum_category!forum_topic_category_id_fkey(slug)")
    .eq("id", topicId)
    .maybeSingle();
  const row = data as unknown as {
    slug: string;
    blog_post: { slug: string } | null;
    category: { slug: string } | null;
  } | null;
  return {
    topicSlug: row?.slug ?? null,
    categorySlug: row?.category?.slug ?? null,
    blogSlug: row?.blog_post?.slug ?? null,
  };
}

export async function moderatePost(
  postId: string,
  status: "visible" | "hidden" | "deleted",
  note: string,
): Promise<ForumResult> {
  const service = createServiceClient();
  const { data: post, error } = await service
    .from("forum_post")
    .update({ status, moderated_by: SYSTEM_MEMBER_ID, moderation_note: note.trim().slice(0, 500) || null })
    .eq("id", postId)
    .select("topic_id")
    .maybeSingle();
  if (error) return mapForumDbError(error);
  if (!post) return fail("Message introuvable.");
  revalidateForum(await topicLocation(service, post.topic_id));
  return { ok: true };
}

export async function setTopicFlags(
  topicId: string,
  flags: { locked?: boolean; pinned?: boolean; status?: "visible" | "hidden" | "deleted" },
): Promise<ForumResult> {
  const service = createServiceClient();
  const patch: Tables["forum_topic"]["Update"] = {};
  if (flags.locked !== undefined) patch.is_locked = flags.locked;
  if (flags.pinned !== undefined) patch.is_pinned = flags.pinned;
  if (flags.status !== undefined) patch.status = flags.status;
  const { error } = await service.from("forum_topic").update(patch).eq("id", topicId);
  if (error) return mapForumDbError(error);
  revalidateForum(await topicLocation(service, topicId));
  return { ok: true };
}

export async function moveTopic(topicId: string, categoryId: string): Promise<ForumResult> {
  const service = createServiceClient();
  const before = await topicLocation(service, topicId);
  const { error } = await service.from("forum_topic").update({ category_id: categoryId }).eq("id", topicId);
  if (error) return mapForumDbError(error);
  revalidateForum(before);
  revalidateForum(await topicLocation(service, topicId));
  return { ok: true };
}

export async function banMember(memberId: string, reason: string, hidePosts: boolean): Promise<ForumResult> {
  const service = createServiceClient();
  if (memberId === SYSTEM_MEMBER_ID) return fail("Le compte Forneria ne se bannit pas.");
  const { data: member, error } = await service
    .from("forum_member")
    .update({ is_banned: true })
    .eq("id", memberId)
    .select("username")
    .maybeSingle();
  if (error) return mapForumDbError(error);
  if (!member) return fail("Membre introuvable.");
  await service
    .from("forum_member_private")
    .update({ banned_reason: reason.trim().slice(0, 500) || null, banned_at: new Date().toISOString() })
    .eq("member_id", memberId);
  if (hidePosts) {
    await service.from("forum_post").update({ status: "hidden", moderated_by: SYSTEM_MEMBER_ID }).eq("author_id", memberId).eq("status", "visible");
    await service.from("forum_topic").update({ status: "hidden" }).eq("author_id", memberId).eq("status", "visible");
    const { data: hiddenOffers } = await service
      .from("forum_job_offer")
      .update({ status: "hidden" })
      .eq("member_id", memberId)
      .in("status", ["open", "filled", "expired"])
      .select("slug");
    // Offres d'un compte banni : 404 désormais, Google les retire.
    queueJobIndexing((hiddenOffers ?? []).map((o) => o.slug), "URL_DELETED");
  }
  revalidateForum({ username: member.username, all: true });
  return { ok: true };
}

export async function unbanMember(memberId: string): Promise<ForumResult> {
  const service = createServiceClient();
  const { data: member, error } = await service
    .from("forum_member")
    .update({ is_banned: false })
    .eq("id", memberId)
    .select("username")
    .maybeSingle();
  if (error) return mapForumDbError(error);
  if (!member) return fail("Membre introuvable.");
  await service.from("forum_member_private").update({ banned_reason: null, banned_at: null }).eq("member_id", memberId);
  revalidateForum({ username: member.username });
  return { ok: true };
}

export async function resolveReport(reportId: string, status: "resolved" | "dismissed"): Promise<ForumResult> {
  const service = createServiceClient();
  const { error } = await service
    .from("forum_report")
    .update({ status, resolved_by: SYSTEM_MEMBER_ID, resolved_at: new Date().toISOString() })
    .eq("id", reportId);
  if (error) return mapForumDbError(error);
  revalidatePath("/dashboard/forum");
  return { ok: true };
}

/** Réponse ou sujet publié sous le compte système « Forneria ». */
export async function postAsForneria(
  target: { topicId: string } | { categoryId: string; title: string },
  html: string,
): Promise<ForumResult<{ path: string }>> {
  const service = createServiceClient();
  if ("topicId" in target) {
    const res = await createReply(service, { topicId: target.topicId, authorId: SYSTEM_MEMBER_ID, html });
    if (!res.ok) return res;
    const loc = await topicLocation(service, target.topicId);
    revalidateForum(loc);
    const suffix = res.page > 1 ? `/page/${res.page}` : "";
    return { ok: true, path: `/forum/${loc.categorySlug}/${loc.topicSlug}${suffix}#post-${res.postId}` };
  }
  const res = await createTopic(service, {
    authorId: SYSTEM_MEMBER_ID,
    categoryId: target.categoryId,
    title: target.title,
    html,
  });
  if (!res.ok) return res;
  revalidateForum({ categorySlug: res.categorySlug, topicSlug: res.slug });
  return { ok: true, path: `/forum/${res.categorySlug}/${res.slug}` };
}

/* ------------------------------------------------------------- Pont blog */

function escapeText(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/**
 * Le fil d'un article publié. Idempotent (forum_topic.blog_post_id est
 * unique) ; ne lève jamais : appelé depuis la publication d'un article, il
 * ne doit pas pouvoir la faire échouer.
 */
export async function ensureBlogTopic(blogPostId: string): Promise<ForumResult<{ slug: string; created: boolean }>> {
  try {
    const service = createServiceClient();
    const { data: post } = await service
      .from("blog_post")
      .select("id, slug, title, description, status")
      .eq("id", blogPostId)
      .maybeSingle();
    if (!post || post.status !== "published") return fail("Article non publié.");
    const { data: existing } = await service
      .from("forum_topic")
      .select("slug")
      .eq("blog_post_id", post.id)
      .maybeSingle();
    if (existing) return { ok: true, slug: existing.slug, created: false };

    const html =
      `<p>Nouvel article sur le blog : <a href="/blog/${post.slug}">${escapeText(post.title)}</a>.</p>` +
      (post.description ? `<p>${escapeText(post.description)}</p>` : "") +
      `<p>Une expérience différente, une question que l'article n'a pas traitée, un désaccord ? C'est ici que ça se discute.</p>`;
    const res = await createTopic(service, {
      authorId: SYSTEM_MEMBER_ID,
      categoryId: BLOG_CATEGORY_ID,
      title: post.title,
      html,
      preferredSlug: post.slug,
      blogPostId: post.id,
    });
    if (!res.ok) return res;
    revalidateForum({ categorySlug: BLOG_CATEGORY_SLUG, topicSlug: res.slug, blogSlug: post.slug });
    return { ok: true, slug: res.slug, created: true };
  } catch (e) {
    return fail(e instanceof Error ? e.message : "Pont blog indisponible.");
  }
}

export async function syncBlogForumTopics(): Promise<{ created: number; existing: number; errors: string[] }> {
  const service = createServiceClient();
  const { data: posts } = await service.from("blog_post").select("id, slug").eq("status", "published");
  let created = 0;
  let existing = 0;
  const errors: string[] = [];
  for (const post of posts ?? []) {
    const res = await ensureBlogTopic(post.id);
    if (!res.ok) errors.push(`${post.slug} : ${res.error}`);
    else if (res.created) created++;
    else existing++;
  }
  return { created, existing, errors };
}

/* ------------------------------------------------------------- Sujets de départ */

export async function seedStatus(): Promise<{ total: number; installed: number }> {
  const service = createServiceClient();
  const slugs = FORUM_SEED_TOPICS.map((t) => t.slug);
  if (!slugs.length) return { total: 0, installed: 0 };
  const { count } = await service
    .from("forum_topic")
    .select("id", { count: "exact", head: true })
    .in("slug", slugs);
  return { total: slugs.length, installed: count ?? 0 };
}

/**
 * Installe les sujets de départ manquants. Jamais de mise à jour d'un sujet
 * existant : éditer forum-seed.ts n'a d'effet que sur les prochaines
 * installations (c'est ce qui permet de retoucher le contenu sans migration).
 */
export async function installForumSeed(): Promise<{ inserted: number; skipped: number; errors: string[] }> {
  const service = createServiceClient();
  const { data: categories } = await service.from("forum_category").select("id, slug");
  const byslug = new Map((categories ?? []).map((c) => [c.slug, c.id]));
  const { data: existing } = await service
    .from("forum_topic")
    .select("slug")
    .in("slug", FORUM_SEED_TOPICS.map((t) => t.slug));
  const present = new Set((existing ?? []).map((t) => t.slug));

  let inserted = 0;
  let skipped = 0;
  const errors: string[] = [];
  for (const topic of FORUM_SEED_TOPICS) {
    if (present.has(topic.slug)) {
      skipped++;
      continue;
    }
    const categoryId = byslug.get(topic.category);
    if (!categoryId) {
      errors.push(`${topic.slug} : rubrique « ${topic.category} » inconnue`);
      continue;
    }
    const res = await createTopic(service, {
      authorId: SYSTEM_MEMBER_ID,
      categoryId,
      title: topic.title,
      html: topic.html,
      preferredSlug: topic.slug,
      pinned: topic.pinned ?? false,
    });
    if (res.ok) inserted++;
    else errors.push(`${topic.slug} : ${res.error}`);
  }
  if (inserted) revalidateForum({ all: true });
  return { inserted, skipped, errors };
}
