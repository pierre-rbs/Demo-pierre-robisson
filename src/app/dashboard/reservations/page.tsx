import { requireSection } from "@/lib/forneria/section-gate";
import { ReservationsClient } from "@/components/forneria/dashboard/ReservationsClient";
import { getReservationRows, getReservations, getRoomPlan } from "@/lib/forneria/queries";

export default async function DashReservationsPage() {
  const { config } = await requireSection("reservations");
  // Le carnet reçoit les lignes AVEC leur id : déplacer une réservation demande
  // de la retirer du calcul pendant qu'on lui cherche une autre table.
  const [reservations, bookedRows, plan] = await Promise.all([getReservations(config.id), getReservationRows(config.id, { withIds: true }), getRoomPlan(config.id)]);
  return <ReservationsClient config={config} reservations={reservations} bookedRows={bookedRows} plan={plan} />;
}
