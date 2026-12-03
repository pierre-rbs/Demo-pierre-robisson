"use server";
/**
 * Forneria — actions du kit de prospection : le prospect réclame son site
 * depuis le bandeau de la vitrine (action publique, anonyme), l'admin
 * régénère le lien d'invitation depuis les réglages.
 */
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { isPlatformAdminEmail } from "../platform-admin";
import { publicBaseUrl } from "../public-url";
import {
  findValidInvite,
  executeInviteTransfer,
  getOrCreateInvite,
  prospectInviteUrl,
} from "../prospect-invite";
import { sendEmail, prospectTransferredEmail, prospectSignupEmail } from "../integrations/email";
import { normalizeTrialMonths, trialOfferFree } from "../subscription";

const EMAIL_RE = /^\S+@\S+\.\S+$/;

function platformUrl(path: string): string {
  const site = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3100";
  return `${site.replace(/\/$/, "")}${path}`;
}

/**
 * Le prospect saisit son email dans le bandeau. Compte existant (sans
 * pizzeria) → transfert immédiat + email de connexion. Pas de compte → email
 * mémorisé sur l'invitation + email d'inscription, le transfert se fera par
 * correspondance d'email au premier passage dashboard. La sécurité repose sur
 * la possession du token (courrier physique) : findValidInvite revérifie que
 * l'owner actuel est toujours un admin plateforme.
 */
export async function claimProspectInvite(
  token: string,
  email: string,
): Promise<{ ok: true; mode: "transferred" | "signup" } | { ok: false; error: string }> {
  const cleaned = email.trim();
  if (!EMAIL_RE.test(cleaned)) return { ok: false, error: "Email invalide." };

  const invite = await findValidInvite(token);
  if (!invite) return { ok: false, error: "Cette offre n'est plus disponible." };

  const { pizzeria } = invite;
  const siteUrl = publicBaseUrl(pizzeria);
  const offer = trialOfferFree(invite.trialMonths);
  const service = createServiceClient();
  const { data: target } = await service.from("profiles").select("id").ilike("email", cleaned).maybeSingle();

  if (!target) {
    const { error } = await service
      .from("prospect_invite")
      .update({ prospect_email: cleaned, email_submitted_at: new Date().toISOString() })
      .eq("id", invite.id);
    if (error) return { ok: false, error: "Impossible d'enregistrer ta demande, réessaie." };
    await sendEmail({
      to: cleaned,
      ...prospectSignupEmail({ pizzeriaName: pizzeria.name, logoUrl: pizzeria.logo_url, signupUrl: platformUrl("/signup"), offer }),
    });
    return { ok: true, mode: "signup" };
  }

  if (target.id === pizzeria.owner_id) return { ok: false, error: "Ce site t'appartient déjà." };
  const { count } = await service.from("pizzeria").select("id", { count: "exact", head: true }).eq("owner_id", target.id);
  if ((count ?? 0) > 0) return { ok: false, error: "Ce compte possède déjà une pizzeria." };

  if (!(await executeInviteTransfer(invite.id, invite.pizzeriaId, target.id, invite.trialMonths))) {
    return { ok: false, error: "Le transfert a échoué, réessaie." };
  }
  await sendEmail({
    to: cleaned,
    ...prospectTransferredEmail({ pizzeriaName: pizzeria.name, logoUrl: pizzeria.logo_url, loginUrl: platformUrl("/login"), siteUrl, offer }),
  });
  return { ok: true, mode: "transferred" };
}

/**
 * Régénère le lien d'invitation (réglages, admin plateforme) : révoque la
 * pending existante — l'ancien QR devient inerte — et en crée une neuve, qui
 * reprend l'offre gratuite réglée dans le CRM.
 */
export async function regenerateProspectInvite(
  pizzeriaId: string,
): Promise<{ ok: true; url: string } | { ok: false; error: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user || !isPlatformAdminEmail(user.email)) return { ok: false, error: "Non autorisé." };

  const { data: owned } = await supabase
    .from("pizzeria")
    .select("id")
    .eq("id", pizzeriaId)
    .eq("owner_id", user.id)
    .maybeSingle();
  if (!owned) return { ok: false, error: "Cette pizzeria ne t'appartient pas." };

  const service = createServiceClient();
  const { data: current } = await service
    .from("prospect_invite")
    .select("trial_months")
    .eq("pizzeria_id", pizzeriaId)
    .eq("status", "pending")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  await service.from("prospect_invite").update({ status: "revoked" }).eq("pizzeria_id", pizzeriaId).eq("status", "pending");

  const invite = await getOrCreateInvite(pizzeriaId, normalizeTrialMonths(current?.trial_months));
  if (!invite) return { ok: false, error: "La régénération a échoué, réessaie." };
  return { ok: true, url: prospectInviteUrl(invite.pizzeria, invite.token) };
}
