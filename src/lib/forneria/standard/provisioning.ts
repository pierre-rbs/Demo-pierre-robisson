import "server-only";
/**
 * Forneria — attribuer, rattacher et libérer le numéro d'une pizzeria.
 *
 * Attribuer = acheter un numéro français chez Twilio (bundle Forneria),
 * l'importer dans ElevenLabs rattaché à l'agent partagé, et l'inscrire sur la
 * pizzeria. Si l'import échoue, le numéro Twilio est rendu : on ne paie pas
 * un numéro que personne ne décroche. Un numéro déjà attribué se réactive
 * sans rien acheter — à la désactivation il est GARDÉ (le renvoi d'appel du
 * pizzaiolo pointe dessus ; le webhook répond « pas en service »), et libéré
 * par le cron après trente jours.
 *
 * STANDARD_SANDBOX=1 : numéro fictif +33 9 0000 xxxx, aucun appel réseau —
 * le flux complet se teste en local sans compte.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/supabase";
import { twilioFrNumberMonthlyCostEur } from "../api-pricing";
import { recordPlatformCost } from "../platform-cost";
import { elevenLabsApi, elevenLabsConfigured } from "./elevenlabs-api";
import { twilioApi, twilioProvisioningConfigured } from "./twilio-api";

type Svc = SupabaseClient<Database>;
type Result = { ok: true; number: string } | { ok: false; error: string };

export const isSandbox = () => process.env.STANDARD_SANDBOX === "1";

/** La plateforme peut faire tourner un standard (agent + secret des webhooks), ou simule tout. */
export function standardConfigured(): boolean {
  return isSandbox() || (elevenLabsConfigured() && !!process.env.STANDARD_WEBHOOK_SECRET);
}

/** … et attribuer des numéros elle-même (Twilio + bundle FR). */
export function provisioningConfigured(): boolean {
  return isSandbox() || (standardConfigured() && twilioProvisioningConfigured());
}

/** Ce qui manque pour attribuer un numéro — nommé, pour que l'admin sache quoi poser. */
export function missingProvisioning(): string[] {
  if (isSandbox()) return [];
  const missing: string[] = [];
  if (!process.env.ELEVENLABS_API_KEY) missing.push("ELEVENLABS_API_KEY");
  if (!process.env.ELEVENLABS_AGENT_ID) missing.push("ELEVENLABS_AGENT_ID");
  if (!process.env.STANDARD_WEBHOOK_SECRET) missing.push("STANDARD_WEBHOOK_SECRET");
  if (!process.env.TWILIO_ACCOUNT_SID || !process.env.TWILIO_AUTH_TOKEN) missing.push("TWILIO_ACCOUNT_SID / TWILIO_AUTH_TOKEN");
  if (!process.env.TWILIO_FR_ADDRESS_SID) missing.push("TWILIO_FR_ADDRESS_SID");
  if (!process.env.TWILIO_FR_BUNDLE_SID) missing.push("TWILIO_FR_BUNDLE_SID (bundle réglementaire France)");
  return missing;
}

async function enable(svc: Svc, pizzeriaId: string, patch: Record<string, unknown>): Promise<{ ok: true } | { ok: false; error: string }> {
  const { error } = await svc
    .from("pizzeria")
    .update({ ...patch, standard_enabled: true, standard_disabled_at: null, standard_activated_at: new Date().toISOString() })
    .eq("id", pizzeriaId);
  return error ? { ok: false, error: error.message } : { ok: true };
}

