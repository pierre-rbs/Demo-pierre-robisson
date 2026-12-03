import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cookies } from "next/headers";
import { CartProvider } from "@/components/forneria/cart";
import { Page } from "@/components/forneria/storefront/Page";
import { LocationBanner } from "@/components/forneria/storefront/LocationBanner";
import { ClosureBanner } from "@/components/forneria/storefront/ClosureBanner";
import { ProspectBanner } from "@/components/forneria/storefront/ProspectBanner";
import { ProspectPopup } from "@/components/forneria/storefront/ProspectPopup";
import { getPizzeriaBySlug } from "@/lib/forneria/queries";
import { findValidInvite, PROSPECT_INVITE_COOKIE } from "@/lib/forneria/prospect-invite";
import { trialOfferFree } from "@/lib/forneria/subscription";

/**
 * Une vitrine de démonstration ne doit pas être indexée : ce n'est pas un vrai
 * commerce, et l'exemple du sur-mesure porte le nom d'un restaurant réel.
 * Posé ici plutôt que page par page — les metadata Next fusionnent, les titres
 * de chaque page restent intacts et toutes sont couvertes d'un coup.
 */
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const config = await getPizzeriaBySlug(slug);
  return config?.isDemo ? { robots: { index: false, follow: false } } : {};
}

export default async function StorefrontLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const config = await getPizzeriaBySlug(slug);
  if (!config) notFound();

  // Cookie posé par /offre/{token} (QR du courrier de prospection) : tant que
  // l'invitation reste valide, le bandeau « ce site est le tien » suit le
  // prospect sur toutes les pages.
  const inviteToken = (await cookies()).get(PROSPECT_INVITE_COOKIE)?.value;
  const invite = inviteToken ? await findValidInvite(inviteToken, slug) : null;

  return (
    <CartProvider slug={slug}>
      <Page config={config}>
        {invite && <ProspectBanner token={invite.token} pizzeriaName={config.name} offer={trialOfferFree(invite.trialMonths)} />}
        {invite && <ProspectPopup token={invite.token} pizzeriaName={config.name} offer={trialOfferFree(invite.trialMonths)} />}
        <ClosureBanner config={config} />
        <LocationBanner config={config} />
        {children}
      </Page>
    </CartProvider>
  );
}
