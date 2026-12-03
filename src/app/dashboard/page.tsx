import { redirect } from "next/navigation";
import { getActivePizzeriaRow } from "@/lib/forneria/active-pizzeria";
import { landingPath } from "@/lib/forneria/sections";

/**
 * Porte d'entrée du back-office. Le pizzaiolo tombe sur ses commandes ; un
 * salarié, sur la première section qu'on lui a ouverte — un cuisinier n'ayant
 * que l'écran cuisine y va directement, sans passer par un dashboard vide.
 */
export default async function DashboardIndex() {
  const active = await getActivePizzeriaRow();
  if (!active) redirect("/onboarding");
  redirect(landingPath(active.membership.sections));
}
