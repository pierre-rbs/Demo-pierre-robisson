import { notFound } from "next/navigation";
import { ReservationClient } from "@/components/forneria/storefront/ReservationClient";
import { DisabledPage } from "@/components/forneria/storefront/DisabledPage";
import { Footer } from "@/components/forneria/storefront/Footer";
import { getPizzeriaBySlug, getPublicSeatingPlan, getReservationRows } from "@/lib/forneria/queries";

export default async function ReserverPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const config = await getPizzeriaBySlug(slug);
  if (!config) notFound();
  if (config.reservation?.enabled === false) return <DisabledPage config={config} slug={slug} active="Réserver" />;
  // Le plan de salle et les réservations à venir : c'est le navigateur qui
  // dessine la grille, table par table, avec le même solveur que le serveur.
  const [bookedRows, seating] = await Promise.all([getReservationRows(config.id), getPublicSeatingPlan(config.id)]);

  return (
    <>
      <ReservationClient config={config} slug={slug} bookedRows={bookedRows} seating={seating} />
      <Footer config={config} slug={slug} />
    </>
  );
}
