import "server-only";
/**
 * Forneria — transfert de propriété par le pizzaiolo (vente du fonds de
 * commerce) : le vendeur saisit l'email du repreneur dans ses Réglages, le
 * repreneur reçoit un lien /reprise/{token} et récupère le site en se
 * connectant ou en créant son compte. Distinct du flux QR de prospection
 * (prospect-invite.ts) : pas de passage CRM « gagné », pas d'essai posé,
 * abonnement inchangé — Pierre le gère à la main, prévenu via le journal CRM.
 * Écritures en service role : la table n'a aucune policy insert/update.
 */
import { cookies } from "next/headers";
import { getSessionUser } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { logProspectEventForPizzeria } from "./crm-won";
import { startTour } from "./onboarding-tour-server";
import { publicBaseUrl, platformBaseUrl } from "./public-url";
import { isTransferClaimable, claimRefusalReason } from "./owner-transfer-rules";
import { sendEmail, ownerTransferCompletedEmail, ownerTransferSellerEmail } from "./integrations/email";

/** Cookie httpOnly posé avant la redirection signup/login depuis /reprise :
 * le claim différé du dashboard retrouve le token même si le repreneur
 * s'inscrit avec un autre email que celui saisi par le vendeur. */
export const OWNER_TRANSFER_COOKIE = "forneria_reprise";

export type OwnerTransferPizzeria = {
  id: string;
  slug: string;
  name: string;
  owner_id: string | null;
  logo_url: string | null;
  custom_domain: string | null;
  domain_status: string | null;
};

export type OwnerTransfer = {
  id: string;
  token: string;
  toEmail: string;
  fromOwnerId: string;
  pizzeria: OwnerTransferPizzeria;
};

export type PendingOwnerTransfer = { id: string; toEmail: string; expiresAt: string; createdAt: string };

const PIZZERIA_COLS = "id, slug, name, owner_id, logo_url, custom_domain, domain_status";

/** URL du lien envoyé au repreneur — toujours la plateforme, jamais le domaine perso. */
export function ownerTransferUrl(token: string): string {
  return `${platformBaseUrl()}/reprise/${token}`;
}

/** Transfert pending non expiré de la pizzeria, pour les Réglages (après check ownership RSC). */
export async function getPendingOwnerTransfer(pizzeriaId: string): Promise<PendingOwnerTransfer | null> {
  const service = createServiceClient();
  const { data } = await service
    .from("owner_transfer")
    .select("id, to_email, expires_at, created_at")
    .eq("pizzeria_id", pizzeriaId)
    .eq("status", "pending")
    .gt("expires_at", new Date().toISOString())
    .maybeSingle();
  if (!data) return null;
  return { id: data.id, toEmail: data.to_email, expiresAt: data.expires_at, createdAt: data.created_at };
}

/**
 * Transfert valide pour ce token : pending, non expiré, et la pizzeria
 * appartient ENCORE au vendeur qui l'a initié (revérifié à CHAQUE lecture :
 * si l'owner a changé entre-temps, le lien est inerte).
 */
export async function findValidOwnerTransfer(token: string): Promise<OwnerTransfer | null> {
  if (!token) return null;
  const service = createServiceClient();
  const { data } = await service
    .from("owner_transfer")
    .select(`id, token, to_email, from_owner_id, status, expires_at, pizzeria:pizzeria_id (${PIZZERIA_COLS})`)
    .eq("token", token)
    .maybeSingle();
  const pizzeria = data?.pizzeria as OwnerTransferPizzeria | null | undefined;
  if (!data || !pizzeria) return null;
  if (!isTransferClaimable(data, pizzeria.owner_id)) return null;
  return { id: data.id, token: data.token, toEmail: data.to_email, fromOwnerId: data.from_owner_id, pizzeria };
}

/**
 * Transfert effectif : la pizzeria change d'owner, le transfert est consommé.
 * Ni markProspectWon ni published (l'abonnement est inchangé ; un site
 * volontairement dépublié ne se republie pas dans le dos du repreneur).
 */
