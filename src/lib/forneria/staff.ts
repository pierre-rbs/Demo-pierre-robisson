import "server-only";
/**
 * Forneria — l'appartenance d'un compte à un établissement.
 *
 * Deux façons d'être chez soi dans un back-office : en être le PROPRIÉTAIRE
 * (pizzeria.owner_id, toutes les sections d'office) ou en être un
 * COLLABORATEUR (une ligne pizzeria_member active, avec les sections que le
 * patron a cochées). L'admin plateforme, lui, voit tout partout — c'est déjà
 * le cas côté RLS, on se contente ici de dire la même chose à l'interface.
 *
 * Ce module ne décide rien : il répond « qui es-tu ici, et à quoi as-tu
 * droit ». Les refus se prononcent dans getOwnerContext (server actions) et
 * dans les pages RSC ; l'étanchéité réelle, elle, est en base (RLS).
 */
import { cache } from "react";
import { createClient, getSessionUser } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { isPlatformAdminEmail } from "./platform-admin";
import { platformBaseUrl } from "./public-url";
import { ALL_SECTIONS, parseSections, type Section } from "./sections";
import { isInviteClaimable, memberDisplayName } from "./staff-rules";

export type Membership = {
  role: "owner" | "member";
  sections: Section[];
  /** Nom affiché — signe le journal de caisse (cash_entry.operator). */
  displayName: string;
};

/** Les établissements où le compte connecté est collaborateur actif. */
export const listMemberPizzeriaIds = cache(async (): Promise<string[]> => {
  const user = await getSessionUser();
  if (!user) return [];
  const supabase = await createClient();
  // Lecture sous RLS : la policy pizzeria_member_select laisse chacun voir ses
  // propres lignes, pas celles des autres.
  const { data } = await supabase
    .from("pizzeria_member")
    .select("pizzeria_id, sections")
    .eq("user_id", user.id)
    .eq("status", "active");
  // Une ligne active sans aucune section ne donne accès à rien : on l'écarte
  // ici plutôt que de laisser le compte atterrir sur un dashboard vide.
  return (data ?? []).filter((r) => parseSections(r.sections).length > 0).map((r) => r.pizzeria_id);
});

/**
 * Le rôle et les droits du compte connecté sur cet établissement, ou null s'il
 * n'y a rien à y faire. Le propriétaire et l'admin plateforme reçoivent toutes
 * les sections : le back-office n'a rien à leur cacher.
 */
export async function getMembership(pizzeriaId: string, ownerId: string | null): Promise<Membership | null> {
  const user = await getSessionUser();
  if (!user) return null;

  const ownerName = memberDisplayName(
    typeof user.user_metadata?.name === "string" ? user.user_metadata.name : null,
    user.email ?? "",
  );
  if ((ownerId && ownerId === user.id) || isPlatformAdminEmail(user.email)) {
    return { role: "owner", sections: ALL_SECTIONS, displayName: ownerName };
  }

  const supabase = await createClient();
  const { data } = await supabase
    .from("pizzeria_member")
    .select("name, email, sections")
    .eq("pizzeria_id", pizzeriaId)
    .eq("user_id", user.id)
    .eq("status", "active")
    .maybeSingle();
  if (!data) return null;

  const sections = parseSections(data.sections);
  if (sections.length === 0) return null;
  return { role: "member", sections, displayName: memberDisplayName(data.name, data.email) };
}

/**
 * Claim différé, appelé par le layout dashboard et par /onboarding — calque de
 * claimPendingInvitesByEmail (prospect-invite.ts). Le salarié a pu créer son
 * compte par le chemin normal, sans jamais rouvrir le lien du mail : on
 * rattache alors toute invitation en attente dont l'email correspond au sien.
 *
 * Best-effort : ne doit jamais casser le dashboard. Et contrairement au claim
 * d'un site, plusieurs invitations peuvent aboutir d'un coup — être salarié de
 * deux établissements est légitime.
 */
export async function claimPendingStaffInvites(): Promise<void> {
  const user = await getSessionUser();
  if (!user?.email) return;
  try {
    const service = createServiceClient();
    const { data: invites } = await service
      .from("pizzeria_member")
      .select("id, pizzeria_id")
      .is("user_id", null)
      .eq("status", "pending")
      .ilike("email", user.email)
      .gt("expires_at", new Date().toISOString());
    if (!invites?.length) return;

    // Un pizzaiolo installé ne devient pas le salarié d'un autre : sa pizzeria
    // et sa ligne membre se disputeraient la résolution de l'établissement
    // actif. Même règle qu'au claim d'un site (owner-transfer-rules).
    const { count } = await service
      .from("pizzeria")
      .select("id", { count: "exact", head: true })
      .eq("owner_id", user.id);
    if ((count ?? 0) > 0) return;

    await service
      .from("pizzeria_member")
      .update({ user_id: user.id, status: "active", accepted_at: new Date().toISOString(), token: null })
      .in(
        "id",
        invites.map((i) => i.id),
      );
  } catch (e) {
    console.warn("[staff] claim des invitations collaborateur échoué", e);
  }
}

