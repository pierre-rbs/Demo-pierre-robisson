/**
 * Forneria — règles pures de l'invitation d'un collaborateur. Module sans
 * dépendance serveur : testable en vitest et partagé entre les server actions
 * (actions/staff.ts) et le claim différé (staff.ts).
 *
 * Même forme que owner-transfer-rules.ts, pour la même raison : ces décisions
 * (email valide ? invitation encore vivante ? ce compte peut-il devenir
 * salarié ?) se prennent à trois endroits différents et doivent donner
 * exactement la même réponse partout.
 */
import { parseSections, type Section } from "./sections";

export const MEMBER_INVITE_EXPIRY_DAYS = 14;

const EMAIL_RE = /^\S+@\S+\.\S+$/;

/**
 * Valide et normalise (trim + lowercase) l'email du salarié invité. Refuse
 * l'email du propriétaire lui-même : s'inviter soi-même est forcément une
 * erreur de saisie, et créerait une ligne membre concurrente de owner_id.
 */
export function validateMemberEmail(
  ownerEmail: string | null | undefined,
  raw: string,
): { ok: true; email: string } | { ok: false; error: string } {
  const email = raw.trim().toLowerCase();
  if (!EMAIL_RE.test(email)) return { ok: false, error: "Email invalide." };
  if (ownerEmail && email === ownerEmail.trim().toLowerCase()) {
    return { ok: false, error: "C'est ton propre email — saisis celui de ton salarié." };
  }
  return { ok: true, email };
}

/**
 * Valide les cases cochées. Un collaborateur sans aucune section n'aurait rien
 * à faire dans le back-office : mieux vaut le refuser à l'invitation que le
 * laisser se connecter dans le vide.
 */
export function validateSections(raw: unknown): { ok: true; sections: Section[] } | { ok: false; error: string } {
  const sections = parseSections(raw);
  if (sections.length === 0) return { ok: false, error: "Coche au moins une section." };
  return { ok: true, sections };
}

/**
 * L'invitation est-elle encore réclamable ? En attente et non expirée. Une
 * invitation déjà acceptée (`active`) ne l'est plus : le rattachement a eu
 * lieu, le lien du mail devient inerte.
 */
export function isInviteClaimable(
  invite: { status: string; expires_at: string },
  now: Date = new Date(),
): boolean {
  if (invite.status !== "pending") return false;
  return Date.parse(invite.expires_at) > now.getTime();
}

/**
 * Raison de refus côté salarié, null si le rattachement peut avoir lieu.
 * La règle « 1 compte = 1 pizzeria » vaut pour la PROPRIÉTÉ : un pizzaiolo qui
 * a déjà son établissement ne peut pas devenir le salarié d'un autre, sinon
 * getActivePizzeriaRow() aurait deux vérités à départager. Être collaborateur
 * de plusieurs établissements, en revanche, est parfaitement légitime — un
 * serveur qui tourne sur deux adresses du même patron.
 */
export function joinRefusalReason(input: {
  targetOwnsAPizzeria: boolean;
  isOwnerOfThisPizzeria: boolean;
}): string | null {
  if (input.isOwnerOfThisPizzeria) return "Cet établissement est déjà le tien.";
  if (input.targetOwnsAPizzeria) return "Ce compte possède déjà un établissement.";
  return null;
}

/**
 * Le nom sous lequel ce collaborateur apparaît — dans la liste de l'équipe,
 * et surtout dans le journal de caisse (`cash_entry.operator`), que la
 * traçabilité fiscale veut nominatif. Repli sur la partie locale de l'email
 * plutôt que sur une chaîne vide : un ticket signé « » ne trace personne.
 */
export function memberDisplayName(name: string | null | undefined, email: string): string {
  const trimmed = (name ?? "").trim();
  if (trimmed) return trimmed;
  return email.split("@")[0] || email;
}
