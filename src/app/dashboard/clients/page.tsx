import { requireSection } from "@/lib/forneria/section-gate";
import { ClientsClient } from "@/components/forneria/dashboard/ClientsClient";
import { aggregateCustomers, orderCountByWeekday, peakOrderMoment } from "@/lib/forneria/customers";
import { getOrdersForInsights, getReservationContacts } from "@/lib/forneria/queries";

export default async function DashClientsPage() {
  const { config } = await requireSection("clients");
  const [orders, reservations] = await Promise.all([getOrdersForInsights(config.id), getReservationContacts(config.id)]);
  const customers = aggregateCustomers(orders, reservations);
  const tz = config.timezone || "Europe/Paris";
  return <ClientsClient slug={config.slug} customers={customers} weekdayCounts={orderCountByWeekday(orders, tz)} peak={peakOrderMoment(orders, tz)} />;
}
