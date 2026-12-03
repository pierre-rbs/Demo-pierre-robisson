"use server";
/**
 * Forneria — actions du transfert de propriété par le pizzaiolo : le vendeur
 * initie/annule/renvoie l'invitation depuis ses Réglages, le repreneur accepte
 * depuis la page publique /reprise/{token}. La sécurité côté vendeur est
 * l'ownership (client user, RLS) ; côté repreneur, la possession du token
 * envoyé à l'email saisi par le vendeur — qui peut annuler à tout moment.
 */
import { randomBytes } from "crypto";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { logProspectEventForPizzeria } from "../crm-won";
import { validateBuyerEmail, claimRefusalReason, OWNER_TRANSFER_EXPIRY_DAYS } from "../owner-transfer-rules";
import {
  OWNER_TRANSFER_COOKIE,
  ownerTransferUrl,
  findValidOwnerTransfer,
  executeOwnerTransfer,
} from "../owner-transfer";
import { sendEmail, ownerTransferInviteEmail } from "../integrations/email";

export type OwnerTransferActionResult = { ok: true } | { ok: false; error: string };

/** Vendeur authentifié + pizzeria à lui (client user : la RLS fait foi). */
async function getSeller(pizzeriaId: string) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  const { data: pizzeria } = await supabase
    .from("pizzeria")
    .select("id, name, logo_url")
    .eq("id", pizzeriaId)
    .eq("owner_id", user.id)
    .maybeSingle();
  if (!pizzeria) return null;
  return { user, pizzeria };
}

/** Le vendeur initie le transfert : insert + email d'invitation au repreneur. */
export async function initiateOwnerTransfer(pizzeriaId: string, buyerEmail: string): Promise<OwnerTransferActionResult> {
  const seller = await getSeller(pizzeriaId);
  if (!seller) return { ok: false, error: "Non autorisé." };

  const checked = validateBuyerEmail(seller.user.email, buyerEmail);
  if (!checked.ok) return checked;

  const service = createServiceClient();
  const { data: existing } = await service
    .from("owner_transfer")
    .select("id, expires_at")
    .eq("pizzeria_id", pizzeriaId)
    .eq("status", "pending")
    .maybeSingle();
  if (existing && Date.parse(existing.expires_at) > Date.now()) {
    return { ok: false, error: "Un transfert est déjà en attente. Annule-le d'abord pour en lancer un autre." };
  }
  // Pending expiré : on le clôture pour libérer l'index unique partiel.
  if (existing) await service.from("owner_transfer").update({ status: "cancelled" }).eq("id", existing.id);

  // Fail fast si le compte du repreneur existe déjà et possède un établissement
  // (revérifié de toute façon au claim).
  const { data: target } = await service.from("profiles").select("id").ilike("email", checked.email).maybeSingle();
  if (target) {
    const { count } = await service.from("pizzeria").select("id", { count: "exact", head: true }).eq("owner_id", target.id);
    const refusal = claimRefusalReason({ targetId: target.id, fromOwnerId: seller.user.id, targetPizzeriaCount: count ?? 0 });
    if (refusal) return { ok: false, error: refusal };
  }

  const token = randomBytes(16).toString("base64url");
  const { error } = await service.from("owner_transfer").insert({
    pizzeria_id: pizzeriaId,
    from_owner_id: seller.user.id,
    to_email: checked.email,
    token,
    expires_at: new Date(Date.now() + OWNER_TRANSFER_EXPIRY_DAYS * 86400_000).toISOString(),
  });
  if (error) return { ok: false, error: "Impossible de lancer le transfert, réessaie." };

  await sendEmail({
    to: checked.email,
    ...ownerTransferInviteEmail({ pizzeriaName: seller.pizzeria.name, logoUrl: seller.pizzeria.logo_url, claimUrl: ownerTransferUrl(token) }),
  });
  await logProspectEventForPizzeria(
    service,
    pizzeriaId,
    `Transfert de propriété initié vers ${checked.email} — abonnement à gérer à la main.`,
  );
  revalidatePath("/dashboard/reglages");
  return { ok: true };
}

/** Le vendeur annule le transfert en attente : le lien devient inerte. */
export async function cancelOwnerTransfer(pizzeriaId: string): Promise<OwnerTransferActionResult> {
  const seller = await getSeller(pizzeriaId);
  if (!seller) return { ok: false, error: "Non autorisé." };

  const service = createServiceClient();
  const { error } = await service
    .from("owner_transfer")
    .update({ status: "cancelled" })
    .eq("pizzeria_id", pizzeriaId)
    .eq("status", "pending");
  if (error) return { ok: false, error: "L'annulation a échoué, réessaie." };
  await logProspectEventForPizzeria(service, pizzeriaId, "Transfert de propriété annulé par le vendeur.");
  revalidatePath("/dashboard/reglages");
  return { ok: true };
}

/** Le vendeur renvoie l'email d'invitation du transfert en attente. */
export async function resendOwnerTransferEmail(pizzeriaId: string): Promise<OwnerTransferActionResult> {
  const seller = await getSeller(pizzeriaId);
  if (!seller) return { ok: false, error: "Non autorisé." };

  const service = createServiceClient();
  const { data: pending } = await service
    .from("owner_transfer")
    .select("token, to_email, expires_at")
    .eq("pizzeria_id", pizzeriaId)
    .eq("status", "pending")
    .gt("expires_at", new Date().toISOString())
    .maybeSingle();
  if (!pending) return { ok: false, error: "Aucun transfert en attente." };

  const sent = await sendEmail({
    to: pending.to_email,
    ...ownerTransferInviteEmail({ pizzeriaName: seller.pizzeria.name, logoUrl: seller.pizzeria.logo_url, claimUrl: ownerTransferUrl(pending.token) }),
  });
  if (!sent.ok) return { ok: false, error: "L'envoi a échoué, réessaie." };
  return { ok: true };
}

/** Le repreneur connecté accepte le transfert depuis /reprise/{token}. */
export async function acceptOwnerTransfer(token: string): Promise<OwnerTransferActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Connecte-toi pour récupérer le site." };

  const transfer = await findValidOwnerTransfer(token);
  if (!transfer) return { ok: false, error: "Ce lien de reprise n'est plus valable." };

  const service = createServiceClient();
  const { count } = await service.from("pizzeria").select("id", { count: "exact", head: true }).eq("owner_id", user.id);
  const refusal = claimRefusalReason({ targetId: user.id, fromOwnerId: transfer.fromOwnerId, targetPizzeriaCount: count ?? 0 });
  if (refusal) return { ok: false, error: refusal };

  if (!(await executeOwnerTransfer(transfer, user.id))) {
    return { ok: false, error: "Le transfert a échoué, réessaie." };
  }
  return { ok: true };
}

/**
 * Le repreneur non connecté part vers signup/login : on mémorise le token en
 * cookie httpOnly pour que le claim différé du dashboard le retrouve, même si
 * la confirmation d'email perd le redirectTo ou s'il s'inscrit avec un autre
 * email que celui saisi par le vendeur. Token validé avant pose.
 */
export async function rememberOwnerTransferToken(token: string): Promise<void> {
  const transfer = await findValidOwnerTransfer(token);
  if (!transfer) return;
  (await cookies()).set(OWNER_TRANSFER_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: OWNER_TRANSFER_EXPIRY_DAYS * 86400,
  });
}
