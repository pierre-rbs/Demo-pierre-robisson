import "server-only";
/**
 * Forneria — l'IA du forum, côté serveur : indexer, trouver les voisins,
 * synthétiser les longs fils, répondre au comptoir, modérer.
 *
 * Tout ce qui se voit dans une page publique (sujets similaires, articles
 * proches, synthèse) est calculé à l'écriture ou à la régénération ISR et
 * rendu dans le HTML : aucune page du forum ne devient dynamique à cause de
 * l'IA. Seule « Demande au comptoir » est calculée à la demande, sur la page
 * de recherche (déjà dynamique et non indexée), avec quotas et cache.
 *
 * Chaque fonction se dégrade sans bruit : clé absente, index vide ou modèle
 * muet, le forum marche exactement comme avant — la recherche plein texte
 * prend le relais pour les suggestions.
 *
 * Ce module importe forum-store et forum-jobs-store, jamais l'inverse : les
 * déclencheurs vivent dans les actions (et dans blog-store pour le blog).
 */
import { after } from "next/server";
import { createHash } from "node:crypto";
import { createServiceClient } from "@/lib/supabase/service";
import {
  ANSWER_CACHE_HOURS,
  ANSWER_GLOBAL_PER_DAY,
  ANSWER_MIN_SIMILARITY,
  ANSWER_PER_IP_PER_HOUR,
  ANSWER_SCHEMA,
  ANSWER_SYSTEM,
  MODERATION_SCHEMA,
  MODERATION_SYSTEM,
  QUESTION_MAX_CHARS,
  RELATED_MIN_SIMILARITY,
  SUGGEST_MIN_SIMILARITY,
  SUMMARY_SCHEMA,
  SUMMARY_SYSTEM,
  blogDocumentText,
  buildAnswerUser,
  buildModerationUser,
  buildSummaryUser,
  clip,
  externalLinks,
  looksLikeQuestion,
  normalizeQuery,
  parseAnswer,
  parseModeration,
  parseSummary,
  shouldRefreshSummary,
  topicDocumentText,
  type AnswerSource,
  type SummaryPoint,
  type SummaryPostRef,
} from "./forum-ai-content";
import { ANSWER_MODEL, MODERATION_MODEL, SUMMARY_MODEL, claudeJson, embedText, embedTexts, forumAiStatus } from "./integrations/forum-ai";
import { POSTS_PER_PAGE, pageOf, topicPath } from "./forum-content";
import { stripHtml } from "./blog-content";
import { SYSTEM_MEMBER_ID, getTopicLocation, revalidateForum, setTopicFlags } from "./forum-store";
import { setOfferHidden } from "./forum-jobs-store";
import { offerPath } from "./forum-jobs-content";
import { searchForum } from "./forum";
import { platformNoteEmail, sendEmail } from "./integrations/email";
import { platformInbox } from "./platform-admin";
import { platformBaseUrl } from "./public-url";
import type { BlogPostRow } from "./blog";

export { forumAiStatus };

const hashText = (text: string) => createHash("sha256").update(text).digest("hex");
const vectorLiteral = (v: number[]) => JSON.stringify(v);

/** Lance une tâche IA après la réponse (jamais bloquante) ; hors requête, en tâche détachée. */
export function queueForumAi(task: () => Promise<unknown>) {
  const run = async () => {
    try {
      await task();
    } catch (e) {
      console.error("[forum-ai] tâche échouée", e);
    }
  };
  try {
    after(run);
  } catch {
    void run();
  }
}

/* ------------------------------------------------------------- Index */

type TopicSource = { id: string; text: string };

