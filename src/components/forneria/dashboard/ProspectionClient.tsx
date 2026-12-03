"use client";
/**
 * Forneria — page Prospection du super admin : onglets Base (le vivier
 * importé), Pipeline (kanban des prospects), Tâches, Trames et Ventes
 * (métriques cross-pizzerias).
 */
import * as React from "react";
import { Tabs } from "../ui";
import { AdminBanner } from "../AdminMark";
import { ProspectKanban } from "./ProspectKanban";
import { ProspectLeads } from "./ProspectLeads";
import { ProspectTasks } from "./ProspectTasks";
import { ProspectScripts } from "./ProspectScripts";
import { PlatformSalesBoard } from "./PlatformSalesBoard";
import type { PlatformMetrics, ProspectRow, ProspectScriptRow, ReminderTaskRow } from "@/lib/forneria/crm-stages";
import type { DismissReason, ProspectLeadFacets } from "@/lib/forneria/crm-leads";
import type { DmStats } from "@/lib/forneria/crm-dm";

const OTHER_TABS = [
  { value: "pipeline", label: "Pipeline" },
  { value: "taches", label: "Tâches" },
  { value: "trames", label: "Trames" },
  { value: "ventes", label: "Ventes" },
];

export function ProspectionClient({
  prospects,
  metrics,
  tasks,
  scripts,
  linkablePizzerias,
  idealCustomer,
  leadFacets,
  dismissReasons,
  dmStats,
}: {
  prospects: ProspectRow[];
  metrics: PlatformMetrics;
  tasks: ReminderTaskRow[];
  scripts: ProspectScriptRow[];
  linkablePizzerias: { id: string; name: string; slug: string }[];
  idealCustomer: string;
  leadFacets: ProspectLeadFacets;
  dismissReasons: DismissReason[];
  dmStats: DmStats;
}) {
  // La Base est à gauche mais Pipeline reste l'écran d'accueil : le vivier est
  // un gisement où l'on va puiser, pas le tableau de bord du quotidien.
  // ?tab= permet quand même d'y revenir directement (et de survivre à un F5).
  const [tab, setTab] = React.useState(() =>
    typeof window !== "undefined" && new URLSearchParams(window.location.search).get("tab") === "base" ? "base" : "pipeline",
  );
  const tabs = React.useMemo(
    () => [{ value: "base", label: `Base (${leadFacets.pending.toLocaleString("fr-FR")})` }, ...OTHER_TABS],
    [leadFacets.pending],
  );
  return (
    <div>
      <AdminBanner>Page réservée à l&apos;administration plateforme (prospection &amp; ventes) — aucun pizzaiolo ne la voit.</AdminBanner>
      <div style={{ marginBottom: 22 }}>
        <Tabs items={tabs} value={tab} onChange={setTab} />
      </div>
      {tab === "base" && <ProspectLeads facets={leadFacets} dismissReasons={dismissReasons} dmStats={dmStats} />}
      {tab === "pipeline" && <ProspectKanban prospects={prospects} linkablePizzerias={linkablePizzerias} />}
      {tab === "taches" && <ProspectTasks tasks={tasks} prospects={prospects} />}
      {tab === "trames" && <ProspectScripts scripts={scripts} />}
      {tab === "ventes" && <PlatformSalesBoard metrics={metrics} idealCustomer={idealCustomer} />}
    </div>
  );
}
