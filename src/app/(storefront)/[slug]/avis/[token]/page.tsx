import { notFound } from "next/navigation";
import { ReviewClient } from "@/components/forneria/storefront/ReviewClient";
import { Footer } from "@/components/forneria/storefront/Footer";
import { getPizzeriaBySlug } from "@/lib/forneria/queries";
import { createServiceClient } from "@/lib/supabase/service";

/**
 * Dépôt d'avis par token secret (reçu par email après une commande / résa).
 * La table review n'a pas de SELECT public : lecture via le service client,
 * en ne passant au client que des champs sûrs (jamais l'email).
 */
export default async function AvisPage({ params }: { params: Promise<{ slug: string; token: string }> }) {
  const { slug, token } = await params;
  const config = await getPizzeriaBySlug(slug);
  if (!config) notFound();

  const svc = createServiceClient();
  const { data: review } = await svc
    .from("review")
    .select("id, pizzeria_id, submitted_at, review_item(menu_item_id, menu_item(name, image_url))")
    .eq("token", token)
    .maybeSingle();
  if (!review || review.pizzeria_id !== config.id) notFound();

  const items = (review.review_item || [])
    .filter((ri) => ri.menu_item)
    .map((ri) => ({
      menuItemId: ri.menu_item_id,
      name: ri.menu_item!.name,
      imageUrl: ri.menu_item!.image_url,
    }));

  return (
    <>
      <ReviewClient config={config} slug={slug} token={token} items={items} alreadySubmitted={!!review.submitted_at} />
      <Footer config={config} slug={slug} />
    </>
  );
}
