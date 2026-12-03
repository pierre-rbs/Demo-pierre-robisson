"use server";
/**
 * Forneria — connexion du compte Stancer d'une pizzeria (back-office).
 *
 * Deux parcours, même résultat (clés dans pizzeria_secrets, chiffrées) :
 *  - « transparent » : Forneria crée le compte marchand via l'API Partenaire
 *    Stancer (startStancerOnboarding), le gérant signe/complète via le lien
 *    Stancer, et les clés sont récupérées automatiquement au statut
 *    « available » (refreshStancerOnboarding + cron stancer-onboarding) ;
 *  - manuel (repli) : la pizzeria colle ses clés API (connectStancer).
 * Forneria n'encaisse jamais : les paiements vont sur le compte de la pizzeria.
 */
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getPostHogClient } from "@/lib/posthog-server";
import { getOwnerContext } from "../owner";
import { encryptSecret } from "../crypto";
import { stancerTestKeysAllowed, verifyKeys } from "../stancer";
import { createCompany, getSubscriptionLink, isPartnerConfigured, type StancerOnboardingStatus } from "../stancer-partner";
import { advanceStancerOnboarding } from "../stancer-onboarding";

type Result = { ok: true } | { ok: false; error: string };

const PUB_RE = /^p(prod|test)_[A-Za-z0-9]+$/;
const SEC_RE = /^s(prod|test)_[A-Za-z0-9]+$/;

export async function connectStancer(input: {
  publicKey: string;
  secretKey: string;
  mode: "test" | "live";
}): Promise<Result> {
  const ctx = await getOwnerContext("owner");
  if (!ctx) return { ok: false, error: "Non autorisé." };

  const publicKey = input.publicKey.trim();
  const secretKey = input.secretKey.trim();
  const testAllowed = stancerTestKeysAllowed();
  // Hors développement, le mode n'est pas un choix : c'est la production.
  const mode = !testAllowed || input.mode === "live" ? "live" : "test";

  if (!testAllowed) {
    if (publicKey.startsWith("ptest_") || secretKey.startsWith("stest_")) {
      return { ok: false, error: "Ce sont des clés de test. Colle tes clés de production (pprod_… et sprod_…)." };
    }
    if (!/^pprod_[A-Za-z0-9]+$/.test(publicKey)) return { ok: false, error: "Clé publique invalide (format pprod_…)." };
    if (!/^sprod_[A-Za-z0-9]+$/.test(secretKey)) return { ok: false, error: "Clé secrète invalide (format sprod_…)." };
  }
  if (!PUB_RE.test(publicKey)) return { ok: false, error: "Clé publique invalide (format pprod_… ou ptest_…)." };
  if (!SEC_RE.test(secretKey)) return { ok: false, error: "Clé secrète invalide (format sprod_… ou stest_…)." };
  const expectedPrefix = mode === "live" ? "prod" : "test";
  if (!publicKey.startsWith(`p${expectedPrefix}_`) || !secretKey.startsWith(`s${expectedPrefix}_`)) {
    return { ok: false, error: `Les clés ne correspondent pas au mode « ${mode === "live" ? "production" : "test"} ».` };
  }

  // Valide la clé secrète auprès de Stancer avant de la stocker.
  const check = await verifyKeys(secretKey);
  if (!check.ok) return { ok: false, error: check.error || "Connexion Stancer refusée." };

  const supabase = await createClient();
  const { error: secErr } = await supabase.from("pizzeria_secrets").upsert(
    {
      pizzeria_id: ctx.pizzeriaId,
      stancer_public_key: publicKey,
      stancer_secret_key_enc: encryptSecret(secretKey),
    },
    { onConflict: "pizzeria_id" },
  );
  if (secErr) return { ok: false, error: secErr.message };

  const { error } = await supabase
    .from("pizzeria")
    .update({ stancer_connected: true, stancer_mode: mode })
    .eq("id", ctx.pizzeriaId);
  if (error) return { ok: false, error: error.message };

  revalidatePath("/dashboard", "layout");
  revalidatePath(`/${ctx.slug}`, "layout");
  return { ok: true };
}

/**
 * Lance l'onboarding « transparent » : crée le compte marchand Stancer de la
 * pizzeria (dossier minimum non-IOBSP) et renvoie le lien de complétion que le
 * gérant doit suivre pour signer le contrat et déposer ses pièces (KYC).
 */
