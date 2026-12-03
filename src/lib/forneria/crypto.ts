import "server-only";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

/**
 * Forneria — chiffrement applicatif des secrets sensibles (clé secrète Stancer).
 *
 * AES-256-GCM. La clé maître vient de STANCER_ENCRYPTION_KEY (32 octets) :
 * acceptée en hex (64 caractères), en base64, ou en texte brut de 32 octets.
 * Format de sortie : "iv:tag:ciphertext" (chaque partie en base64).
 */

function masterKey(): Buffer {
  const raw = process.env.STANCER_ENCRYPTION_KEY;
  if (!raw) throw new Error("STANCER_ENCRYPTION_KEY manquante.");
  // hex (64 hex chars) ?
  if (/^[0-9a-fA-F]{64}$/.test(raw)) return Buffer.from(raw, "hex");
  // base64 d'exactement 32 octets ?
  try {
    const b = Buffer.from(raw, "base64");
    if (b.length === 32) return b;
  } catch {
    /* ignore */
  }
  // texte brut de 32 octets ?
  const utf8 = Buffer.from(raw, "utf8");
  if (utf8.length === 32) return utf8;
  throw new Error("STANCER_ENCRYPTION_KEY doit faire 32 octets (hex 64, base64, ou texte brut).");
}

export function encryptSecret(plaintext: string): string {
  const key = masterKey();
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const enc = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [iv.toString("base64"), tag.toString("base64"), enc.toString("base64")].join(":");
}

export function decryptSecret(payload: string): string {
  const key = masterKey();
  const [ivB64, tagB64, dataB64] = payload.split(":");
  if (!ivB64 || !tagB64 || !dataB64) throw new Error("Secret chiffré illisible.");
  const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(ivB64, "base64"));
  decipher.setAuthTag(Buffer.from(tagB64, "base64"));
  return Buffer.concat([decipher.update(Buffer.from(dataB64, "base64")), decipher.final()]).toString("utf8");
}
