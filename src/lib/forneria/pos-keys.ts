import "server-only";
import { createServiceClient } from "@/lib/supabase/service";

/**
 * Forneria — clé d'accès imprimante (CloudPRNT) d'une pizzeria.
 * Jeton aléatoire stocké en clair dans `pizzeria_secrets` (RLS owner-only),
 * lu côté serveur via le service client sur le chemin public de l'imprimante.
 */
export async function getPosApiKey(pizzeriaId: string): Promise<string | null> {
  const svc = createServiceClient();
  const { data } = await svc
    .from("pizzeria_secrets")
    .select("pos_api_key")
    .eq("pizzeria_id", pizzeriaId)
    .maybeSingle();
  return data?.pos_api_key || null;
}
