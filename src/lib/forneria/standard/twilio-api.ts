import "server-only";
/**
 * Forneria — le client Twilio du standard (numéros français), en fetch brut.
 * Basic auth Account SID / Auth Token, formulaires URL-encodés, réponses
 * typées { ok, data } | { ok: false, status, error } — rien ne lève.
 *
 * Un numéro français exige un bundle réglementaire validé (Kbis + pièce
 * d'identité du gérant) et une adresse déclarée : TWILIO_FR_BUNDLE_SID et
 * TWILIO_FR_ADDRESS_SID. Deux vocabulaires se croisent chez Twilio, et il ne
 * faut pas les confondre :
 *  - le RÉGLEMENTAIRE (bundles) distingue « National » (les 09 — une adresse
 *    n'importe où en France suffit) et « Local » (les 01–05, adresse dans la
 *    zone du numéro) ; le bundle doit être du type du numéro acheté ;
 *  - l'INVENTAIRE (AvailablePhoneNumbers) ne connaît pour la France qu'un seul
 *    rayon, /FR/Local.json — /FR/National.json répond 404 (relevé sur le
 *    compte le 02/10/2026). Les 09 y sont rangés avec les géographiques,
 *    localité « France Proper », et ne sortent que demandés par leur préfixe.
 * On cherche donc les +339 pour un bundle National (le défaut), les 01–05
 * seulement si TWILIO_FR_NUMBER_TYPE=Local le demande, et on retrie par
 * préfixe au retour : un numéro du mauvais type serait refusé à l'achat.
 */
import { isVerifiedPolyvalentFR } from "../standard-ui";

const BASE = "https://api.twilio.com/2010-04-01";

export type TwilioResult<T> = { ok: true; data: T } | { ok: false; status: number; error: string };

export function twilioConfigured(): boolean {
  return !!(process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN);
}

export function twilioProvisioningConfigured(): boolean {
  return twilioConfigured() && !!(process.env.TWILIO_FR_BUNDLE_SID && process.env.TWILIO_FR_ADDRESS_SID);
}

async function call<T>(method: "GET" | "POST" | "DELETE", path: string, form?: Record<string, string>): Promise<TwilioResult<T>> {
  const sid = process.env.TWILIO_ACCOUNT_SID;
  const token = process.env.TWILIO_AUTH_TOKEN;
  if (!sid || !token) return { ok: false, status: 0, error: "TWILIO_ACCOUNT_SID / TWILIO_AUTH_TOKEN manquants" };
  try {
    const res = await fetch(`${BASE}/Accounts/${encodeURIComponent(sid)}${path}`, {
      method,
      headers: {
        Authorization: `Basic ${Buffer.from(`${sid}:${token}`).toString("base64")}`,
        ...(form ? { "Content-Type": "application/x-www-form-urlencoded" } : {}),
      },
      body: form ? new URLSearchParams(form).toString() : undefined,
      signal: AbortSignal.timeout(20_000),
    });
    if (res.status === 204) return { ok: true, data: null as T };
    const text = await res.text();
    let data: unknown = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = text;
    }
    if (!res.ok) {
      const message = data && typeof data === "object" && "message" in data ? String((data as { message: unknown }).message) : text.slice(0, 300);
      return { ok: false, status: res.status, error: `Twilio ${method} ${path} → ${res.status} ${message}` };
    }
    return { ok: true, data: data as T };
  } catch (e) {
    return { ok: false, status: 0, error: e instanceof Error ? e.message : "Twilio injoignable" };
  }
}

export type AvailableNumber = { phone_number: string; friendly_name: string; address_requirements: string; locality: string | null };

export type FrNumberType = "National" | "Local";

/** Le type RÉGLEMENTAIRE du bundle : « National » (09) par défaut ; « Local » (01–05) s'il a été créé pour ce type. */
export function twilioNumberType(): FrNumberType {
  return process.env.TWILIO_FR_NUMBER_TYPE === "Local" ? "Local" : "National";
}

/** La recherche dans l'inventaire : un seul rayon pour la France, où les 09 se demandent par leur préfixe. */
export function frSearchPath(type: FrNumberType): string {
  return `/AvailablePhoneNumbers/FR/Local.json?${type === "National" ? "Contains=%2B339*&" : ""}VoiceEnabled=true&PageSize=20`;
}

/** Les 09 37 à 09 39, « plateformes techniques » : faits pour la messagerie A2P, pas pour un standard. */
const TECHNICAL_PREFIXES = ["+33937", "+33938", "+33939"];

/**
 * Ne garde que les numéros du type que le bundle couvre — les +339 pour
 * National, les 01–05 pour Local — et, parmi eux, les numéros ORDINAIRES : le
 * stock Twilio mêle aux 09 73 des NPV (09 48, tranche du démarchage) et des
 * plateformes techniques, qu'on ne donne pas à une pizzeria.
 */
export function keepFrType<T extends { phone_number: string }>(list: T[], type: FrNumberType): T[] {
  return list.filter((n) => {
    const e164 = n.phone_number;
    if (e164.startsWith("+339") !== (type === "National")) return false;
    return !isVerifiedPolyvalentFR(e164) && !TECHNICAL_PREFIXES.some((p) => e164.startsWith(p));
  });
}

export const twilioApi = {
  /** Les numéros français disponibles à la voix, du type que le bundle couvre ; les moins exigeants en adresse d'abord. */
  async searchFrNumbers(): Promise<TwilioResult<AvailableNumber[]>> {
    const type = twilioNumberType();
    const res = await call<{ available_phone_numbers: AvailableNumber[] }>("GET", frSearchPath(type));
    if (!res.ok) return res;
    const list = keepFrType(res.data.available_phone_numbers ?? [], type);
    const rank = (n: AvailableNumber) => (n.address_requirements === "none" ? 0 : n.address_requirements === "any" ? 1 : 2);
    return { ok: true, data: [...list].sort((a, b) => rank(a) - rank(b)) };
  },
  buyNumber(e164: string, friendlyName: string): Promise<TwilioResult<{ sid: string; phone_number: string }>> {
    return call("POST", "/IncomingPhoneNumbers.json", {
      PhoneNumber: e164,
      FriendlyName: friendlyName,
      BundleSid: process.env.TWILIO_FR_BUNDLE_SID || "",
      AddressSid: process.env.TWILIO_FR_ADDRESS_SID || "",
    });
  },
  releaseNumber(pnSid: string): Promise<TwilioResult<null>> {
    return call("DELETE", `/IncomingPhoneNumbers/${encodeURIComponent(pnSid)}.json`);
  },
};
