"use server";
/**
 * Forneria — actions du vivier de prospection (onglet « Base » du super admin) :
 * import d'un classeur d'extraction, recherche paginée, passage d'un lead au
 * pipeline, mise à l'écart, passage social.
 *
 * Les écritures partagées avec le serveur MCP (/api/mcp) ne vivent plus ici :
 * elles sont dans ../prospection-store.ts, que ce fichier appelle APRÈS son
 * gate. Ce qui reste en propre, ce sont les gestes que le MCP n'expose pas —
 * l'import d'un classeur (il lui faut un fichier) et la recherche assistée
 * (elle appelle un modèle et coûte de l'argent ; le MCP, lui, ne pense pas).
 *
 * prospect_lead n'a aucune policy RLS : gate isPlatformAdminEmail systématique
 * PUIS service role, comme le reste du CRM.
 */
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { isPlatformAdminEmail } from "../platform-admin";
import { LEAD_COLUMNS, listDismissReasons, listProspectLeads, mapProspectLead } from "../crm";
import * as store from "../prospection-store";
import { LEAD_LINK_FIELDS, leadInsertRow, normalizeLeadInput } from "../crm-leads";
import type { DismissReason, LeadEnrichment, LeadLinkField, ProspectLeadInput, ProspectLeadQuery, ProspectLeadRow, ProspectLeadSource, SocialGesture } from "../crm-leads";
import { enrichLeadLinks } from "../integrations/lead-enrich";
import { splitEnrichment } from "../lead-enrich";


export type CrmResult = { ok: true } | { ok: false; error: string };

/** Un lot d'import. Les server actions plafonnent leur body à 1 Mo : 400
 * lignes pèsent ~110 Ko, la marge est confortable. */
const IMPORT_CHUNK_LIMIT = 500;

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

/* ------------------------------------------------------------- Recherche */

export async function searchProspectLeads(
  query: ProspectLeadQuery,
): Promise<{ ok: true; rows: ProspectLeadRow[]; total: number; page: number; pageSize: number } | { ok: false; error: string }> {
  if (!(await requireAdmin())) return { ok: false, error: "Non autorisé." };
  const result = await listProspectLeads(query);
  return { ok: true, ...result };
}

/** Fiche du vivier dont est née une carte — encart « Fiche base » du panneau. */
export async function getProspectLead(
  prospectId: string,
): Promise<{ ok: true; lead: ProspectLeadRow | null } | { ok: false; error: string }> {
  if (!(await requireAdmin())) return { ok: false, error: "Non autorisé." };
  const service = createServiceClient();
  const { data, error } = await service
    .from("prospect_lead")
    .select(LEAD_COLUMNS)
    .eq("prospect_id", prospectId)
    .maybeSingle();
  if (error) return { ok: false, error: "La fiche n'a pas pu être chargée." };
  return { ok: true, lead: data ? mapProspectLead(data) : null };
}

/* ---------------------------------------------------------------- Import */

/**
 * Un lot du classeur déposé. Le client découpe et appelle en boucle ; c'est lui
 * qui rafraîchit la page une fois le dernier lot passé.
 *
 * Idempotent par construction : la clé d'import (nom + CP + adresse normalisés)
 * transforme un ré-import en mise à jour. Le payload omet volontairement
 * prospect_id / promoted_at / dismissed_at / dismissed_reasons / first_seen_at —
 * PostgREST ne met à jour que les colonnes présentes, donc le travail de tri
 * déjà fait survit à une extraction plus fraîche.
 */
