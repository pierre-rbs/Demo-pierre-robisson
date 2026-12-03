import "server-only";
import { createServiceClient } from "@/lib/supabase/service";
import { decryptSecret } from "./crypto";

/**
 * Forneria — lecture serveur des clés Stancer déchiffrées d'une pizzeria.
 * Via le service client (table pizzeria_secrets en RLS owner-only) : utilisable
 * sur les chemins publics anonymes (création de commande, page de retour).
 */
export async function getStancerKeys(
  pizzeriaId: string,
): Promise<{ publicKey: string; secretKey: string } | null> {
  const svc = createServiceClient();
  const { data } = await svc
    .from("pizzeria_secrets")
    .select("stancer_public_key, stancer_secret_key_enc")
    .eq("pizzeria_id", pizzeriaId)
    .maybeSingle();
  if (!data?.stancer_public_key || !data?.stancer_secret_key_enc) return null;
  try {
    return { publicKey: data.stancer_public_key, secretKey: decryptSecret(data.stancer_secret_key_enc) };
  } catch {
    return null;
  }
}