async function loadTopicSources(filter: { ids?: string[] } = {}): Promise<TopicSource[]> {
  const service = createServiceClient();
  let q = service
    .from("forum_topic")
    .select("id, title, accepted_post_id, category:forum_category!forum_topic_category_id_fkey(name)")
    .eq("status", "visible")
    .order("last_post_at", { ascending: false })
    .limit(2000);
  if (filter.ids) q = q.in("id", filter.ids);
  const { data } = await q;
  const topics = (data ?? []) as unknown as { id: string; title: string; accepted_post_id: string | null; category: { name: string } | null }[];
  if (!topics.length) return [];
  const ids = topics.map((t) => t.id);
  const accepted = topics.map((t) => t.accepted_post_id).filter((x): x is string => !!x);
  const [{ data: openings }, { data: acceptedPosts }] = await Promise.all([
    service.from("forum_post").select("topic_id, body_text").in("topic_id", ids).eq("position", 0),
    accepted.length ? service.from("forum_post").select("id, body_text").in("id", accepted).eq("status", "visible") : Promise.resolve({ data: [] as { id: string; body_text: string }[] }),
  ]);
  const openingBy = new Map((openings ?? []).map((o) => [o.topic_id, o.body_text]));
  const acceptedBy = new Map((acceptedPosts ?? []).map((p) => [p.id, p.body_text]));
  return topics.map((t) => ({
    id: t.id,
    text: topicDocumentText({
      title: t.title,
      category: t.category?.name ?? "",
      opening: openingBy.get(t.id) ?? "",
      accepted: t.accepted_post_id ? acceptedBy.get(t.accepted_post_id) : null,
    }),
  }));
}

async function loadBlogSources(filter: { ids?: string[] } = {}): Promise<TopicSource[]> {
  const service = createServiceClient();
  let q = service.from("blog_post").select("id, title, description, content_html").eq("status", "published").limit(1000);
  if (filter.ids) q = q.in("id", filter.ids);
  const { data } = await q;
  return (data ?? []).map((p) => ({ id: p.id, text: blogDocumentText({ title: p.title, description: p.description, body: stripHtml(p.content_html) }) }));
}

/** Embeds ce qui a changé (empreinte différente ou absente), par lots. */
async function upsertDocuments(kind: "topic" | "blog", sources: TopicSource[]): Promise<{ indexed: number; unchanged: number; failed: number }> {
  if (!sources.length) return { indexed: 0, unchanged: 0, failed: 0 };
  const service = createServiceClient();
  const { data: existing } = await service
    .from("forum_ai_document")
    .select("ref_id, content_hash")
    .eq("kind", kind)
    .in("ref_id", sources.map((s) => s.id));
  const known = new Map((existing ?? []).map((d) => [d.ref_id, d.content_hash]));
  const todo = sources.map((s) => ({ ...s, hash: hashText(s.text) })).filter((s) => known.get(s.id) !== s.hash);
  let indexed = 0;
  let failed = 0;
  for (let i = 0; i < todo.length; i += 64) {
    const batch = todo.slice(i, i + 64);
    const vectors = await embedTexts(batch.map((s) => s.text));
    if (!vectors) {
      failed += batch.length;
      continue;
    }
    const rows = batch.map((s, j) => ({
      kind,
      ref_id: s.id,
      content_hash: s.hash,
      embedding: vectorLiteral(vectors[j]),
      updated_at: new Date().toISOString(),
    }));
    const { error } = await service.from("forum_ai_document").upsert(rows, { onConflict: "kind,ref_id" });
    if (error) failed += batch.length;
    else indexed += batch.length;
  }
  return { indexed, unchanged: sources.length - todo.length, failed };
}

export async function indexTopic(topicId: string) {
  if (!forumAiStatus().embeddings) return;
  const res = await upsertDocuments("topic", await loadTopicSources({ ids: [topicId] }));
  // La page du sujet a été rendue avant son vecteur : on la refait pour que
  // « Sujets similaires » y figure sans attendre l'heure de l'ISR.
  if (res.indexed) revalidateForum(await getTopicLocation(topicId));
}

/** Un article publié et le fil qui l'accompagne sur le forum. */
export async function indexBlogArticle(blogPostId: string) {
  if (!forumAiStatus().embeddings) return;
  await upsertDocuments("blog", await loadBlogSources({ ids: [blogPostId] }));
  const { data: topic } = await createServiceClient().from("forum_topic").select("id").eq("blog_post_id", blogPostId).maybeSingle();
  if (topic) await indexTopic(topic.id);
}

