import { createServiceClient } from "@/lib/supabase/service";
import { sweepPaperOrders } from "@/lib/forneria/kitchen-paper";
import { KdsClient } from "@/components/forneria/dashboard/KdsClient";
import { getOpenRoomTickets, getOrders } from "@/lib/forneria/queries";
import { requireSection } from "@/lib/forneria/section-gate";

export const metadata = { title: "Écran cuisine", robots: { index: false, follow: false } };

/**
 * Écran cuisine (KDS) — route plein écran, hors du shell dashboard, pensée pour
 * un écran dédié en cuisine. Protégée par la section « kds » : le pizzaiolo
 * l'a toujours, un salarié seulement si son patron la lui a cochée. Le gate
 * vit ici et pas dans le menu, justement parce que cette page s'ouvre par son
 * URL, dans un onglet à part.
 *
 * Les tickets de salle viennent avec : une table commande en plusieurs fois, et
 * la cuisine doit voir chaque envoi séparément — ce que la commande miroir, qui
 * aplatit tout, ne saurait pas dire. La lecture leur est ouverte depuis la
 * migration 20260917120000.
 */
export default async function KdsPage() {
  const { config } = await requireSection("kds");
  await sweepPaperOrders(createServiceClient(), config.id);
  const [orders, roomTickets] = await Promise.all([getOrders(config.id), getOpenRoomTickets(config.id)]);
  return <KdsClient orders={orders} roomTickets={roomTickets} />;
}
