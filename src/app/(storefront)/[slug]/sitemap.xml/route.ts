import { NextResponse } from "next/server";
import { mapPizzeria } from "@/lib/forneria/mappers";
import { sitemapXml, tenantSitemapUrls } from "@/lib/forneria/seo";
import { createServiceClient } from "@/lib/supabase/service";

/**
 * Sitemap d'une vitrine (accueil, commande, pages activées). Route handler et
 * non convention `sitemap.ts` : celle-ci ne reçoit pas les params de segment.
 * Sur un domaine personnalisé, le middleware réécrit `domaine.fr/sitemap.xml`
 * → `/{slug}/sitemap.xml`.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const service = createServiceClient();
  const { data } = await service.from("pizzeria").select("*").eq("slug", slug).maybeSingle();
  if (!data?.published) return new NextResponse("Not found", { status: 404 });

  const urls = tenantSitemapUrls(mapPizzeria(data));
  return new NextResponse(sitemapXml(urls), { headers: { "Content-Type": "application/xml" } });
}
