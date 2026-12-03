import "server-only";
/**
 * Forneria — invitations de prospection : le QR code du courrier pointe vers
 * /{slug}/offre/{token} ; le prospect saisit son email dans le bandeau et le
 * site lui est transféré automatiquement, tant que l'owner actuel est un admin
 * plateforme (revérifié à CHAQUE lecture du token, pas à l'émission : une
 * pizzeria déjà vendue n'est plus réclamable même avec un vieux courrier).
 * Écritures en service role : la table n'a aucune policy insert/update.
 */
import { randomBytes } from "crypto";
import { getSessionUser } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { isPlatformAdminEmail } from "./platform-admin";
import { markProspectWon } from "./crm-won";
import { startTour } from "./onboarding-tour-server";
import { publicBaseUrl } from "./public-url";
import { PROSPECT_OFFER_MONTHS, normalizeTrialMonths } from "./subscription";

export type ProspectInvitePizzeria = {
  id: string;
  slug: string;
  name: string;
  owner_id: string | null;
  logo_url: string | null;
  custom_domain: string | null;
  domain_status: string | null;
};

export type ProspectInvite = {
  id: string;
  pizzeriaId: string;
  token: string;
  expiresAt: string;
  /** Offre gratuite réglée dans le CRM, en mois (0,5 = les 14 jours standard). */
  trialMonths: number;
  pizzeria: ProspectInvitePizzeria;
};

const PIZZERIA_COLS = "id, slug, name, owner_id, logo_url, custom_domain, domain_status";

/** Cookie httpOnly posé par /{slug}/offre/{token} : le bandeau suit la navigation. */
export const PROSPECT_INVITE_COOKIE = "forneria_invite";

/** URL encodée dans le QR code / affichée dans les réglages. */
export function prospectInviteUrl(pz: { slug: string; custom_domain?: string | null; domain_status?: string | null }, token: string): string {
  return `${publicBaseUrl(pz)}/offre/${token}`;
}

async function ownerIsPlatformAdmin(service: ReturnType<typeof createServiceClient>, ownerId: string | null): Promise<boolean> {
  if (!ownerId) return false;
  const { data } = await service.from("profiles").select("email").eq("id", ownerId).maybeSingle();
  return isPlatformAdminEmail(data?.email);
}

/**
 * Invitation pending non expirée de la pizzeria, sinon en crée une — avec
 * `trialMonths` comme offre gratuite (une invitation existante garde la sienne).
 */
export async function getOrCreateInvite(pizzeriaId: string, trialMonths: number = PROSPECT_OFFER_MONTHS): Promise<ProspectInvite | null> {
  const service = createServiceClient();
  const { data: pizzeria } = await service.from("pizzeria").select(PIZZERIA_COLS).eq("id", pizzeriaId).maybeSingle();
  if (!pizzeria) return null;

  const { data: existing } = await service
    .from("prospect_invite")
    .select("id, pizzeria_id, token, expires_at, trial_months")
    .eq("pizzeria_id", pizzeriaId)
    .eq("status", "pending")
    .gt("expires_at", new Date().toISOString())
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (existing) {
    return { id: existing.id, pizzeriaId: existing.pizzeria_id, token: existing.token, expiresAt: existing.expires_at, trialMonths: normalizeTrialMonths(existing.trial_months), pizzeria };
  }

  const token = randomBytes(16).toString("base64url");
  const { data: created, error } = await service
    .from("prospect_invite")
    .insert({ pizzeria_id: pizzeriaId, token, trial_months: trialMonths })
    .select("id, pizzeria_id, token, expires_at, trial_months")
    .single();
  if (error || !created) return null;
  return { id: created.id, pizzeriaId: created.pizzeria_id, token: created.token, expiresAt: created.expires_at, trialMonths: normalizeTrialMonths(created.trial_months), pizzeria };
}

/**
 * Règle l'offre gratuite de l'invitation pending (carte CRM), en la créant au
 * besoin. Le lien ne change pas : un QR déjà imprimé porte la nouvelle durée.
 */
export async function setInviteTrialMonths(pizzeriaId: string, trialMonths: number): Promise<ProspectInvite | null> {
  const invite = await getOrCreateInvite(pizzeriaId, trialMonths);
  if (!invite || invite.trialMonths === trialMonths) return invite;
  const { error } = await createServiceClient().from("prospect_invite").update({ trial_months: trialMonths }).eq("id", invite.id);
  return error ? null : { ...invite, trialMonths };
}

/**
 * Invitation valide pour ce token : pending, non expirée, slug correspondant
 * (si fourni) et owner actuel toujours admin plateforme — sinon null.
 */
