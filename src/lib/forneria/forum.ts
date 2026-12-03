import "server-only";
/**
 * Forneria — lectures du forum. Tout passe par le service role : les pages
 * publiques sont ISR (aucun cookie lu, donc statiques), et ce sont les
 * policies de PostgREST qui gardent le navigateur, pas ce module. Les
 * fonctions « admin » ne filtrent pas sur le statut et ne doivent être
 * appelées QU'APRÈS un gate isPlatformAdmin — même posture que blog.ts.
 *
 * Les jointures PostgREST sont typées à la main (cast) : forum_topic et
 * forum_post pointent deux fois vers forum_member (auteur / dernier auteur,
 * auteur / modérateur), d'où les indices `!forum_…_fkey` sur chaque embed.
 */
import { createServiceClient } from "@/lib/supabase/service";
import type { Database } from "@/types/supabase";
import { POSTS_PER_PAGE, SEARCH_PER_PAGE, TOPICS_PER_PAGE } from "./forum-content";

type Tables = Database["public"]["Tables"];
export type ForumCategoryRow = Tables["forum_category"]["Row"];
export type ForumTopicRow = Tables["forum_topic"]["Row"];
export type ForumPostRow = Tables["forum_post"]["Row"];
export type ForumMemberRow = Tables["forum_member"]["Row"];
export type ForumReportRow = Tables["forum_report"]["Row"];

export type MemberBrief = Pick<
  ForumMemberRow,
  "id" | "username" | "display_name" | "avatar_url" | "is_staff" | "pizzeria_name" | "city"
>;
export type MemberCard = MemberBrief & Pick<ForumMemberRow, "created_at" | "posts_count">;
export type CategoryBrief = Pick<ForumCategoryRow, "slug" | "name">;

export type TopicListItem = ForumTopicRow & {
  author: MemberBrief | null;
  last_poster: MemberBrief | null;
  category: CategoryBrief | null;
};

export type PostItem = ForumPostRow & {
  author: MemberCard | null;
  reply_to: { id: string; body_text: string; author: Pick<ForumMemberRow, "username" | "display_name"> | null } | null;
};

const MEMBER_BRIEF = "id, username, display_name, avatar_url, is_staff, pizzeria_name, city";
const TOPIC_SELECT =
  `*, author:forum_member!forum_topic_author_id_fkey(${MEMBER_BRIEF}), ` +
  `last_poster:forum_member!forum_topic_last_post_member_id_fkey(${MEMBER_BRIEF}), ` +
  `category:forum_category!forum_topic_category_id_fkey(slug, name)`;
const POST_SELECT =
  `*, author:forum_member!forum_post_author_id_fkey(${MEMBER_BRIEF}, created_at, posts_count), ` +
  // Auto-référence : PostgREST 14 refuse l'indice par nom de contrainte sur
  // forum_post → forum_post, et l'indice par colonne rend la mauvaise
  // direction (les réponses AU message). Embarquer par la colonne FK
  // elle-même donne le parent, en objet.
  `reply_to:reply_to_post_id(id, body_text, author:forum_member!forum_post_author_id_fkey(username, display_name))`;

/* ------------------------------------------------------------- Rubriques */

export async function listCategories(): Promise<ForumCategoryRow[]> {
  const service = createServiceClient();
  const { data } = await service.from("forum_category").select("*").order("position");
  return data ?? [];
}

export async function getCategoryBySlug(slug: string): Promise<ForumCategoryRow | null> {
  const service = createServiceClient();
  const { data } = await service.from("forum_category").select("*").eq("slug", slug).maybeSingle();
  return data ?? null;
}

/** Les trois derniers participants d'une rubrique (pile d'avatars des cartes). */
export async function listCategoryRecentMembers(): Promise<Record<string, MemberBrief[]>> {
  const service = createServiceClient();
  const { data } = await service
    .from("forum_topic")
    .select(`category_id, last_poster:forum_member!forum_topic_last_post_member_id_fkey(${MEMBER_BRIEF})`)
    .eq("status", "visible")
    .order("last_post_at", { ascending: false })
    .limit(200);
  const rows = (data ?? []) as unknown as { category_id: string; last_poster: MemberBrief | null }[];
  const out: Record<string, MemberBrief[]> = {};
  for (const row of rows) {
    if (!row.last_poster) continue;
    const list = (out[row.category_id] ??= []);
    if (list.length >= 3 || list.some((m) => m.id === row.last_poster!.id)) continue;
    list.push(row.last_poster);
  }
  return out;
}

/* ------------------------------------------------------------- Sujets */

export type TopicFilter = "recent" | "unanswered" | "solved";

