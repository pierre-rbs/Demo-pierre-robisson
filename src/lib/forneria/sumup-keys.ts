import "server-only";
/**
 * Forneria — accès serveur aux tokens OAuth SumUp d'une pizzeria, avec
 * rafraîchissement automatique (access token valable 60 min). Via le service
 * client (pizzeria_secrets en RLS owner-only) pour les chemins serveur/cron.
 */
import { createServiceClient } from "@/lib/supabase/service";
import { decryptSecret, encryptSecret } from "./crypto";
import { refreshTokens } from "./integrations/sumup";

export type SumupAuth = { accessToken: string; storeId: string; locationId: string | null };

const SKEW_MS = 60 * 1000; // marge avant expiration pour rafraîchir

/** Retourne un access token valide (rafraîchi si besoin) + la cible d'injection. */
export async function getSumupAuth(pizzeriaId: string): Promise<SumupAuth | null> {
  const svc = createServiceClient();
  const { data: pz } = await svc
    .from("pizzeria")
    .select("sumup_connected, sumup_store_id, sumup_location_id")
    .eq("id", pizzeriaId)
    .maybeSingle();
  if (!pz?.sumup_connected || !pz.sumup_store_id) return null;

  const { data: sec } = await svc
    .from("pizzeria_secrets")
    .select("sumup_access_token_enc, sumup_refresh_token_enc, sumup_token_expires_at")
    .eq("pizzeria_id", pizzeriaId)
    .maybeSingle();
  if (!sec?.sumup_access_token_enc || !sec.sumup_refresh_token_enc) return null;

  const base = { storeId: pz.sumup_store_id, locationId: pz.sumup_location_id ?? null };
  const expiresAt = sec.sumup_token_expires_at ? new Date(sec.sumup_token_expires_at).getTime() : 0;

  // Token encore valide.
  if (expiresAt - SKEW_MS > Date.now()) {
    try {
      return { accessToken: decryptSecret(sec.sumup_access_token_enc), ...base };
    } catch {
      return null;
    }
  }

  // Sinon : rafraîchir et persister.
  let refreshToken: string;
  try {
    refreshToken = decryptSecret(sec.sumup_refresh_token_enc);
  } catch {
    return null;
  }
  const res = await refreshTokens(refreshToken);
  if (!res.ok) return null;

  await svc
    .from("pizzeria_secrets")
    .update({
      sumup_access_token_enc: encryptSecret(res.tokens.accessToken),
      sumup_refresh_token_enc: encryptSecret(res.tokens.refreshToken),
      sumup_token_expires_at: new Date(Date.now() + res.tokens.expiresInSec * 1000).toISOString(),
    })
    .eq("pizzeria_id", pizzeriaId);

  return { accessToken: res.tokens.accessToken, ...base };
}
