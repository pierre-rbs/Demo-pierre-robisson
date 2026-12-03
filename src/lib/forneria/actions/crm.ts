"use server";
/**
 * Forneria — actions du CRM de prospection (kanban super admin) et du suivi
 * manuel des abonnements. Les tables prospect / prospect_contact /
 * subscription n'ont aucune policy RLS : gate isPlatformAdminEmail
 * systématique PUIS service role — ne jamais se fier au NAV masqué.
 *
 * Les écritures du kanban partagées avec le serveur MCP (/api/mcp) vivent dans
 * ../prospection-store.ts : ce fichier garde le gate et délègue. Ce qui reste
 * en propre demande soit la session (créer une démo, lier une pizzeria à soi),
 * soit de l'argent (l'envoi postal), soit une suppression — trois choses que le
 * MCP n'expose pas.
 */
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { isPlatformAdminEmail } from "../platform-admin";
import { createPizzeriaFromForm } from "../create-pizzeria";
import { linkDemoToProspect } from "../site-store";
import { getOrCreateInvite, prospectInviteUrl, setInviteTrialMonths } from "../prospect-invite";
import { isTrialMonths } from "../subscription";
import { listProspectCosts, listProspectEntries, listProspectLetters, listProspectScripts, refreshProspectDenorm } from "../crm";
import * as store from "../prospection-store";
import type { ContactMethod, ProspectCostBreakdown, ProspectEntryKind, ProspectEntryRow, ProspectLetterRow, ProspectScriptRow, ProspectStage, SubscriptionStatus } from "../crm-stages";
import { nextStageAfterLetterSent } from "../crm-stages";
import { buildLetterRecipient, isMerciFacteurConfigured, isMerciFacteurSandbox, sendPostalLetter } from "../integrations/merci-facteur";
import { recordPlatformCost } from "../platform-cost";
import { PRIVATE_BUCKET } from "../integrations/ai-image-generate";
import type { WeekSchedule } from "../types";
import { normalizeCuisine } from "../cuisines";

export type CrmResult = { ok: true } | { ok: false; error: string };

/** user connecté + admin plateforme, sinon null. */
async function requireAdmin() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user && isPlatformAdminEmail(user.email) ? user : null;
}

function revalidate() {
  revalidatePath("/dashboard/prospection");
}

export async function createProspect(input: {
  name: string;
  city?: string;
  address?: string;
  phone?: string;
  email?: string;
  notes?: string;
  website?: string;
  isFoodTruck?: boolean;
  /** Type de resto — copié vers la démo à sa création. */
  cuisine?: string;
  /** Lier une pizzeria démo déjà existante : le journal de la carte le consigne. */
  pizzeriaId?: string;
}): Promise<CrmResult> {
  const user = await requireAdmin();
  if (!user) return { ok: false, error: "Non autorisé." };

  // « Cette pizzeria m'appartient » se lit dans la session : le contrôle reste
  // ici, le noyau ne l'a pas. Uniquement une pizzeria à soi (démo), pas encore
  // rattachée à une carte.
  if (input.pizzeriaId) {
    const service = createServiceClient();
    const supabase = await createClient();
    const { data: owned } = await supabase.from("pizzeria").select("id").eq("id", input.pizzeriaId).eq("owner_id", user.id).maybeSingle();
    if (!owned) return { ok: false, error: "Cette pizzeria ne t'appartient pas." };
    const { data: taken } = await service.from("prospect").select("id").eq("pizzeria_id", input.pizzeriaId).limit(1).maybeSingle();
    if (taken) return { ok: false, error: "Cette pizzeria est déjà liée à une autre carte." };
  }

  const result = await store.createProspect(input);
  return result.ok ? { ok: true } : result;
}

export async function updateProspect(prospectId: string, patch: store.ProspectPatch): Promise<CrmResult> {
  if (!(await requireAdmin())) return { ok: false, error: "Non autorisé." };
  return store.updateProspect(prospectId, patch);
}

/**
 * Persiste un drag-and-drop : étape de la carte déplacée + réécriture des
 * positions de la colonne cible (l'index dans orderedIds fait foi). Sans
 * orderedIds (barre d'étapes de la fiche), la carte passe en tête de colonne.
 */
