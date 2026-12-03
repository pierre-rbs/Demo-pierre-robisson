"use server";
/**
 * Forneria — gestion des collaborateurs par le pizzaiolo : inviter, modifier
 * les droits, suspendre, retirer.
 *
 * Toutes ces actions sont réservées au PROPRIÉTAIRE (getOwnerContext("owner")).
 * Un salarié à qui l'on a donné les réglages gère le service, pas les accès de
 * ses collègues — sinon la case « réglages » vaudrait toutes les autres.
 *
 * Les écritures passent par le service role : la table pizzeria_member n'a
 * aucune policy d'écriture, exactement comme owner_transfer et prospect_invite.
 * Un token d'invitation ou une liste de sections ne doivent jamais être
 * modifiables depuis un JWT, fût-ce celui du patron.
 */
import { randomBytes } from "crypto";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { createServiceClient } from "@/lib/supabase/service";
import { getSessionUser } from "@/lib/supabase/server";
import { getOwnerContext } from "../owner";
import { sendEmail, staffInviteEmail } from "../integrations/email";
import { SECTION_LABELS, type Section } from "../sections";
import { executeStaffJoin, findValidStaffInvite, staffJoinUrl, STAFF_INVITE_COOKIE } from "../staff";
import { joinRefusalReason, MEMBER_INVITE_EXPIRY_DAYS, validateMemberEmail, validateSections } from "../staff-rules";

export type StaffActionResult = { ok: true } | { ok: false; error: string };

function freshToken(): string {
  return randomBytes(16).toString("base64url");
}

function expiresAt(): string {
  return new Date(Date.now() + MEMBER_INVITE_EXPIRY_DAYS * 86400_000).toISOString();
}

/** Envoie (ou renvoie) le mail d'invitation. Best-effort, jamais bloquant. */
async function sendInvite(pizzeriaId: string, email: string, sections: Section[], token: string): Promise<void> {
  const service = createServiceClient();
  const { data: pz } = await service
    .from("pizzeria")
    .select("name, logo_url, cuisine")
    .eq("id", pizzeriaId)
    .maybeSingle();
  if (!pz) return;
  await sendEmail({
    to: email,
    ...staffInviteEmail({
      pizzeriaName: pz.name,
      logoUrl: pz.logo_url,
      cuisine: pz.cuisine,
      sectionLabels: sections.map((s) => SECTION_LABELS[s]),
      joinUrl: staffJoinUrl(token),
      expiryDays: MEMBER_INVITE_EXPIRY_DAYS,
    }),
  });
}

/**
 * Invite un salarié. Ré-inviter une adresse déjà présente met sa ligne à jour
 * plutôt que d'échouer sur l'index unique : c'est ce que le pizzaiolo attend
 * quand il retape une adresse qu'il croyait ne pas avoir saisie.
 */
export async function inviteMember(input: {
  name: string;
  email: string;
  sections: string[];
}): Promise<StaffActionResult> {
  const ctx = await getOwnerContext("owner");
  if (!ctx) return { ok: false, error: "Non autorisé." };
  const user = await getSessionUser();

  const checkedEmail = validateMemberEmail(user?.email, input.email);
  if (!checkedEmail.ok) return checkedEmail;
  const checkedSections = validateSections(input.sections);
  if (!checkedSections.ok) return checkedSections;
  const { email } = checkedEmail;
  const { sections } = checkedSections;

  const service = createServiceClient();

  // Fail fast si le compte existe déjà et possède un établissement : le claim
  // le refuserait de toute façon (staff-rules.joinRefusalReason), autant le
  // dire tout de suite plutôt qu'après un mail parti pour rien.
  const { data: target } = await service.from("profiles").select("id").ilike("email", email).maybeSingle();
  if (target) {
    const { count } = await service
      .from("pizzeria")
      .select("id", { count: "exact", head: true })
      .eq("owner_id", target.id);
    if ((count ?? 0) > 0) return { ok: false, error: "Ce compte possède déjà un établissement." };
  }

  const { data: existing } = await service
    .from("pizzeria_member")
    .select("id, status")
    .eq("pizzeria_id", ctx.pizzeriaId)
    .ilike("email", email)
    .maybeSingle();

  const token = freshToken();
  if (existing) {
    // Déjà en poste : on ne renvoie pas de mail d'invitation, on met à jour
    // ses droits — c'est updateMemberSections que le patron cherchait.
    if (existing.status === "active") {
      const { error } = await service.from("pizzeria_member").update({ sections, name: input.name.trim() }).eq("id", existing.id);
      if (error) return { ok: false, error: "Impossible d'enregistrer, réessaie." };
      revalidatePath("/dashboard/reglages");
      return { ok: true };
    }
    const { error } = await service
      .from("pizzeria_member")
      .update({ name: input.name.trim(), sections, status: "pending", token, expires_at: expiresAt() })
      .eq("id", existing.id);
    if (error) return { ok: false, error: "Impossible d'envoyer l'invitation, réessaie." };
  } else {
    const { error } = await service.from("pizzeria_member").insert({
      pizzeria_id: ctx.pizzeriaId,
      email,
      name: input.name.trim(),
      sections,
      status: "pending",
      token,
      expires_at: expiresAt(),
      invited_by: ctx.userId,
    });
    if (error) return { ok: false, error: "Impossible d'envoyer l'invitation, réessaie." };
  }

  // Le compte existe déjà : le claim différé le rattachera à sa prochaine
  // ouverture du dashboard, même s'il ne clique jamais sur le lien.
  await sendInvite(ctx.pizzeriaId, email, sections, token);
  revalidatePath("/dashboard/reglages");
  return { ok: true };
}

