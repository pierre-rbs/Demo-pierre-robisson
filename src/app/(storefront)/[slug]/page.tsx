import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { HomeClient } from "@/components/forneria/storefront/HomeClient";
import { Footer } from "@/components/forneria/storefront/Footer";
import { getApprovedComments, getMenu, getPizzeriaBySlug } from "@/lib/forneria/queries";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const config = await getPizzeriaBySlug(slug);
  if (!config) return { title: "Introuvable" };
  return { title: `${config.name} — ${config.tagline}`, description: config.intro };
}

export default async function StorefrontHome({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const config = await getPizzeriaBySlug(slug);
  if (!config) notFound();
  const [menu, comments] = await Promise.all([getMenu(config.id), getApprovedComments(config.id)]);

  return (
    <>
      {/* `nowIso` du rendu serveur : le client réutilise le même instant pour le
          filtrage « pizza du moment » — pas de mismatch d'hydratation à minuit. */}
      <HomeClient config={config} slug={slug} menu={menu} comments={comments} nowIso={new Date().toISOString()} />
      <Footer config={config} slug={slug} />
    </>
  );
}