export async function moveProspect(prospectId: string, toStage: ProspectStage, orderedIds?: string[]): Promise<CrmResult> {
  if (!(await requireAdmin())) return { ok: false, error: "Non autorisé." };
  return store.moveProspect(prospectId, toStage, orderedIds);
}

/**
 * Consigne une entrée du journal : contact (avec méthode), événement ou
 * tâche (`at` = date d'échéance), puis recalcule les champs dénormalisés du
 * kanban depuis la base.
 */
export async function logProspectEntry(
  prospectId: string,
  input: { kind: ProspectEntryKind; method?: ContactMethod; note?: string; at?: string; tag?: string; parentId?: string },
): Promise<CrmResult> {
  if (!(await requireAdmin())) return { ok: false, error: "Non autorisé." };
  return store.logProspectEntry(prospectId, input);
}

/** Modifie une entrée du journal (méthode, note, date, tag). */
export async function updateProspectEntry(
  entryId: string,
  patch: { method?: ContactMethod; note?: string; at?: string; tag?: string | null },
): Promise<CrmResult> {
  if (!(await requireAdmin())) return { ok: false, error: "Non autorisé." };
  return store.updateProspectEntry(entryId, patch);
}

/** Supprime une entrée du journal puis recalcule les champs dénormalisés. */
export async function deleteProspectEntry(entryId: string): Promise<CrmResult> {
  if (!(await requireAdmin())) return { ok: false, error: "Non autorisé." };
  return store.deleteProspectEntry(entryId);
}

/** Valide (ou remet à faire) une tâche : elle sort des listes « à faire » et
 * du next_followup_at de la carte. Tâches uniquement (kind 'reminder'). */
export async function setProspectEntryDone(entryId: string, done: boolean): Promise<CrmResult> {
  if (!(await requireAdmin())) return { ok: false, error: "Non autorisé." };
  return store.setProspectEntryDone(entryId, done);
}

export async function getProspectEntries(
  prospectId: string,
): Promise<{ ok: true; entries: ProspectEntryRow[] } | { ok: false; error: string }> {
  if (!(await requireAdmin())) return { ok: false, error: "Non autorisé." };
  return { ok: true, entries: await listProspectEntries(prospectId) };
}

/** Courriers archivés d'une carte (section « Courriers », chargement lazy).
 * Porte aussi la config du prestataire postal : évite de threader une prop
 * server → kanban/tâches → panneau. */
export async function getProspectLetters(
  prospectId: string,
): Promise<
  { ok: true; letters: ProspectLetterRow[]; postalSendEnabled: boolean; postalSandbox: boolean } | { ok: false; error: string }
> {
  if (!(await requireAdmin())) return { ok: false, error: "Non autorisé." };
  return {
    ok: true,
    letters: await listProspectLetters(prospectId),
    postalSendEnabled: isMerciFacteurConfigured(),
    postalSandbox: isMerciFacteurSandbox(),
  };
}

/** Coût du lead (bloc du panneau, chargement lazy comme les courriers). */
export async function getProspectCosts(
  prospectId: string,
): Promise<{ ok: true; costs: ProspectCostBreakdown } | { ok: false; error: string }> {
  if (!(await requireAdmin())) return { ok: false, error: "Non autorisé." };
  return { ok: true, costs: await listProspectCosts(prospectId) };
}

/**
 * Envoi postal d'un courrier archivé via Merci Facteur : verrou anti-double-
 * envoi (le prestataire n'a pas d'idempotence), puis effets CRM — entrée
 * journal « contact / courrier » et passage en « Relance / contact » si la
 * carte n'avait pas encore été contactée.
 */
