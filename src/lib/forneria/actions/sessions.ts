"use server";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

export type SessionActionResult = { ok: true } | { ok: false; error: string };

/**
 * Déconnecte un appareil : supprime la session GoTrue (RPC ancrée sur
 * auth.uid(), impossible de révoquer la session d'un autre compte).
 * L'appareil est renvoyé vers /login à sa prochaine navigation.
 */
export async function revokeDeviceSession(sessionId: string): Promise<SessionActionResult> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("revoke_device_session", { p_session_id: sessionId });
  if (error || !data) return { ok: false, error: "Impossible de déconnecter cet appareil." };
  revalidatePath("/dashboard/reglages");
  return { ok: true };
}

/** Déconnecte tous les appareils sauf celui qui fait la demande. */
export async function revokeAllOtherSessions(): Promise<SessionActionResult> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("revoke_other_device_sessions");
  if (error) return { ok: false, error: "Impossible de déconnecter les autres appareils." };
  revalidatePath("/dashboard/reglages");
  return { ok: true };
}