/** Tout l'index d'un coup (bouton admin, après l'installation des sujets de départ). */
export async function rebuildForumIndex(): Promise<{ topics: { indexed: number; unchanged: number; failed: number }; blog: { indexed: number; unchanged: number; failed: number } }> {
  const empty = { indexed: 0, unchanged: 0, failed: 0 };
  if (!forumAiStatus().embeddings) return { topics: empty, blog: empty };
  const [topics, blog] = await Promise.all([loadTopicSources(), loadBlogSources()]);
  const result = { topics: await upsertDocuments("topic", topics), blog: await upsertDocuments("blog", blog) };
  if (result.topics.indexed || result.blog.indexed) revalidateForum({ all: true });
  return result;
}

export async function forumIndexCoverage(): Promise<{ topics: number; topicsIndexed: number; blog: number; blogIndexed: number }> {
  const service = createServiceClient();
  const [t, ti, b, bi] = await Promise.all([
    service.from("forum_topic").select("id", { count: "exact", head: true }).eq("status", "visible"),
    service.from("forum_ai_document").select("ref_id", { count: "exact", head: true }).eq("kind", "topic"),
    service.from("blog_post").select("id", { count: "exact", head: true }).eq("status", "published"),
    service.from("forum_ai_document").select("ref_id", { count: "exact", head: true }).eq("kind", "blog"),
  ]);
  return { topics: t.count ?? 0, topicsIndexed: ti.count ?? 0, blog: b.count ?? 0, blogIndexed: bi.count ?? 0 };
}

/* ------------------------------------------------------------- Voisins */

export type TopicLink = { id: string; title: string; path: string; replies: number; solved: boolean; category: string };

async function topicLinks(ids: string[]): Promise<TopicLink[]> {
  if (!ids.length) return [];
  const { data } = await createServiceClient()
    .from("forum_topic")
    .select("id, slug, title, replies_count, accepted_post_id, status, category:forum_category!forum_topic_category_id_fkey(slug, name)")
    .in("id", ids);
  const rows = (data ?? []) as unknown as { id: string; slug: string; title: string; replies_count: number; accepted_post_id: string | null; status: string; category: { slug: string; name: string } | null }[];
  const byId = new Map(rows.filter((r) => r.status === "visible" && r.category).map((r) => [r.id, r]));
  return ids
    .map((id) => byId.get(id))
    .filter((r): r is NonNullable<typeof r> => !!r)
    .map((r) => ({
      id: r.id,
      title: r.title,
      path: topicPath(r.category!.slug, r.slug),
      replies: r.replies_count,
      solved: !!r.accepted_post_id,
      category: r.category!.name,
    }));
}

/** Les sujets qui parlent de la même chose (bloc « Sujets similaires »). */
export async function similarTopics(topicId: string, limit = 4): Promise<TopicLink[]> {
  const { data } = await createServiceClient().rpc("forum_similar_documents", {
    p_kind: "topic",
    p_ref: topicId,
    match_count: limit + 2,
    kinds: ["topic"],
  });
  const ids = (data ?? []).filter((m) => m.similarity >= RELATED_MIN_SIMILARITY).map((m) => m.ref_id);
  return (await topicLinks(ids)).slice(0, limit);
}

/** Les articles du blog les plus proches d'un sujet ; [] si le sujet n'est pas indexé. */
export async function similarBlogPosts(topicId: string, limit = 2): Promise<BlogPostRow[]> {
  const service = createServiceClient();
  const { data } = await service.rpc("forum_similar_documents", { p_kind: "topic", p_ref: topicId, match_count: limit, kinds: ["blog"] });
  const ids = (data ?? []).filter((m) => m.similarity >= RELATED_MIN_SIMILARITY).map((m) => m.ref_id);
  if (!ids.length) return [];
  const { data: posts } = await service.from("blog_post").select("*").in("id", ids).eq("status", "published");
  const byId = new Map((posts ?? []).map((p) => [p.id, p]));
  return ids.map((id) => byId.get(id)).filter((p): p is BlogPostRow => !!p);
}

/**
 * Anti-doublon : les sujets proches d'un titre en cours de frappe. Recherche
 * par le sens si l'index est là ; sinon la recherche plein texte.
 */
