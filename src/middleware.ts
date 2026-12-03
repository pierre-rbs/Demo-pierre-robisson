import { NextResponse, type NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/middleware";
import { isPlatformHost, resolveCustomDomain, storefrontPath } from "@/lib/forneria/domain-resolve";

/** Préfixes internes à ne jamais réécrire vers une vitrine. */
const INTERNAL_PREFIXES = ["/_next", "/api", "/auth"];

export async function middleware(request: NextRequest) {
  const host = (request.headers.get("host") || "").split(":")[0].toLowerCase();

  // Domaine personnalisé : on réécrit la requête vers la vitrine de la pizzeria.
  if (!isPlatformHost(host)) {
    const { pathname } = request.nextUrl;
    const isInternal = INTERNAL_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`));
    if (!isInternal) {
      const slug = await resolveCustomDomain(host);
      if (slug) {
        const url = request.nextUrl.clone();
        url.pathname = storefrontPath(pathname, slug);
        return NextResponse.rewrite(url);
      }
    }
    // Domaine inconnu / non vérifié : on laisse passer (Next renverra la 404 vitrine).
  }

  return await updateSession(request);
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
