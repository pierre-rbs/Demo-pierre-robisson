import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          supabaseResponse = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options),
          );
        },
      },
    },
  );

  // IMPORTANT : ne rien faire entre createServerClient et getUser().
  const {
    data: { user },
  } = await supabase.auth.getUser();

  // Routes du back-office pizzaiolo (auth requise). /kds en fait partie : il se
  // gardait tout seul par un redirect("/login") sec, qui perdait au passage le
  // retour vers l'écran demandé — or c'est justement une URL qu'on ouvre à la
  // main sur la tablette de la cuisine.
  const protectedRoutes = ["/dashboard", "/onboarding", "/kds"];
  const isProtectedRoute = protectedRoutes.some(
    (route) => request.nextUrl.pathname === route || request.nextUrl.pathname.startsWith(`${route}/`),
  );

  if (!user && isProtectedRoute) {
    const url = request.nextUrl.clone();
    const returnUrl = `${request.nextUrl.pathname}${request.nextUrl.search}`;
    url.pathname = "/login";
    url.searchParams.set("redirectTo", returnUrl);
    return NextResponse.redirect(url);
  }

  return supabaseResponse;
}