export async function startStancerOnboarding(input: {
  firstName: string;
  lastName: string;
  legalName: string;
  email: string;
  phone: string;
}): Promise<{ ok: true; subscriptionLink: string | null } | { ok: false; error: string }> {
  const ctx = await getOwnerContext("owner");
  if (!ctx) return { ok: false, error: "Non autorisé." };
  if (!isPartnerConfigured()) return { ok: false, error: "Création de compte indisponible pour le moment." };

  const firstName = input.firstName.trim();
  const lastName = input.lastName.trim();
  const legalName = input.legalName.trim();
  const email = input.email.trim();
  const phone = input.phone.trim();
  if (!firstName || !lastName) return { ok: false, error: "Indique le prénom et le nom du gérant." };
  if (!legalName) return { ok: false, error: "Indique la raison sociale de la pizzeria." };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { ok: false, error: "Adresse email invalide." };
  if (!phone) return { ok: false, error: "Indique un numéro de téléphone." };

  const supabase = await createClient();

  const { data: pz } = await supabase
    .from("pizzeria")
    .select("stancer_connected")
    .eq("id", ctx.pizzeriaId)
    .maybeSingle();
  if (pz?.stancer_connected) return { ok: false, error: "Un compte Stancer est déjà connecté." };

  // Dossier déjà ouvert : on renvoie simplement le lien existant.
  const { data: existing } = await supabase
    .from("stancer_onboarding")
    .select("subscription_link, status")
    .eq("pizzeria_id", ctx.pizzeriaId)
    .maybeSingle();
  if (existing && existing.status !== "failed") {
    return { ok: true, subscriptionLink: existing.subscription_link };
  }

  const company = await createCompany({ firstName, lastName, email, phone, legalName });
  if (!company.ok) return { ok: false, error: company.error };

  // Best-effort : sans lien, refreshStancerOnboarding retentera de l'obtenir.
  const link = await getSubscriptionLink(company.companyId);
  const subscriptionLink = link.ok ? link.url : null;

  const { error } = await supabase.from("stancer_onboarding").upsert(
    {
      pizzeria_id: ctx.pizzeriaId,
      company_id: company.companyId,
      account_id: company.accountId,
      status: company.status,
      subscription_link: subscriptionLink,
      last_checked_at: new Date().toISOString(),
    },
    { onConflict: "pizzeria_id" },
  );
  if (error) return { ok: false, error: error.message };

  const posthog = getPostHogClient();
  posthog.capture({
    distinctId: ctx.userId,
    event: "stancer_onboarding_started",
    properties: { pizzeria_slug: ctx.slug },
  });
  await posthog.flush();

  revalidatePath("/dashboard", "layout");
  return { ok: true, subscriptionLink };
}

/**
 * Relit la progression du dossier chez Stancer (appelé au chargement des
 * réglages et via le bouton « Actualiser »). Au statut « available », les clés
 * du marchand sont récupérées et le compte connecté automatiquement.
 */
export async function refreshStancerOnboarding(): Promise<
  | { ok: true; status: StancerOnboardingStatus; connected: boolean; subscriptionLink: string | null }
  | { ok: false; error: string }
> {
  const ctx = await getOwnerContext("owner");
  if (!ctx) return { ok: false, error: "Non autorisé." };
  if (!isPartnerConfigured()) return { ok: false, error: "Création de compte indisponible pour le moment." };

  const supabase = await createClient();
  const { data: row } = await supabase
    .from("stancer_onboarding")
    .select("pizzeria_id, company_id, status, subscription_link")
    .eq("pizzeria_id", ctx.pizzeriaId)
    .maybeSingle();
  if (!row) return { ok: false, error: "Aucun dossier Stancer en cours." };

  let subscriptionLink = row.subscription_link;
  if (!subscriptionLink && row.status !== "available") {
    const link = await getSubscriptionLink(row.company_id);
    if (link.ok) {
      subscriptionLink = link.url;
      await supabase
        .from("stancer_onboarding")
        .update({ subscription_link: subscriptionLink })
        .eq("pizzeria_id", ctx.pizzeriaId);
    }
  }

  const wasConnected = row.status === "available";
  const res = await advanceStancerOnboarding(supabase, {
    pizzeria_id: row.pizzeria_id,
    company_id: row.company_id,
    status: row.status as StancerOnboardingStatus,
  });
  if (!res.ok) return { ok: false, error: res.error };

  if (res.connected && !wasConnected) {
    const posthog = getPostHogClient();
    posthog.capture({
      distinctId: ctx.userId,
      event: "stancer_onboarding_available",
      properties: { pizzeria_slug: ctx.slug },
    });
    await posthog.flush();
    revalidatePath("/dashboard", "layout");
    revalidatePath(`/${ctx.slug}`, "layout");
  }

  return { ok: true, status: res.status, connected: res.connected, subscriptionLink };
}

export async function disconnectStancer(): Promise<Result> {
  const ctx = await getOwnerContext("owner");
  if (!ctx) return { ok: false, error: "Non autorisé." };
  const supabase = await createClient();
  await supabase.from("pizzeria_secrets").delete().eq("pizzeria_id", ctx.pizzeriaId);
  // Déconnexion = retour au choix initial : on solde aussi le dossier
  // d'onboarding éventuel (sinon l'UI le croirait encore en cours).
  await supabase.from("stancer_onboarding").delete().eq("pizzeria_id", ctx.pizzeriaId);
  const { error } = await supabase
    .from("pizzeria")
    .update({ stancer_connected: false, online_payment: false })
    .eq("id", ctx.pizzeriaId);
  if (error) return { ok: false, error: error.message };
  revalidatePath("/dashboard", "layout");
  revalidatePath(`/${ctx.slug}`, "layout");
  return { ok: true };
}

/** Active/désactive le paiement en ligne sur la vitrine (nécessite un compte connecté). */
export async function setOnlinePayment(enabled: boolean): Promise<Result> {
  const ctx = await getOwnerContext("owner");
  if (!ctx) return { ok: false, error: "Non autorisé." };
  const supabase = await createClient();
  if (enabled) {
    const { data } = await supabase
      .from("pizzeria")
      .select("stancer_connected")
      .eq("id", ctx.pizzeriaId)
      .maybeSingle();
    if (!data?.stancer_connected) return { ok: false, error: "Connecte d'abord ton compte Stancer." };
  }
  const { error } = await supabase.from("pizzeria").update({ online_payment: enabled }).eq("id", ctx.pizzeriaId);
  if (error) return { ok: false, error: error.message };
  revalidatePath("/dashboard", "layout");
  revalidatePath(`/${ctx.slug}`, "layout");
  return { ok: true };
}
