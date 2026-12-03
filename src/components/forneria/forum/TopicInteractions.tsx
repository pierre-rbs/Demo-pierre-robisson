"use client";
/**
 * Forneria — l'état partagé d'une page de sujet, côté navigateur. Le sujet
 * lui-même est rendu serveur (ISR) ; ce composant enveloppe les messages et
 * le composeur pour que « Répondre » sur un message vise le composeur du bas,
 * que « Citer » y colle la citation, et que les cœurs partagent une seule
 * lecture des likes du membre.
 */
import * as React from "react";
import { createClient } from "@/lib/supabase/client";
import { toggleForumLike } from "@/lib/forneria/actions/forum";
import type { ForumComposerHandle } from "./ForumComposer";
import { useForumGuard } from "./forumClient";
import { useForumSession } from "./useForumSession";

export type ReplyTarget = { postId: string; username: string };

type ComposerCtx = {
  replyTo: ReplyTarget | null;
  setReplyTo: (t: ReplyTarget | null) => void;
  requestReply: (t: ReplyTarget) => void;
  requestQuote: (html: string, t: ReplyTarget) => void;
  /** Le composeur monté se déclare ; il reçoit alors la citation en attente. */
  register: (handle: ForumComposerHandle | null) => void;
};

type LikeCtx = {
  isLiked: (postId: string) => boolean;
  count: (postId: string, fallback: number) => number;
  toggle: (postId: string, fallback: number) => Promise<void>;
};

const ComposerContext = React.createContext<ComposerCtx | null>(null);
const LikeContext = React.createContext<LikeCtx | null>(null);

export const COMPOSER_ANCHOR = "repondre";

export function useComposer(): ComposerCtx | null {
  return React.useContext(ComposerContext);
}

export function useLikes(): LikeCtx | null {
  return React.useContext(LikeContext);
}

function scrollToComposer() {
  document.getElementById(COMPOSER_ANCHOR)?.scrollIntoView({ behavior: "smooth", block: "start" });
}

export function TopicInteractions({ postIds, children }: { postIds: string[]; children: React.ReactNode }) {
  const session = useForumSession();
  const { fail, gate } = useForumGuard();

  /* ---- composeur ---- */
  const [replyTo, setReplyTo] = React.useState<ReplyTarget | null>(null);
  const handleRef = React.useRef<ForumComposerHandle | null>(null);
  const pendingQuote = React.useRef<string | null>(null);

  // Les méthodes ne dépendent que de refs et de setReplyTo (stable) : leur
  // identité ne bouge jamais, ReplyBox peut s'y accrocher sans se désinscrire
  // à chaque changement de cible.
  const methods = React.useMemo<Omit<ComposerCtx, "replyTo">>(
    () => ({
      setReplyTo,
      requestReply: (t) => {
        setReplyTo(t);
        scrollToComposer();
        window.setTimeout(() => handleRef.current?.focus(), 350);
      },
      requestQuote: (html, t) => {
        setReplyTo(t);
        if (handleRef.current) handleRef.current.insertHtml(html);
        else pendingQuote.current = html;
        scrollToComposer();
      },
      register: (handle) => {
        handleRef.current = handle;
        if (handle && pendingQuote.current) {
          handle.insertHtml(pendingQuote.current);
          pendingQuote.current = null;
        }
      },
    }),
    [],
  );
  const composer = React.useMemo<ComposerCtx>(() => ({ ...methods, replyTo }), [methods, replyTo]);

  /* ---- likes ---- */
  const [likes, setLikes] = React.useState<Record<string, { liked: boolean; count?: number }>>({});
  const idsKey = postIds.join(",");
  const memberId = session.status === "member" ? session.member.id : null;

  React.useEffect(() => {
    if (!memberId || !idsKey) return;
    let cancelled = false;
    const ids = idsKey.split(",");
    createClient()
      .from("forum_post_like")
      .select("post_id")
      .eq("member_id", memberId)
      .in("post_id", ids)
      .then(({ data }) => {
        if (cancelled || !data) return;
        setLikes((prev) => {
          const next = { ...prev };
          for (const row of data) next[row.post_id] = { ...next[row.post_id], liked: true };
          return next;
        });
      });
    return () => {
      cancelled = true;
    };
  }, [memberId, idsKey]);

  const likeCtx: LikeCtx = {
    isLiked: (id) => likes[id]?.liked ?? false,
    count: (id, fallback) => likes[id]?.count ?? fallback,
    toggle: async (id, fallback) => {
      if (!gate(session)) return;
      const before = likes[id] ?? { liked: false, count: fallback };
      const liked = !before.liked;
      const count = Math.max(0, (before.count ?? fallback) + (liked ? 1 : -1));
      setLikes((prev) => ({ ...prev, [id]: { liked, count } }));
      const res = await toggleForumLike(id);
      if (!res.ok) {
        setLikes((prev) => ({ ...prev, [id]: before }));
        fail(res);
        return;
      }
      setLikes((prev) => ({ ...prev, [id]: { liked: res.liked, count: res.count } }));
    },
  };

  return (
    <ComposerContext.Provider value={composer}>
      <LikeContext.Provider value={likeCtx}>{children}</LikeContext.Provider>
    </ComposerContext.Provider>
  );
}
