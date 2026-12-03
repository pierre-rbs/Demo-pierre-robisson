import { requireSection } from "@/lib/forneria/section-gate";
import { getSessionUser } from "@/lib/supabase/server";
import { getMemberByUserId } from "@/lib/forneria/forum";
import { listApplicationsForMember, listOffersForMember } from "@/lib/forneria/forum-jobs";
import { prefillFromPizzeriaId } from "@/lib/forneria/forum-jobs-store";
import { RecruterClient } from "@/components/forneria/dashboard/RecruterClient";

/**
 * Forneria — « Recruter » : les offres d'emploi de la pizzeria, publiées sur
 * forneria.fr/forum/emploi, et les candidatures reçues, sans quitter le
 * back-office. Les offres appartiennent à la fiche forum du compte connecté
 * (créée au nom de la pizzeria à la première publication) ; le formulaire est
 * pré-rempli depuis la pizzeria ACTIVE.
 */
export const dynamic = "force-dynamic";

export default async function DashRecruterPage() {
  const { config } = await requireSection("recruter");
  const user = await getSessionUser();
  const member = user ? await getMemberByUserId(user.id) : null;
  const [offers, applications, prefill] = await Promise.all([
    member ? listOffersForMember(member.id) : Promise.resolve([]),
    member ? listApplicationsForMember(member.id) : Promise.resolve({}),
    prefillFromPizzeriaId(config.id),
  ]);
  return <RecruterClient pizzeriaName={config.name} offers={offers} applications={applications} prefill={prefill} />;
}
