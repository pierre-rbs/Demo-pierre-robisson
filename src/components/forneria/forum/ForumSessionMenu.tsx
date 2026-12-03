"use client";
/**
 * Forneria — le coin droit de l'en-tête du forum. Visiteur (et pendant le
 * chargement, pour ne rien faire sauter) : « Se connecter » + « Poser une
 * question ». Connecté sans pseudo : « Choisir mon pseudo ». Membre : le
 * bouton « Poser une question » et son avatar, qui ouvre un petit menu.
 */
import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { MemberAvatar } from "./MemberAvatar";
import { memberName } from "./format";
import { resetForumSession, useForumSession } from "./useForumSession";

export function ForumSessionMenu() {
  const session = useForumSession();
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const wrapRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  async function signOut() {
    setOpen(false);
    await createClient().auth.signOut();
    resetForumSession();
    router.push("/forum");
    router.refresh();
  }

  const ask = (
    <Link href="/forum/nouveau" className="forum-btn forum-btn--primary">
      Poser une question
    </Link>
  );

  if (session.status === "member") {
    const member = session.member;
    return (
      <div className="forum-hdr-right">
        {ask}
        <div ref={wrapRef} style={{ position: "relative" }}>
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-haspopup="menu"
            aria-expanded={open}
            aria-label={`Menu de ${memberName(member)}`}
            style={{ background: "none", border: 0, padding: 2, borderRadius: "50%", cursor: "pointer", display: "inline-flex" }}
          >
            <MemberAvatar member={member} size={34} />
          </button>
          {open && (
            <div role="menu" className="forum-menu">
              <span style={{ padding: "6px 10px 8px", fontFamily: "var(--font-text)", fontSize: 12.5, color: "var(--stone-500)", borderBottom: "1px solid var(--stone-100)", marginBottom: 4 }}>
                @{member.username}
              </span>
              <Link href="/forum/profil" role="menuitem" onClick={() => setOpen(false)}>
                Mon profil
              </Link>
              <Link href="/forum/emploi/mes-annonces" role="menuitem" onClick={() => setOpen(false)}>
                Mes annonces
              </Link>
              <button type="button" role="menuitem" onClick={signOut}>
                Se déconnecter
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }

  if (session.status === "needs_member") {
    return (
      <div className="forum-hdr-right">
        <Link href="/forum/bienvenue" className="forum-btn forum-btn--primary">
          Choisir mon pseudo
        </Link>
      </div>
    );
  }

  return (
    <div className="forum-hdr-right">
      <Link href="/forum/connexion" className="forum-btn forum-btn--ghost forum-hide-mobile">
        Se connecter
      </Link>
      {ask}
    </div>
  );
}
