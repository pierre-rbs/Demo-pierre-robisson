"use client";
/**
 * Forneria — ce que tous les îlots du forum font pareil : réagir à un refus
 * d'action (pas connecté → connexion, sans pseudo → bienvenue, banni ou autre
 * → toast) et vérifier la session avant un geste qui écrit.
 */
import { usePathname, useRouter } from "next/navigation";
import toast from "react-hot-toast";
import type { ForumFail } from "@/lib/forneria/forum-store";
import type { ForumSession } from "./useForumSession";

export type MemberSession = Extract<ForumSession, { status: "member" }>;

export function useForumGuard() {
  const router = useRouter();
  const pathname = usePathname() || "/forum";
  const goLogin = () => router.push(`/forum/connexion?redirectTo=${encodeURIComponent(pathname)}`);
  const goWelcome = () => router.push(`/forum/bienvenue?next=${encodeURIComponent(pathname)}`);

  /** Un refus d'action serveur, traduit en geste d'interface. */
  const fail = (res: ForumFail) => {
    if (res.code === "needs_login") goLogin();
    else if (res.code === "needs_member") goWelcome();
    else toast.error(res.error);
  };

  /** Vrai si la session est membre ; sinon envoie où il faut (ou attend). */
  const gate = (session: ForumSession): session is MemberSession => {
    if (session.status === "member") return true;
    if (session.status === "anon") goLogin();
    else if (session.status === "needs_member") goWelcome();
    return false;
  };

  return { fail, gate, goLogin, goWelcome, pathname, router };
}
