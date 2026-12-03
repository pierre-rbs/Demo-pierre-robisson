import { notFound } from "next/navigation";
import { CommandeClient } from "@/components/forneria/storefront/CommandeClient";
import { Footer } from "@/components/forneria/storefront/Footer";
import { getMenu, getPickupBookedRows, getPizzeriaBySlug } from "@/lib/forneria/queries";

export default async function CommandePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const config = await getPizzeriaBySlug(slug);
  if (!config) notFound();
  // Le menu alimente le bloc de suggestions « Et avec ça ? » de l'étape Panier.
  const [bookedRows, menu] = await Promise.all([getPickupBookedRows(config.id), getMenu(config.id)]);

  return (
    <>
      <CommandeClient config={config} slug={slug} bookedRows={bookedRows} menu={menu} />
      <Footer config={config} slug={slug} />
    </>
  );
}
