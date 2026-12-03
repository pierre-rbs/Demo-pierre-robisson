import { requireSection } from "@/lib/forneria/section-gate";
import { SalleClient } from "@/components/forneria/dashboard/salle/SalleClient";
import { getDayReservations, getMenu, getOpenRoomTickets, getRoomPlan, getVatRates } from "@/lib/forneria/queries";
import { getActivePizzeriaRow } from "@/lib/forneria/active-pizzeria";
import { dateKeyInTz } from "@/lib/forneria/time";

export default async function DashSallePage({ searchParams }: { searchParams: Promise<{ table?: string }> }) {
  const { config, membership } = await requireSection("salle");
  const { table } = await searchParams;
  const [plan, tickets, menu, rates, active, reservations] = await Promise.all([
    getRoomPlan(config.id),
    getOpenRoomTickets(config.id),
    getMenu(config.id),
    getVatRates(),
    getActivePizzeriaRow(),
    // Le carnet du jour : « la 4 est réservée à 20 h » se lit sur le plan.
    getDayReservations(config.id, dateKeyInTz(new Date(), config.timezone || "Europe/Paris")),
  ]);

  return (
    <div className="forn-salle-full">
      <SalleClient
        config={config}
        plan={plan}
        tickets={tickets}
        menu={menu}
        rates={rates}
        reservations={reservations}
        operator={active?.membership.displayName || ""}
        openTableId={table}
        // Annuler une ligne envoyée, offrir, remiser, dessiner le plan : le
        // patron. Un rôle « responsable » viendra avec la clôture de service.
        canManage={membership.role === "owner"}
      />
    </div>
  );
}