export async function executeOwnerTransfer(transfer: OwnerTransfer, targetUserId: string): Promise<boolean> {
  const service = createServiceClient();
  // Garde atomique : l'update n'aboutit que si le vendeur est toujours owner
  // (course avec un transfert admin ou un double claim). is_demo: false —
  // défensif, le vendeur est déjà un client.
  const { data: moved, error } = await service
    .from("pizzeria")
    .update({ owner_id: targetUserId, is_demo: false })
    .eq("id", transfer.pizzeria.id)
    .eq("owner_id", transfer.fromOwnerId)
    .select("id");
  if (error || !moved?.length) return false;

  const claimedAt = new Date().toISOString();
  await service
    .from("owner_transfer")
    .update({ status: "claimed", claimed_at: claimedAt, claimed_by: targetUserId })
    .eq("id", transfer.id);

  await logProspectEventForPizzeria(
    service,
    transfer.pizzeria.id,
    "Transfert de propriété effectué : le repreneur a récupéré le site — abonnement à gérer à la main.",
  );
  // La pizzeria a déjà vécu son tuto ; le repreneur, lui, découvre le dashboard.
  await startTour(service, transfer.pizzeria.id, "owner_transfer", targetUserId, { force: true });

  // Emails best-effort (sendEmail ne throw jamais) : repreneur puis vendeur.
  const { name, logo_url } = transfer.pizzeria;
  const [{ data: buyer }, { data: seller }] = await Promise.all([
    service.from("profiles").select("email").eq("id", targetUserId).maybeSingle(),
    service.from("profiles").select("email").eq("id", transfer.fromOwnerId).maybeSingle(),
  ]);
  if (buyer?.email) {
    await sendEmail({
      to: buyer.email,
      ...ownerTransferCompletedEmail({
        pizzeriaName: name,
        logoUrl: logo_url,
        loginUrl: `${platformBaseUrl()}/login`,
        siteUrl: publicBaseUrl(transfer.pizzeria),
      }),
    });
  }
  if (seller?.email) {
    await sendEmail({
      to: seller.email,
      ...ownerTransferSellerEmail({ pizzeriaName: name, logoUrl: logo_url, buyerEmail: buyer?.email ?? transfer.toEmail }),
    });
  }
  return true;
}

/**
 * Claim différé (dashboard layout, après claimPendingInvitesByEmail) : le
 * repreneur vient de créer son compte — la confirmation d'email a perdu le
 * redirectTo vers /reprise. On retrouve son transfert 1) par le cookie posé
 * sur /reprise (couvre l'inscription sous un AUTRE email que celui saisi par
 * le vendeur), 2) sinon par correspondance d'email. Best-effort : ne doit
 * jamais casser le dashboard. Le cookie devient inerte une fois le transfert
 * consommé (pas de delete possible en RSC, même posture que le bandeau
 * prospect).
 */
export async function claimPendingOwnerTransfers(): Promise<void> {
  const user = await getSessionUser();
  if (!user) return;
  try {
    const service = createServiceClient();
    const candidates: OwnerTransfer[] = [];

    const token = (await cookies()).get(OWNER_TRANSFER_COOKIE)?.value;
    if (token) {
      const byToken = await findValidOwnerTransfer(token);
      if (byToken) candidates.push(byToken);
    }

    if (!candidates.length && user.email) {
      const { data: rows } = await service
        .from("owner_transfer")
        .select(`id, token, to_email, from_owner_id, status, expires_at, pizzeria:pizzeria_id (${PIZZERIA_COLS})`)
        .eq("status", "pending")
        .ilike("to_email", user.email)
        .gt("expires_at", new Date().toISOString());
      for (const row of rows ?? []) {
        const pizzeria = row.pizzeria as OwnerTransferPizzeria | null;
        if (!pizzeria || !isTransferClaimable(row, pizzeria.owner_id)) continue;
        candidates.push({ id: row.id, token: row.token, toEmail: row.to_email, fromOwnerId: row.from_owner_id, pizzeria });
      }
    }
    if (!candidates.length) return;

    // Même règle que les autres flux : un compte = une pizzeria max.
    const { count } = await service.from("pizzeria").select("id", { count: "exact", head: true }).eq("owner_id", user.id);
    for (const transfer of candidates) {
      if (claimRefusalReason({ targetId: user.id, fromOwnerId: transfer.fromOwnerId, targetPizzeriaCount: count ?? 0 })) {
        continue;
      }
      if (await executeOwnerTransfer(transfer, user.id)) return; // une seule.
    }
  } catch (e) {
    console.warn("[owner-transfer] claim différé échoué", e);
  }
}
