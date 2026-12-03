import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { devAutoLoginRefusal } from "@/lib/forneria/dev-autologin-rules";
import { safeRelativePath } from "@/lib/forneria/forum-username";

/**
 * DÉVELOPPEMENT LOCAL UNIQUEMENT — ouvre une session sans mot de passe sur la
 * base Supabase locale, pour tester (et laisser Claude tester) le dashboard
 * dans un navigateur : /api/dev/login?next=/dashboard/pages?tab=qr.
 *
 * Compte : DEV_AUTOLOGIN_EMAIL (.env.local), ou `?email=` pour un autre compte
 * local déjà inscrit — jamais de création. Les verrous (dev-autologin-rules.ts)
 * sont revérifiés à chaque appel ; un seul manquant et la route répond 404
 * comme si elle n'existait pas.
 *
 * Mécanique : lien magique généré par l'API admin (aucun email n'est envoyé),
 * vérifié aussitôt côté serveur — les cookies de session sont posés sur la
 * réponse, comme dans /auth/callback.
 */
export async function GET(req: NextRequest) {
  const dev = process.env.NODE_ENV === "development";
  const notFound = (why: string) => new NextResponse(dev ? `Connexion de dev refusée : ${why}.` : "Not Found", { status: 404 });

  const refusal = devAutoLoginRefusal(process.env, req.headers.get("host"));
  if (refusal) return notFound(refusal);

  const email = (req.nextUrl.searchParams.get("email") || process.env.DEV_AUTOLOGIN_EMAIL || "").trim().toLowerCase();
  const service = createServiceClient();
  const { data: profile } = await service.from("profiles").select("id").ilike("email", email).maybeSingle();
  if (!profile) return notFound(`aucun compte local pour ${email}`);

  const { data: link, error: linkError } = await service.auth.admin.generateLink({ type: "magiclink", email });
  if (linkError || !link.properties?.hashed_token) return notFound(`lien impossible (${linkError?.message ?? "sans jeton"})`);

  const supabase = await createClient();
  const { error } = await supabase.auth.verifyOtp({ type: "magiclink", token_hash: link.properties.hashed_token });
  if (error) return notFound(`session impossible (${error.message})`);

  const next = safeRelativePath(req.nextUrl.searchParams.get("next")) ?? "/dashboard";
  return NextResponse.redirect(new URL(next, req.url));
}