export async function findValidInvite(token: string, slug?: string): Promise<ProspectInvite | null> {
  if (!token) return null;
  const service = createServiceClient();
  const { data } = await service
    .from("prospect_invite")
    .select(`id, pizzeria_id, token, expires_at, trial_months, pizzeria:pizzeria_id (${PIZZERIA_COLS})`)
    .eq("token", token)
    .eq("status", "pending")
    .gt("expires_at", new Date().toISOString())
    .maybeSingle();
  const pizzeria = data?.pizzeria as ProspectInvitePizzeria | null | undefined;
  if (!data || !pizzeria) return null;
  if (slug && pizzeria.slug !== slug) return null;
  if (!(await ownerIsPlatformAdmin(service, pizzeria.owner_id))) return null;
  return { id: data.id, pizzeriaId: data.pizzeria_id, token: data.token, expiresAt: data.expires_at, trialMonths: normalizeTrialMonths(data.trial_months), pizzeria };
}

/**
 * Transfert effectif : la pizzeria change d'owner, l'invitation est consommée
 * et l'essai démarre pour la durée de son offre (`trialMonths`).
 */
export async function executeInviteTransfer(inviteId: string, pizzeriaId: string, targetUserId: string, trialMonths: number): Promise<boolean> {
  const service = createServiceClient();
  // published: true — un prospect « perdu » (site fermé) qui finit par
  // réclamer son site doit le retrouver en ligne. is_demo: false — il devient
  // un vrai site client.
  const { error } = await service
    .from("pizzeria")
    .update({ owner_id: targetUserId, published: true, is_demo: false })
    .eq("id", pizzeriaId);
  if (error) return false;
  const claimedAt = new Date().toISOString();
  await service
    .from("prospect_invite")
    .update({ status: "claimed", claimed_at: claimedAt, claimed_by: targetUserId })
    .eq("id", inviteId);
  // La démo vient d'être vendue : carte CRM en « gagné » + essai démarré,
  // qui court jusqu'au bout de l'offre du lien — le mur tombe là.
  await markProspectWon(service, pizzeriaId, claimedAt, trialMonths);
  // Nouveau propriétaire réel : le tuto « Bien démarrer » l'attend au dashboard.
  await startTour(service, pizzeriaId, "qr_invite", targetUserId);
  return true;
}

/**
 * Claim différé (dashboard layout, modèle claimOrphanPizzerias) : le prospect
 * avait saisi son email dans le bandeau SANS avoir de compte ; à sa première
 * connexion, l'invitation dont prospect_email correspond lui transfère le
 * site. Best-effort : ne doit jamais casser le dashboard.
 */
export async function claimPendingInvitesByEmail(): Promise<void> {
  const user = await getSessionUser();
  if (!user?.email) return;
  try {
    const service = createServiceClient();
    const { data: invites } = await service
      .from("prospect_invite")
      .select("id, pizzeria_id, trial_months, pizzeria:pizzeria_id (owner_id)")
      .eq("status", "pending")
      .ilike("prospect_email", user.email)
      .gt("expires_at", new Date().toISOString());
    if (!invites?.length) return;

    // Même règle que transferPizzeria : un compte = une pizzeria max.
    const { count } = await service.from("pizzeria").select("id", { count: "exact", head: true }).eq("owner_id", user.id);
    if ((count ?? 0) > 0) return;

    for (const invite of invites) {
      const ownerId = (invite.pizzeria as { owner_id: string | null } | null)?.owner_id ?? null;
      if (!(await ownerIsPlatformAdmin(service, ownerId))) continue;
      await executeInviteTransfer(invite.id, invite.pizzeria_id, user.id, normalizeTrialMonths(invite.trial_months));
      return; // une seule : la limite « 1 pizzeria par compte » s'applique.
    }
  } catch (e) {
    console.warn("[prospect-invite] claim par email échoué", e);
  }
}

/**
 * Email attendu par l'invitation pending (saisi dans le bandeau ou par
 * l'admin depuis Réglages > Transfert) : le site ira à ce compte dès sa
 * première connexion. null si personne n'est attendu.
 */
export async function getPendingInviteEmail(pizzeriaId: string): Promise<{ email: string; submittedAt: string | null } | null> {
  const { data } = await createServiceClient()
    .from("prospect_invite")
    .select("prospect_email, email_submitted_at")
    .eq("pizzeria_id", pizzeriaId)
    .eq("status", "pending")
    .gt("expires_at", new Date().toISOString())
    .not("prospect_email", "is", null)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!data?.prospect_email) return null;
  return { email: data.prospect_email, submittedAt: data.email_submitted_at };
}

/**
 * URL de l'invitation pending de la pizzeria, pour affichage dans les réglages
 * (RSC, après gate admin) — null si aucune n'existe encore : elle sera créée
 * au premier téléchargement du PDF ou via « Régénérer ».
 */
export async function getPendingInviteUrl(pizzeriaId: string): Promise<string | null> {
  const service = createServiceClient();
  const [{ data: invite }, { data: pizzeria }] = await Promise.all([
    service
      .from("prospect_invite")
      .select("token")
      .eq("pizzeria_id", pizzeriaId)
      .eq("status", "pending")
      .gt("expires_at", new Date().toISOString())
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
    service.from("pizzeria").select("slug, custom_domain, domain_status").eq("id", pizzeriaId).maybeSingle(),
  ]);
  if (!invite || !pizzeria) return null;
  return prospectInviteUrl(pizzeria, invite.token);
}
