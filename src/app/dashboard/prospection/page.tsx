import { redirect } from "next/navigation";
import { isPlatformAdmin } from "@/lib/forneria/platform-admin";
import { getDmStats, getIdealCustomerNote, getPlatformMetrics, listAllReminders, listDismissReasons, listProspectLeadFacets, listProspects, listProspectScripts } from "@/lib/forneria/crm";
import { listSwitcherPizzerias } from "@/lib/forneria/queries";
import { ProspectionClient } from "@/components/forneria/dashboard/ProspectionClient";

/** CRM de prospection + ventes plateforme — super admin uniquement (le lien
 * NAV est masqué pour les tenants, ce gate serveur fait foi). */
export default async function DashProspectionPage() {
  if (!(await isPlatformAdmin())) redirect("/dashboard");
  const [prospects, metrics, tasks, scripts, owned, idealCustomer, leadFacets, dismissReasons, dmStats] = await Promise.all([
    listProspects(),
    getPlatformMetrics(),
    listAllReminders(),
    listProspectScripts(),
    listSwitcherPizzerias(),
    getIdealCustomerNote(),
    // Une trentaine de nombres : ce sont eux qui peignent la barre de filtres du
    // vivier et son compteur d'onglet. Les 6 000 lignes, elles, ne passent
    // jamais par le RSC.
    listProspectLeadFacets(),
    // Une poignée de libellés : les motifs proposés au moment d'écarter un lead.
    listDismissReasons(),
    // Le bilan de la séquence de DM : une dizaine de nombres pour le bandeau de la Base.
    getDmStats(),
  ]);
  // Démos (de n'importe quel admin) pas encore rattachées à une carte :
  // proposables au moment de créer un prospect.
  const linked = new Set(prospects.map((p) => p.pizzeriaId).filter(Boolean));
  const linkablePizzerias = owned.filter((pz) => !linked.has(pz.id));
  return (
    <ProspectionClient
      prospects={prospects}
      metrics={metrics}
      tasks={tasks}
      scripts={scripts}
      linkablePizzerias={linkablePizzerias}
      idealCustomer={idealCustomer}
      leadFacets={leadFacets}
      dismissReasons={dismissReasons}
      dmStats={dmStats}
    />
  );
}
