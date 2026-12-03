import "server-only";
import { headers } from "next/headers";
import { after } from "next/server";
import { createClient } from "@/lib/supabase/server";
import type { Database } from "@/types/supabase";

// Les types générés déclarent les args RPC en string non-nullable, mais un
// null JSON devient bien NULL côté SQL (les fonctions le gèrent).
type TouchArgs = Database["public"]["Functions"]["touch_device_session"]["Args"];

/** Headers géo Vercel percent-encodés (ex. "Aix%2Den%2DProvence"). */
function geoHeader(h: Headers, name: string): string | null {
  const v = h.get(name);
  if (!v) return null;
  try {
    return decodeURIComponent(v);
  } catch {
    return v;
  }
}

/**
 * Enregistre l'activité de l'appareil courant dans device_session (onglet
 * Réglages → Appareils). Fire-and-forget via after() : le RPC part après la
 * réponse, throttlé à 5 min côté SQL. headers() et le client Supabase doivent
 * être créés pendant le rendu, pas dans le callback after().
 */
export async function scheduleDeviceSessionTouch(): Promise<void> {
  const h = await headers();
  const supabase = await createClient();
  const params = {
    p_user_agent: h.get("user-agent"),
    p_ip: (h.get("x-forwarded-for") ?? "").split(",")[0].trim() || null,
    p_city: geoHeader(h, "x-vercel-ip-city"),
    p_region: geoHeader(h, "x-vercel-ip-country-region"),
    p_country: h.get("x-vercel-ip-country"),
  };
  after(async () => {
    try {
      await supabase.rpc("touch_device_session", params as TouchArgs);
    } catch {
      // Best-effort : le suivi d'appareils ne doit jamais casser le dashboard.
    }
  });
}
