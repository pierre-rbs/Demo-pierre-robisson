import "server-only";
/**
 * Forneria — accès serveur au token Instagram long-lived d'une pizzeria, avec
 * rafraîchissement automatique (60 j, rafraîchi dès J-7 par les passages de la
 * synchro). Via le service client (pizzeria_secrets en RLS owner-only).
 */
import { createServiceClient } from "@/lib/supabase/service";
import { decryptSecret, encryptSecret } from "./crypto";
import { instagramDisconnectedEmail, sendEmail } from "./integrations/email";
import { refreshLongLivedToken } from "./integrations/instagram";

// Marge avant expiration : large, le token vit 60 j et le refresh est
// possible dès que le token a plus de 24 h.
const SKEW_MS = 7 * 24 * 3600 * 1000;

/** Retourne un token valide (rafraîchi si besoin), ou null si non relié. */
export async function getInstagramToken(pizzeriaId: string): Promise<string | null> {
  const svc = createServiceClient();
  const { data: pz } = await svc
    .from("pizzeria")
    .select("instagram_connected")
    .eq("id", pizzeriaId)
    .maybeSingle();
  if (!pz?.instagram_connected) return null;

  const { data: sec } = await svc
    .from("pizzeria_secrets")
    .select("instagram_access_token_enc, instagram_token_expires_at")
    .eq("pizzeria_id", pizzeriaId)
    .maybeSingle();
  if (!sec?.instagram_access_token_enc) return null;

  let token: string;
  try {
    token = decryptSecret(sec.instagram_access_token_enc);
  } catch {
    return null;
  }

  const expiresAt = sec.instagram_token_expires_at ? new Date(sec.instagram_token_expires_at).getTime() : 0;
  if (expiresAt - SKEW_MS > Date.now()) return token;

  const res = await refreshLongLivedToken(token);
  if (!res.ok) {
    // Token révoqué (mot de passe changé, autorisation retirée…) : on délie.
    // Erreur passagère (réseau) : on retente au prochain passage sans délier.
    if (res.revoked) await markInstagramDisconnected(pizzeriaId, "Autorisation Instagram expirée ou révoquée.");
    return null;
  }

  await svc
    .from("pizzeria_secrets")
    .update({
      instagram_access_token_enc: encryptSecret(res.accessToken),
      instagram_token_expires_at: new Date(Date.now() + res.expiresInSec * 1000).toISOString(),
    })
    .eq("pizzeria_id", pizzeriaId);

  return res.accessToken;
}

/**
 * Délie le compte Instagram (token révoqué/expiré détecté par la synchro) :
 * purge le token, garde les posts déjà synchronisés, prévient le pizzaiolo par
 * email. Une fois déconnectée, la pizzeria sort de la sélection du cron — pas
 * de répétition de l'email.
 */
export async function markInstagramDisconnected(pizzeriaId: string, reason: string): Promise<void> {
  const svc = createServiceClient();
  const { data: pz } = await svc
    .from("pizzeria")
    .select("name, email, logo_url, instagram_connected")
    .eq("id", pizzeriaId)
    .maybeSingle();

  await svc
    .from("pizzeria")
    .update({ instagram_connected: false })
    .eq("id", pizzeriaId);
  await svc
    .from("pizzeria_secrets")
    .update({ instagram_access_token_enc: null, instagram_token_expires_at: null })
    .eq("pizzeria_id", pizzeriaId);

  if (pz?.instagram_connected && pz.email) {
    await sendEmail({ to: pz.email, ...instagramDisconnectedEmail({ pizzeriaName: pz.name, logoUrl: pz.logo_url, reason }) });
  }
}