export async function suggestTopicsForText(text: string, limit = 4): Promise<TopicLink[]> {
  const query = clip(text, 400);
  if (query.length < 12) return [];
  const vector = await embedText(query);
  if (vector) {
    const { data } = await createServiceClient().rpc("forum_match_documents", {
      query_embedding: vectorLiteral(vector),
      match_count: limit + 2,
      kinds: ["topic"],
    });
    const ids = (data ?? []).filter((m) => m.similarity >= SUGGEST_MIN_SIMILARITY).map((m) => m.ref_id);
    if (ids.length) return (await topicLinks(ids)).slice(0, limit);
  }
  const { hits } = await searchForum(query, 1);
  return (await topicLinks(hits.slice(0, limit).map((h) => h.topic.id))).slice(0, limit);
}

/* ------------------------------------------------------------- Synthèse des longs fils */

export type StoredSummary = { points: SummaryPoint[]; repliesCount: number; updatedAt: string };

export async function getTopicSummary(topicId: string): Promise<StoredSummary | null> {
  const { data } = await createServiceClient().from("forum_topic_summary").select("points, replies_count, updated_at").eq("topic_id", topicId).maybeSingle();
  if (!data || !Array.isArray(data.points)) return null;
  return { points: data.points as unknown as SummaryPoint[], repliesCount: data.replies_count, updatedAt: data.updated_at };
}

/** Lien vers un message de la synthèse, sur la bonne page du fil. */
export function summaryPostHref(categorySlug: string, topicSlug: string, ref: SummaryPostRef): string {
  return topicPath(categorySlug, topicSlug, pageOf(ref.position, POSTS_PER_PAGE), ref.id);
}

export async function refreshTopicSummary(topicId: string, force = false): Promise<{ ok: boolean; reason?: string }> {
  if (!forumAiStatus().claude) return { ok: false, reason: "Clé Anthropic absente." };
  const service = createServiceClient();
  const { data: topicRaw } = await service
    .from("forum_topic")
    .select("id, title, status, replies_count, accepted_post_id, category:forum_category!forum_topic_category_id_fkey(name)")
    .eq("id", topicId)
    .maybeSingle();
  const topic = topicRaw as unknown as { id: string; title: string; status: string; replies_count: number; accepted_post_id: string | null; category: { name: string } | null } | null;
  if (!topic || topic.status !== "visible") return { ok: false, reason: "Sujet introuvable." };
  const existing = await getTopicSummary(topicId);
  if (!shouldRefreshSummary(topic.replies_count, existing?.repliesCount ?? null, force)) return { ok: false, reason: "Pas encore assez de réponses nouvelles." };

  const { data: postsRaw } = await service
    .from("forum_post")
    .select("id, position, body_text, likes_count, author:forum_member!forum_post_author_id_fkey(username)")
    .eq("topic_id", topicId)
    .eq("status", "visible")
    .order("position")
    .limit(80);
  const posts = (postsRaw ?? []) as unknown as { id: string; position: number; body_text: string; likes_count: number; author: { username: string } | null }[];
  if (posts.length < 3) return { ok: false, reason: "Fil trop court." };

  const byNumber = new Map<number, SummaryPostRef>();
  const input = posts.map((p, n) => {
    const username = p.author?.username ?? "membre";
    byNumber.set(n, { id: p.id, position: p.position, username });
    return { n, username, text: p.body_text, likes: p.likes_count, accepted: p.id === topic.accepted_post_id };
  });

  const res = await claudeJson({
    model: SUMMARY_MODEL,
    kind: "forum-summary",
    system: SUMMARY_SYSTEM,
    user: buildSummaryUser({ title: topic.title, category: topic.category?.name ?? "", posts: input }),
    schema: SUMMARY_SCHEMA as unknown as Record<string, unknown>,
    maxTokens: 6000,
    effort: "low",
  });
  if (!res.ok) return { ok: false, reason: res.error };
  const points = parseSummary(res.value, byNumber);
  if (!points) return { ok: false, reason: "Synthèse inexploitable." };

  const { error } = await service
    .from("forum_topic_summary")
    .upsert({ topic_id: topicId, points: points as unknown as never, replies_count: topic.replies_count, model: SUMMARY_MODEL }, { onConflict: "topic_id" });
  if (error) return { ok: false, reason: error.message };
  revalidateForum(await getTopicLocation(topicId));
  return { ok: true };
}

