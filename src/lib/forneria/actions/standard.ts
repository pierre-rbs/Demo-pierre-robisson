"use server";
/**
 * Forneria — les actions du standard téléphonique.
 *
 * Côté pizzaiolo (section « standard ») : marquer un appel vu, un rappel
 * fait, se faire appeler pour tester, et — propriétaire seulement — demander
 * l'activation. Les réglages (consignes, voix, validation, SMS) passent par
 * updatePizzeriaConfig, comme tous les réglages.
 *
 * Côté admin plateforme (pilote) : activer en attribuant un numéro,
 * désactiver (le numéro reste trente jours), rattacher un numéro importé à la
 * main, libérer, et synchroniser l'agent partagé. Même garde que sites.ts :
 * l'utilisateur connecté doit être un admin déclaré, puis service role.
 */
import { revalidatePath } from "next/cache";
import { createClient, getSessionUser } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { getPostHogClient } from "@/lib/posthog-server";
import { getOwnerContext } from "../owner";
import { isPlatformAdminEmail } from "../platform-admin";
import { phoneToE164FR } from "../customers";
import { syncStandardAgent } from "../standard/agent-sync";
import { openCall } from "../standard/calls";
import { loadStandardContext } from "../standard/context";
import { buildInitiationData } from "../standard/elevenlabs";
import { elevenLabsApi } from "../standard/elevenlabs-api";
import { notifyPlatformActivationRequest } from "../standard/notify";
import { assignNumber, attachExistingNumber, isSandbox, releaseNumber, standardConfigured } from "../standard/provisioning";
import { usageWindows } from "../standard/usage";
import { isVerifiedPolyvalentFR } from "../standard-ui";

type Result = { ok: true } | { ok: false; error: string };

const refresh = () => {
  revalidatePath("/dashboard/standard");
  revalidatePath("/dashboard", "layout");
};

/* --------------------------------------------------------------- pizzaiolo */

export async function markCallSeen(id: string): Promise<Result> {
  const ctx = await getOwnerContext("standard");
  if (!ctx) return { ok: false, error: "Non autorisé." };
  const supabase = await createClient();
  const { error } = await supabase.from("phone_call").update({ seen_at: new Date().toISOString() }).eq("id", id).eq("pizzeria_id", ctx.pizzeriaId).is("seen_at", null);
  if (error) return { ok: false, error: error.message };
  revalidatePath("/dashboard", "layout");
  return { ok: true };
}

export async function markCallbackDone(id: string): Promise<Result> {
  const ctx = await getOwnerContext("standard");
  if (!ctx) return { ok: false, error: "Non autorisé." };
  const supabase = await createClient();
  const { error } = await supabase.from("phone_call").update({ callback_done_at: new Date().toISOString() }).eq("id", id).eq("pizzeria_id", ctx.pizzeriaId);
  if (error) return { ok: false, error: error.message };
  refresh();
  return { ok: true };
}

const TEST_CALLS_PER_DAY = 5;

/**
 * Le standard appelle le pizzaiolo : il entend sa propre voix, passe une commande d'essai — qui arrive dans Commandes comme une vraie.
 * Réservé aux numéros NPV : depuis un 09 ordinaire, un appel émis par un automate est interdit (Arcep, règles d'usage Twilio) ;
 * là, le pizzaiolo teste en appelant lui-même son standard, et l'écran ne propose pas ce bouton.
 */
export async function startTestCall(toNumber: string): Promise<Result> {
  const ctx = await getOwnerContext("standard");
  if (!ctx) return { ok: false, error: "Non autorisé." };
  const to = phoneToE164FR(toNumber);
  if (!to) return { ok: false, error: "Numéro français attendu (10 chiffres)." };
  const svc = createServiceClient();
  const context = await loadStandardContext(svc, ctx.pizzeriaId);
  if (!context || !context.config.standardEnabled || !context.config.standardNumber) return { ok: false, error: "Le standard n'est pas activé." };
  if (!isVerifiedPolyvalentFR(context.config.standardNumber)) return { ok: false, error: "Ton standard reçoit les appels, il n'en passe pas : appelle-le depuis ton téléphone pour l'essayer." };
  const { data: row } = await svc.from("pizzeria").select("standard_provider_number_id, timezone").eq("id", ctx.pizzeriaId).maybeSingle();
  if (!row?.standard_provider_number_id) return { ok: false, error: "Aucun numéro rattaché au standard." };

  const windows = usageWindows(new Date(), row.timezone);
  const { count } = await svc
    .from("phone_call")
    .select("id", { count: "exact", head: true })
    .eq("pizzeria_id", ctx.pizzeriaId)
    .eq("direction", "sortant")
    .gte("started_at", windows.day.from.toISOString());
  if ((count ?? 0) >= TEST_CALLS_PER_DAY) return { ok: false, error: `Cinq appels de test par jour, c'est le maximum — on reprend demain.` };

  // Appel sortant : le « client » est le numéro qu'on appelle, inscrit comme appelant sur la ligne.
  const initiation = buildInitiationData(context, new Date(), { callerId: to });
  let conversationId: string;
  let callSid: string | null = null;
  if (isSandbox()) {
    conversationId = `sandbox_${Date.now()}`;
  } else {
    if (!process.env.ELEVENLABS_AGENT_ID) return { ok: false, error: "Plateforme téléphonique non configurée." };
    const res = await elevenLabsApi.startOutboundCall({ agentId: process.env.ELEVENLABS_AGENT_ID, agentPhoneNumberId: row.standard_provider_number_id, toNumber: to, initiation });
    if (!res.ok) return { ok: false, error: res.error };
    if (!res.data.success || !res.data.conversation_id) return { ok: false, error: res.data.message || "L'appel n'a pas pu partir." };
    conversationId = res.data.conversation_id;
    callSid = res.data.callSid;
  }
  await openCall(svc, { pizzeriaId: ctx.pizzeriaId, conversationId, callSid, callerNumber: to, calledNumber: context.config.standardNumber, direction: "sortant" });
  const posthog = getPostHogClient();
  posthog.capture({ distinctId: ctx.userId, event: "standard_test_call_started", properties: { pizzeria_slug: ctx.slug, sandbox: isSandbox() } });
  await posthog.flush();
  refresh();
  return { ok: true };
}