export async function importProspectLeads(
  rows: ProspectLeadInput[],
  source: ProspectLeadSource,
): Promise<{ ok: true; received: number; created: number; updated: number } | { ok: false; error: string }> {
  if (!(await requireAdmin())) return { ok: false, error: "Non autorisé." };
  if (!Array.isArray(rows) || !rows.length) return { ok: true, received: 0, created: 0, updated: 0 };
  if (rows.length > IMPORT_CHUNK_LIMIT) return { ok: false, error: `Lot trop gros : ${IMPORT_CHUNK_LIMIT} lignes au maximum.` };
  const safeSource: ProspectLeadSource = source === "reserve" ? "reserve" : "prospects";

  // Le client a déjà normalisé, on refait le travail : rien de ce qui vient du
  // navigateur n'entre en base sans passer par la même moulinette.
  const payload = rows
    .map((row) => normalizeLeadInput(row, safeSource))
    .filter((row): row is ProspectLeadInput => row !== null)
    .map(leadInsertRow);
  if (!payload.length) return { ok: true, received: rows.length, created: 0, updated: 0 };

  const service = createServiceClient();
  // RPC et non upsert : 400 clés d'import dans une query string dépasseraient
  // la limite d'URL de la passerelle, et c'est la fonction SQL qui sait
  // compléter les liens sans les écraser (cf. prospect_lead_import).
  const { data, error } = await service.rpc("prospect_lead_import", { payload });
  if (error) {
    console.warn("[prospection] import du vivier", error);
    // PGRST202 (fonction absente) et 42P01 (table absente) ne sont pas des
    // ratés passagers : inviter à réessayer enverrait chercher la panne au
    // mauvais endroit. C'est une migration qui manque sur cet environnement.
    if (error.code === "PGRST202" || error.code === "42P01") {
      return { ok: false, error: "La base de cet environnement n'est pas à jour : les migrations du vivier n'ont pas été appliquées." };
    }
    return { ok: false, error: "L'import a échoué, réessaie." };
  }
  const tally = data?.[0];
  return { ok: true, received: rows.length, created: Number(tally?.created ?? 0), updated: Number(tally?.updated ?? 0) };
}

/**
 * Correction à la main des liens d'un lead. Le classeur ne remonte ni les
 * réseaux ni, souvent, le vrai site : c'est ici que l'admin les complète en
 * cours de repérage, et un ré-import ne les écrase plus.
 */
export async function updateProspectLeadLinks(
  leadId: string,
  patch: Partial<Record<LeadLinkField, string | null>>,
): Promise<{ ok: true; lead: ProspectLeadRow } | { ok: false; error: string }> {
  if (!(await requireAdmin())) return { ok: false, error: "Non autorisé." };
  return store.updateLeadLinks(leadId, patch);
}

/**
 * Cherche les liens manquants d'un lead : une recherche Google relue par le
 * modèle. Un lead à la fois — c'est l'écran qui boucle sur la sélection et qui
 * affiche l'avancement, pour que l'admin puisse arrêter en cours de route.
 *
 * Ce dont le modèle est sûr part en base ; le reste est rangé dans
 * link_suggestions et proposé dans la fenêtre des liens. Un lien déjà connu
 * n'est jamais remplacé.
 */
export async function enrichProspectLead(
  leadId: string,
): Promise<{ ok: true; lead: ProspectLeadRow; applied: number; suggested: number } | { ok: false; error: string }> {
  if (!(await requireAdmin())) return { ok: false, error: "Non autorisé." };

  const service = createServiceClient();
  const { data: lead } = await service
    .from("prospect_lead")
    .select("id, name, city, postal_code, address, website, instagram_url, facebook_url, rejected_links")
    .eq("id", leadId)
    .maybeSingle();
  if (!lead) return { ok: false, error: "Ce lead est introuvable." };

  const res = await enrichLeadLinks({
    id: lead.id,
    name: lead.name,
    city: lead.city,
    postalCode: lead.postal_code,
    address: lead.address,
  });
  if (!res.ok) return { ok: false, error: res.error };

  const { apply, suggest } = splitEnrichment(
    { website: lead.website, instagramUrl: lead.instagram_url, facebookUrl: lead.facebook_url },
    res.found,
    lead.rejected_links ?? [],
  );

  const row: Record<string, unknown> = {
    // Posé même quand rien n'est trouvé : la recherche a été payée, on ne la
    // relance pas par distraction.
    enriched_at: new Date().toISOString(),
    link_suggestions: Object.keys(suggest).length ? (suggest as LeadEnrichment) : null,
  };
  if (apply.website) row.website = apply.website;
  if (apply.instagramUrl) row.instagram_url = apply.instagramUrl;
  if (apply.facebookUrl) row.facebook_url = apply.facebookUrl;

  const { data, error } = await service
    .from("prospect_lead")
    .update(row)
    .eq("id", leadId)
    .select(LEAD_COLUMNS)
    .maybeSingle();
  if (error || !data) return { ok: false, error: "L'enregistrement a échoué, réessaie." };

  // Le site du lead est aussi celui de la carte quand elle existe.
  if (data.prospect_id && apply.website) {
    await service.from("prospect").update({ website: apply.website }).eq("id", data.prospect_id);
  }
  revalidate();
  return { ok: true, lead: mapProspectLead(data), applied: Object.keys(apply).length, suggested: Object.keys(suggest).length };
}