export async function deleteTopicSummary(topicId: string) {
  await createServiceClient().from("forum_topic_summary").delete().eq("topic_id", topicId);
  revalidateForum(await getTopicLocation(topicId));
}

/* ------------------------------------------------------------- « Demande au comptoir » */

export type ComptoirSource = { n: number; kind: "topic" | "blog"; title: string; path: string };
export type ComptoirResult =
  | { status: "ok"; answer: string; sufficient: boolean; sources: ComptoirSource[] }
  | { status: "no_sources" | "too_short" | "rate_limited" | "busy" | "unavailable" | "error"; message: string };

const hoursAgo = (h: number) => new Date(Date.now() - h * 3600e3).toISOString();

export async function askComptoir(question: string, ctx: { ipHash: string | null; memberId: string | null }): Promise<ComptoirResult> {
  const q = question.trim().slice(0, QUESTION_MAX_CHARS);
  if (!looksLikeQuestion(q)) return { status: "too_short", message: "Pose une vraie question, en quelques mots." };
  const status = forumAiStatus();
  if (!status.embeddings || !status.claude) return { status: "unavailable", message: "Le comptoir ne répond pas pour l'instant." };
  const service = createServiceClient();
  const normalized = normalizeQuery(q);

  // Cache : la même question dans les dernières 24 h a déjà sa réponse.
  const { data: cached } = await service
    .from("forum_ai_query")
    .select("answer")
    .eq("normalized", normalized)
    .not("answer", "is", null)
    .gte("created_at", hoursAgo(ANSWER_CACHE_HOURS))
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  const cachedAnswer = cached?.answer as unknown as { answer: string; sufficient: boolean; sources: ComptoirSource[] } | null;
  if (cachedAnswer?.answer) {
    await service.from("forum_ai_query").insert({ query: q, normalized, ip_hash: ctx.ipHash, member_id: ctx.memberId, answer: cachedAnswer as unknown as never, sufficient: cachedAnswer.sufficient });
    return { status: "ok", ...cachedAnswer };
  }

  // Quotas : par adresse, et un plafond global qui borne la facture du jour.
  const [perIp, global] = await Promise.all([
    ctx.ipHash
      ? service.from("forum_ai_query").select("id", { count: "exact", head: true }).eq("ip_hash", ctx.ipHash).gte("created_at", hoursAgo(1))
      : Promise.resolve({ count: 0 }),
    service.from("forum_ai_query").select("id", { count: "exact", head: true }).gte("created_at", hoursAgo(24)),
  ]);
  if ((perIp.count ?? 0) >= ANSWER_PER_IP_PER_HOUR) return { status: "rate_limited", message: "Beaucoup de questions d'un coup : réessaie dans un moment, ou cherche dans les résultats ci-dessous." };
  if ((global.count ?? 0) >= ANSWER_GLOBAL_PER_DAY) return { status: "busy", message: "Le comptoir a beaucoup répondu aujourd'hui : les résultats ci-dessous restent là." };

  const { data: logRow } = await service.from("forum_ai_query").insert({ query: q, normalized, ip_hash: ctx.ipHash, member_id: ctx.memberId }).select("id").single();

  const vector = await embedText(q);
  if (!vector) return { status: "error", message: "Le comptoir n'a pas pu chercher. Les résultats ci-dessous restent là." };
  const [topicsMatch, blogMatch] = await Promise.all([
    service.rpc("forum_match_documents", { query_embedding: vectorLiteral(vector), match_count: 6, kinds: ["topic"] }),
    service.rpc("forum_match_documents", { query_embedding: vectorLiteral(vector), match_count: 3, kinds: ["blog"] }),
  ]);
  const topicIds = (topicsMatch.data ?? []).filter((m) => m.similarity >= ANSWER_MIN_SIMILARITY).map((m) => m.ref_id);
  const blogIds = (blogMatch.data ?? []).filter((m) => m.similarity >= ANSWER_MIN_SIMILARITY).map((m) => m.ref_id);
  if (!topicIds.length && !blogIds.length) {
    if (logRow) await service.from("forum_ai_query").update({ sufficient: false }).eq("id", logRow.id);
    return { status: "no_sources", message: "Personne n'en a encore parlé au comptoir." };
  }

  const sources = await buildAnswerSources(topicIds, blogIds);
  const res = await claudeJson({
    model: ANSWER_MODEL,
    kind: "forum-answer",
    system: ANSWER_SYSTEM,
    user: buildAnswerUser(q, sources),
    schema: ANSWER_SCHEMA as unknown as Record<string, unknown>,
    maxTokens: 3000,
    effort: "low",
  });
  if (!res.ok) return { status: res.unavailable ? "unavailable" : "error", message: "Le comptoir n'a pas pu répondre. Les résultats ci-dessous restent là." };
  const parsed = parseAnswer(res.value, sources.length);
  if (!parsed) return { status: "error", message: "Le comptoir n'a pas pu répondre. Les résultats ci-dessous restent là." };

  const result = {
    answer: parsed.answer,
    sufficient: parsed.sufficient,
    sources: sources.filter((s) => parsed.used.includes(s.n)).map(({ n, kind, title, path }) => ({ n, kind, title, path })),
  };
  if (logRow) await service.from("forum_ai_query").update({ answer: result as unknown as never, sufficient: result.sufficient }).eq("id", logRow.id);
  return { status: "ok", ...result };
}