/* -------------------------------------------------------------------------- */
/* L'invitation, côté salarié                                                  */
/* -------------------------------------------------------------------------- */

/**
 * Cookie httpOnly posé avant la redirection signup/login depuis /rejoindre :
 * le salarié part créer son compte et revient sans le token dans l'URL.
 * Même rôle que forneria_reprise pour la vente d'un fonds.
 */
export const STAFF_INVITE_COOKIE = "forneria_invite_staff";

/** URL du lien envoyé au salarié — toujours la plateforme, jamais le domaine perso. */
export function staffJoinUrl(token: string): string {
  return `${platformBaseUrl()}/rejoindre/${token}`;
}

export type StaffInvite = {
  id: string;
  email: string;
  name: string;
  sections: Section[];
  pizzeriaId: string;
  pizzeriaName: string;
  logoUrl: string | null;
  cuisine: string | null;
  ownerId: string | null;
};

/**
 * L'invitation derrière ce token, si elle est encore réclamable. Revalidée à
 * CHAQUE lecture (statut, expiration), pas seulement à l'émission : un lien
 * qui traîne dans une boîte mail ne doit pas rouvrir une porte fermée depuis.
 */
export async function findValidStaffInvite(token: string): Promise<StaffInvite | null> {
  if (!token) return null;
  const service = createServiceClient();
  const { data } = await service
    .from("pizzeria_member")
    .select("id, email, name, sections, status, expires_at, pizzeria_id, pizzeria:pizzeria_id (name, logo_url, cuisine, owner_id)")
    .eq("token", token)
    .maybeSingle();
  if (!data || !isInviteClaimable(data)) return null;
  const pz = data.pizzeria as { name: string; logo_url: string | null; cuisine: string | null; owner_id: string | null } | null;
  if (!pz) return null;
  return {
    id: data.id,
    email: data.email,
    name: data.name,
    sections: parseSections(data.sections),
    pizzeriaId: data.pizzeria_id,
    pizzeriaName: pz.name,
    logoUrl: pz.logo_url,
    cuisine: pz.cuisine,
    ownerId: pz.owner_id,
  };
}

/**
 * Rattache le compte connecté à l'invitation. Le filtre `.is("user_id", null)`
 * n'est pas décoratif : c'est lui qui rend l'opération atomique si deux
 * onglets cliquent en même temps, comme le `.eq("owner_id", …)` du transfert
 * de fonds.
 */
export async function executeStaffJoin(inviteId: string, userId: string): Promise<boolean> {
  const service = createServiceClient();
  const { data, error } = await service
    .from("pizzeria_member")
    .update({ user_id: userId, status: "active", accepted_at: new Date().toISOString(), token: null })
    .eq("id", inviteId)
    .eq("status", "pending")
    .is("user_id", null)
    .select("id")
    .maybeSingle();
  return !error && !!data;
}

/* -------------------------------------------------------------------------- */
/* L'équipe, côté propriétaire                                                 */
/* -------------------------------------------------------------------------- */

export type StaffMember = {
  id: string;
  name: string;
  email: string;
  sections: Section[];
  status: "pending" | "active" | "suspended";
  expiresAt: string;
  createdAt: string;
};

/**
 * L'équipe de l'établissement, pour l'onglet Collaborateurs des Réglages.
 * Lecture sous RLS (policy pizzeria_member_select) : appelée après le gate
 * propriétaire de la page, elle ne rendrait de toute façon rien à un salarié
 * — sinon sa propre ligne.
 */
export async function listStaffMembers(pizzeriaId: string): Promise<StaffMember[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("pizzeria_member")
    .select("id, name, email, sections, status, expires_at, created_at")
    .eq("pizzeria_id", pizzeriaId)
    .order("created_at", { ascending: true });
  return (data ?? []).map((r) => ({
    id: r.id,
    name: r.name,
    email: r.email,
    sections: parseSections(r.sections),
    status: r.status as StaffMember["status"],
    expiresAt: r.expires_at,
    createdAt: r.created_at,
  }));
}
