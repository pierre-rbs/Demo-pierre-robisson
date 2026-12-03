import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { findValidOwnerTransfer } from "@/lib/forneria/owner-transfer";
import { ClaimTransferClient, type ClaimState } from "@/components/forneria/reprise/ClaimTransferClient";

export const metadata = { title: "Reprendre le site", robots: { index: false, follow: false } };

/**
 * Page publique du lien envoyé au repreneur (vente du fonds de commerce) :
 * valide le token, puis propose de récupérer le site — connexion/inscription
 * si besoin, le claim différé du dashboard servant de filet de sécurité.
 */
export default async function ReprisePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const transfer = await findValidOwnerTransfer(token);
  if (!transfer) {
    return <ClaimTransferClient token={token} pizzeriaName={null} state="invalid" />;
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  let state: ClaimState = "not_logged_in";
  if (user) {
    if (user.id === transfer.fromOwnerId) {
      state = "is_seller";
    } else {
      const { count } = await createServiceClient()
        .from("pizzeria")
        .select("id", { count: "exact", head: true })
        .eq("owner_id", user.id);
      state = (count ?? 0) > 0 ? "has_pizzeria" : "can_claim";
    }
  }
  return <ClaimTransferClient token={token} pizzeriaName={transfer.pizzeria.name} state={state} />;
}