async function buildAnswerSources(topicIds: string[], blogIds: string[]): Promise<AnswerSource[]> {
  const service = createServiceClient();
  const links = await topicLinks(topicIds);
  const sources: AnswerSource[] = [];
  if (links.length) {
    const ids = links.map((l) => l.id);
    const { data: posts } = await service
      .from("forum_post")
      .select("topic_id, position, body_text, likes_count")
      .in("topic_id", ids)
      .eq("status", "visible")
      .order("likes_count", { ascending: false })
      .limit(300);
    const { data: accepted } = await service.from("forum_topic").select("id, accepted_post_id").in("id", ids);
    const acceptedIds = new Set((accepted ?? []).map((t) => t.accepted_post_id).filter(Boolean));
    const { data: acceptedPosts } = acceptedIds.size
      ? await service.from("forum_post").select("id, topic_id, body_text").in("id", [...acceptedIds] as string[])
      : { data: [] as { id: string; topic_id: string; body_text: string }[] };
    for (const link of links) {
      const mine = (posts ?? []).filter((p) => p.topic_id === link.id);
      const opening = mine.find((p) => p.position === 0)?.body_text ?? "";
      const acc = (acceptedPosts ?? []).find((p) => p.topic_id === link.id)?.body_text;
      const replies = mine.filter((p) => p.position > 0).slice(0, 3).map((p) => clip(p.body_text, 450));
      const text = [
        `Question : ${clip(opening, 700)}`,
        acc ? `Réponse acceptée : ${clip(acc, 700)}` : null,
        ...replies.map((r) => `Réponse : ${r}`),
      ]
        .filter(Boolean)
        .join("\n");
      sources.push({ n: sources.length + 1, kind: "topic", title: link.title, path: link.path, text });
    }
  }
  if (blogIds.length) {
    const { data: posts } = await service.from("blog_post").select("id, slug, title, description, content_html").in("id", blogIds).eq("status", "published");
    for (const id of blogIds) {
      const p = (posts ?? []).find((x) => x.id === id);
      if (!p) continue;
      sources.push({ n: sources.length + 1, kind: "blog", title: p.title, path: `/blog/${p.slug}`, text: `${p.description}\n${clip(stripHtml(p.content_html), 1800)}` });
    }
  }
  return sources;
}

export async function listRecentComptoirQuestions(limit = 40): Promise<{ query: string; sufficient: boolean | null; created_at: string }[]> {
  const { data } = await createServiceClient().from("forum_ai_query").select("query, sufficient, created_at").order("created_at", { ascending: false }).limit(limit);
  return data ?? [];
}

/* ------------------------------------------------------------- Modération */

const daysSince = (iso: string) => Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 86400e3));

async function saveVerdict(kind: "post" | "offer", refId: string, verdict: string, reason: string, action: "none" | "reported" | "hidden") {
  await createServiceClient()
    .from("forum_moderation")
    .upsert({ kind, ref_id: refId, verdict, reason, action, model: MODERATION_MODEL }, { onConflict: "kind,ref_id" });
}