export async function listTopics(
  categoryId: string,
  page = 1,
  filter: TopicFilter = "recent",
): Promise<{ topics: TopicListItem[]; total: number }> {
  const service = createServiceClient();
  const from = (Math.max(1, page) - 1) * TOPICS_PER_PAGE;
  let q = service
    .from("forum_topic")
    .select(TOPIC_SELECT, { count: "exact" })
    .eq("category_id", categoryId)
    .eq("status", "visible");
  if (filter === "unanswered") q = q.eq("replies_count", 0);
  if (filter === "solved") q = q.not("accepted_post_id", "is", null);
  const { data, count } = await q
    .order("is_pinned", { ascending: false })
    .order("last_post_at", { ascending: false })
    .range(from, from + TOPICS_PER_PAGE - 1);
  return { topics: (data ?? []) as unknown as TopicListItem[], total: count ?? 0 };
}

export async function listLatestTopics(limit = 10): Promise<TopicListItem[]> {
  const service = createServiceClient();
  const { data } = await service
    .from("forum_topic")
    .select(TOPIC_SELECT)
    .eq("status", "visible")
    .order("last_post_at", { ascending: false })
    .limit(limit);
  return (data ?? []) as unknown as TopicListItem[];
}

export async function listUnansweredTopics(limit = 6): Promise<TopicListItem[]> {
  const service = createServiceClient();
  const { data } = await service
    .from("forum_topic")
    .select(TOPIC_SELECT)
    .eq("status", "visible")
    .eq("replies_count", 0)
    .eq("is_pinned", false)
    .order("created_at", { ascending: false })
    .limit(limit);
  return (data ?? []) as unknown as TopicListItem[];
}

/** Un sujet par slug, quel que soit son statut : l'appelant décide du 404. */
export async function getTopicBySlug(slug: string): Promise<TopicListItem | null> {
  const service = createServiceClient();
  const { data } = await service.from("forum_topic").select(TOPIC_SELECT).eq("slug", slug).maybeSingle();
  return (data as unknown as TopicListItem | null) ?? null;
}

export async function listPosts(topicId: string, page = 1): Promise<{ posts: PostItem[]; total: number }> {
  const service = createServiceClient();
  const from = (Math.max(1, page) - 1) * POSTS_PER_PAGE;
  const { data, count } = await service
    .from("forum_post")
    .select(POST_SELECT, { count: "exact" })
    .eq("topic_id", topicId)
    .eq("status", "visible")
    .order("position")
    .range(from, from + POSTS_PER_PAGE - 1);
  return { posts: (data ?? []) as unknown as PostItem[], total: count ?? 0 };
}

export async function getOpeningPost(topicId: string): Promise<PostItem | null> {
  const service = createServiceClient();
  const { data } = await service
    .from("forum_post")
    .select(POST_SELECT)
    .eq("topic_id", topicId)
    .eq("position", 0)
    .maybeSingle();
  return (data as unknown as PostItem | null) ?? null;
}

export async function getPostById(postId: string): Promise<PostItem | null> {
  const service = createServiceClient();
  const { data } = await service.from("forum_post").select(POST_SELECT).eq("id", postId).maybeSingle();
  return (data as unknown as PostItem | null) ?? null;
}

export async function forumStats(): Promise<{ topics: number; posts: number; members: number }> {
  const service = createServiceClient();
  const [t, p, m] = await Promise.all([
    service.from("forum_topic").select("id", { count: "exact", head: true }).eq("status", "visible"),
    service.from("forum_post").select("id", { count: "exact", head: true }).eq("status", "visible").gt("position", 0),
    service.from("forum_member").select("id", { count: "exact", head: true }).not("user_id", "is", null).eq("is_banned", false),
  ]);
  return { topics: t.count ?? 0, posts: p.count ?? 0, members: m.count ?? 0 };
}

/* ------------------------------------------------------------- Recherche */

export type SearchHit = {
  topic: Pick<ForumTopicRow, "id" | "slug" | "title" | "replies_count" | "last_post_at" | "accepted_post_id"> & {
    category: CategoryBrief | null;
  };
  /** Extrait du message qui matche (ou de l'ouverture). */
  excerpt: string;
  postId: string | null;
};

/**
 * Recherche plein texte (config `french`, syntaxe websearch : guillemets, -mot).
 * Union des sujets dont le titre matche et des messages qui matchent, un
 * résultat par sujet, du plus récent au plus ancien.
 */
