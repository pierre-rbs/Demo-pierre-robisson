/**
 * Forneria — un patch de config (camelCase, forme PizzeriaConfig) traduit en
 * ligne `pizzeria` prête à écrire, avec les assainissements des champs qui
 * s'affichent tels quels. Partagé par l'action des Réglages / Mes pages
 * (actions/config.ts) et par le serveur MCP (site-store.ts) : une seule
 * implémentation, deux portes d'entrée.
 *
 * Module PUR : aucune écriture, aucun accès réseau.
 */
import { isCuisine } from "./cuisines";
import { parseMeatOrigins } from "./allergens";
import { parseClosures } from "./closures";
import { isStandardVoice } from "./standard/voices";
import { DEFAULT_ORDER_HORIZON_DAYS, MAX_ORDER_HORIZON_DAYS } from "./availability";
import type { PizzeriaConfig } from "./types";

/** Champs modifiables de la config (camelCase) → colonnes DB. */
export type ConfigPatch = Partial<
  Pick<
    PizzeriaConfig,
    | "name"
    | "tagline"
    | "intro"
    | "address"
    | "phone"
    | "email"
    | "legalName"
    | "siret"
    | "vatNumber"
    | "meatOrigins"
    | "allergenNotice"
    | "brandColor"
    | "secondaryColor"
    | "accentColor"
    | "heroFrom"
    | "heroMid"
    | "heroTo"
    | "font"
    | "roundness"
    | "logo"
    | "logoLight"
    | "showLogo"
    | "photos"
    | "schedule"
    | "forceClosed"
    | "locationOverride"
    | "closures"
    | "modes"
    | "deliveryFee"
    | "minOrder"
    | "deliveryRadius"
    | "deliveryZones"
    | "payments"
    | "slots"
    | "reservation"
    | "pages"
    | "published"
    | "cuisine"
    | "orderHorizonDays"
    | "standardVoice"
    | "standardInstructions"
    | "standardOrderValidation"
    | "standardSmsRecap"
  >
>;

export const CONFIG_COLUMNS: Record<keyof ConfigPatch, string> = {
  name: "name",
  tagline: "tagline",
  intro: "intro",
  address: "address",
  phone: "phone",
  email: "email",
  legalName: "legal_name",
  siret: "siret",
  vatNumber: "vat_number",
  meatOrigins: "meat_origins",
  allergenNotice: "allergen_notice",
  brandColor: "brand_color",
  secondaryColor: "secondary_color",
  accentColor: "accent_color",
  heroFrom: "hero_from",
  heroMid: "hero_mid",
  heroTo: "hero_to",
  font: "font",
  roundness: "roundness",
  logo: "logo_url",
  logoLight: "logo_light_url",
  showLogo: "show_logo",
  photos: "photos",
  schedule: "schedule",
  forceClosed: "force_closed",
  locationOverride: "location_override",
  closures: "closures",
  modes: "modes",
  deliveryFee: "delivery_fee",
  minOrder: "min_order",
  deliveryRadius: "delivery_radius",
  deliveryZones: "delivery_zones",
  payments: "payments",
  slots: "slots",
  reservation: "reservation",
  pages: "pages",
  published: "published",
  cuisine: "cuisine",
  orderHorizonDays: "order_horizon_days",
  standardVoice: "standard_voice",
  standardInstructions: "standard_instructions",
  standardOrderValidation: "standard_order_validation",
  standardSmsRecap: "standard_sms_recap",
};

/**
 * Le patch en ligne SQL. Les clés inconnues sont ignorées ; une cuisine ou une
 * voix hors registre fait échouer tout l'envoi (les CHECK SQL sont le filet).
 */
export function configPatchToRow(patch: ConfigPatch): { ok: true; row: Record<string, unknown> } | { ok: false; error: string } {
  // La cuisine est une enum applicative (le CHECK SQL est le filet).
  if ("cuisine" in patch && !isCuisine(patch.cuisine)) return { ok: false, error: "Type de resto inconnu." };
  const row: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(patch)) {
    const col = CONFIG_COLUMNS[k as keyof ConfigPatch];
    if (!col) continue;
    // Information du consommateur : origines assainies (clés connues, vides
    // écartées), mention traces bornée — ce texte s'affiche tel quel sur la vitrine.
    if (k === "meatOrigins") row[col] = parseMeatOrigins(v);
    else if (k === "allergenNotice") row[col] = String(v ?? "").trim().slice(0, 600);
    // Fermetures datées : dates ISO valides, triées, bornées (closures.ts).
    else if (k === "closures") row[col] = parseClosures(v);
    // Horizon de commande : un entier borné, le CHECK SQL est le filet.
    else if (k === "orderHorizonDays") {
      const n = Number(v);
      row[col] = Number.isFinite(n) ? Math.min(MAX_ORDER_HORIZON_DAYS, Math.max(0, Math.round(n))) : DEFAULT_ORDER_HORIZON_DAYS;
    }
    // Standard : une voix du registre, des consignes bornées (elles partent
    // telles quelles dans le prompt de l'agent), des booléens francs.
    else if (k === "standardVoice") {
      if (!isStandardVoice(v)) return { ok: false, error: "Voix inconnue." };
      row[col] = v;
    } else if (k === "standardInstructions") row[col] = String(v ?? "").trim().slice(0, 2000);
    else if (k === "standardOrderValidation" || k === "standardSmsRecap") row[col] = v === true;
    else row[col] = v;
  }
  return { ok: true, row };
}
