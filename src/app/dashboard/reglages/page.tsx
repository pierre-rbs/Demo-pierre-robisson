import { requireSection } from "@/lib/forneria/section-gate";
import { headers } from "next/headers";
import { SettingsClient } from "@/components/forneria/dashboard/SettingsClient";
import { getDeviceSessions, getMenu, getStancerOnboarding } from "@/lib/forneria/queries";
import { isPartnerConfigured } from "@/lib/forneria/stancer-partner";
import { stancerTestKeysAllowed } from "@/lib/forneria/stancer";
import { isPlatformAdmin } from "@/lib/forneria/platform-admin";
import { getPendingInviteEmail, getPendingInviteUrl } from "@/lib/forneria/prospect-invite";
import { getPendingOwnerTransfer } from "@/lib/forneria/owner-transfer";
import { getPosApiKey } from "@/lib/forneria/pos-keys";
import { listStaffMembers } from "@/lib/forneria/staff";
import { getRoomPlan } from "@/lib/forneria/queries";
import { sumupConfigured } from "@/lib/forneria/integrations/sumup";
import { instagramConfigured } from "@/lib/forneria/integrations/instagram";
import { getSubscriptionAccessFor, listSubscriptionPayments } from "@/lib/forneria/subscription-store";
import { billingConfigured, billingMode } from "@/lib/forneria/stancer-platform";
import { currentVatRate } from "@/lib/forneria/subscription-billing";
import { pricingLabels } from "@/lib/forneria/subscription";

export default async function DashSettingsPage({ searchParams }: { searchParams: Promise<{ sub?: string }> }) {
  const { config, membership } = await requireSection("reglages");
  // L'onglet (?tab=…) se lit côté client, dans SettingsClient.
  const { sub } = await searchParams;

  // URL absolue de la plateforme (pour construire l'URL CloudPRNT à coller dans
  // l'imprimante) + clé d'accès imprimante existante (affichée au pizzaiolo).
  const h = await headers();
  const host = h.get("host") || "";
  const proto = h.get("x-forwarded-proto") || (host.startsWith("localhost") || host.startsWith("127.") ? "http" : "https");
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || (host ? `${proto}://${host}` : "");

  const owner = membership.role === "owner";
  // L'équipe ne se lit que pour le patron : c'est le seul à pouvoir la gérer,
  // et un salarié n'a pas à connaître la liste de ses collègues et leurs droits.
  const [posApiKey, sessions, admin, stancerOnboarding, pendingOwnerTransfer, staff, menu] = await Promise.all([
    // La clé de l'imprimante est un secret : elle ne descend pas jusqu'au
    // navigateur d'un salarié, même si son onglet est déjà masqué.
    owner ? getPosApiKey(config.id) : Promise.resolve(null),
    getDeviceSessions(),
    isPlatformAdmin(),
    getStancerOnboarding(config.id),
    getPendingOwnerTransfer(config.id),
    owner ? listStaffMembers(config.id) : Promise.resolve([]),
    // La carte : pour dire, dans « Informations consommateur », combien
    // d'articles attendent encore la relecture de leurs allergènes.
    getMenu(config.id),
  ]);
  const roomPlan = await getRoomPlan(config.id);
  // L'abonnement : statut, carte, factures — l'argent n'appartient qu'au patron.
  const [{ subscription, access: subscriptionAccess }, subscriptionPayments] = await Promise.all([
    getSubscriptionAccessFor(config.id, config.isDemo),
    owner ? listSubscriptionPayments(config.id) : Promise.resolve([]),
  ]);
  const [prospectInviteUrl, pendingInviteEmail] = admin ? await Promise.all([getPendingInviteUrl(config.id), getPendingInviteEmail(config.id)]) : [null, null];

  return <SettingsClient config={config} posApiKey={posApiKey} siteUrl={siteUrl} sumupConfigured={sumupConfigured()} instagramConfigured={instagramConfigured()} stancerPartnerConfigured={isPartnerConfigured()} stancerTestKeysAllowed={stancerTestKeysAllowed()} stancerOnboarding={stancerOnboarding} sessions={sessions} isPlatformAdmin={admin} prospectInviteUrl={prospectInviteUrl} pendingInviteEmail={pendingInviteEmail} pendingOwnerTransfer={pendingOwnerTransfer} staff={staff} role={membership.role} hasStandardSection={membership.sections.includes("standard")} roomPlan={roomPlan} menu={menu} subscription={owner ? subscription : null} subscriptionAccess={owner ? subscriptionAccess : null} subscriptionPayments={subscriptionPayments} billingConfigured={billingConfigured()} billingMode={billingMode()} pricing={pricingLabels(subscription, currentVatRate())} subscriptionOutcome={sub ?? null} />;
}