export async function sendProspectLetter(letterId: string): Promise<CrmResult> {
  const user = await requireAdmin();
  if (!user) return { ok: false, error: "Non autorisé." };

  const service = createServiceClient();
  const { data: letter } = await service
    .from("prospect_letter")
    .select("id, storage_path, prospect:prospect_id (id, name, address, postal_code, city, stage)")
    .eq("id", letterId)
    .maybeSingle();
  const prospect = letter?.prospect as unknown as {
    id: string;
    name: string;
    address: string | null;
    postal_code: string | null;
    city: string | null;
    stage: string;
  } | null;
  if (!letter || !prospect) return { ok: false, error: "Courrier introuvable." };

  const recipient = buildLetterRecipient({
    name: prospect.name,
    address: prospect.address,
    postalCode: prospect.postal_code,
    city: prospect.city,
  });
  if (!recipient.ok) return { ok: false, error: recipient.error };

  // Verrou : seule la transition null/failed → sending passe ; un double clic
  // ou un envoi déjà parti retombe sur 0 ligne touchée.
  const { data: claimed } = await service
    .from("prospect_letter")
    .update({ send_status: "sending", send_error: null })
    .eq("id", letterId)
    .is("sent_at", null)
    .or("send_status.is.null,send_status.eq.failed")
    .select("id");
  if (!claimed?.length) return { ok: false, error: "Envoi déjà en cours ou déjà effectué." };

  const { data: file, error: downloadError } = await service.storage.from(PRIVATE_BUCKET).download(letter.storage_path);
  if (downloadError || !file) {
    await service.from("prospect_letter").update({ send_status: "failed", send_error: "PDF introuvable dans le storage." }).eq("id", letterId);
    return { ok: false, error: "Le PDF archivé est introuvable, régénère le courrier." };
  }

  const sent = await sendPostalLetter({ pdf: Buffer.from(await file.arrayBuffer()), recipient: recipient.recipient });
  if (!sent.ok) {
    await service.from("prospect_letter").update({ send_status: "failed", send_error: sent.error }).eq("id", letterId);
    return { ok: false, error: sent.error };
  }

  await service
    .from("prospect_letter")
    .update({
      send_status: "sent",
      sent_at: new Date().toISOString(),
      sent_by_email: user.email ?? "",
      send_provider: "merci-facteur",
      send_ref: sent.ref,
      send_error: null,
      send_price_ht: sent.price?.ht ?? null,
      send_price_ttc: sent.price?.ttc ?? null,
    })
    .eq("id", letterId);

  // Effets CRM best-effort : le courrier est parti, la consigne ne doit pas
  // faire échouer l'action.
  await recordPlatformCost(service, {
    provider: "merci-facteur",
    kind: "letter",
    // TTC = décaissement réel ; le détail garde HT et référence d'envoi.
    amountEur: sent.price?.ttc ?? null,
    prospectId: prospect.id,
    detail: { ref: sent.ref, ht: sent.price?.ht, ttc: sent.price?.ttc, sandbox: isMerciFacteurSandbox() },
  });
  await service.from("prospect_contact").insert({
    prospect_id: prospect.id,
    kind: "contact",
    method: "courrier",
    note: `Courrier envoyé via Merci Facteur (réf ${sent.ref}).`,
    contacted_at: new Date().toISOString(),
  });
  await refreshProspectDenorm(service, prospect.id);
  const nextStage = nextStageAfterLetterSent(prospect.stage as ProspectStage);
  if (nextStage) await service.from("prospect").update({ stage: nextStage }).eq("id", prospect.id);
  revalidate();
  return { ok: true };
}

/** Lecture des trames d'appel pour le popup du panneau (chargement lazy). */
export async function getProspectScripts(): Promise<{ ok: true; scripts: ProspectScriptRow[] } | { ok: false; error: string }> {
  if (!(await requireAdmin())) return { ok: false, error: "Non autorisé." };
  return { ok: true, scripts: await listProspectScripts() };
}

export async function createProspectScript(input: { title: string; objective: string; body: string }): Promise<CrmResult> {
  if (!(await requireAdmin())) return { ok: false, error: "Non autorisé." };
  const title = input.title?.trim();
  if (!title) return { ok: false, error: "Le titre est obligatoire." };
  const objective = input.objective?.trim();
  if (!objective) return { ok: false, error: "L'objectif est obligatoire : une trame = un objectif." };
  const service = createServiceClient();
  // En fin de liste.
  const { data: last } = await service
    .from("prospect_script")
    .select("position")
    .order("position", { ascending: false })
    .limit(1)
    .maybeSingle();
  const { error } = await service.from("prospect_script").insert({
    title,
    objective,
    body: input.body?.trim() ?? "",
    position: (last?.position ?? 0) + 1,
  });
  if (error) return { ok: false, error: "L'ajout a échoué, réessaie." };
  revalidate();
  return { ok: true };
}

