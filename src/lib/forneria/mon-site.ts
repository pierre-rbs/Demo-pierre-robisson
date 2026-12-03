/**
 * Forneria — la demande « Ton site prêt en 48 h, et gratuit » de
 * forneria.fr/mon-site, la page du QR code au dos du dépliant papier.
 *
 * Pas de `server-only` : la même validation tourne dans le formulaire (retour
 * immédiat sous le champ) et dans la server action, qui seule fait foi.
 */

export const NAME_MIN = 2;
export const NAME_MAX = 120;
/** La limite d'une adresse e-mail (RFC 5321). */
export const EMAIL_MAX = 254;
export const SOURCE_MAX = 60;

/** La promesse imprimée : le site arrive sous 48 h. */
export const DELIVERY_HOURS = 48;
/** Une deuxième demande du même e-mail dans cette fenêtre ne recrée rien. */
export const DUPLICATE_WINDOW_MS = 24 * 3600_000;

/**
 * Début des notes de la carte CRM née ici. C'est aussi ce qui la reconnaît pour
 * l'anti-doublon : une carte montée à la main pour le même e-mail (un DM, un
 * passage) n'est pas une demande du dépliant et ne doit pas l'étouffer.
 */
export const NOTES_PREFIX = "Demande de site 48 h via forneria.fr/mon-site";

/** Arrivée sans utm_source : l'adresse imprimée en clair, tapée à la main. */
export const DIRECT_SOURCE = "direct";

export type MonSiteField = "name" | "email";
export type MonSiteFieldErrors = Partial<Record<MonSiteField, string>>;
export type MonSiteRequest = { name: string; email: string; source: string };

// Pas de virgule, point-virgule, chevron ni espace : l'adresse part telle
// quelle en Reply-To, une liste ou un « Nom <x@y> » n'a rien à y faire.
const EMAIL_RE = /^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+\.[a-z]{2,}$/i;
const CONTROL_RE = /[\u0000-\u001f\u007f]/g;

const text = (v: unknown) => (typeof v === "string" ? v : "");

/** utm_source tel qu'on le range : minuscules, sans espace, borné. */
export function normalizeSource(raw: unknown): string {
  const s = text(raw)
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, SOURCE_MAX)
    .replace(/-+$/, "");
  return s || DIRECT_SOURCE;
}

export function parseMonSiteRequest(raw: {
  name?: unknown;
  email?: unknown;
  source?: unknown;
}): { ok: true; value: MonSiteRequest } | { ok: false; errors: MonSiteFieldErrors } {
  const errors: MonSiteFieldErrors = {};

  const name = text(raw.name).replace(CONTROL_RE, " ").replace(/\s+/g, " ").trim();
  if (name.length < NAME_MIN || !/[\p{L}\p{N}]/u.test(name)) {
    errors.name = "Indique le nom de ta pizzeria.";
  } else if (name.length > NAME_MAX) {
    errors.name = `Le nom tient en ${NAME_MAX} caractères au plus.`;
  }

  const email = text(raw.email).trim().toLowerCase();
  if (!email) {
    errors.email = "Indique ton e-mail : c'est là que ton site arrivera.";
  } else if (email.length > EMAIL_MAX || !EMAIL_RE.test(email) || email.includes("..")) {
    errors.email = "Cet e-mail ne semble pas valide. Vérifie-le : c'est là que ton site arrivera.";
  }

  if (errors.name || errors.email) return { ok: false, errors };
  return { ok: true, value: { name, email, source: normalizeSource(raw.source) } };
}

/** « samedi 10 octobre 2026 à 14:32 », à l'heure de Paris quel que soit le serveur. */
export function parisDateTime(at: Date): string {
  return at.toLocaleString("fr-FR", { timeZone: "Europe/Paris", dateStyle: "full", timeStyle: "short" });
}

/** La date limite de livraison : 48 vraies heures après la demande. */
export function deliveryDeadline(at: Date): Date {
  return new Date(at.getTime() + DELIVERY_HOURS * 3600_000);
}

/** Les notes de la carte CRM. */
export function monSiteNotes(source: string, at: Date): string {
  return `${NOTES_PREFIX} — source : ${source} — ${parisDateTime(at)}`;
}

/** Depuis quand une demande du même e-mail compte comme un doublon (ISO). */
export function duplicateSince(now: Date): string {
  return new Date(now.getTime() - DUPLICATE_WINDOW_MS).toISOString();
}
