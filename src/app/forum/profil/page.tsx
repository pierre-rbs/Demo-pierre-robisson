import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/supabase/server";
import { getMemberByUserId, getMemberNotifications } from "@/lib/forneria/forum";
import { ProfileForm } from "@/components/forneria/forum/ProfileForm";

export const dynamic = "force-dynamic";
export const metadata = { title: "Mon profil", robots: { index: false, follow: false } };

/**
 * La fiche du membre connecté. Sans session : se connecter et revenir ici ;
 * avec session mais sans pseudo : d'abord /forum/bienvenue, qui revient ici.
 */
export default async function ForumProfilePage() {
  const user = await getSessionUser();
  if (!user) redirect(`/forum/connexion?redirectTo=${encodeURIComponent("/forum/profil")}`);

  const member = await getMemberByUserId(user.id);
  if (!member) redirect(`/forum/bienvenue?next=${encodeURIComponent("/forum/profil")}`);

  const notify = await getMemberNotifications(member.id);

  return (
    <div style={{ maxWidth: 640, margin: "48px auto", padding: "0 20px" }}>
      <div style={{ background: "var(--surface-card)", border: "1px solid var(--border-hair)", borderRadius: "var(--radius-md)", boxShadow: "var(--shadow-sm)", padding: "clamp(24px,4vw,32px)" }}>
        <h1 style={{ margin: "0 0 6px", fontFamily: "var(--font-display)", textTransform: "uppercase", fontSize: 26, color: "var(--ink-900)" }}>
          Mon profil
        </h1>
        <ProfileForm member={member} notify={notify} />
      </div>
    </div>
  );
}
