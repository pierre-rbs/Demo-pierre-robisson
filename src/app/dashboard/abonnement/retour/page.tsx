import { redirect } from "next/navigation";
import { getActivePizzeriaRow } from "@/lib/forneria/active-pizzeria";
import { resolvePendingIntent } from "@/lib/forneria/subscription-billing";

export const dynamic = "force-dynamic";

/**
 * Retour de la page de paiement Stancer. On NE fait PAS confiance au simple
 * retour : resolvePendingIntent relit l'intent chez Stancer (source de
 * vérité), garde la carte, enregistre le paiement, ouvre l'accès. Puis on
 * passe par le mur avec l'issue dans l'URL : lui seul relit l'accès dans une
 * requête neuve (le layout de CETTE page a pu le mémoïser avant la
 * résolution) et renvoie vers l'onglet Abonnement si tout est ouvert.
 */
export default async function SubscriptionReturnPage() {
  const active = await getActivePizzeriaRow();
  if (!active) redirect("/onboarding");
  if (active.membership.role !== "owner") redirect("/dashboard");

  const { outcome } = await resolvePendingIntent(active.row.id);
  redirect(`/dashboard/abonnement?sub=${outcome}`);
}