export async function updateProspectScript(scriptId: string, patch: { title?: string; objective?: string; body?: string }): Promise<CrmResult> {
  if (!(await requireAdmin())) return { ok: false, error: "Non autorisé." };
  const row: Record<string, string> = {};
  if (patch.title !== undefined) {
    const title = patch.title.trim();
    if (!title) return { ok: false, error: "Le titre est obligatoire." };
    row.title = title;
  }
  if (patch.objective !== undefined) {
    const objective = patch.objective.trim();
    if (!objective) return { ok: false, error: "L'objectif est obligatoire : une trame = un objectif." };
    row.objective = objective;
  }
  if (patch.body !== undefined) row.body = patch.body.trim();
  if (!Object.keys(row).length) return { ok: true };
  const service = createServiceClient();
  const { error } = await service.from("prospect_script").update(row).eq("id", scriptId);
  if (error) return { ok: false, error: "L'enregistrement a échoué, réessaie." };
  revalidate();
  return { ok: true };
}

/** Description du client idéal — note plateforme affichée dans l'onglet Ventes. */
export async function saveIdealCustomerNote(body: string): Promise<CrmResult> {
  if (!(await requireAdmin())) return { ok: false, error: "Non autorisé." };
  const service = createServiceClient();
  const { error } = await service.from("platform_note").upsert({ key: "ideal_customer", body: body.trim() });
  if (error) return { ok: false, error: "L'enregistrement a échoué, réessaie." };
  revalidate();
  return { ok: true };
}

export async function deleteProspectScript(scriptId: string): Promise<CrmResult> {
  if (!(await requireAdmin())) return { ok: false, error: "Non autorisé." };
  const service = createServiceClient();
  const { error } = await service.from("prospect_script").delete().eq("id", scriptId);
  if (error) return { ok: false, error: "La suppression a échoué, réessaie." };
  revalidate();
  return { ok: true };
}

/**
 * Ferme / remet en ligne le site démo d'une carte sans changer son étape —
 * bouton du panneau d'une carte « perdu » (rouvrir le site pour une seconde
 * chance, ou le refermer).
 */
export async function setProspectSitePublished(prospectId: string, published: boolean): Promise<CrmResult> {
  if (!(await requireAdmin())) return { ok: false, error: "Non autorisé." };
  const service = createServiceClient();
  const { data: prospect } = await service.from("prospect").select("pizzeria_id").eq("id", prospectId).maybeSingle();
  if (!prospect?.pizzeria_id) return { ok: false, error: "Pas de site démo lié." };
  if (!(await store.setLinkedSitePublished(service, prospect.pizzeria_id, published))) {
    return { ok: false, error: "Impossible : ce site a été transféré à un client." };
  }
  revalidate();
  return { ok: true };
}

export async function deleteProspect(prospectId: string): Promise<CrmResult> {
  if (!(await requireAdmin())) return { ok: false, error: "Non autorisé." };
  const service = createServiceClient();
  const { error } = await service.from("prospect").delete().eq("id", prospectId);
  if (error) return { ok: false, error: "La suppression a échoué, réessaie." };
  revalidate();
  return { ok: true };
}

/**
 * Crée le site démo du prospect (owner = admin connecté, via le client RLS
 * comme /onboarding) avec EXACTEMENT le même formulaire et les mêmes
 * automatisations que « Nouvelle pizzeria » : upload de la carte → lecture IA,
 * lien Google Maps → horaires (si la carte n'en a pas) et photos des plats,
 * sinon carte de démo. Lie la pizzeria à la carte et la passe en « Site démo
 * créé » si elle n'a pas déjà avancé.
 * Ne touche ni au cookie de pizzeria active ni à la navigation.
 */