/**
 * Arbitrage d'un lien proposé par la recherche assistée : on le prend, ou on
 * dit que ce n'est pas eux.
 *
 * Le « Utiliser » d'avant se contentait de recopier l'URL dans un champ, sans
 * rien persister, et refuser était tout bonnement impossible : une mauvaise
 * trouvaille restait indéfiniment. Ici les deux gestes s'enregistrent, et un
 * refus se souvient de l'URL — la prochaine recherche ne la reproposera pas.
 */
export async function resolveLeadSuggestion(
  leadId: string,
  field: LeadLinkField,
  decision: "accept" | "reject",
): Promise<{ ok: true; lead: ProspectLeadRow } | { ok: false; error: string }> {
  if (!(await requireAdmin())) return { ok: false, error: "Non autorisé." };
  if (!LEAD_LINK_FIELDS.includes(field)) return { ok: false, error: "Ce canal n'existe pas." };

  const service = createServiceClient();
  const { data: lead } = await service
    .from("prospect_lead")
    .select("id, link_suggestions, rejected_links")
    .eq("id", leadId)
    .maybeSingle();
  if (!lead) return { ok: false, error: "Ce lead est introuvable." };

  const suggestions = { ...((lead.link_suggestions as LeadEnrichment | null) ?? {}) };
  const finding = suggestions[field];
  if (!finding) return { ok: false, error: "Cette proposition n'est plus là — recharge la fiche." };
  delete suggestions[field];

  const row: Record<string, unknown> = {
    link_suggestions: Object.keys(suggestions).length ? suggestions : null,
  };
  if (decision === "accept") {
    row[store.LINK_COLUMNS[field]] = finding.url;
  } else {
    // Dédoublonné, et borné : la liste sert de mémoire courte, pas d'archive.
    row.rejected_links = [...new Set([...(lead.rejected_links ?? []), finding.url])].slice(-20);
  }

  const { data, error } = await service
    .from("prospect_lead")
    .update(row)
    .eq("id", leadId)
    .select(LEAD_COLUMNS)
    .maybeSingle();
  if (error || !data) return { ok: false, error: "L'enregistrement a échoué, réessaie." };

  // Le site du lead est aussi celui de la carte quand elle existe.
  if (data.prospect_id && decision === "accept" && field === "website") {
    await service.from("prospect").update({ website: finding.url }).eq("id", data.prospect_id);
  }
  revalidate();
  return { ok: true, lead: mapProspectLead(data) };
}

/* ------------------------------------------------------- Passage social */

/**
 * La validation manuelle du passage social depuis la fiche : on coche ce qu'on
 * vient de faire, on décoche ce qui n'a pas pris, on note ce qui a bloqué.
 *
 * Même noyau que le MCP (store.markLeadSocial), avec la seule chose que le MCP
 * ne fait pas : `clear`. Là-bas les gestes sont idempotents pour qu'une session
 * interrompue se rejoue sans repasser sur les comptes déjà visités ; ici on
 * doit pouvoir se dédire — mauvaise fiche, ou abonnement qui n'a pas pris.
 *
 * Rien d'autre ne se touche depuis cet écran : ni dismissed_at, ni promoted_at,
 * ni prospect_id. Le passage social dit qu'on s'est présenté, pas où en est la
 * vente.
 */