/** Le propriétaire lève la main : la plateforme reçoit un email, la demande reste affichée. */
export async function requestStandardActivation(): Promise<Result> {
  const ctx = await getOwnerContext("owner");
  if (!ctx) return { ok: false, error: "Non autorisé." };
  const svc = createServiceClient();
  const { data: pz } = await svc.from("pizzeria").select("name, slug, phone, email, standard_requested_at, standard_enabled").eq("id", ctx.pizzeriaId).maybeSingle();
  if (!pz) return { ok: false, error: "Pizzeria introuvable." };
  if (pz.standard_enabled) return { ok: true };
  if (!pz.standard_requested_at) {
    const { error } = await svc.from("pizzeria").update({ standard_requested_at: new Date().toISOString() }).eq("id", ctx.pizzeriaId);
    if (error) return { ok: false, error: error.message };
    const user = await getSessionUser();
    await notifyPlatformActivationRequest({ id: ctx.pizzeriaId, name: pz.name, slug: pz.slug, phone: pz.phone ?? "", email: pz.email ?? "", ownerEmail: user?.email ?? null });
    const posthog = getPostHogClient();
    posthog.capture({ distinctId: ctx.userId, event: "standard_activation_requested", properties: { pizzeria_slug: ctx.slug } });
    await posthog.flush();
  }
  refresh();
  return { ok: true };
}

/* -------------------------------------------------------------------- admin */

async function requireAdmin(): Promise<boolean> {
  const user = await getSessionUser();
  return !!user && isPlatformAdminEmail(user.email);
}

export async function enableStandard(pizzeriaId: string): Promise<Result & { number?: string }> {
  if (!(await requireAdmin())) return { ok: false, error: "Non autorisé." };
  if (!standardConfigured()) return { ok: false, error: "Plateforme téléphonique non configurée sur cet environnement (ElevenLabs / STANDARD_WEBHOOK_SECRET)." };
  const res = await assignNumber(createServiceClient(), pizzeriaId);
  if (!res.ok) return res;
  refresh();
  revalidatePath("/dashboard/sites");
  return { ok: true, number: res.number };
}

export async function disableStandard(pizzeriaId: string): Promise<Result> {
  if (!(await requireAdmin())) return { ok: false, error: "Non autorisé." };
  const { error } = await createServiceClient().from("pizzeria").update({ standard_enabled: false, standard_disabled_at: new Date().toISOString() }).eq("id", pizzeriaId);
  if (error) return { ok: false, error: error.message };
  refresh();
  revalidatePath("/dashboard/sites");
  return { ok: true };
}

export async function attachStandardNumber(pizzeriaId: string, e164: string, providerNumberId: string): Promise<Result & { number?: string }> {
  if (!(await requireAdmin())) return { ok: false, error: "Non autorisé." };
  const res = await attachExistingNumber(createServiceClient(), pizzeriaId, e164, providerNumberId);
  if (!res.ok) return res;
  refresh();
  return { ok: true, number: res.number };
}

export async function releaseStandardNumber(pizzeriaId: string): Promise<Result> {
  if (!(await requireAdmin())) return { ok: false, error: "Non autorisé." };
  const res = await releaseNumber(createServiceClient(), pizzeriaId);
  if (!res.ok) return res;
  refresh();
  return { ok: true };
}

export async function syncStandardAgentAction(): Promise<{ ok: boolean; lines: string[] }> {
  if (!(await requireAdmin())) return { ok: false, lines: ["Non autorisé."] };
  return syncStandardAgent();
}
