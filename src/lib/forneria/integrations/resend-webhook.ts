/**
 * Forneria — vérification des webhooks Resend (signature Svix) et parsing
 * des adresses entrantes. Module pur (node:crypto uniquement, pas de
 * dépendance svix : le repo appelle Resend en fetch brut, même esprit ici),
 * importé par la route /api/webhooks/resend et testé en Vitest.
 *
 * Format Svix : HMAC-SHA256 du corps BRUT `${id}.${timestamp}.${payload}`,
 * clé = secret base64 (préfixe whsec_ retiré), signature en base64. L'en-tête
 * svix-signature peut contenir plusieurs candidats « v1,xxx » séparés par des
 * espaces (rotation de secret) — une seule correspondance suffit.
 */
import { createHmac, timingSafeEqual } from "node:crypto";

const DEFAULT_TOLERANCE_SEC = 5 * 60;

export function verifySvixSignature(input: {
  /** Secret du webhook (whsec_... ou base64 nu). */
  secret: string;
  /** En-tête svix-id. */
  id: string;
  /** En-tête svix-timestamp (secondes epoch). */
  timestamp: string;
  /** En-tête svix-signature (« v1,base64 [v1,base64 …] »). */
  signature: string;
  /** Corps brut de la requête, tel que reçu (avant tout JSON.parse). */
  payload: string;
  toleranceSec?: number;
  /** Horloge injectable (tests). */
  nowMs?: number;
}): boolean {
  if (!input.secret || !input.id || !input.timestamp || !input.signature) return false;

  // Anti-rejeu : timestamp à ±5 min de l'horloge.
  const tsSec = Number(input.timestamp);
  if (!Number.isFinite(tsSec)) return false;
  const nowMs = input.nowMs ?? Date.now();
  const toleranceMs = (input.toleranceSec ?? DEFAULT_TOLERANCE_SEC) * 1000;
  if (Math.abs(nowMs - tsSec * 1000) > toleranceMs) return false;

  const rawSecret = input.secret.startsWith("whsec_") ? input.secret.slice("whsec_".length) : input.secret;
  const key = Buffer.from(rawSecret, "base64");
  if (!key.length) return false;

  const expected = createHmac("sha256", key)
    .update(`${input.id}.${input.timestamp}.${input.payload}`)
    .digest();

  for (const part of input.signature.split(/\s+/)) {
    const [version, sig] = part.split(",", 2);
    if (version !== "v1" || !sig) continue;
    const candidate = Buffer.from(sig, "base64");
    if (candidate.length === expected.length && timingSafeEqual(candidate, expected)) return true;
  }
  return false;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * `"Tony <tony@pizza.fr>"` → `"tony@pizza.fr"` (minuscules) ; accepte aussi
 * l'adresse nue. null si aucune adresse plausible.
 */
export function extractAddress(from: string): string | null {
  const angled = /<([^<>]+)>/.exec(from);
  const candidate = (angled ? angled[1] : from).trim().toLowerCase();
  return EMAIL_RE.test(candidate) ? candidate : null;
}

/**
 * Un des destinataires appartient-il au domaine (ou un de ses sous-domaines) ?
 * Les webhooks Resend sont déclenchés pour TOUS les domaines du compte — le
 * même compte héberge d'autres projets (qworo.*) : sans ce filtre, leurs
 * emails entrants atterriraient dans le CRM Forneria (et réciproquement,
 * leurs webhooks voient nos événements — à filtrer côté qworo).
 */
export function concernsDomain(addresses: string[], rootDomain: string): boolean {
  const root = rootDomain.trim().toLowerCase();
  if (!root) return true; // pas de domaine configuré : ne rien filtrer
  return addresses.some((raw) => {
    const address = extractAddress(raw);
    if (!address) return false;
    const domain = address.split("@")[1];
    return domain === root || domain.endsWith(`.${root}`);
  });
}
