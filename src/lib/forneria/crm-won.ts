import "server-only";
/**
 * Forneria — hooks CRM appelés depuis les flux de prospection existants :
 * passage en « gagné » au transfert d'une pizzeria, et consignation
 * d'événements dans le journal du prospect (scan du QR…). Fichier séparé de
 * crm.ts pour casser le cycle d'import crm.ts → prospect-invite.ts → (hooks).
 */
import type { createServiceClient } from "@/lib/supabase/service";
import { MONTHLY_PRICE_HT, PROSPECT_OFFER_MONTHS, normalizeTrialMonths, trialEndIso } from "./subscription";

/** L'offre du lien pending de la pizzeria (réglée sur sa carte CRM), sinon celle des liens. */
export async function pendingInviteTrialMonths(service: ReturnType<typeof createServiceClient>, pizzeriaId: string): Promise<number> {
  const { data: invite } = await service
    .from("prospect_invite")
    .select("trial_months")
    .eq("pizzeria_id", pizzeriaId)
    .eq("status", "pending")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return invite ? normalizeTrialMonths(invite.trial_months) : PROSPECT_OFFER_MONTHS;
}

/**
 * Best-effort : appelé dans les flux de transfert (executeInviteTransfer,
 * transferPizzeria), ne doit JAMAIS les faire échouer — ne jette pas.
 * `trialMonths` : l'offre gratuite du lien d'invitation (CRM). Absente
 * (transfert manuel depuis /dashboard/sites) : celle du lien pending de la
 * pizzeria, réglée sur sa carte, sinon l'offre des liens.
 */
export async function markProspectWon(
  service: ReturnType<typeof createServiceClient>,
  pizzeriaId: string,
  claimedAt?: string,
  trialMonths?: number,
): Promise<void> {
  try {
    const months = trialMonths ?? (await pendingInviteTrialMonths(service, pizzeriaId));
    await service
      .from("prospect")
      .update({ stage: "gagne" })
      .eq("pizzeria_id", pizzeriaId)
      .not("stage", "in", '("gagne","perdu")');

    const trialStart = claimedAt ?? new Date().toISOString();
    // La durée vit dans subscription.ts avec le reste des règles : 0,5 = les
    // 14 jours annoncés sur la page de vente, sinon l'offre réglée sur la
    // carte CRM (1 mois, 1 an…). C'est cette date que le mur relit.
    const trialEnd = trialEndIso(trialStart, months);
    // ignoreDuplicates : ne jamais écraser un abonnement déjà saisi à la main.
    await service
      .from("subscription")
      .upsert(
        { pizzeria_id: pizzeriaId, status: "trialing", monthly_price: MONTHLY_PRICE_HT, trial_start: trialStart, trial_end: trialEnd },
        { onConflict: "pizzeria_id", ignoreDuplicates: true },
      );
  } catch (e) {
    console.warn("[crm] passage en gagné échoué", e);
  }
}

/**
 * Consigne un événement dans le journal du prospect lié à cette pizzeria
 * (ex. « QR code scanné » depuis la route /offre). Best-effort : ne jette
 * jamais — le parcours du prospect ne doit pas dépendre du CRM.
 */
export async function logProspectEventForPizzeria(
  service: ReturnType<typeof createServiceClient>,
  pizzeriaId: string,
  note: string,
): Promise<void> {
  try {
    const { data: prospect } = await service
      .from("prospect")
      .select("id")
      .eq("pizzeria_id", pizzeriaId)
      .maybeSingle();
    if (!prospect) return;
    await service.from("prospect_contact").insert({ prospect_id: prospect.id, kind: "event", note });
  } catch (e) {
    console.warn("[crm] consignation d'événement échouée", e);
  }
}
