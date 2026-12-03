"use client";
/**
 * Forneria — « Suivre » un sujet (un email à chaque réponse, désinscription
 * en un clic). Visiteur : le bouton mène à la connexion ; membre : on lit sa
 * ligne forum_topic_follow (RLS : les siennes seulement) puis on bascule.
 */
import * as React from "react";
import Link from "next/link";
import { Bell, BellOff } from "lucide-react";
import toast from "react-hot-toast";
import { createClient } from "@/lib/supabase/client";
import { followForumTopic, unfollowForumTopic } from "@/lib/forneria/actions/forum";
import { useForumGuard } from "./forumClient";
import { withRedirect } from "./format";
import { useForumSession } from "./useForumSession";

export function FollowButton({ topicId, topicPath }: { topicId: string; topicPath: string }) {
  const session = useForumSession();
  const { fail } = useForumGuard();
  const [following, setFollowing] = React.useState<boolean | null>(null);
  const [busy, setBusy] = React.useState(false);
  const memberId = session.status === "member" ? session.member.id : null;

  React.useEffect(() => {
    if (!memberId) return;
    let cancelled = false;
    createClient()
      .from("forum_topic_follow")
      .select("topic_id")
      .eq("member_id", memberId)
      .eq("topic_id", topicId)
      .maybeSingle()
      .then(({ data }) => {
        if (!cancelled) setFollowing(!!data);
      });
    return () => {
      cancelled = true;
    };
  }, [memberId, topicId]);

  async function toggle() {
    if (busy || following === null) return;
    setBusy(true);
    const next = !following;
    setFollowing(next);
    const res = next ? await followForumTopic(topicId) : await unfollowForumTopic(topicId);
    setBusy(false);
    if (!res.ok) {
      setFollowing(!next);
      fail(res);
      return;
    }
    toast.success(next ? "Tu suis ce sujet : un email à chaque réponse." : "Tu ne suis plus ce sujet.");
  }

  if (session.status === "anon" || session.status === "loading") {
    return (
      <Link href={withRedirect("/forum/connexion", "redirectTo", topicPath)} className="forum-btn forum-btn--ghost">
        <Bell size={16} aria-hidden />
        Suivre
      </Link>
    );
  }
  if (session.status === "needs_member") {
    return (
      <Link href={withRedirect("/forum/bienvenue", "next", topicPath)} className="forum-btn forum-btn--ghost">
        <Bell size={16} aria-hidden />
        Suivre
      </Link>
    );
  }
  return (
    <button type="button" className="forum-btn forum-btn--ghost" onClick={toggle} disabled={busy || following === null} aria-pressed={!!following}>
      {following ? <BellOff size={16} aria-hidden /> : <Bell size={16} aria-hidden />}
      {following ? "Suivi" : "Suivre"}
    </button>
  );
}
