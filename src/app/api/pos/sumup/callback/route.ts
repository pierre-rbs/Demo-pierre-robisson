import { getOwnerContext } from "@/lib/forneria/owner";
import { createServiceClient } from "@/lib/supabase/service";
import { encryptSecret } from "@/lib/forneria/crypto";
import { exchangeCodeForTokens, getStores, getLocations } from "@/lib/forneria/integrations/sumup";

/**
 * Callback OAuth SumUp POS Pro : échange le code contre des tokens, récupère le
 * magasin/point de vente cible et marque la caisse comme reliée. Les tokens sont
 * chiffrés (crypto.ts) dans pizzeria_secrets.
 *
 * NOTE — la forme exacte des réponses stores/locations dépend de la doc
 * partenaire : on extrait le premier id de façon défensive (extractFirstId) et
 * on tombe sur null sinon (la connexion reste valide, l'injection attend une
 * cible). À ajuster une fois les identifiants partenaire reçus.
 */
export const dynamic = "force-dynamic";

function extractFirstId(payload: unknown): string | null {
  const arr = Array.isArray(payload)
    ? payload
    : Array.isArray((payload as { data?: unknown })?.data)
      ? (payload as { data: unknown[] }).data
      : Array.isArray((payload as { stores?: unknown })?.stores)
        ? (payload as { stores: unknown[] }).stores
        : Array.isArray((payload as { locations?: unknown })?.locations)
          ? (payload as { locations: unknown[] }).locations
          : [];
  const first = arr[0] as { id?: string | number } | undefined;
  return first?.id != null ? String(first.id) : null;
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const back = new URL("/dashboard/reglages", req.url);

  const ctx = await getOwnerContext("owner");
  if (!ctx) return Response.redirect(new URL("/login", req.url));

  // Anti-CSRF : le state doit correspondre à la pizzeria de la session.
  if (!code || state !== ctx.pizzeriaId) {
    back.searchParams.set("sumup", "error");
    return Response.redirect(back);
  }

  const redirectUri = `${url.origin}/api/pos/sumup/callback`;
  const tok = await exchangeCodeForTokens(code, redirectUri);
  if (!tok.ok) {
    back.searchParams.set("sumup", "error");
    return Response.redirect(back);
  }

  // Cible d'injection : 1er magasin + 1er point de vente (v1).
  let storeId: string | null = null;
  let locationId: string | null = null;
  const stores = await getStores(tok.tokens.accessToken);
  if (stores.ok) {
    storeId = extractFirstId(stores.data);
    if (storeId) {
      const locs = await getLocations(tok.tokens.accessToken, storeId);
      if (locs.ok) locationId = extractFirstId(locs.data);
    }
  }

  const svc = createServiceClient();
  await svc.from("pizzeria_secrets").upsert(
    {
      pizzeria_id: ctx.pizzeriaId,
      sumup_access_token_enc: encryptSecret(tok.tokens.accessToken),
      sumup_refresh_token_enc: encryptSecret(tok.tokens.refreshToken),
      sumup_token_expires_at: new Date(Date.now() + tok.tokens.expiresInSec * 1000).toISOString(),
    },
    { onConflict: "pizzeria_id" },
  );
  await svc
    .from("pizzeria")
    .update({ sumup_connected: true, sumup_store_id: storeId, sumup_location_id: locationId })
    .eq("id", ctx.pizzeriaId);

  back.searchParams.set("sumup", "connected");
  return Response.redirect(back);
}
