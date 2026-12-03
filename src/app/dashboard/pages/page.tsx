import { requireSection } from "@/lib/forneria/section-gate";
import { PagesClient } from "@/components/forneria/dashboard/PagesClient";
import { getLastSiteRequest, getPhotoPresets, getTeam } from "@/lib/forneria/queries";
import { isPlatformAdmin } from "@/lib/forneria/platform-admin";
import { publicBaseUrl } from "@/lib/forneria/public-url";

export default async function DashPagesPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const { config } = await requireSection("pages");
  // Lien profond : Stats > Mise en place ouvre directement ?tab=qr.
  const { tab } = await searchParams;
  const [team, admin, presets, siteRequest] = await Promise.all([
    getTeam(config.id),
    isPlatformAdmin(),
    getPhotoPresets(config.cuisine),
    getLastSiteRequest(config.id),
  ]);
  // Ce que le QR code encode : la vitrine, domaine perso compris quand il est actif.
  const siteUrl = publicBaseUrl({ slug: config.slug, custom_domain: config.customDomain, domain_status: config.domainStatus });
  return <PagesClient config={config} team={team} isPlatformAdmin={admin} presets={presets} siteRequest={siteRequest} siteUrl={siteUrl} initialSection={tab} />;
}
