import { redirect } from "next/navigation";
import { isPlatformAdmin } from "@/lib/forneria/platform-admin";
import { listAllSites, listSiteRequests } from "@/lib/forneria/sites";
import { SitesClient } from "@/components/forneria/dashboard/sites/SitesClient";

/** Annuaire de tous les sites (démos + clients) — super admin uniquement (le
 * lien NAV est masqué pour les tenants, ce gate serveur fait foi). */
export default async function DashSitesPage() {
  if (!(await isPlatformAdmin())) redirect("/dashboard");
  const [sites, requests] = await Promise.all([listAllSites(), listSiteRequests()]);
  return <SitesClient sites={sites} requests={requests} />;
}
