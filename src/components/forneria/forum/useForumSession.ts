"use client";
/**
 * Forneria — qui est là, côté navigateur. Les pages du forum sont ISR (aucun
 * cookie lu au rendu) ; c'est ce hook qui, une fois la page affichée, demande
 * au client Supabase la session puis la fiche forum_member du compte.
 *
 * Quatre états : loading (on ne sait pas encore — l'interface rend l'état
 * visiteur, sans saut de mise en page), anon, needs_member (connecté mais
 * sans pseudo : direction /forum/bienvenue), member.
 *
 * Une seule lecture par chargement de page, partagée par tous les îlots via
 * un cache de module ; et la fiche membre trouvée est gardée en
 * sessionStorage (« forum:member ») pour les pages suivantes. On ne met JAMAIS
 * en cache l'absence de fiche : le pseudo se choisit sur une autre page, et
 * cette page-là ne connaît pas notre cache.
 */
import * as React from "react";
import { createClient } from "@/lib/supabase/client";
import type { Database } from "@/types/supabase";

export type ForumMemberRow = Database["public"]["Tables"]["forum_member"]["Row"];

export type ForumSession =
  | { status: "loading"; userId: null; member: null }
  | { status: "anon"; userId: null; member: null }
  | { status: "needs_member"; userId: string; member: null }
  | { status: "member"; userId: string; member: ForumMemberRow };

const LOADING: ForumSession = { status: "loading", userId: null, member: null };
const ANON: ForumSession = { status: "anon", userId: null, member: null };
const CACHE_KEY = "forum:member";

let current: ForumSession | null = null;
let inflight: Promise<ForumSession> | null = null;
const listeners = new Set<(s: ForumSession) => void>();

function readCache(): { userId: string; member: ForumMemberRow } | null {
  try {
    const raw = window.sessionStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { userId?: string; member?: ForumMemberRow };
    return parsed.userId && parsed.member ? { userId: parsed.userId, member: parsed.member } : null;
  } catch {
    return null;
  }
}

function writeCache(userId: string, member: ForumMemberRow) {
  try {
    window.sessionStorage.setItem(CACHE_KEY, JSON.stringify({ userId, member }));
  } catch {
    /* navigation privée, quota : on vivra sans cache */
  }
}

function clearCache() {
  try {
    window.sessionStorage.removeItem(CACHE_KEY);
  } catch {
    /* rien à faire */
  }
}

/** getSession() peut attendre un verrou d'onglet (navigator.locks) tenu par
 *  un autre onglet Forneria : au-delà de ce délai on tranche plutôt que de
 *  laisser le composeur en attente. */
const SESSION_TIMEOUT_MS = 6000;

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T | "timeout"> {
  return Promise.race([promise, new Promise<"timeout">((resolve) => setTimeout(() => resolve("timeout"), ms))]);
}

/** Le cookie de session Supabase (sb-<ref>-auth-token) : un indice, pas une
 *  preuve — assez pour ne pas prendre un membre connecté pour un visiteur
 *  quand la session tarde. */
function hasAuthCookie(): boolean {
  try {
    return /(?:^|;\s*)sb-[^=]*-auth-token/.test(document.cookie);
  } catch {
    return false;
  }
}

async function load(): Promise<ForumSession> {
  const supabase = createClient();
  const cached = readCache();
  const result = await withTimeout(supabase.auth.getSession(), SESSION_TIMEOUT_MS);
  if (result === "timeout") {
    // Session injoignable : la fiche en cache fait foi si elle existe ; sinon,
    // un cookie d'auth sans fiche connue = compte sans pseudo (le bouton
    // mène à /forum/bienvenue, qui saura) ; sinon visiteur.
    if (cached) return { status: "member", userId: cached.userId, member: cached.member };
    return hasAuthCookie() ? { status: "needs_member", userId: "", member: null } : ANON;
  }
  const user = result.data.session?.user;
  if (!user) {
    clearCache();
    return ANON;
  }
  if (cached && cached.userId === user.id) return { status: "member", userId: user.id, member: cached.member };
  const { data } = await supabase.from("forum_member").select("*").eq("user_id", user.id).maybeSingle();
  if (!data) return { status: "needs_member", userId: user.id, member: null };
  writeCache(user.id, data);
  return { status: "member", userId: user.id, member: data };
}

function publish(state: ForumSession) {
  current = state;
  listeners.forEach((l) => l(state));
}

function ensureLoaded() {
  if (current || inflight) return;
  // Fiche déjà connue dans cet onglet : le composeur s'affiche tout de suite,
  // la session le confirme (ou le contredit) juste après.
  const cached = readCache();
  if (cached) publish({ status: "member", userId: cached.userId, member: cached.member });
  inflight = load()
    .catch(() => ANON)
    .then((state) => {
      inflight = null;
      publish(state);
      return state;
    });
}

/** À appeler après une déconnexion ou un changement de fiche : on oublie tout
 *  et chaque îlot monté relit la session. */
export function resetForumSession() {
  clearCache();
  current = null;
  inflight = null;
  publish(LOADING);
  ensureLoaded();
}

export function useForumSession(): ForumSession {
  const [state, setState] = React.useState<ForumSession>(LOADING);
  React.useEffect(() => {
    listeners.add(setState);
    if (current) setState(current);
    else ensureLoaded();
    return () => {
      listeners.delete(setState);
    };
  }, []);
  return state;
}