export async function setProspectLeadSocial(
  leadId: string,
  input: { gestures?: SocialGesture[]; clear?: SocialGesture[]; note?: string | null },
): Promise<{ ok: true; lead: ProspectLeadRow } | { ok: false; error: string }> {
  if (!(await requireAdmin())) return { ok: false, error: "Non autorisé." };
  const res = await store.markLeadSocial(leadId, {
    gestures: input.gestures ?? [],
    clear: input.clear ?? [],
    ...(input.note !== undefined ? { note: input.note } : {}),
  });
  if (!res.ok) return res;
  return { ok: true, lead: res.lead };
}

/**
 * Coupe (ou rouvre) la séquence de DM automatique d'une maison, depuis sa
 * carte : Pierre l'a eue au téléphone, l'a vue, elle a répondu par email — la
 * routine ne doit plus lui écrire. Le détail est dans store.setDmStopped.
 */
export async function setProspectLeadDmStopped(
  leadId: string,
  stopped: boolean,
): Promise<{ ok: true; lead: ProspectLeadRow } | { ok: false; error: string }> {
  if (!(await requireAdmin())) return { ok: false, error: "Non autorisé." };
  return store.setDmStopped(leadId, stopped);
}

/* ------------------------------------------------------------- Promotion */

/**
 * Un ou plusieurs leads deviennent des cartes du kanban, en tête de
 * « À prospecter » et dans l'ordre affiché (le plus chaud en haut).
 *
 * Un lead dont le nom et le code postal correspondent à une carte existante est
 * RATTACHÉ, pas dupliqué : les cartes saisies à la main avant l'import ne
 * doivent pas revenir en double.
 */
export async function promoteProspectLeads(
  leadIds: string[],
): Promise<{ ok: true; created: number; linked: number; skipped: { name: string; reason: string }[] } | { ok: false; error: string }> {
  if (!(await requireAdmin())) return { ok: false, error: "Non autorisé." };
  return store.promoteLeads(leadIds);
}

/* ---------------------------------------------------------------- Écarter */

/** Le catalogue des motifs, pour l'écran qui l'a chargé au montage et veut le
 *  rafraîchir après en avoir créé un. */
export async function getDismissReasons(): Promise<{ ok: true; reasons: DismissReason[] } | { ok: false; error: string }> {
  if (!(await requireAdmin())) return { ok: false, error: "Non autorisé." };
  return { ok: true, reasons: await listDismissReasons() };
}

/**
 * Un motif inventé en cours de tri rejoint le catalogue : il sera là au lead
 * suivant, et à la session suivante. Un doublon n'est pas une erreur — on rend
 * le motif existant, l'admin voulait juste s'en servir.
 */
export async function createDismissReason(
  label: string,
): Promise<{ ok: true; reason: DismissReason; reasons: DismissReason[] } | { ok: false; error: string }> {
  if (!(await requireAdmin())) return { ok: false, error: "Non autorisé." };
  return store.addDismissReason(label);
}

/**
 * Met un ou plusieurs leads à l'écart, motifs à l'appui.
 *
 * Au moins un motif est exigé : le window.prompt d'avant écartait même quand on
 * l'annulait, et la vue « Écartés » se remplissait de fiches dont personne ne
 * savait plus pourquoi elles étaient là. Les motifs doivent venir du catalogue —
 * en inventer un passe par createDismissReason, pour qu'il serve aussi la fois
 * suivante.
 */
export async function dismissProspectLeads(leadIds: string[], reasons: string[]): Promise<CrmResult> {
  if (!(await requireAdmin())) return { ok: false, error: "Non autorisé." };
  return store.dismissLeads(leadIds, reasons);
}

export async function restoreProspectLead(leadId: string): Promise<CrmResult> {
  if (!(await requireAdmin())) return { ok: false, error: "Non autorisé." };
  return store.restoreLead(leadId);
}
