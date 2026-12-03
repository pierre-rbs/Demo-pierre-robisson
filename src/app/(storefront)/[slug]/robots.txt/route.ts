import { NextResponse } from "next/server";
import { publicBaseUrl } from "@/lib/forneria/public-url";
import { createServiceClient } from "@/lib/supabase/service";

/**
 * robots.txt d'une vitrine. Sur un domaine personnalisé, le middleware réécrit
 * `domaine.fr/robots.txt` → `/{slug}/robots.txt` : cette route sert donc le
 * robots.txt à la racine du domaine du tenant, avec son propre sitemap.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const service = createServiceClient();
  const { data } = await service
    .from("pizzeria")
    .select("slug, custom_domain, domain_status, published")
    .eq("slug", slug)
    .maybeSingle();
  if (!data?.published) return new NextResponse("Not found", { status: 404 });

  const body = `User-agent: *
Allow: /

Sitemap: ${publicBaseUrl(data)}/sitemap.xml
`;
  return new NextResponse(body, { headers: { "Content-Type": "text/plain" } });
}
