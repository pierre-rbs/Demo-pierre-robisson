import { createServiceClient } from "@/lib/supabase/service";
import { sweepPaperOrders } from "@/lib/forneria/kitchen-paper";
import { requireSection } from "@/lib/forneria/section-gate";
import { OrdersClient } from "@/components/forneria/dashboard/OrdersClient";
import { getCashDay } from "@/lib/forneria/caisse/queries";
import { getMenu, getOpenRoomTickets, getOrders, getPickupBookedRows, getRoomPlan } from "@/lib/forneria/queries";

export default async function DashOrdersPage({ searchParams }: { searchParams: Promise<{ ref?: string }> }) {
  const { config } = await requireSection("commandes");
  // Lien profond depuis un appel du standard : la carte de la commande est mise en avant.
  const { ref } = await searchParams;
  // Mode ticket papier : les commandes dont l'heure est passée quittent l'écran.
  await sweepPaperOrders(createServiceClient(), config.id);
  const [orders, menu, bookedRows, cashDay, roomPlan, roomTickets] = await Promise.all([
    getOrders(config.id),
    getMenu(config.id),
    getPickupBookedRows(config.id),
    getCashDay(config.id),
    // Le plan de salle : « Nouvelle commande » propose de vraies tables plutôt
    // qu'un numéro tapé à la main, et les articles rejoignent leur ticket.
    getRoomPlan(config.id),
    getOpenRoomTickets(config.id),
  ]);
  return <OrdersClient config={config} menu={menu} orders={orders} bookedRows={bookedRows} cashDay={cashDay} roomPlan={roomPlan} roomTickets={roomTickets} focusRef={ref || null} />;
}