/**
 * Un message juste publié (ou modifié). Spam évident : masqué et signalé —
 * l'ouverture d'un sujet emporte le sujet. Douteux : signalé seulement.
 * Le staff et le compte Forneria ne passent pas par ici.
 */
export async function moderatePost(postId: string): Promise<void> {
  if (!forumAiStatus().claude) return;
  const service = createServiceClient();
  const { data: raw } = await service
    .from("forum_post")
    .select("id, topic_id, position, status, body_text, body_html, author:forum_member!forum_post_author_id_fkey(id, is_staff, created_at, posts_count), topic:forum_topic!forum_post_topic_id_fkey(title)")
    .eq("id", postId)
    .maybeSingle();
  const post = raw as unknown as {
    id: string;
    topic_id: string;
    position: number;
    status: string;
    body_text: string;
    body_html: string;
    author: { id: string; is_staff: boolean; created_at: string; posts_count: number } | null;
    topic: { title: string } | null;
  } | null;
  if (!post || post.status !== "visible" || !post.author || post.author.is_staff || post.author.id === SYSTEM_MEMBER_ID) return;

  const res = await claudeJson({
    model: MODERATION_MODEL,
    kind: "forum-moderation",
    system: MODERATION_SYSTEM,
    user: buildModerationUser({
      kind: "post",
      title: post.position === 0 ? post.topic?.title : null,
      text: post.body_text,
      links: externalLinks(post.body_html),
      authorDays: daysSince(post.author.created_at),
      authorPosts: post.author.posts_count,
    }),
    schema: MODERATION_SCHEMA as unknown as Record<string, unknown>,
    maxTokens: 400,
  });
  if (!res.ok) return;
  const verdict = parseModeration(res.value);
  if (!verdict) return;

  if (verdict.verdict === "ok") {
    await saveVerdict("post", postId, "ok", verdict.reason, "none");
    return;
  }
  const note = `${verdict.verdict === "spam" ? "Masqué" : "Signalé"} automatiquement : ${verdict.reason}`.slice(0, 500);
  await service
    .from("forum_report")
    .upsert({ post_id: postId, reporter_id: SYSTEM_MEMBER_ID, reason: verdict.verdict === "spam" ? "spam" : "other", note }, { onConflict: "post_id,reporter_id", ignoreDuplicates: true });
  if (verdict.verdict === "spam") {
    await service.from("forum_post").update({ status: "hidden", moderated_by: SYSTEM_MEMBER_ID, moderation_note: note }).eq("id", postId);
    // Une ouverture masquée laisserait un sujet sans question : il part avec.
    if (post.position === 0) await setTopicFlags(post.topic_id, { status: "hidden" });
    else revalidateForum(await getTopicLocation(post.topic_id));
    await saveVerdict("post", postId, "spam", verdict.reason, "hidden");
  } else {
    await saveVerdict("post", postId, "suspect", verdict.reason, "reported");
  }
}

