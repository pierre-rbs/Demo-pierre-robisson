import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { findValidStaffInvite } from "@/lib/forneria/staff";
import { JoinStaffClient, type JoinState } from "@/components/forneria/rejoindre/JoinStaffClient";

export const metadata = { title: "Rejoindre l'équipe", robots: { index: false, follow: false } };

/**
 * Page publique du lien envoyé au salarié : valide le token, puis propose
 * d'ouvrir l'accès — connexion/inscription si besoin, le claim différé du
 * dashboard servant de filet de sécurité.
 *
 * Volontairement hors des routes protégées du middleware : c'est justement la
 * page qu'ouvre quelqu'un qui n'a pas encore de compte.
 */
export default async function RejoindrePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const invite = await findValidStaffInvite(token);
  if (!invite) {
    return <JoinStaffClient token={token} pizzeriaName={null} sections={[]} state="invalid" />;
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  let state: JoinState = "not_logged_in";
  if (user) {
    if (invite.ownerId === user.id) {
      state = "already_owner";
    } else {
      const { count } = await createServiceClient()
        .from("pizzeria")
        .select("id", { count: "exact", head: true })
        .eq("owner_id", user.id);
      state = (count ?? 0) > 0 ? "has_pizzeria" : "can_join";
    }
  }
  return <JoinStaffClient token={token} pizzeriaName={invite.pizzeriaName} sections={invite.sections} state={state} />;
}