export async function assignNumber(svc: Svc, pizzeriaId: string): Promise<Result> {
  const { data: pz } = await svc.from("pizzeria").select("id, slug, name, standard_number, standard_provider_number_id").eq("id", pizzeriaId).maybeSingle();
  if (!pz) return { ok: false, error: "Pizzeria introuvable." };
  if (pz.standard_number && pz.standard_provider_number_id) {
    const r = await enable(svc, pizzeriaId, {});
    return r.ok ? { ok: true, number: pz.standard_number } : r;
  }
  if (!provisioningConfigured()) return { ok: false, error: `Attribution impossible, il manque : ${missingProvisioning().join(", ")}.` };

  if (isSandbox()) {
    const number = `+33900${String(Math.floor(Math.random() * 1_000_000)).padStart(6, "0")}`;
    const r = await enable(svc, pizzeriaId, { standard_number: number, standard_provider_number_id: `pn_sandbox_${Date.now()}`, standard_twilio_sid: "PN_sandbox" });
    return r.ok ? { ok: true, number } : r;
  }

  const search = await twilioApi.searchFrNumbers();
  if (!search.ok) return { ok: false, error: search.error };
  const candidate = search.data[0];
  if (!candidate) return { ok: false, error: "Aucun numéro français de ce type disponible chez Twilio pour le moment (voir TWILIO_FR_NUMBER_TYPE)." };
  const bought = await twilioApi.buyNumber(candidate.phone_number, `Forneria — ${pz.slug}`);
  if (!bought.ok) return { ok: false, error: bought.error };

  const imported = await elevenLabsApi.importTwilioNumber({
    phoneNumber: bought.data.phone_number,
    label: `Forneria — ${pz.slug}`,
    twilioSid: process.env.TWILIO_ACCOUNT_SID!,
    twilioToken: process.env.TWILIO_AUTH_TOKEN!,
    agentId: process.env.ELEVENLABS_AGENT_ID!,
  });
  if (!imported.ok) {
    await twilioApi.releaseNumber(bought.data.sid);
    return { ok: false, error: imported.error };
  }
  const r = await enable(svc, pizzeriaId, { standard_number: bought.data.phone_number, standard_provider_number_id: imported.data.phone_number_id, standard_twilio_sid: bought.data.sid });
  if (!r.ok) return r;
  await recordPlatformCost(svc, { provider: "twilio", kind: "phone-number", amountEur: twilioFrNumberMonthlyCostEur(), pizzeriaId, detail: { sid: bought.data.sid, number: bought.data.phone_number, monthly: true } });
  return { ok: true, number: bought.data.phone_number };
}

/** Un numéro importé à la main dans l'UI ElevenLabs : on l'inscrit et on s'assure qu'il porte l'agent. */
export async function attachExistingNumber(svc: Svc, pizzeriaId: string, e164: string, providerNumberId: string): Promise<Result> {
  const number = e164.replace(/[^\d+]/g, "");
  if (!/^\+\d{8,15}$/.test(number)) return { ok: false, error: "Numéro attendu au format E.164 (+33…)." };
  if (!isSandbox() && process.env.ELEVENLABS_AGENT_ID) {
    const r = await elevenLabsApi.assignNumberToAgent(providerNumberId, process.env.ELEVENLABS_AGENT_ID);
    if (!r.ok) return { ok: false, error: r.error };
  }
  const r = await enable(svc, pizzeriaId, { standard_number: number, standard_provider_number_id: providerNumberId.trim(), standard_twilio_sid: null });
  return r.ok ? { ok: true, number } : r;
}

export async function releaseNumber(svc: Svc, pizzeriaId: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const { data: pz } = await svc.from("pizzeria").select("standard_provider_number_id, standard_twilio_sid").eq("id", pizzeriaId).maybeSingle();
  if (!pz) return { ok: false, error: "Pizzeria introuvable." };
  if (!isSandbox()) {
    if (pz.standard_provider_number_id) {
      const r = await elevenLabsApi.deleteNumber(pz.standard_provider_number_id);
      if (!r.ok && r.status !== 404) return { ok: false, error: r.error };
    }
    if (pz.standard_twilio_sid && !pz.standard_twilio_sid.startsWith("PN_sandbox")) {
      const r = await twilioApi.releaseNumber(pz.standard_twilio_sid);
      if (!r.ok && r.status !== 404) return { ok: false, error: r.error };
    }
  }
  const { error } = await svc
    .from("pizzeria")
    .update({ standard_number: null, standard_provider_number_id: null, standard_twilio_sid: null, standard_enabled: false, standard_disabled_at: new Date().toISOString() })
    .eq("id", pizzeriaId);
  return error ? { ok: false, error: error.message } : { ok: true };
}
