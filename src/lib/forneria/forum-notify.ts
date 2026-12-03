import "server-only";
/**
 * Forneria — « quelqu'un a répondu à ton sujet ». Un email par membre qui suit
 * le sujet (auto-suivi à l'ouverture et à chaque réponse), au plus un toutes
 * les deux heures par sujet (notified_at), jamais à l'auteur de la réponse,
 * jamais à un membre qui a coupé les notifications. Passe par email_outbox
 * comme tout le reste : rien n'est envoyé en direct.
 */
import { createServiceClient } from "@/lib/supabase/service";
import { sendEmail, forumReplyEmail } from "./integrations/email";
import { platformBaseUrl } from "./public-url";
import { forumExcerpt } from "./forum-html";
import { POSTS_PER_PAGE, pageOf, topicPath } from "./forum-content";

const RENOTIFY_AFTER_MS = 2 * 60 * 60 * 1000;

type FollowerRow = {
  member_id: string;
  notified_at: string | null;
  member: {
    id: string;
    user_id: string | null;
    is_banned: boolean;
    username: string;
    private: { notify_replies: boolean; unsubscribe_token: string } | null;
  } | null;
};

export async function notifyTopicFollowers(postId: string): Promise<{ sent: number }> {
  const svc = createServiceClient();
  const { data: post } = await svc
    .from("forum_post")
    .select("id, topic_id, author_id, body_text, position, status")
    .eq("id", postId)
    .maybeSingle();
  if (!post || post.status !== "visible" || post.position === 0) return { sent: 0 };

  const { data: topicRaw } = await svc
    .from("forum_topic")
    .select("id, slug, title, status, category:forum_category!forum_topic_category_id_fkey(slug)")
    .eq("id", post.topic_id)
    .maybeSingle();
  const topic = topicRaw as unknown as { id: string; slug: string; title: string; status: string; category: { slug: string } | null } | null;
  if (!topic || topic.status !== "visible" || !topic.category) return { sent: 0 };

  const { data: author } = await svc
    .from("forum_member")
    .select("username, display_name")
    .eq("id", post.author_id)
    .maybeSingle();

  const cutoff = new Date(Date.now() - RENOTIFY_AFTER_MS).toISOString();
  const { data: followsRaw } = await svc
    .from("forum_topic_follow")
    .select(
      "member_id, notified_at, member:forum_member!forum_topic_follow_member_id_fkey(id, user_id, is_banned, username, private:forum_member_private(notify_replies, unsubscribe_token))",
    )
    .eq("topic_id", topic.id)
    .neq("member_id", post.author_id)
    .or(`notified_at.is.null,notified_at.lt.${cutoff}`);
  const follows = ((followsRaw ?? []) as unknown as FollowerRow[]).filter(
    (f) => f.member && f.member.user_id && !f.member.is_banned && f.member.private?.notify_replies !== false,
  );
  if (!follows.length) return { sent: 0 };

  const userIds = follows.map((f) => f.member!.user_id!) as string[];
  const { data: profiles } = await svc.from("profiles").select("id, email").in("id", userIds);
  const emailByUser = new Map((profiles ?? []).map((p) => [p.id, p.email]));

  const base = platformBaseUrl();
  const page = pageOf(post.position, POSTS_PER_PAGE);
  const url = `${base}${topicPath(topic.category.slug, topic.slug, page, post.id)}`;
  const authorName = author?.display_name || author?.username || "Un membre";
  const excerpt = forumExcerpt(post.body_text, 240);

  let sent = 0;
  for (const follow of follows) {
    const to = emailByUser.get(follow.member!.user_id!);
    const token = follow.member!.private?.unsubscribe_token;
    if (!to || !token) continue;
    const res = await sendEmail({
      to,
      ...forumReplyEmail({
        topicTitle: topic.title,
        authorName,
        excerpt,
        url,
        unfollowUrl: `${base}/api/forum/unsubscribe?token=${token}&topic=${topic.id}`,
        unsubscribeUrl: `${base}/api/forum/unsubscribe?token=${token}`,
      }),
    });
    if (res.ok) {
      sent++;
      await svc
        .from("forum_topic_follow")
        .update({ notified_at: new Date().toISOString() })
        .eq("topic_id", topic.id)
        .eq("member_id", follow.member_id);
    }
  }
  return { sent };
}