export async function searchForum(query: string, page = 1): Promise<{ hits: SearchHit[]; total: number }> {
  const q = query.trim().slice(0, 120);
  if (q.length < 2) return { hits: [], total: 0 };
  const service = createServiceClient();
  const topicSelect =
    "id, slug, title, replies_count, last_post_at, accepted_post_id, status, category:forum_category!forum_topic_category_id_fkey(slug, name)";
  const [topics, posts] = await Promise.all([
    service
      .from("forum_topic")
      .select(topicSelect)
      .eq("status", "visible")
      .textSearch("search", q, { type: "websearch", config: "french" })
      .order("last_post_at", { ascending: false })
      .limit(60),
    service
      .from("forum_post")
      .select(`id, body_text, topic:forum_topic!forum_post_topic_id_fkey(${topicSelect})`)
      .eq("status", "visible")
      .textSearch("search", q, { type: "websearch", config: "french" })
      .order("created_at", { ascending: false })
      .limit(60),
  ]);
  type TopicHit = SearchHit["topic"] & { status: string };
  const byTopic = new Map<string, SearchHit>();
  for (const t of (topics.data ?? []) as unknown as TopicHit[]) {
    byTopic.set(t.id, { topic: t, excerpt: "", postId: null });
  }
  for (const p of (posts.data ?? []) as unknown as { id: string; body_text: string; topic: TopicHit | null }[]) {
    if (!p.topic || p.topic.status !== "visible") continue;
    const existing = byTopic.get(p.topic.id);
    if (existing && existing.excerpt) continue;
    byTopic.set(p.topic.id, { topic: p.topic, excerpt: p.body_text.slice(0, 220), postId: p.id });
  }
  // Les sujets sans extrait (match sur le titre) reçoivent leur ouverture.
  const missing = [...byTopic.values()].filter((h) => !h.excerpt).map((h) => h.topic.id);
  if (missing.length) {
    const { data: openings } = await service
      .from("forum_post")
      .select("topic_id, body_text")
      .in("topic_id", missing)
      .eq("position", 0);
    for (const o of openings ?? []) {
      const hit = byTopic.get(o.topic_id);
      if (hit) hit.excerpt = o.body_text.slice(0, 220);
    }
  }
  const all = [...byTopic.values()].sort((a, b) => (a.topic.last_post_at < b.topic.last_post_at ? 1 : -1));
  const from = (Math.max(1, page) - 1) * SEARCH_PER_PAGE;
  return { hits: all.slice(from, from + SEARCH_PER_PAGE), total: all.length };
}

/* ------------------------------------------------------------- Membres */

export async function getMemberByUsername(username: string): Promise<ForumMemberRow | null> {
  const service = createServiceClient();
  const { data } = await service
    .from("forum_member")
    .select("*")
    .eq("username", username.trim().toLowerCase())
    .maybeSingle();
  return data ?? null;
}

export async function getMemberByUserId(userId: string): Promise<ForumMemberRow | null> {
  const service = createServiceClient();
  const { data } = await service.from("forum_member").select("*").eq("user_id", userId).maybeSingle();
  return data ?? null;
}

export async function getMemberNotifications(memberId: string): Promise<boolean> {
  const service = createServiceClient();
  const { data } = await service
    .from("forum_member_private")
    .select("notify_replies")
    .eq("member_id", memberId)
    .maybeSingle();
  return data?.notify_replies ?? true;
}

export async function listMemberTopics(memberId: string, limit = 20): Promise<TopicListItem[]> {
  const service = createServiceClient();
  const { data } = await service
    .from("forum_topic")
    .select(TOPIC_SELECT)
    .eq("author_id", memberId)
    .eq("status", "visible")
    .order("created_at", { ascending: false })
    .limit(limit);
  return (data ?? []) as unknown as TopicListItem[];
}

export type MemberPostItem = Pick<ForumPostRow, "id" | "body_text" | "created_at" | "position" | "likes_count"> & {
  topic: (Pick<ForumTopicRow, "id" | "slug" | "title" | "status"> & { category: CategoryBrief | null }) | null;
};

export async function listMemberPosts(memberId: string, limit = 20): Promise<MemberPostItem[]> {
  const service = createServiceClient();
  const { data } = await service
    .from("forum_post")
    .select(
      "id, body_text, created_at, position, likes_count, topic:forum_topic!forum_post_topic_id_fkey(id, slug, title, status, category:forum_category!forum_topic_category_id_fkey(slug, name))",
    )
    .eq("author_id", memberId)
    .eq("status", "visible")
    .gt("position", 0)
    .order("created_at", { ascending: false })
    .limit(limit);
  return ((data ?? []) as unknown as MemberPostItem[]).filter((p) => p.topic?.status === "visible");
}