export async function createDemoPizzeriaForProspect(
  prospectId: string,
  formData: FormData,
): Promise<{ ok: true; pizzeriaId: string; slug: string } | { ok: false; error: string }> {
  const user = await requireAdmin();
  if (!user) return { ok: false, error: "Non autorisé." };

  const service = createServiceClient();
  const { data: prospect } = await service
    .from("prospect")
    .select("id, name, city, address, phone, email, schedule, cuisine, pizzeria_id, stage")
    .eq("id", prospectId)
    .maybeSingle();
  if (!prospect) return { ok: false, error: "Prospect introuvable." };
  if (prospect.pizzeria_id) return { ok: false, error: "Ce prospect a déjà un site démo." };

  const supabase = await createClient();
  const pz = await createPizzeriaFromForm(supabase, user.id, formData, {
    name: prospect.name,
    phone: prospect.phone,
    address: [prospect.address, prospect.city].filter(Boolean).join(", ") || null,
    email: prospect.email,
    schedule: prospect.schedule as WeekSchedule | null,
    cuisine: normalizeCuisine(prospect.cuisine),
    isDemo: true,
    prospectId: prospect.id,
  });
  if (!pz) return { ok: false, error: "La création du site a échoué, réessaie." };

  // Horaires lus sur la fiche Google (le prospect n'en avait pas) : sa carte
  // les montre aussi, plutôt que « non renseignés » à côté d'un site qui les a.
  await linkDemoToProspect(prospect, pz.id, pz.googleSchedule);
  revalidate();
  return { ok: true, pizzeriaId: pz.id, slug: pz.slug };
}

/**
 * Lien d'invitation de la démo liée (créé au besoin — le PDF n'a peut-être
 * jamais été téléchargé), pour « Copier le lien » sur la carte.
 */
export async function getProspectInviteLink(
  prospectId: string,
): Promise<{ ok: true; url: string } | { ok: false; error: string }> {
  if (!(await requireAdmin())) return { ok: false, error: "Non autorisé." };
  const service = createServiceClient();
  const { data: prospect } = await service.from("prospect").select("pizzeria_id").eq("id", prospectId).maybeSingle();
  if (!prospect?.pizzeria_id) return { ok: false, error: "Crée d'abord le site démo." };

  const invite = await getOrCreateInvite(prospect.pizzeria_id);
  if (!invite) return { ok: false, error: "La création du lien a échoué, réessaie." };
  revalidate();
  return { ok: true, url: prospectInviteUrl(invite.pizzeria, invite.token) };
}

/**
 * Durée de l'offre gratuite du lien d'invitation (carte CRM) — crée le lien
 * s'il n'existe pas encore. Au claim, l'essai court jusqu'au bout de cette
 * offre : c'est la date à laquelle le mur tombe sans carte enregistrée.
 */
export async function setProspectInviteTrial(prospectId: string, trialMonths: number): Promise<CrmResult> {
  if (!(await requireAdmin())) return { ok: false, error: "Non autorisé." };
  if (!isTrialMonths(trialMonths)) return { ok: false, error: "Durée d'offre invalide." };
  const service = createServiceClient();
  const { data: prospect } = await service.from("prospect").select("pizzeria_id").eq("id", prospectId).maybeSingle();
  if (!prospect?.pizzeria_id) return { ok: false, error: "Crée d'abord le site démo." };

  if (!(await setInviteTrialMonths(prospect.pizzeria_id, trialMonths))) return { ok: false, error: "La durée n'a pas pu être enregistrée, réessaie." };
  revalidate();
  return { ok: true };
}

/** Saisie manuelle d'un abonnement depuis l'onglet Ventes. */
export async function upsertSubscription(
  pizzeriaId: string,
  input: {
    status: SubscriptionStatus;
    monthlyPrice: number;
    trialStart?: string | null;
    trialEnd?: string | null;
    startedAt?: string | null;
    canceledAt?: string | null;
    notes?: string | null;
  },
): Promise<CrmResult> {
  if (!(await requireAdmin())) return { ok: false, error: "Non autorisé." };
  if (!Number.isFinite(input.monthlyPrice) || input.monthlyPrice < 0) return { ok: false, error: "Prix invalide." };

  const service = createServiceClient();
  const { error } = await service.from("subscription").upsert(
    {
      pizzeria_id: pizzeriaId,
      status: input.status,
      monthly_price: input.monthlyPrice,
      trial_start: input.trialStart ?? null,
      trial_end: input.trialEnd ?? null,
      started_at: input.startedAt ?? null,
      canceled_at: input.canceledAt ?? null,
      notes: input.notes?.trim() || null,
    },
    { onConflict: "pizzeria_id" },
  );
  if (error) return { ok: false, error: "L'enregistrement a échoué, réessaie." };
  revalidate();
  return { ok: true };
}
