import "server-only";
/**
 * Forneria — journal des coûts d'acquisition (table platform_cost).
 *
 * Chaque appel externe payant écrit UNE ligne append-only au moment de
 * l'appel. Best-effort absolu : un échec d'écriture de coût ne doit JAMAIS
 * casser le flux métier (envoi de courrier, génération d'image…) — tout est
 * loggé puis avalé, comme prospect-letter-archive.ts.
 *
 * prospect_id est dénormalisé ICI, à l'écriture (résolu depuis pizzeria_id via
 * prospect.pizzeria_id) : la FK pizzeria est en SET NULL, sans dénormalisation
 * l'historique deviendrait orphelin à la suppression d'une démo.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/types/supabase";

export type PlatformCostInput = {
  provider: "merci-facteur" | "openai-image" | "openai-text" | "serpapi" | "anthropic" | "elevenlabs" | "twilio";
  kind:
    | "letter"
    | "menu-item-image"
    | "menu-item-3d"
    | "platform-drink"
    | "platform-supplement"
    | "menu-import"
    | "google-photos"
    | "google-place"
    | "content-assist"
    | "lead-enrich"
    | "blog-cover"
    | "phone-call"
    | "phone-number"
    | "sms"
    | "forum-embedding"
    | "forum-summary"
    | "forum-answer"
    | "forum-moderation"
    | "dashboard-assistant";
  /** null = usage indisponible (réponse API sans usage) : rien n'est écrit. */
  amountEur: number | null;
  pizzeriaId?: string | null;
  prospectId?: string | null;
  detail?: Record<string, unknown>;
};

export async function recordPlatformCost(
  service: SupabaseClient<Database>,
  input: PlatformCostInput,
): Promise<void> {
  try {
    if (input.amountEur == null) {
      console.warn(`[platform-cost] ${input.provider}/${input.kind} : montant indisponible, coût non journalisé`);
      return;
    }
    let prospectId = input.prospectId ?? null;
    if (!prospectId && input.pizzeriaId) {
      const { data } = await service
        .from("prospect")
        .select("id")
        .eq("pizzeria_id", input.pizzeriaId)
        .maybeSingle();
      prospectId = data?.id ?? null;
    }
    const { error } = await service.from("platform_cost").insert({
      provider: input.provider,
      kind: input.kind,
      amount_eur: input.amountEur,
      pizzeria_id: input.pizzeriaId ?? null,
      prospect_id: prospectId,
      detail: (input.detail ?? null) as Json,
    });
    if (error) throw error;
  } catch (e) {
    console.error(`[platform-cost] écriture échouée (${input.provider}/${input.kind})`, e);
  }
}