export async function listRecentMembers(limit = 8): Promise<MemberBrief[]> {
  const service = createServiceClient();
  const { data } = await service
    .from("forum_member")
    .select(MEMBER_BRIEF)
    .not("user_id", "is", null)
    .eq("is_banned", false)
    .order("created_at", { ascending: false })
    .limit(limit);
  return (data ?? []) as MemberBrief[];
}

/* ------------------------------------------------------------- Pont blog */

export type BlogDiscussion = {
  topic: Pick<ForumTopicRow, "id" | "slug" | "replies_count">;
  categorySlug: string;
  latest: PostItem[];
};

export async function getBlogDiscussion(blogPostId: string): Promise<BlogDiscussion | null> {
  const service = createServiceClient();
  const { data } = await service
    .from("forum_topic")
    .select("id, slug, replies_count, status, category:forum_category!forum_topic_category_id_fkey(slug)")
    .eq("blog_post_id", blogPostId)
    .maybeSingle();
  const topic = data as unknown as {
    id: string;
    slug: string;
    replies_count: number;
    status: string;
    category: { slug: string } | null;
  } | null;
  if (!topic || topic.status !== "visible") return null;
  const { data: latest } = await service
    .from("forum_post")
    .select(POST_SELECT)
    .eq("topic_id", topic.id)
    .eq("status", "visible")
    .gt("position", 0)
    .order("created_at", { ascending: false })
    .limit(3);
  return {
    topic: { id: topic.id, slug: topic.slug, replies_count: topic.replies_count },
    categorySlug: topic.category?.slug ?? "le-blog-en-discussion",
    latest: (latest ?? []) as unknown as PostItem[],
  };
}

/* ------------------------------------------------------------- Admin (gate obligatoire en amont) */

export type ReportItem = ForumReportRow & {
  post: (Pick<ForumPostRow, "id" | "body_text" | "status" | "topic_id"> & {
    author: Pick<ForumMemberRow, "id" | "username" | "is_banned"> | null;
    topic: (Pick<ForumTopicRow, "slug" | "title"> & { category: CategoryBrief | null }) | null;
  }) | null;
  reporter: Pick<ForumMemberRow, "id" | "username"> | null;
};

export async function listReports(status: "open" | "resolved" | "dismissed" = "open", limit = 100): Promise<ReportItem[]> {
  const service = createServiceClient();
  const { data } = await service
    .from("forum_report")
    .select(
      "*, post:forum_post!forum_report_post_id_fkey(id, body_text, status, topic_id, author:forum_member!forum_post_author_id_fkey(id, username, is_banned), topic:forum_topic!forum_post_topic_id_fkey(slug, title, category:forum_category!forum_topic_category_id_fkey(slug, name))), reporter:forum_member!forum_report_reporter_id_fkey(id, username)",
    )
    .eq("status", status)
    .order("created_at", { ascending: false })
    .limit(limit);
  return (data ?? []) as unknown as ReportItem[];
}

export type AdminPostItem = Pick<ForumPostRow, "id" | "body_text" | "status" | "created_at" | "position" | "topic_id"> & {
  author: Pick<ForumMemberRow, "id" | "username" | "is_banned" | "is_staff"> | null;
  topic: (Pick<ForumTopicRow, "slug" | "title" | "status" | "is_locked" | "is_pinned"> & { category: CategoryBrief | null }) | null;
};

export async function listRecentPostsForAdmin(limit = 60): Promise<AdminPostItem[]> {
  const service = createServiceClient();
  const { data } = await service
    .from("forum_post")
    .select(
      "id, body_text, status, created_at, position, topic_id, author:forum_member!forum_post_author_id_fkey(id, username, is_banned, is_staff), topic:forum_topic!forum_post_topic_id_fkey(slug, title, status, is_locked, is_pinned, category:forum_category!forum_topic_category_id_fkey(slug, name))",
    )
    .order("created_at", { ascending: false })
    .limit(limit);
  return (data ?? []) as unknown as AdminPostItem[];
}

export async function listTopicsForAdmin(limit = 60): Promise<TopicListItem[]> {
  const service = createServiceClient();
  const { data } = await service
    .from("forum_topic")
    .select(TOPIC_SELECT)
    .order("last_post_at", { ascending: false })
    .limit(limit);
  return (data ?? []) as unknown as TopicListItem[];
}

export async function listMembersForAdmin(query = "", limit = 60): Promise<ForumMemberRow[]> {
  const service = createServiceClient();
  let q = service.from("forum_member").select("*").order("created_at", { ascending: false }).limit(limit);
  const needle = query.trim().toLowerCase().slice(0, 40);
  if (needle) q = q.ilike("username", `%${needle.replace(/[%_\\]/g, (c) => `\\${c}`)}%`);
  const { data } = await q;
  return data ?? [];
}
