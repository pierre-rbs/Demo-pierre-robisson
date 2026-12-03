import { redirect } from "next/navigation";
import { DashShell } from "@/components/forneria/dashboard/DashShell";
import { getActivePizzeriaRow } from "@/lib/forneria/active-pizzeria";
import { assistantConfigured } from "@/lib/forneria/assistant/model";
import { mapPizzeria } from "@/lib/forneria/mappers";
import { listClientSitesForAdmin, listSwitcherPizzerias } from "@/lib/forneria/queries";
import { isPlatformAdmin, isPlatformAdminIgnoringView, isViewingAsOwner, syncPlatformAdminAccess } from "@/lib/forneria/platform-admin";
import { claimPendingInvitesByEmail } from "@/lib/forneria/prospect-invite";
import { claimPendingOwnerTransfers } from "@/lib/forneria/owner-transfer";
import { claimPendingStaffInvites } from "@/lib/forneria/staff";
import { scheduleDeviceSessionTouch } from "@/lib/forneria/device-session";
import { getSubscriptionAccessFor } from "@/lib/forneria/subscription-store";
import { countUnseenCalls } from "@/lib/forneria/standard/queries";
import { countNewApplicationsForUser } from "@/lib/forneria/forum-jobs";

export const metadata = { title: "Tableau de bord" };

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  // Avant les lectures : l'accès RLS admin (table platform_admin) se
  // synchronise, puis le prospect fraîchement inscrit récupère le site réclamé
  // via le bandeau (sinon il serait redirigé vers /onboarding avant le transfert).
  await syncPlatformAdminAccess();
  await claimPendingInvitesByEmail();
  // Puis le repreneur d'un fonds de commerce vendu : l'invite QR passe
  // d'abord — la règle « 1 compte = 1 pizzeria » bloque un second claim.
  await claimPendingOwnerTransfers();
  // Enfin le salarié invité, qui a pu créer son compte par le chemin normal
  // sans jamais rouvrir le lien de son mail. Après les deux autres : les
  // claims de propriété priment, et un compte qui vient d'hériter d'un site
  // ne doit pas devenir en plus le salarié de quelqu'un d'autre.
  await claimPendingStaffInvites();
  // La vue pizzaiolo se lit AVANT le reste : elle conditionne la liste du
  // switcher (vide quand l'admin est déguisé) et, via isPlatformAdmin, tout le
  // reste de l'interface admin.
  const viewAsOwner = await isViewingAsOwner();
  const [active, pizzerias, clientSites, admin, rawAdmin] = await Promise.all([
    getActivePizzeriaRow(),
    listSwitcherPizzerias(viewAsOwner),
    listClientSitesForAdmin(viewAsOwner),
    isPlatformAdmin(),
    isPlatformAdminIgnoringView(),
  ]);
  if (!active) redirect("/onboarding");
  const config = mapPizzeria(active.row);
  // L'abonnement : le bandeau (fin d'essai, impayé, résiliation) ne parle
  // qu'au patron ; le mur, lui, est posé par requireSection dans chaque page.
  const { access: subscriptionAccess } = await getSubscriptionAccessFor(active.row.id, !!active.row.is_demo);
  // Admin sur un site qui n'est pas à lui : bandeau d'avertissement sur les
  // sites CLIENTS (les démos se modifient sans cérémonie). Calculé sur le
  // statut admin BRUT, jamais sur celui que la vue pizzaiolo abaisse : ce
  // bandeau est un garde-fou, pas une décoration, et il ne doit pas pouvoir
  // s'éteindre. Sans effet sur les captures — elles se font sur une démo, où
  // seul le cas "client" affiche quelque chose.
  const foreignSite = rawAdmin && active.row.owner_id !== active.userId ? (active.row.is_demo ? ("demo" as const) : ("client" as const)) : null;
  await scheduleDeviceSessionTouch();
  // La pastille « Standard » : les appels terminés jamais ouverts. Pas de
  // polling ici — chaque router.refresh() (commandes, standard) la rafraîchit.
  // La pastille « Recruter » : les candidatures reçues jamais ouvertes.
  const [unseenCalls, newApplications] = await Promise.all([
    active.row.standard_enabled && active.membership.sections.includes("standard") ? countUnseenCalls(active.row.id) : 0,
    active.membership.sections.includes("recruter") ? countNewApplicationsForUser(active.userId) : 0,
  ]);
  return (
    <DashShell
      config={config}
      pizzerias={pizzerias}
      clientSites={clientSites}
      isPlatformAdmin={admin}
      viewAsOwner={viewAsOwner}
      foreignSite={foreignSite}
      subscription={active.membership.role === "owner" ? subscriptionAccess : null}
      sections={active.membership.sections}
      role={active.membership.role}
      navBadges={{ standard: unseenCalls, recruter: newApplications }}
      assistantEnabled={assistantConfigured() && !subscriptionAccess.locked}
    >
      {children}
    </DashShell>
  );
}
