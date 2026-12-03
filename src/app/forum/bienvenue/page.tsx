import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/supabase/server";
import { getMemberByUserId } from "@/lib/forneria/forum";
import { ensureUniqueUsername } from "@/lib/forneria/forum-store";
import { safeRelativePath, suggestUsername } from "@/lib/forneria/forum-username";
import { PseudoForm } from "@/components/forneria/forum/PseudoForm";

export const dynamic = "force-dynamic";
export const metadata = { title: "Bienvenue sur le forum", robots: { index: false, follow: false } };

/**
 * Le sas entre le compte Supabase et le forum : un compte sans pseudo choisit
 * le sien ici ; un membre qui a déjà le sien passe tout droit vers la page
 * visée (`next`, borné au site). Sans session, on va se connecter en gardant
 * `next` : la connexion du forum revient toujours par ici.
 */
export default async function ForumWelcomePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const rawNext = Array.isArray(params.next) ? params.next[0] : params.next;
  const next = safeRelativePath(rawNext) ?? "/forum";

  const user = await getSessionUser();
  if (!user) redirect(`/forum/connexion?redirectTo=${encodeURIComponent(next)}`);

  const member = await getMemberByUserId(user.id);
  if (member) redirect(next);

  const suggestion = await ensureUniqueUsername(suggestUsername(user.email ?? "pizzaiolo"));

  return (
    <div style={{ maxWidth: 480, margin: "48px auto", padding: "0 20px" }}>
      <div style={{ background: "var(--surface-card)", border: "1px solid var(--border-hair)", borderRadius: "var(--radius-md)", boxShadow: "var(--shadow-sm)", padding: "clamp(24px,4vw,32px)" }}>
        <h1 style={{ margin: "0 0 6px", fontFamily: "var(--font-display)", textTransform: "uppercase", fontSize: 26, color: "var(--ink-900)" }}>
          Choisis ton pseudo
        </h1>
        <p style={{ margin: "0 0 22px", fontFamily: "var(--font-text)", fontSize: 14.5, color: "var(--text-muted)" }}>
          C&apos;est le nom que les autres pizzaiolos verront. Tu pourras compléter ton profil (ville, pizzeria) plus tard.
        </p>
        <PseudoForm suggestion={suggestion} next={next} />
      </div>
    </div>
  );
}
