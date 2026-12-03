import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET() {
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3100";
  // /login, /signup et /kds restent crawlables : leur meta noindex doit
  // pouvoir être lu par Google (un Disallow l'en empêcherait).
  // Le forum : recherche, rédaction, compte et gestion des annonces sont des
  // pages d'action, sans contenu à indexer — les sujets, rubriques, profils
  // et offres restent crawlables.
  const body = `User-agent: *
Allow: /
Disallow: /dashboard
Disallow: /onboarding
Disallow: /api
Disallow: /auth
Disallow: /forum/recherche
Disallow: /forum/nouveau
Disallow: /forum/bienvenue
Disallow: /forum/profil
Disallow: /forum/inscription
Disallow: /forum/connexion
Disallow: /forum/mot-de-passe-oublie
Disallow: /forum/emploi/publier
Disallow: /forum/emploi/mes-annonces
Disallow: /forum/emploi/*/modifier

Sitemap: ${siteUrl}/sitemap.xml
`;
  return new NextResponse(body, { headers: { "Content-Type": "text/plain" } });
}
