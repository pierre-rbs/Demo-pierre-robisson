import { createClient } from "@/lib/supabase/server";
import { getMemberForUser } from "@/lib/forneria/forum-store";
import { safeRelativePath } from "@/lib/forneria/forum-username";
import { NextResponse, type NextRequest } from "next/server";

export async function GET(request: NextRequest) {
  return handleAuth(request);
}
export async function POST(request: NextRequest) {
  return handleAuth(request);
}

/**
 * Échange le code OAuth/magic-link contre une session, puis redirige : un
 * inscrit du forum (user_metadata.origin = "forum") va choisir son pseudo ou
 * retrouve la page qu'il visait ; un pizzaiolo va à l'onboarding (création de
 * pizzeria) ou au dashboard.
 */
async function handleAuth(request: NextRequest) {
  const requestUrl = new URL(request.url);
  const code = requestUrl.searchParams.get("code");
  // Un chemin du site et rien d'autre : une valeur absolue ou
  // protocol-relative retombe sur le dashboard plutôt que d'emmener la
  // session fraîche ailleurs.
  const rawRedirect = requestUrl.searchParams.get("redirect_to") || requestUrl.searchParams.get("redirectTo");
  const redirectTo = rawRedirect ? (safeRelativePath(rawRedirect) ?? "/dashboard") : null;

  if (!code) {
    // Lien expiré/consommé : GoTrue renvoie ?error_code=otp_expired sans code.
    const errorCode = requestUrl.searchParams.get("error_code");
    if (redirectTo && errorCode) {
      const dest = new URL(redirectTo, request.url);
      dest.searchParams.set("error_code", errorCode);
      return NextResponse.redirect(dest);
    }
    return NextResponse.redirect(new URL("/login", request.url));
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.exchangeCodeForSession(code);

  if (error || !data.user) {
    if (redirectTo) {
      const dest = new URL(redirectTo, request.url);
      dest.searchParams.set("error_code", "exchange_failed");
      return NextResponse.redirect(dest);
    }
    const errorUrl = new URL("/login", request.url);
    errorUrl.searchParams.set("error", "auth_failed");
    return NextResponse.redirect(errorUrl);
  }

  if (redirectTo) {
    return NextResponse.redirect(new URL(redirectTo, request.url));
  }

  // Inscrit via le forum : pas de pizzeria à créer. Sans pseudo encore, il
  // passe par /forum/bienvenue ; sinon il retrouve directement la page visée
  // (posée dans ses métadonnées à l'inscription, bornée au site).
  const meta = (data.user.user_metadata ?? {}) as Record<string, unknown>;
  if (meta.origin === "forum") {
    const next = safeRelativePath(meta.next) ?? "/forum";
    const member = await getMemberForUser(data.user.id);
    return NextResponse.redirect(new URL(member ? next : `/forum/bienvenue?next=${encodeURIComponent(next)}`, request.url));
  }

  // Si le pizzaiolo n'a pas encore de pizzeria, l'envoyer vers l'onboarding —
  // sauf s'il est le salarié de quelqu'un : son back-office l'attend déjà.
  const [{ data: pizzeria }, { data: member }] = await Promise.all([
    supabase.from("pizzeria").select("id").eq("owner_id", data.user.id).limit(1).maybeSingle(),
    supabase.from("pizzeria_member").select("id").eq("user_id", data.user.id).eq("status", "active").limit(1).maybeSingle(),
  ]);

  return NextResponse.redirect(new URL(pizzeria || member ? "/dashboard" : "/onboarding", request.url));
}
