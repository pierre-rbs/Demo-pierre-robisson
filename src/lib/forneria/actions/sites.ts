"use server";
/**
 * Forneria — actions de l'annuaire admin des sites (/dashboard/sites).
 */
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { isPlatformAdminEmail } from "../platform-admin";
import { isSiteRequestStatus, type SiteRequestStatus } from "../custom-site";
import { writeSiteTheme } from "../site-store";
import type { PlatformActionResult } from "./platform";

/** Admin plateforme connecté ? Les tables visées sont hors RLS standard. */
async function requireAdmin(): Promise<boolean> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return !!user && isPlatformAdminEmail(user.email);
}

/**
 * Marque/démarque un site comme démo. Le flag pilote la classification des
 * métriques Ventes, la transférabilité (seuls les démos se transfèrent) et le
 * bandeau « site d'un client » du dashboard admin.
 */
export async function setSiteDemo(pizzeriaId: string, isDemo: boolean): Promise<PlatformActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user || !isPlatformAdminEmail(user.email)) return { ok: false, error: "Non autorisé." };

  const service = createServiceClient();
  const { error } = await service.from("pizzeria").update({ is_demo: isDemo }).eq("id", pizzeriaId);
  if (error) return { ok: false, error: "La mise à jour a échoué, réessaie." };

  revalidatePath("/dashboard/sites");
  return { ok: true };
}

/** Avancement d'une demande de site sur-mesure (le pizzaiolo la lit, il ne l'écrit pas). */
export async function setSiteRequestStatus(id: string, status: SiteRequestStatus): Promise<PlatformActionResult> {
  if (!(await requireAdmin())) return { ok: false, error: "Non autorisé." };
  if (!isSiteRequestStatus(status)) return { ok: false, error: "Statut inconnu." };

  // Les jalons se posent tout seuls au premier passage — pas de saisie en plus.
  const now = new Date().toISOString();
  const stamp: Record<string, string> = {};
  if (status === "acceptee") stamp.quoted_at = now;
  if (status === "livree") stamp.delivered_at = now;

  const service = createServiceClient();
  const { error } = await service.from("site_request").update({ status, ...stamp }).eq("id", id);
  if (error) return { ok: false, error: "La mise à jour a échoué, réessaie." };

  revalidatePath("/dashboard/sites");
  revalidatePath("/dashboard/pages");
  return { ok: true };
}

/**
 * Applique (ou retire) le thème sur-mesure d'une vitrine. C'est l'outil de
 * livraison de la prestation : le JSON est écrit à la main ici, jamais en SQL
 * direct. Service role obligatoire — la colonne est en REVOKE UPDATE pour
 * `authenticated` (cf. 20260829120000_forneria_site_theme.sql).
 */
export async function setSiteTheme(pizzeriaId: string, json: string): Promise<PlatformActionResult> {
  if (!(await requireAdmin())) return { ok: false, error: "Non autorisé." };

  const raw = json.trim();
  let parsed: unknown = {};
  if (raw) {
    try {
      parsed = JSON.parse(raw);
    } catch {
      return { ok: false, error: "JSON invalide." };
    }
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { ok: false, error: "Le thème doit être un objet JSON." };
  }
  // Forme NORMALISÉE (writeSiteTheme → parseSiteTheme) : ce qui est en base est
  // exactement ce que la vitrine rendra, sans clé fantôme qui laisserait croire
  // à un effet. Même noyau que l'outil MCP site_theme.
  const service = createServiceClient();
  const { data: pz } = await service.from("pizzeria").select("slug").eq("id", pizzeriaId).maybeSingle();
  if (!pz) return { ok: false, error: "Site introuvable." };
  const r = await writeSiteTheme({ id: pizzeriaId, slug: pz.slug }, parsed);
  if (!r.ok) return { ok: false, error: "L'enregistrement a échoué, réessaie." };
  return { ok: true };
}
