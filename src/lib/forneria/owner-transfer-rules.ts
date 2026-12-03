/**
 * Forneria — règles pures du transfert de propriété par le pizzaiolo (vente du
 * fonds de commerce). Module sans dépendance serveur : testable en vitest et
 * partagé entre les server actions et le claim différé (owner-transfer.ts).
 */

export const OWNER_TRANSFER_EXPIRY_DAYS = 30;

const EMAIL_RE = /^\S+@\S+\.\S+$/;

/**
 * Valide et normalise (trim + lowercase) l'email du repreneur saisi par le
 * vendeur. Refuse l'email du vendeur lui-même : se transférer son propre site
 * est forcément une erreur de saisie.
 */
export function validateBuyerEmail(
  sellerEmail: string | null | undefined,
  raw: string,
): { ok: true; email: string } | { ok: false; error: string } {
  const email = raw.trim().toLowerCase();
  if (!EMAIL_RE.test(email)) return { ok: false, error: "Email invalide." };
  if (sellerEmail && email === sellerEmail.trim().toLowerCase()) {
    return { ok: false, error: "C'est ton propre email — saisis celui du repreneur." };
  }
  return { ok: true, email };
}

/**
 * Le transfert est-il encore réclamable ? Pending, non expiré, et la pizzeria
 * appartient ENCORE au vendeur qui l'a initié (sinon le lien est inerte :
 * l'owner a changé entre-temps, par exemple via le flux admin).
 */
export function isTransferClaimable(
  transfer: { status: string; expires_at: string; from_owner_id: string },
  currentOwnerId: string | null,
  now: Date = new Date(),
): boolean {
  if (transfer.status !== "pending") return false;
  if (Date.parse(transfer.expires_at) <= now.getTime()) return false;
  if (!currentOwnerId || currentOwnerId !== transfer.from_owner_id) return false;
  return true;
}

/**
 * Raison de refus côté repreneur, null si le claim peut avoir lieu. Même règle
 * « 1 compte = 1 pizzeria » que transferPizzeria / claimPendingInvitesByEmail.
 */
export function claimRefusalReason(input: {
  targetId: string;
  fromOwnerId: string;
  targetPizzeriaCount: number;
}): string | null {
  if (input.targetId === input.fromOwnerId) return "Ce site t'appartient déjà.";
  if (input.targetPizzeriaCount > 0) return "Ce compte possède déjà un établissement.";
  return null;
}