/** Recoche les sections d'un collaborateur (invité comme actif). */
export async function updateMemberSections(memberId: string, sections: string[]): Promise<StaffActionResult> {
  const ctx = await getOwnerContext("owner");
  if (!ctx) return { ok: false, error: "Non autorisé." };
  const checked = validateSections(sections);
  if (!checked.ok) return checked;

  const service = createServiceClient();
  const { error } = await service
    .from("pizzeria_member")
    .update({ sections: checked.sections })
    .eq("id", memberId)
    .eq("pizzeria_id", ctx.pizzeriaId); // l'ancrage sur l'établissement actif fait office de garde
  if (error) return { ok: false, error: "Impossible d'enregistrer, réessaie." };
  revalidatePath("/dashboard/reglages");
  return { ok: true };
}

/** Renvoie l'invitation avec un token neuf et une expiration repoussée. */
export async function resendMemberInvite(memberId: string): Promise<StaffActionResult> {
  const ctx = await getOwnerContext("owner");
  if (!ctx) return { ok: false, error: "Non autorisé." };

  const service = createServiceClient();
  const { data: member } = await service
    .from("pizzeria_member")
    .select("id, email, sections, status")
    .eq("id", memberId)
    .eq("pizzeria_id", ctx.pizzeriaId)
    .maybeSingle();
  if (!member) return { ok: false, error: "Collaborateur introuvable." };
  if (member.status === "active") return { ok: false, error: "Ce collaborateur a déjà son accès." };

  const token = freshToken();
  const { error } = await service
    .from("pizzeria_member")
    .update({ token, expires_at: expiresAt(), status: "pending" })
    .eq("id", member.id);
  if (error) return { ok: false, error: "Impossible de renvoyer l'invitation, réessaie." };

  const checked = validateSections(member.sections);
  await sendInvite(ctx.pizzeriaId, member.email, checked.ok ? checked.sections : [], token);
  revalidatePath("/dashboard/reglages");
  return { ok: true };
}

/**
 * Suspend l'accès sans effacer la ligne : le salarié en congé, ou celui dont
 * on doute, se rouvre d'un clic — et le journal de caisse garde un nom en face
 * de ses encaissements passés.
 */
export async function setMemberSuspended(memberId: string, suspended: boolean): Promise<StaffActionResult> {
  const ctx = await getOwnerContext("owner");
  if (!ctx) return { ok: false, error: "Non autorisé." };

  const service = createServiceClient();
  const { data: member } = await service
    .from("pizzeria_member")
    .select("id, user_id, status")
    .eq("id", memberId)
    .eq("pizzeria_id", ctx.pizzeriaId)
    .maybeSingle();
  if (!member) return { ok: false, error: "Collaborateur introuvable." };
  // Une invitation jamais acceptée n'a pas d'accès à suspendre : elle se
  // retire (removeMember), elle ne se met pas en pause.
  if (!member.user_id) return { ok: false, error: "Cette invitation n'a pas encore été acceptée." };

  const { error } = await service
    .from("pizzeria_member")
    .update({ status: suspended ? "suspended" : "active" })
    .eq("id", member.id);
  if (error) return { ok: false, error: "Impossible d'enregistrer, réessaie." };
  revalidatePath("/dashboard/reglages");
  return { ok: true };
}

/** Retire le collaborateur : son compte reste, son accès à l'établissement non. */
export async function removeMember(memberId: string): Promise<StaffActionResult> {
  const ctx = await getOwnerContext("owner");
  if (!ctx) return { ok: false, error: "Non autorisé." };

  const service = createServiceClient();
  const { error } = await service
    .from("pizzeria_member")
    .delete()
    .eq("id", memberId)
    .eq("pizzeria_id", ctx.pizzeriaId);
  if (error) return { ok: false, error: "Impossible de retirer ce collaborateur, réessaie." };
  revalidatePath("/dashboard/reglages");
  return { ok: true };
}

/* -------------------------------------------------------------------------- */
/* Côté salarié : /rejoindre/{token}                                           */
/* -------------------------------------------------------------------------- */

/** Le salarié connecté accepte l'invitation depuis /rejoindre/{token}. */
export async function acceptStaffInvite(token: string): Promise<StaffActionResult> {
  const user = await getSessionUser();
  if (!user) return { ok: false, error: "Connecte-toi pour rejoindre l'équipe." };

  const invite = await findValidStaffInvite(token);
  if (!invite) return { ok: false, error: "Cette invitation n'est plus valable." };

  const service = createServiceClient();
  const { count } = await service
    .from("pizzeria")
    .select("id", { count: "exact", head: true })
    .eq("owner_id", user.id);
  const refusal = joinRefusalReason({
    targetOwnsAPizzeria: (count ?? 0) > 0,
    isOwnerOfThisPizzeria: invite.ownerId === user.id,
  });
  if (refusal) return { ok: false, error: refusal };

  if (!(await executeStaffJoin(invite.id, user.id))) {
    return { ok: false, error: "Le rattachement a échoué, réessaie." };
  }
  return { ok: true };
}

/**
 * Le salarié non connecté part vers signup/login : on mémorise le token en
 * cookie httpOnly, pour que son retour aboutisse même si la confirmation
 * d'email perd le redirectTo. Filet supplémentaire : claimPendingStaffInvites
 * rattrape le cas où il s'inscrit avec l'adresse invitée sans jamais rouvrir
 * le lien. Token validé avant pose.
 */
export async function rememberStaffInviteToken(token: string): Promise<void> {
  const invite = await findValidStaffInvite(token);
  if (!invite) return;
  (await cookies()).set(STAFF_INVITE_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: MEMBER_INVITE_EXPIRY_DAYS * 86400,
  });
}
