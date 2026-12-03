"use client";
/**
 * Forneria — le bas d'un sujet, selon qui regarde : le composeur pour un
 * membre, l'invitation à créer son compte pour un visiteur, « choisis ton
 * pseudo » pour un compte sans fiche, « ce sujet est fermé » quand il l'est.
 * Porte l'ancre #repondre visée par les boutons « Répondre ».
 */
import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { X } from "lucide-react";
import toast from "react-hot-toast";
import { createForumReply } from "@/lib/forneria/actions/forum";
import { ForumComposer, type ForumComposerHandle } from "./ForumComposer";
import { COMPOSER_ANCHOR, useComposer } from "./TopicInteractions";
import { useForumGuard } from "./forumClient";
import { withRedirect } from "./format";
import { useForumSession } from "./useForumSession";

export function ReplyBox({ topicId, topicPath, locked }: { topicId: string; topicPath: string; locked: boolean }) {
  const session = useForumSession();
  const composer = useComposer();
  const { fail } = useForumGuard();
  const router = useRouter();

  const register = composer?.register;
  const onReady = React.useCallback((handle: ForumComposerHandle) => register?.(handle), [register]);
  React.useEffect(() => () => register?.(null), [register]);

  async function submit(html: string): Promise<boolean> {
    const res = await createForumReply({ topicId, html, replyToPostId: composer?.replyTo?.postId ?? null });
    if (!res.ok) {
      fail(res);
      return false;
    }
    composer?.setReplyTo(null);
    toast.success("Réponse publiée.");
    router.push(res.path);
    router.refresh();
    return true;
  }

  if (locked) {
    return (
      <div id={COMPOSER_ANCHOR} className="forum-nudge" style={{ marginTop: 24, justifyContent: "center", textAlign: "center" }}>
        <p style={{ margin: 0, fontSize: 15, color: "var(--ink-700)" }}>
          Ce sujet est fermé. Il se lit, il ne se continue plus — ouvre un nouveau sujet si la question revient.
        </p>
      </div>
    );
  }

  if (session.status === "anon") {
    return (
      <div id={COMPOSER_ANCHOR} className="forum-nudge" style={{ marginTop: 24 }}>
        <div style={{ flex: 1, minWidth: 240 }}>
          <h2 style={{ margin: "0 0 6px", fontFamily: "var(--font-display)", fontWeight: 500, fontSize: 20, lineHeight: 1.2, color: "var(--ink-900)" }}>
            Pour répondre, crée ton compte en 30 secondes
          </h2>
          <p style={{ margin: 0, fontSize: 15, color: "var(--ink-700)" }}>Un mail, un mot de passe, c&apos;est tout. Gratuit, sans pub.</p>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <Link href={withRedirect("/forum/inscription", "redirectTo", topicPath)} className="forum-btn forum-btn--primary">
            Créer mon compte
          </Link>
          <Link href={withRedirect("/forum/connexion", "redirectTo", topicPath)} className="forum-btn forum-btn--ghost">
            Se connecter
          </Link>
        </div>
      </div>
    );
  }

  if (session.status === "needs_member") {
    return (
      <div id={COMPOSER_ANCHOR} className="forum-nudge" style={{ marginTop: 24 }}>
        <div style={{ flex: 1, minWidth: 240 }}>
          <h2 style={{ margin: "0 0 6px", fontFamily: "var(--font-display)", fontWeight: 500, fontSize: 20, lineHeight: 1.2, color: "var(--ink-900)" }}>
            Choisis ton pseudo pour répondre
          </h2>
          <p style={{ margin: 0, fontSize: 15, color: "var(--ink-700)" }}>C&apos;est le nom que les autres verront au comptoir. Dix secondes.</p>
        </div>
        <Link href={withRedirect("/forum/bienvenue", "next", topicPath)} className="forum-btn forum-btn--primary">
          Choisir mon pseudo
        </Link>
      </div>
    );
  }

  if (session.status === "loading") {
    // Même hauteur que le composeur, sans l'éditeur : rien ne saute quand la
    // session arrive, et un visiteur ne charge pas TipTap pour rien.
    return (
      <div
        id={COMPOSER_ANCHOR}
        className="forum-card"
        style={{ marginTop: 24, minHeight: 190, display: "flex", alignItems: "center", justifyContent: "center" }}
        aria-busy
      >
        <span style={{ fontSize: 14, color: "var(--stone-400)" }}>Un instant, on prépare ta zone de réponse…</span>
      </div>
    );
  }

  const replyTo = composer?.replyTo ?? null;
  return (
    <div id={COMPOSER_ANCHOR} style={{ marginTop: 24, scrollMarginTop: 16 }}>
      <ForumComposer
        placeholder="Ta réponse…"
        submitLabel="Publier ma réponse"
        onSubmit={submit}
        onReady={onReady}
        header={
          replyTo ? (
            <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 12px", background: "var(--cream-100)", borderBottom: "1px solid var(--stone-100)", fontSize: 13, color: "var(--stone-600)" }}>
              En réponse à <b style={{ color: "var(--ink-800)" }}>@{replyTo.username}</b>
              <button
                type="button"
                onClick={() => composer?.setReplyTo(null)}
                aria-label="Ne plus répondre à ce message"
                style={{ marginLeft: "auto", background: "none", border: 0, cursor: "pointer", color: "var(--stone-500)", display: "inline-flex", padding: 2 }}
              >
                <X size={14} />
              </button>
            </div>
          ) : null
        }
      />
    </div>
  );
}
