"use client";
/**
 * Forneria — le pied d'un message et ce qu'on peut lui faire : aimer,
 * répondre, citer, signaler ; marquer comme réponse (auteur du sujet) ;
 * modifier dans les 30 minutes et supprimer (son propre message).
 *
 * Le corps du message est rendu SERVEUR et passé en `children` : ce composant
 * ne le remplace par le composeur d'édition que le temps de la retouche.
 * Tout ce qui dépend de la session n'apparaît qu'après son chargement, pour
 * que le HTML initial soit le même pour tout le monde (pas de désaccord
 * d'hydratation, pas de saut).
 */
import * as React from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Flag, Heart, Pencil, Quote, Reply, Trash2 } from "lucide-react";
import toast from "react-hot-toast";
import { acceptForumAnswer, deleteForumPost, editForumPost } from "@/lib/forneria/actions/forum";
import { quoteHtml } from "@/lib/forneria/forum-html";
import { ForumComposer } from "./ForumComposer";
import { ReportDialog } from "./ReportDialog";
import { useComposer, useLikes } from "./TopicInteractions";
import { useForumGuard } from "./forumClient";
import { fmtInt } from "./format";
import { useForumSession } from "./useForumSession";

const EDIT_WINDOW_MS = 30 * 60 * 1000;

export type PostActionsInput = {
  id: string;
  authorId: string | null;
  authorUsername: string;
  likesCount: number;
  position: number;
  createdAt: string;
  bodyText: string;
  bodyHtml: string;
  /** Le chemin du message (page + ancre), pour la citation. */
  permalink: string;
};

export function PostActions({
  post,
  topicId,
  topicAuthorId,
  topicAuthorUsername,
  isAccepted,
  isLocked,
  children,
}: {
  post: PostActionsInput;
  topicId: string;
  topicAuthorId: string;
  topicAuthorUsername: string;
  isAccepted: boolean;
  isLocked: boolean;
  children: React.ReactNode;
}) {
  const session = useForumSession();
  const { fail, gate } = useForumGuard();
  const router = useRouter();
  const composer = useComposer();
  const likes = useLikes();
  const [editing, setEditing] = React.useState(false);
  const [reporting, setReporting] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [canEdit, setCanEdit] = React.useState(false);

  const member = session.status === "member" ? session.member : null;
  const own = !!member && member.id === post.authorId;
  const isTopicAuthor = !!member && member.id === topicAuthorId;
  const liked = likes?.isLiked(post.id) ?? false;
  const count = likes?.count(post.id, post.likesCount) ?? post.likesCount;

  // La fenêtre d'édition se calcule après montage : Date.now() au rendu
  // serveur et au rendu client ne diraient pas la même chose.
  React.useEffect(() => {
    if (!own) {
      setCanEdit(false);
      return;
    }
    const left = EDIT_WINDOW_MS - (Date.now() - new Date(post.createdAt).getTime());
    setCanEdit(left > 0);
    if (left <= 0) return;
    const t = window.setTimeout(() => setCanEdit(false), left);
    return () => window.clearTimeout(t);
  }, [own, post.createdAt]);

  const target = { postId: post.id, username: post.authorUsername };

  function onReply() {
    if (isLocked) return;
    if (!composer) return;
    composer.requestReply(target);
  }

  function onQuote() {
    if (isLocked || !composer) return;
    composer.requestQuote(quoteHtml({ username: post.authorUsername, href: post.permalink, text: post.bodyText }), target);
  }

  function onReport() {
    if (!gate(session)) return;
    setReporting(true);
  }

  async function onAccept() {
    if (!gate(session) || busy) return;
    setBusy(true);
    const res = await acceptForumAnswer(topicId, isAccepted ? null : post.id);
    setBusy(false);
    if (!res.ok) return fail(res);
    toast.success(isAccepted ? "Réponse retirée." : "Réponse marquée. Merci pour ceux qui passeront après.");
    router.refresh();
  }

  async function onDelete() {
    if (!gate(session) || busy) return;
    if (!window.confirm("Supprimer ce message ? Il disparaîtra du fil.")) return;
    setBusy(true);
    const res = await deleteForumPost(post.id);
    setBusy(false);
    if (!res.ok) return fail(res);
    toast.success("Message supprimé.");
    router.refresh();
  }

  async function onEditSubmit(html: string): Promise<boolean> {
    const res = await editForumPost(post.id, html);
    if (!res.ok) {
      fail(res);
      return false;
    }
    toast.success("Message modifié.");
    setEditing(false);
    router.refresh();
    return false; // on ne vide pas : le composeur disparaît de toute façon
  }

  return (
    <>
      {editing ? (
        <ForumComposer
          placeholder="Ton message…"
          submitLabel="Enregistrer"
          initialHtml={post.bodyHtml}
          autoFocus
          compact
          note={null}
          onCancel={() => setEditing(false)}
          onSubmit={onEditSubmit}
        />
      ) : (
        children
      )}
      <footer className="forum-post-actions">
        <button
          type="button"
          className={`forum-qbtn${liked ? " is-liked" : ""}`}
          aria-pressed={liked}
          aria-label={liked ? "Ne plus aimer" : "Aimer ce message"}
          onClick={() => likes?.toggle(post.id, post.likesCount)}
          disabled={!likes}
        >
          <Heart size={16} aria-hidden />
          {fmtInt(count)}
        </button>
        {!isLocked && (
          <>
            <button type="button" className="forum-qbtn" onClick={onReply}>
              <Reply size={16} aria-hidden />
              Répondre
            </button>
            <button type="button" className="forum-qbtn" onClick={onQuote}>
              <Quote size={16} aria-hidden />
              Citer
            </button>
          </>
        )}
        {!own && (
          <button type="button" className="forum-qbtn" onClick={onReport}>
            <Flag size={16} aria-hidden />
            Signaler
          </button>
        )}
        {own && canEdit && !editing && (
          <button type="button" className="forum-qbtn" onClick={() => setEditing(true)}>
            <Pencil size={16} aria-hidden />
            Modifier
          </button>
        )}
        {own && post.position > 0 && (
          <button type="button" className="forum-qbtn" onClick={onDelete} disabled={busy}>
            <Trash2 size={16} aria-hidden />
            Supprimer
          </button>
        )}
        {isTopicAuthor && post.position > 0 && !isLocked && (
          <button
            type="button"
            className="forum-qbtn"
            onClick={onAccept}
            disabled={busy}
            style={isAccepted ? undefined : { color: "var(--basil-600)" }}
          >
            <CheckCircle2 size={16} aria-hidden />
            {isAccepted ? "Retirer la réponse" : "Marquer comme réponse"}
          </button>
        )}
        {isAccepted && !isTopicAuthor && (
          <span style={{ marginLeft: "auto", fontSize: 12.5, color: "var(--basil-600)" }}>Marquée par {topicAuthorUsername}</span>
        )}
      </footer>
      {reporting && <ReportDialog postId={post.id} onClose={() => setReporting(false)} />}
    </>
  );
}