/** Une offre juste publiée ou modifiée : spam évident masqué, douteux signalé à l'admin par email. */
export async function moderateOffer(offerId: string): Promise<void> {
  if (!forumAiStatus().claude) return;
  const service = createServiceClient();
  const { data: raw } = await service
    .from("forum_job_offer")
    .select("id, slug, title, status, pizzeria_name, city, description_text, description_html, pizzeria_website, member:forum_member!forum_job_offer_member_id_fkey(id, username, is_staff, created_at, posts_count)")
    .eq("id", offerId)
    .maybeSingle();
  const offer = raw as unknown as {
    id: string;
    slug: string;
    title: string;
    status: string;
    pizzeria_name: string;
    city: string;
    description_text: string;
    description_html: string;
    pizzeria_website: string | null;
    member: { id: string; username: string; is_staff: boolean; created_at: string; posts_count: number } | null;
  } | null;
  if (!offer || offer.status !== "open" || !offer.member || offer.member.is_staff) return;

  const res = await claudeJson({
    model: MODERATION_MODEL,
    kind: "forum-moderation",
    system: MODERATION_SYSTEM,
    user: buildModerationUser({
      kind: "offer",
      title: `${offer.title} — ${offer.pizzeria_name}, ${offer.city}`,
      text: offer.description_text,
      links: [...externalLinks(offer.description_html), ...(offer.pizzeria_website ? [offer.pizzeria_website] : [])],
      authorDays: daysSince(offer.member.created_at),
      authorPosts: offer.member.posts_count,
    }),
    schema: MODERATION_SCHEMA as unknown as Record<string, unknown>,
    maxTokens: 400,
  });
  if (!res.ok) return;
  const verdict = parseModeration(res.value);
  if (!verdict) return;
  if (verdict.verdict === "ok") {
    await saveVerdict("offer", offerId, "ok", verdict.reason, "none");
    return;
  }
  if (verdict.verdict === "spam") await setOfferHidden(offerId, true);
  await saveVerdict("offer", offerId, verdict.verdict, verdict.reason, verdict.verdict === "spam" ? "hidden" : "reported");
  await sendEmail({
    to: platformInbox(),
    ...platformNoteEmail({
      subject: verdict.verdict === "spam" ? "Offre d'emploi masquée automatiquement" : "Offre d'emploi à vérifier",
      lines: [
        `${offer.title} — ${offer.pizzeria_name} (${offer.city}), publiée par @${offer.member.username}.`,
        `Motif : ${verdict.reason}`,
        `${platformBaseUrl()}${offerPath(offer.slug)}`,
        verdict.verdict === "spam" ? "Pour la rétablir : /dashboard/forum, onglet Emploi." : "Rien n'est masqué : à toi de trancher depuis /dashboard/forum, onglet Emploi.",
      ],
    }),
  });
}

export type FlaggedItem = {
  kind: "post" | "offer";
  refId: string;
  verdict: string;
  reason: string;
  action: string;
  createdAt: string;
  label: string;
  href: string | null;
};

export async function listFlaggedModeration(limit = 40): Promise<FlaggedItem[]> {
  const service = createServiceClient();
  const { data } = await service.from("forum_moderation").select("*").neq("verdict", "ok").order("created_at", { ascending: false }).limit(limit);
  const rows = data ?? [];
  const postIds = rows.filter((r) => r.kind === "post").map((r) => r.ref_id);
  const offerIds = rows.filter((r) => r.kind === "offer").map((r) => r.ref_id);
  const [{ data: posts }, { data: offers }] = await Promise.all([
    postIds.length
      ? service.from("forum_post").select("id, position, body_text, topic:forum_topic!forum_post_topic_id_fkey(slug, title, category:forum_category!forum_topic_category_id_fkey(slug))").in("id", postIds)
      : Promise.resolve({ data: [] }),
    offerIds.length ? service.from("forum_job_offer").select("id, slug, title").in("id", offerIds) : Promise.resolve({ data: [] }),
  ]);
  const postBy = new Map(((posts ?? []) as unknown as { id: string; position: number; body_text: string; topic: { slug: string; title: string; category: { slug: string } | null } | null }[]).map((p) => [p.id, p]));
  const offerBy = new Map(((offers ?? []) as { id: string; slug: string; title: string }[]).map((o) => [o.id, o]));
  return rows.map((r) => {
    if (r.kind === "post") {
      const p = postBy.get(r.ref_id);
      return {
        kind: "post" as const,
        refId: r.ref_id,
        verdict: r.verdict,
        reason: r.reason,
        action: r.action,
        createdAt: r.created_at,
        label: p ? `${p.topic?.title ?? "Sujet"} — « ${clip(p.body_text, 90)} »` : "Message supprimé",
        href: p?.topic?.category ? topicPath(p.topic.category.slug, p.topic.slug, pageOf(p.position, POSTS_PER_PAGE), p.id) : null,
      };
    }
    const o = offerBy.get(r.ref_id);
    return {
      kind: "offer" as const,
      refId: r.ref_id,
      verdict: r.verdict,
      reason: r.reason,
      action: r.action,
      createdAt: r.created_at,
      label: o ? `Offre : ${o.title}` : "Offre supprimée",
      href: o ? offerPath(o.slug) : null,
    };
  });
}
