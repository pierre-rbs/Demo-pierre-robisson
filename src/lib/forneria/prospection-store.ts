import "server-only";
/**
 * Forneria — le NOYAU d'écriture de la prospection : le vivier (onglet
 * « Base ») et le kanban.
 *
 * Pourquoi ce module existe : les server actions de actions/crm.ts et
 * actions/crm-leads.ts sont bâties sur requireAdmin(), qui lit la session dans
 * les cookies. Le serveur MCP (/api/mcp), lui, s'authentifie par jeton : il n'a
 * pas de session à présenter. Séparer LE GATE de L'ÉCRITURE évite deux
 * implémentations qui divergent — exactement la posture de content-store.ts,
 * dont ce fichier est le pendant côté prospection.
 *
 * Ce module ne vérifie AUCUN droit. Chaque appelant est responsable de son
 * propre gate AVANT d'entrer ici : isPlatformAdminEmail côté actions,
 * vérification du jeton côté MCP. Les tables prospect / prospect_contact /
 * prospect_lead n'ont aucune policy RLS — un appel non gardé écrirait sans
 * filet.
 *
 * revalidatePath reste ici : il fonctionne aussi bien depuis une action que
 * depuis un route handler, et c'est ce qui garde /dashboard/prospection à jour
 * quand Claude écrit depuis Claude Desktop.
 */
import { revalidatePath } from "next/cache";
import { createServiceClient } from "@/lib/supabase/service";
import { isPlatformAdminEmail } from "./platform-admin";
import { DM_COLUMNS, LEAD_COLUMNS, listDismissReasons, mapDmMessage, mapProspectLead, refreshProspectDenorm } from "./crm";
import type { DmMessageRow } from "./crm";
import {
  DM_NOTE_MAX,
  DM_OUTBOUND_KINDS,
  DM_PRESENTED_RE,
  DM_REPLY,
  DM_SEQUENCE,
  DM_VARIANTS,
  dayLabel,
  dmCandidate,
  dmKindLabel,
  dmPaused,
  dmReplyIssues,
  dmStage,
  dmStateLine,
  dmTextIssues,
  normalizeDmBody,
  promisesSite,
  siteDeliveryDay,
  siteReminderAt,
  unreadIngredients,
} from "./crm-dm";
import type { DmOutboundKind, DmVariant } from "./crm-dm";
import {
  DISMISS_LABEL_MAX,
  LEAD_PAGE_SIZE,
  SOCIAL_GESTURES,
  SOCIAL_NETWORKS,
  SOCIAL_NOTE_MAX,
  leadMatchKey,
  normalizeDismissReasonLabel,
  normalizeLeadUrl,
} from "./crm-leads";
import type { DismissReason, LeadEnrichment, LeadLinkField, ProspectLeadRow, SocialGesture, SocialNetwork } from "./crm-leads";
import { CONTACT_METHODS, EVENT_TAGS, PROSPECT_STAGES } from "./crm-stages";
import type { ContactMethod, ProspectEntryKind, ProspectStage } from "./crm-stages";
import { normalizeCuisine } from "./cuisines";
import { revalidateTestimonials } from "./testimonials";
import type { WeekSchedule } from "./types";
import type { Json } from "@/types/supabase";

export type CrmResult = { ok: true } | { ok: false; error: string };

const STAGE_VALUES = new Set<string>(PROSPECT_STAGES.map((s) => s.value));
const CONTACT_METHOD_VALUES = new Set<string>(CONTACT_METHODS.map((m) => m.value));
const EVENT_TAG_VALUES = new Set<string>(EVENT_TAGS);

/** Le champ de lien de l'UI → sa colonne. */
export const LINK_COLUMNS: Record<LeadLinkField, "website" | "instagram_url" | "facebook_url"> = {
  website: "website",
  instagramUrl: "instagram_url",
  facebookUrl: "facebook_url",
};

function revalidate() {
  revalidatePath("/dashboard/prospection");
}

/* ========================================================== Vivier (Base) */

/**
 * Correction à la main des liens d'un lead. Le classeur ne remonte ni les
 * réseaux ni, souvent, le vrai site : c'est ici que l'admin les complète en
 * cours de repérage, et un ré-import ne les écrase plus.
 *
 * `notFound` est l'autre moitié du repérage : « j'ai cherché ce réseau, il n'y
 * a pas de compte ». Sans ce geste, une recherche infructueuse ne laissait
 * aucune trace et la fiche revenait en tête de file le lendemain. Il se trace
 * RÉSEAU PAR RÉSEAU (ig_searched_at / fb_searched_at) : une seule date pour la
 * maison sortait la fiche de la file dès que Facebook était posé, et son
 * Instagram n'était plus jamais cherché.
 *
 * Les dates par réseau :
 * - poser un compte → date du jour (on l'a cherché, on l'a trouvé) ;
 * - déclarer introuvable → date du jour, lien toujours vide ;
 * - EFFACER un compte → null : retirer un mauvais lien rend le réseau à la file.
 * enriched_at, la dernière fouille tous réseaux confondus, suit les deux
 * premiers cas et jamais le troisième.
 */
export async function updateLeadLinks(
  leadId: string,
  patch: Partial<Record<LeadLinkField, string | null>>,
  notFound: SocialNetwork[] = [],
): Promise<{ ok: true; lead: ProspectLeadRow } | { ok: false; error: string }> {
  const now = new Date().toISOString();
  const row: Record<string, unknown> = {};
  const filled: LeadLinkField[] = [];
  for (const [field, column] of Object.entries(LINK_COLUMNS) as [LeadLinkField, string][]) {
    const value = patch[field];
    if (value === undefined) continue;
    const url = normalizeLeadUrl(value, field);
    // Saisie non vide mais illisible : on le dit plutôt que d'enregistrer null
    // en silence.
    if (!url && (value ?? "").trim()) return { ok: false, error: "Ce lien n'est pas une adresse valide." };
    row[column] = url;
    if (url) filled.push(field);
    const network = SOCIAL_NETWORKS.find((n) => n.urlField === field);
    if (network) row[network.searchedColumn] = url ? now : null;
  }

  const missing = SOCIAL_NETWORKS.filter((n) => notFound.includes(n.value));
  // Ou l'on a trouvé, ou l'on n'a rien trouvé : les deux à la fois sur le même
  // réseau ne veulent rien dire, on refuse plutôt que d'en choisir un en silence.
  const both = missing.find((n) => patch[n.urlField] !== undefined);
  if (both) return { ok: false, error: `${both.label} : soit tu poses le compte, soit tu le déclares introuvable — pas les deux.` };

  if (!Object.keys(row).length && !missing.length) return { ok: false, error: "Rien à enregistrer." };

  const service = createServiceClient();
  const needsCurrent = filled.length > 0 || missing.length > 0;
  const { data: current } = needsCurrent
    ? await service.from("prospect_lead").select("instagram_url, facebook_url, link_suggestions").eq("id", leadId).maybeSingle()
    : { data: null };
  if (needsCurrent && !current) return { ok: false, error: "Ce lead est introuvable." };

  for (const network of missing) {
    // Déclarer introuvable un réseau dont la fiche porte déjà un compte
    // écrirait deux vérités contraires. Si ce compte est faux, on l'efface
    // d'abord — c'est ce qui rend le réseau à la file.
    if (current?.[network.urlColumn]) {
      return { ok: false, error: `Cette fiche porte déjà un compte ${network.label} : efface-le d'abord s'il n'est pas le bon.` };
    }
    row[network.searchedColumn] = now;
  }

  // Poser un lien ou déclarer une recherche vaine, c'est avoir fouillé : la
  // recherche payante ne se relancera pas dessus par distraction. Un simple
  // EFFACEMENT ne marque rien.
  if (filled.length || missing.length) row.enriched_at = now;

  // Un canal qu'on vient de remplir n'a plus rien « à valider » : sans ce
  // nettoyage, le badge ambre du tableau restait collé après un enregistrement,
  // et le seul moyen de l'éteindre était de repayer une recherche.
  if (filled.length && current) {
    const suggestions = { ...((current.link_suggestions as LeadEnrichment | null) ?? {}) };
    let touched = false;
    for (const field of filled) {
      if (suggestions[field]) {
        delete suggestions[field];
        touched = true;
      }
    }
    if (touched) row.link_suggestions = Object.keys(suggestions).length ? suggestions : null;
  }

  const { data, error } = await service
    .from("prospect_lead")
    .update(row)
    .eq("id", leadId)
    .select(LEAD_COLUMNS)
    .maybeSingle();
  if (error || !data) return { ok: false, error: "L'enregistrement a échoué, réessaie." };

  // Le site du lead est aussi celui de la carte quand elle existe : les deux
  // écrans doivent dire la même chose.
  if (data.prospect_id && row.website !== undefined) {
    await service.from("prospect").update({ website: (row.website as string | null) ?? null }).eq("id", data.prospect_id);
  }
  revalidate();
  return { ok: true, lead: mapProspectLead(data) };
}

/* ------------------------------------------------------- Passage social */

/**
 * Horodate les gestes du passage social — s'abonner, aimer la dernière
 * publication — et range la note de ce qui a bloqué.
 *
 * Les gestes de `gestures` sont IDEMPOTENTS par défaut : repasser sur un lead
 * déjà suivi ne réécrit pas sa date, c'est tout l'intérêt d'une opération
 * rejouable. `redo` force la réécriture pour le like, qui se refait
 * légitimement à chaque nouvelle publication. C'est la porte du MCP, et elle ne
 * bouge pas.
 *
 * `clear` est la porte de l'ÉCRAN, et elle seule : les gestes qu'elle nomme
 * repartent à null. Une validation manuelle doit pouvoir se dédire — je me suis
 * trompé de fiche, ou l'abonnement n'a pas pris et le compte ne me suit pas.
 * Un paramètre à part plutôt qu'un changement de comportement de `gestures` :
 * le MCP ne le passe jamais, sa rejouabilité est intacte.
 *
 * Un geste sur un réseau dont on ne connaît pas l'adresse est refusé : la file
 * de travail se construit sur instagram_url / facebook_url, marquer un compte
 * qu'on n'a pas rendrait la trace fausse sans que rien ne le montre. `clear`,
 * lui, ne pose pas cette garde — effacer une trace n'en invente aucune, et
 * c'est justement quand un lien a été retiré après coup qu'il faut pouvoir
 * nettoyer la date restée derrière.
 */
export async function markLeadSocial(
  leadId: string,
  input: { gestures: SocialGesture[]; clear?: SocialGesture[]; note?: string | null; redo?: boolean },
): Promise<
  | { ok: true; lead: ProspectLeadRow; applied: SocialGesture[]; skipped: SocialGesture[]; cleared: SocialGesture[] }
  | { ok: false; error: string }
> {
  const gestures = [...new Set(input.gestures ?? [])];
  const toClear = [...new Set(input.clear ?? [])];
  const wantsNote = input.note !== undefined;
  if (!gestures.length && !toClear.length && !wantsNote) return { ok: false, error: "Aucun geste à enregistrer." };
  // Poser et retirer la même date dans le même appel : personne ne saurait dire
  // ce qu'il faut en attendre, et le dernier écrit gagnerait en silence.
  const both = gestures.find((g) => toClear.includes(g));
  if (both) return { ok: false, error: `Geste demandé et effacé à la fois : ${both}.` };

  const note = (input.note ?? "").trim();
  if (note.length > SOCIAL_NOTE_MAX) return { ok: false, error: `La note tient en ${SOCIAL_NOTE_MAX} signes.` };

  const service = createServiceClient();
  const { data: lead } = await service
    .from("prospect_lead")
    .select("id, instagram_url, facebook_url, ig_followed_at, ig_liked_at, fb_followed_at, fb_liked_at")
    .eq("id", leadId)
    .maybeSingle();
  if (!lead) return { ok: false, error: "Ce lead est introuvable." };

  const now = new Date().toISOString();
  const row: Record<string, unknown> = {};
  const applied: SocialGesture[] = [];
  const skipped: SocialGesture[] = [];
  const cleared: SocialGesture[] = [];

  for (const gesture of gestures) {
    const spec = SOCIAL_GESTURES.find((g) => g.value === gesture);
    if (!spec) return { ok: false, error: `Geste inconnu : ${gesture}.` };
    if (!lead[spec.urlColumn]) {
      return {
        ok: false,
        error: `Ce lead n'a pas d'adresse ${spec.urlColumn === "instagram_url" ? "Instagram" : "Facebook"} — renseigne-la d'abord.`,
      };
    }
    // Déjà fait et pas de reprise demandée : on n'écrase pas une date qui a la
    // valeur d'une trace.
    if (lead[spec.column] && !input.redo) {
      skipped.push(gesture);
      continue;
    }
    row[spec.column] = now;
    applied.push(gesture);
  }

  for (const gesture of toClear) {
    const spec = SOCIAL_GESTURES.find((g) => g.value === gesture);
    if (!spec) return { ok: false, error: `Geste inconnu : ${gesture}.` };
    // Déjà à null : rien à écrire, et rien à signaler non plus — décocher une
    // case qui n'était pas cochée est un non-événement.
    if (!lead[spec.column]) continue;
    row[spec.column] = null;
    cleared.push(gesture);
  }

  // Une note vide EFFACE : c'est ainsi qu'on lève un blocage résolu.
  if (wantsNote) row.social_note = note || null;
  if (!Object.keys(row).length) {
    const { data } = await service.from("prospect_lead").select(LEAD_COLUMNS).eq("id", leadId).maybeSingle();
    if (!data) return { ok: false, error: "Ce lead est introuvable." };
    return { ok: true, lead: mapProspectLead(data), applied, skipped, cleared };
  }

  const { data, error } = await service
    .from("prospect_lead")
    .update(row)
    .eq("id", leadId)
    .select(LEAD_COLUMNS)
    .maybeSingle();
  if (error || !data) {
    console.warn("[prospection] passage social", error);
    return { ok: false, error: "L'enregistrement a échoué, réessaie." };
  }
  revalidate();
  return { ok: true, lead: mapProspectLead(data), applied, skipped, cleared };
}

/* ------------------------------------------------------------- Promotion */

/**
 * Un ou plusieurs leads deviennent des cartes du kanban, en tête de
 * « À prospecter » et dans l'ordre reçu (le plus chaud en haut).
 *
 * Un lead dont le nom et le code postal correspondent à une carte existante est
 * RATTACHÉ, pas dupliqué : les cartes saisies à la main avant l'import ne
 * doivent pas revenir en double.
 */
export async function promoteLeads(
  leadIds: string[],
): Promise<{ ok: true; created: number; linked: number; skipped: { name: string; reason: string }[] } | { ok: false; error: string }> {
  const ids = [...new Set((leadIds ?? []).filter(Boolean))].slice(0, LEAD_PAGE_SIZE);
  if (!ids.length) return { ok: false, error: "Aucun lead sélectionné." };

  const service = createServiceClient();
  const { data: leads, error: readError } = await service
    .from("prospect_lead")
    .select("id, name, city, postal_code, address, phone, website, prospect_id")
    .in("id", ids);
  if (readError || !leads?.length) return { ok: false, error: "Ces leads sont introuvables." };

  // L'ordre reçu fait foi : on remet les leads dans l'ordre des ids.
  const rank = new Map(ids.map((id, index) => [id, index]));
  const ordered = [...leads].sort((a, b) => (rank.get(a.id) ?? 0) - (rank.get(b.id) ?? 0));

  const skipped: { name: string; reason: string }[] = [];
  const todo = ordered.filter((lead) => {
    // Anti-double-clic : la carte existe déjà, on ne la recrée pas.
    if (lead.prospect_id) skipped.push({ name: lead.name, reason: "Déjà au pipeline" });
    return !lead.prospect_id;
  });
  if (!todo.length) return { ok: true, created: 0, linked: 0, skipped };

  // Cartes déjà saisies à la main : le CRM en compte quelques dizaines, on les
  // lit en entier plutôt que de bricoler un filtre.
  const { data: existing } = await service.from("prospect").select("id, name, postal_code");
  const byMatchKey = new Map((existing ?? []).map((p) => [leadMatchKey(p.name, p.postal_code), p.id]));

  const linkOnly: { leadId: string; prospectId: string }[] = [];
  const toCreate: typeof todo = [];
  for (const lead of todo) {
    const match = byMatchKey.get(leadMatchKey(lead.name, lead.postal_code));
    if (match) {
      linkOnly.push({ leadId: lead.id, prospectId: match });
      skipped.push({ name: lead.name, reason: "Rattaché à une carte existante" });
    } else {
      toCreate.push(lead);
    }
  }

  // Une seule lecture de la tête de colonne, puis des positions décroissantes :
  // le lot atterrit en tête sans se marcher dessus.
  const { data: first } = await service
    .from("prospect")
    .select("position")
    .eq("stage", "a_prospecter")
    .order("position")
    .limit(1)
    .maybeSingle();
  const base = (first?.position ?? 1) - 1;

  // Ids générés ici : apparier lead et carte ne dépend pas de l'ordre de retour.
  const created = toCreate.map((lead, index) => ({
    id: crypto.randomUUID(),
    lead,
    position: base - toCreate.length + 1 + index,
  }));

  if (created.length) {
    const { error } = await service.from("prospect").insert(
      created.map(({ id, lead, position }) => ({
        id,
        name: lead.name,
        city: lead.city,
        postal_code: lead.postal_code,
        address: lead.address,
        phone: lead.phone,
        website: lead.website,
        cuisine: normalizeCuisine(undefined),
        stage: "a_prospecter",
        position,
      })),
    );
    if (error) {
      console.warn("[prospection] promotion de leads", error);
      return { ok: false, error: "L'ajout au pipeline a échoué, réessaie." };
    }
  }

  const now = new Date().toISOString();
  const links = [...linkOnly, ...created.map(({ id, lead }) => ({ leadId: lead.id, prospectId: id }))];
  await Promise.all(
    links.map(({ leadId, prospectId }) =>
      service
        .from("prospect_lead")
        .update({ prospect_id: prospectId, promoted_at: now, dismissed_at: null, dismissed_reasons: [] })
        .eq("id", leadId),
    ),
  );

  // Un seul revalidate en fin de lot : par lead, il relancerait les sept
  // lectures du RSC (dont getPlatformMetrics) à chaque ligne.
  revalidate();
  return { ok: true, created: created.length, linked: linkOnly.length, skipped };
}

/* ---------------------------------------------------------------- Écarter */

/**
 * Un motif inventé en cours de tri rejoint le catalogue : il sera là au lead
 * suivant, et à la session suivante. Un doublon n'est pas une erreur — on rend
 * le motif existant, l'appelant voulait juste s'en servir.
 */
export async function addDismissReason(
  label: string,
): Promise<{ ok: true; reason: DismissReason; reasons: DismissReason[] } | { ok: false; error: string }> {
  const clean = normalizeDismissReasonLabel(label);
  if (!clean) {
    return { ok: false, error: `Un motif tient en ${DISMISS_LABEL_MAX} caractères, sans virgule ni accolade.` };
  }

  const service = createServiceClient();
  const { data: existing } = await service.from("prospect_dismiss_reason").select("id, label").eq("label", clean).maybeSingle();
  if (existing) return { ok: true, reason: existing, reasons: await listDismissReasons() };

  // À la fin de la liste : les motifs du quotidien restent en tête.
  const { data: last } = await service
    .from("prospect_dismiss_reason")
    .select("position")
    .order("position", { ascending: false })
    .limit(1)
    .maybeSingle();

  const { data, error } = await service
    .from("prospect_dismiss_reason")
    .insert({ label: clean, position: (last?.position ?? 0) + 10 })
    .select("id, label")
    .maybeSingle();
  if (error || !data) {
    console.warn("[prospection] création d'un motif", error);
    return { ok: false, error: "Le motif n'a pas pu être ajouté, réessaie." };
  }
  revalidate();
  return { ok: true, reason: data, reasons: await listDismissReasons() };
}

/**
 * Met un ou plusieurs leads à l'écart, motifs à l'appui.
 *
 * Au moins un motif est exigé : le window.prompt d'avant écartait même quand on
 * l'annulait, et la vue « Écartés » se remplissait de fiches dont personne ne
 * savait plus pourquoi elles étaient là. Les motifs doivent venir du catalogue —
 * en inventer un passe par addDismissReason, pour qu'il serve aussi la fois
 * suivante.
 */
export async function dismissLeads(leadIds: string[], reasons: string[]): Promise<CrmResult> {
  const ids = [...new Set((leadIds ?? []).filter(Boolean))].slice(0, LEAD_PAGE_SIZE);
  if (!ids.length) return { ok: false, error: "Aucun lead sélectionné." };

  const labels = [...new Set((reasons ?? []).map(normalizeDismissReasonLabel).filter((r): r is string => !!r))];
  if (!labels.length) return { ok: false, error: "Choisis au moins un motif." };

  const service = createServiceClient();
  const { data: known } = await service.from("prospect_dismiss_reason").select("label").in("label", labels);
  if ((known ?? []).length !== labels.length) {
    return { ok: false, error: "Un de ces motifs n'existe plus — recharge la page." };
  }

  const { data: promoted } = await service.from("prospect_lead").select("id").in("id", ids).not("prospect_id", "is", null).limit(1);
  if (promoted?.length) return { ok: false, error: "Un de ces leads est déjà au pipeline — écarte plutôt la carte (étape Perdu)." };

  const { error } = await service
    .from("prospect_lead")
    .update({ dismissed_at: new Date().toISOString(), dismissed_reasons: labels })
    .in("id", ids);
  if (error) {
    console.warn("[prospection] mise à l'écart", error);
    return { ok: false, error: "La mise à l'écart a échoué, réessaie." };
  }
  revalidate();
  return { ok: true };
}

export async function restoreLead(leadId: string): Promise<CrmResult> {
  const service = createServiceClient();
  const { error } = await service.from("prospect_lead").update({ dismissed_at: null, dismissed_reasons: [] }).eq("id", leadId);
  if (error) return { ok: false, error: "La ré-inclusion a échoué, réessaie." };
  revalidate();
  return { ok: true };
}

/* =============================================================== Kanban */

/**
 * Nouvelle carte, en tête de sa colonne.
 *
 * `pizzeriaId` entre ici DÉJÀ VÉRIFIÉ : « cette pizzeria m'appartient » se lit
 * dans la session, que ce module n'a pas. La server action fait ce contrôle
 * avant d'appeler ; le MCP, lui, n'expose pas ce champ.
 */
export async function createProspect(input: {
  name: string;
  city?: string;
  address?: string;
  postalCode?: string;
  phone?: string;
  email?: string;
  notes?: string;
  website?: string;
  isFoodTruck?: boolean;
  /** Type de resto — copié vers la démo à sa création. */
  cuisine?: string;
  /** Déjà vérifié comme appartenant à l'appelant. Le journal de la carte le consigne. */
  pizzeriaId?: string | null;
}): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  const name = input.name?.trim();
  if (!name) return { ok: false, error: "Le nom est obligatoire." };

  const service = createServiceClient();
  const pizzeriaId = input.pizzeriaId || null;
  const stage: ProspectStage = "a_prospecter";
  const { data: first } = await service
    .from("prospect")
    .select("position")
    .eq("stage", stage)
    .order("position")
    .limit(1)
    .maybeSingle();
  const { data, error } = await service
    .from("prospect")
    .insert({
      name,
      city: input.city?.trim() || null,
      address: input.address?.trim() || null,
      postal_code: input.postalCode?.trim() || null,
      phone: input.phone?.trim() || null,
      email: input.email?.trim() || null,
      notes: input.notes?.trim() || null,
      website: input.website?.trim() || null,
      is_food_truck: input.isFoodTruck ?? false,
      cuisine: normalizeCuisine(input.cuisine),
      pizzeria_id: pizzeriaId,
      stage,
      position: (first?.position ?? 1) - 1,
    })
    .select("id")
    .maybeSingle();
  if (error || !data) return { ok: false, error: "L'ajout a échoué, réessaie." };
  if (pizzeriaId) {
    const { data: pz } = await service.from("pizzeria").select("name, slug").eq("id", pizzeriaId).maybeSingle();
    if (pz) await service.from("prospect_contact").insert({ prospect_id: data.id, kind: "event", note: `Site démo lié : ${pz.name} (/${pz.slug}).` });
  }
  revalidate();
  return { ok: true, id: data.id };
}

export type ProspectPatch = Partial<{
  name: string;
  city: string;
  address: string;
  postalCode: string;
  phone: string;
  email: string;
  notes: string;
  website: string;
  isFoodTruck: boolean;
  cuisine: string;
  schedule: WeekSchedule | null;
  nextFollowupAt: string | null;
  testimonialEnabled: boolean;
  testimonialMetric: string;
  testimonialMetricLabel: string;
  testimonialQuote: string;
  testimonialAuthor: string;
  testimonialUrl: string;
  testimonialLogoUrl: string | null;
  letterOrdersPerNight: number | null;
  letterNightsPerMonth: number | null;
  letterOnlineRatio: number | null;
  letterBasketUplift: number | null;
}>;

export async function updateProspect(prospectId: string, patch: ProspectPatch): Promise<CrmResult> {
  const row: Record<string, string | boolean | null | Json> = {};
  if (patch.name !== undefined) {
    const name = patch.name.trim();
    if (!name) return { ok: false, error: "Le nom est obligatoire." };
    row.name = name;
  }
  for (const key of ["city", "address", "phone", "email", "notes", "website"] as const) {
    if (patch[key] !== undefined) row[key] = patch[key]?.trim() || null;
  }
  if (patch.postalCode !== undefined) row.postal_code = patch.postalCode?.trim() || null;
  if (patch.isFoodTruck !== undefined) row.is_food_truck = patch.isFoodTruck;
  if (patch.cuisine !== undefined) row.cuisine = normalizeCuisine(patch.cuisine);
  if (patch.schedule !== undefined) row.schedule = patch.schedule as unknown as Json;
  if (patch.nextFollowupAt !== undefined) row.next_followup_at = patch.nextFollowupAt;
  if (patch.testimonialEnabled !== undefined) row.testimonial_enabled = patch.testimonialEnabled;
  for (const [key, col] of [
    ["testimonialMetric", "testimonial_metric"],
    ["testimonialMetricLabel", "testimonial_metric_label"],
    ["testimonialQuote", "testimonial_quote"],
    ["testimonialAuthor", "testimonial_author"],
    ["testimonialUrl", "testimonial_url"],
    ["testimonialLogoUrl", "testimonial_logo_url"],
  ] as const) {
    if (patch[key] !== undefined) row[col] = patch[key]?.trim() || null;
  }
  // Chiffres de la lettre : null (champ vidé) = retour aux moyennes du secteur.
  for (const [key, col] of [
    ["letterOrdersPerNight", "letter_orders_per_night"],
    ["letterNightsPerMonth", "letter_nights_per_month"],
    ["letterOnlineRatio", "letter_online_ratio"],
    ["letterBasketUplift", "letter_basket_uplift"],
  ] as const) {
    if (patch[key] !== undefined) {
      const value = patch[key];
      row[col] = value != null && Number.isFinite(value) && value > 0 ? value : null;
    }
  }
  if (!Object.keys(row).length) return { ok: true };

  const service = createServiceClient();
  const { data, error } = await service
    .from("prospect")
    .update(row)
    .eq("id", prospectId)
    .select("testimonial_enabled")
    .maybeSingle();
  if (error) return { ok: false, error: "L'enregistrement a échoué, réessaie." };
  revalidate();
  // Le témoignage vit sur les pages de vente : dès que la carte en porte un,
  // TOUT champ affiché peut avoir bougé (nom et ville compris, pas seulement
  // les testimonial_*). On invalide aussi quand on vient de le retirer.
  if (data?.testimonial_enabled || "testimonial_enabled" in row) revalidateTestimonials();
  return { ok: true };
}

/**
 * Ferme (published = false) ou rouvre le site démo lié à une carte. Rien
 * n'est supprimé : la RLS vitrine (`published OR owner`) et la résolution des
 * domaines custom rendent simplement le site introuvable au public — l'admin
 * propriétaire continue de le voir. Refuse de toucher une pizzeria déjà
 * transférée à un client.
 */
export async function setLinkedSitePublished(
  service: ReturnType<typeof createServiceClient>,
  pizzeriaId: string,
  published: boolean,
): Promise<boolean> {
  const { data: pz } = await service.from("pizzeria").select("owner_id").eq("id", pizzeriaId).maybeSingle();
  if (!pz) return false;
  if (pz.owner_id) {
    const { data: owner } = await service.from("profiles").select("email").eq("id", pz.owner_id).maybeSingle();
    if (!isPlatformAdminEmail(owner?.email)) return false;
  }
  const { error } = await service.from("pizzeria").update({ published }).eq("id", pizzeriaId);
  return !error;
}

/**
 * Change l'étape d'une carte.
 *
 * `orderedIds` vient du drag-and-drop : l'index dans la liste fait foi pour
 * réécrire les positions de la colonne cible. OMIS (le cas du MCP, qui n'a pas
 * de colonne sous la main), la carte se pose EN TÊTE de son étape d'arrivée —
 * là où le regard se porte, et sans toucher aux positions des autres.
 */
export async function moveProspect(
  prospectId: string,
  toStage: ProspectStage,
  orderedIds?: string[],
): Promise<CrmResult> {
  if (!STAGE_VALUES.has(toStage)) return { ok: false, error: "Étape inconnue." };
  if (orderedIds && !orderedIds.includes(prospectId)) return { ok: false, error: "Déplacement incohérent." };

  const service = createServiceClient();
  const { data: prospect } = await service.from("prospect").select("stage, pizzeria_id").eq("id", prospectId).maybeSingle();
  if (!prospect) return { ok: false, error: "Prospect introuvable." };

  let position: number | undefined;
  if (!orderedIds) {
    const { data: first } = await service
      .from("prospect")
      .select("position")
      .eq("stage", toStage)
      .order("position")
      .limit(1)
      .maybeSingle();
    position = (first?.position ?? 1) - 1;
  }

  const { error } = await service
    .from("prospect")
    .update(position === undefined ? { stage: toStage } : { stage: toStage, position })
    .eq("id", prospectId);
  if (error) return { ok: false, error: "Le déplacement a échoué, réessaie." };

  // Entrée en « perdu » : le site démo lié ferme automatiquement ; sortie de
  // « perdu » : il rouvre. Best-effort — le déplacement de la carte prime.
  if (prospect.pizzeria_id && (toStage === "perdu") !== (prospect.stage === "perdu")) {
    await setLinkedSitePublished(service, prospect.pizzeria_id, toStage !== "perdu");
  }
  // Positions de toute la colonne cible (la carte déplacée y est incluse).
  // .eq("stage", toStage) : un id d'une autre colonne glissé dans la liste
  // par erreur ne serait pas déplacé silencieusement.
  if (orderedIds) {
    await Promise.all(
      orderedIds.map((id, i) => service.from("prospect").update({ position: i }).eq("id", id).eq("stage", toStage)),
    );
  }
  revalidate();
  return { ok: true };
}

/**
 * Consigne une entrée du journal : contact (avec méthode), événement ou
 * tâche (`at` = date d'échéance), puis recalcule les champs dénormalisés du
 * kanban depuis la base — dernier contact réel et prochaine tâche en cours.
 * Un contact ou un événement peut porter une issue prédéfinie (`tag`,
 * EVENT_TAGS) et être lié à sa tâche d'origine (`parentId`).
 */
export async function logProspectEntry(
  prospectId: string,
  input: { kind: ProspectEntryKind; method?: ContactMethod; note?: string; at?: string; tag?: string; parentId?: string },
): Promise<CrmResult> {
  if (input.kind === "contact" && !input.method) return { ok: false, error: "Choisis une méthode de contact." };
  if (input.tag && (input.kind === "reminder" || !EVENT_TAG_VALUES.has(input.tag))) return { ok: false, error: "Tag inconnu." };

  const service = createServiceClient();
  const at = input.at ?? new Date().toISOString();
  const { error } = await service.from("prospect_contact").insert({
    prospect_id: prospectId,
    kind: input.kind,
    method: input.kind === "contact" ? input.method : null,
    note: input.note?.trim() || null,
    contacted_at: at,
    tag: input.kind !== "reminder" ? input.tag || null : null,
    parent_id: input.kind !== "reminder" ? input.parentId || null : null,
  });
  if (error) return { ok: false, error: "L'enregistrement a échoué, réessaie." };

  await refreshProspectDenorm(service, prospectId);
  revalidate();
  return { ok: true };
}

/**
 * Modifie une entrée du journal (méthode, note, date) puis recalcule les
 * champs dénormalisés — changer la date d'un contact ou d'une tâche peut
 * déplacer le dernier contact / la prochaine tâche affichés sur le kanban.
 */
export async function updateProspectEntry(
  entryId: string,
  patch: { method?: ContactMethod; note?: string; at?: string; tag?: string | null },
): Promise<CrmResult> {
  const service = createServiceClient();
  const { data: entry } = await service.from("prospect_contact").select("id, prospect_id, kind").eq("id", entryId).maybeSingle();
  if (!entry) return { ok: false, error: "Entrée introuvable." };

  const row: Record<string, string | null> = {};
  if (patch.method !== undefined) {
    if (entry.kind !== "contact") return { ok: false, error: "La méthode est réservée aux contacts." };
    if (!CONTACT_METHOD_VALUES.has(patch.method)) return { ok: false, error: "Méthode inconnue." };
    row.method = patch.method;
  }
  if (patch.tag !== undefined) {
    if (entry.kind === "reminder") return { ok: false, error: "Le tag est réservé aux contacts et événements." };
    if (patch.tag !== null && !EVENT_TAG_VALUES.has(patch.tag)) return { ok: false, error: "Tag inconnu." };
    row.tag = patch.tag;
  }
  if (patch.note !== undefined) row.note = patch.note.trim() || null;
  if (patch.at !== undefined) {
    if (Number.isNaN(new Date(patch.at).getTime())) return { ok: false, error: "Date invalide." };
    row.contacted_at = patch.at;
  }
  if (!Object.keys(row).length) return { ok: true };

  const { error } = await service.from("prospect_contact").update(row).eq("id", entryId);
  if (error) return { ok: false, error: "L'enregistrement a échoué, réessaie." };
  await refreshProspectDenorm(service, entry.prospect_id);
  revalidate();
  return { ok: true };
}

/** Supprime une entrée du journal puis recalcule les champs dénormalisés. */
export async function deleteProspectEntry(entryId: string): Promise<CrmResult> {
  const service = createServiceClient();
  const { data: entry } = await service.from("prospect_contact").select("id, prospect_id").eq("id", entryId).maybeSingle();
  if (!entry) return { ok: true };
  const { error } = await service.from("prospect_contact").delete().eq("id", entryId);
  if (error) return { ok: false, error: "La suppression a échoué, réessaie." };
  await refreshProspectDenorm(service, entry.prospect_id);
  revalidate();
  return { ok: true };
}

/** Valide (ou remet à faire) une tâche : elle sort des listes « à faire » et
 * du next_followup_at de la carte. Tâches uniquement (kind 'reminder'). */
export async function setProspectEntryDone(entryId: string, done: boolean): Promise<CrmResult> {
  const service = createServiceClient();
  const { data: entry } = await service.from("prospect_contact").select("id, prospect_id, kind").eq("id", entryId).maybeSingle();
  if (!entry) return { ok: false, error: "Cette tâche n'existe plus." };
  if (entry.kind !== "reminder") return { ok: false, error: "Seule une tâche peut être validée." };
  const { error } = await service
    .from("prospect_contact")
    .update({ done_at: done ? new Date().toISOString() : null })
    .eq("id", entryId);
  if (error) return { ok: false, error: "L'enregistrement a échoué, réessaie." };
  await refreshProspectDenorm(service, entry.prospect_id);
  revalidate();
  return { ok: true };
}

/* ------------------------------------------------- Séquence de DM Instagram */

/**
 * Les écritures de la séquence de DM. Le principe est celui du passage social :
 * une date par étape, posée APRÈS le geste, jamais écrasée — ce qui rend
 * l'opération rejouable — et chaque message gardé mot pour mot dans
 * prospect_dm. À la différence du passage social, l'envoi laisse aussi une
 * trace dans le journal de la CARTE (méthode « instagram ») et y pose la tâche
 * suivante : c'est le kanban que Pierre regarde, pas la Base.
 *
 * Deux temps pour envoyer : draftDm valide et garde le texte (c'est AVANT de
 * coller que le refus doit tomber), markDmSent horodate une fois le message
 * parti. Un brouillon qui ne part pas s'abandonne avec failDm.
 */

const DM_VARIANT_VALUES = new Set<string>(DM_VARIANTS.map((v) => v.value));
const DM_OUTBOUND_SET = new Set<string>(DM_OUTBOUND_KINDS);
/** Le préfixe des tâches que la séquence pose et referme elle-même. */
const DM_TASK_PREFIX = "[DM]";

const excerpt = (body: string, max = 160) => {
  const one = normalizeDmBody(body);
  return one.length > max ? `${one.slice(0, max - 1).trimEnd()}…` : one;
};

/** Pour comparer deux textes saisis à la main : casse, espaces et apostrophes. */
const foldText = (value: string) => normalizeDmBody(value).toLowerCase().replace(/[’`]/g, "'");

type Service = ReturnType<typeof createServiceClient>;

/** D'où vient ce qu'on a écrit — la légende, la carte — pour le journal. */
const read = (dm: DmMessageRow) => (dm.citation ? ` — lu : « ${excerpt(dm.citation, 200)} »` : " — d'après la photo seule");

async function readLead(service: Service, leadId: string): Promise<ProspectLeadRow | null> {
  const { data } = await service.from("prospect_lead").select(LEAD_COLUMNS).eq("id", leadId).maybeSingle();
  return data ? mapProspectLead(data) : null;
}

/** La carte d'un lead — créée à la volée si la Base ne l'a pas encore promu. */
async function ensureDmCard(service: Service, lead: ProspectLeadRow): Promise<string | null> {
  if (lead.prospectId) return lead.prospectId;
  const promoted = await promoteLeads([lead.id]);
  if (!promoted.ok) return null;
  const again = await readLead(service, lead.id);
  return again?.prospectId ?? null;
}

/** Une entrée de journal, avec son id — pour la lier au message. */
async function dmJournal(
  service: Service,
  prospectId: string,
  input: { kind: "contact" | "event" | "reminder"; note: string; at?: string; method?: ContactMethod },
): Promise<string | null> {
  const { data } = await service
    .from("prospect_contact")
    .insert({
      prospect_id: prospectId,
      kind: input.kind,
      method: input.kind === "contact" ? (input.method ?? "instagram") : null,
      note: input.note,
      contacted_at: input.at ?? new Date().toISOString(),
    })
    .select("id")
    .maybeSingle();
  return data?.id ?? null;
}

/** Referme les tâches [DM] en cours de la carte, puis en pose une nouvelle (ou aucune). */
async function replaceDmTask(service: Service, prospectId: string, next: { note: string; at: string } | null): Promise<void> {
  await service
    .from("prospect_contact")
    .update({ done_at: new Date().toISOString() })
    .eq("prospect_id", prospectId)
    .eq("kind", "reminder")
    .is("done_at", null)
    .like("note", `${DM_TASK_PREFIX}%`);
  if (next) await dmJournal(service, prospectId, { kind: "reminder", note: `${DM_TASK_PREFIX} ${next.note}`, at: next.at });
  await refreshProspectDenorm(service, prospectId);
}

/** Avance la carte sans jamais la faire reculer ni sortir de gagné/perdu. */
async function advanceDmCard(service: Service, prospectId: string, toStage: "relance" | "discussion"): Promise<void> {
  const { data } = await service.from("prospect").select("stage").eq("id", prospectId).maybeSingle();
  if (!data) return;
  const order = PROSPECT_STAGES.map((s) => s.value);
  const from = order.indexOf(data.stage as ProspectStage);
  const to = order.indexOf(toStage);
  if (data.stage === "gagne" || data.stage === "perdu" || from >= to) return;
  await moveProspect(prospectId, toStage);
}

const inDays = (days: number, from = new Date()) => new Date(from.getTime() + days * 86_400_000).toISOString();
const inHours = (hours: number, from = new Date()) => new Date(from.getTime() + hours * 3_600_000).toISOString();

/**
 * Rédige un message de la séquence : vérifie le texte (longueur, lien, prix,
 * vocabulaire, question), l'état de la fiche (on ne relance pas une maison qui
 * n'a pas reçu de DM), et refuse un texte déjà envoyé tel quel à une autre
 * maison — deux DM identiques, c'est ce qu'Instagram repère. Le brouillon
 * remplace celui de même sorte s'il en restait un.
 */
export async function draftDm(
  leadId: string,
  input: { kind: DmOutboundKind; variant?: DmVariant | null; body: string; citation?: string | null },
): Promise<{ ok: true; dm: DmMessageRow; lead: ProspectLeadRow } | { ok: false; error: string }> {
  if (!DM_OUTBOUND_SET.has(input.kind)) return { ok: false, error: `Sorte de message inconnue : ${input.kind}.` };
  const body = input.body.trim();
  const issues = dmTextIssues(input.kind, body, input.variant);
  // Une garniture ne se cite que lue : la citation est ce que la routine a
  // relevé mot pour mot (légende, carte, bio). Vide = elle n'a que la photo,
  // et le texte ne doit alors nommer aucune garniture.
  const citation = (input.citation ?? "").trim();
  if (input.kind === "commentaire" || input.kind === "dm") {
    if (input.citation === undefined) {
      issues.push(
        "Donne `citation` : ce que tu as LU mot pour mot (légende du post, ligne de la carte, bio) — ou une chaîne vide si tu n'as que la photo.",
      );
    } else {
      const guessed = unreadIngredients(body, citation);
      if (guessed.length) {
        issues.push(
          `« ${guessed.join(" », « ")} » ne figure pas dans ce que tu as lu : une garniture ne se cite que lue dans la légende ou sur la carte, jamais devinée sur la photo. Cite le nom écrit, ou parle de la cuisson, de la pâte, du four.`,
        );
      }
    }
  }
  if (issues.length) return { ok: false, error: `Texte refusé :\n- ${issues.join("\n- ")}` };

  const variant = input.variant ?? null;
  if (input.kind === "dm" && (!variant || !DM_VARIANT_VALUES.has(variant))) {
    return { ok: false, error: "Le premier DM porte sa variante : A, B ou C." };
  }
  if (input.kind !== "dm" && variant) return { ok: false, error: "Seul le premier DM porte une variante." };

  const service = createServiceClient();
  const lead = await readLead(service, leadId);
  if (!lead) return { ok: false, error: "Ce lead est introuvable." };
  if (!lead.instagramUrl) return { ok: false, error: "Ce lead n'a pas d'adresse Instagram — renseigne-la d'abord." };
  if (lead.dismissedAt) return { ok: false, error: "Ce lead est écarté : on ne lui écrit pas." };
  if (lead.dmStoppedAt) {
    return {
      ok: false,
      error: `Pierre a coupé la séquence de cette maison à la main le ${lead.dmStoppedAt.slice(0, 10)} : plus aucun message automatique, c'est lui qui reprend la conversation.`,
    };
  }
  if (dmPaused(lead)) return { ok: false, error: `Ce lead est en pause jusqu'au ${lead.dmPausedUntil!.slice(0, 10)} : on ne lui écrit pas.` };
  if (lead.dmRepliedAt && input.kind !== "commentaire") {
    return { ok: false, error: "Cette maison a répondu : plus de message de séquence, on lui répond dans la conversation (prospection_journal)." };
  }

  const resumed = !!lead.dmPausedUntil && !dmPaused(lead);
  switch (input.kind) {
    case "commentaire":
      if (!lead.igFollowedAt) return { ok: false, error: "On ne commente pas une maison qu'on ne suit pas encore : passage social d'abord." };
      if (!dmCandidate(lead)) return { ok: false, error: "Cette maison est déjà en séquence : le commentaire de la veille est fait." };
      break;
    case "dm":
      if (!lead.igFollowedAt) return { ok: false, error: "On n'écrit pas à une maison qu'on ne suit pas encore : passage social d'abord." };
      if (lead.dmSentAt && !resumed) return { ok: false, error: `Le premier DM est déjà parti le ${lead.dmSentAt.slice(0, 10)}.` };
      break;
    case "relance1":
      if (!lead.dmSentAt || resumed) return { ok: false, error: "Pas de relance sans premier DM." };
      if (lead.dmRelance1At) return { ok: false, error: `La relance 1 est déjà partie le ${lead.dmRelance1At.slice(0, 10)}.` };
      break;
    case "relance2":
      if (!lead.dmRelance1At || resumed) return { ok: false, error: "La relance 2 vient après la relance 1." };
      if (lead.dmRelance2At) return { ok: false, error: `La relance 2 est déjà partie le ${lead.dmRelance2At.slice(0, 10)}.` };
      break;
  }

  // Jamais deux messages identiques : la première phrase change à chaque fois.
  // Le commentaire et les relances sont courts et se ressemblent forcément un
  // peu ; le mot pour mot reste interdit.
  const since = new Date(Date.now() - 90 * 86_400_000).toISOString();
  const { data: sent } = await service
    .from("prospect_dm")
    .select("body, lead_id")
    .eq("kind", input.kind)
    .eq("status", "envoye")
    .gte("at", since)
    .neq("lead_id", leadId)
    .limit(500);
  const same = normalizeDmBody(body);
  if ((sent ?? []).some((m) => normalizeDmBody(m.body) === same)) {
    return { ok: false, error: "Ce texte est déjà parti tel quel à une autre maison : change au moins la première phrase." };
  }

  await service.from("prospect_dm").delete().eq("lead_id", leadId).eq("kind", input.kind).eq("status", "brouillon");
  // La citation voyage avec le brouillon jusqu'au journal de la carte : c'est
  // là que Pierre relit d'où vient ce qu'on a écrit.
  const { data, error } = await service
    .from("prospect_dm")
    .insert({
      lead_id: leadId,
      kind: input.kind,
      variant: input.kind === "dm" ? variant : null,
      body,
      status: "brouillon",
      citation: citation ? citation.slice(0, 600) : null,
    })
    .select(DM_COLUMNS)
    .maybeSingle();
  if (error || !data) {
    console.warn("[prospection] brouillon DM", error);
    return { ok: false, error: "L'enregistrement a échoué, réessaie." };
  }
  return { ok: true, dm: mapDmMessage(data), lead };
}

type DmMarked = {
  ok: true;
  dm: DmMessageRow;
  lead: ProspectLeadRow;
  already: boolean;
  next: string;
  /** Réponse de la tâche seulement : le jour où Pierre a promis leur site. */
  promised?: string | null;
};

/**
 * Le message est parti : horodate l'étape sur la fiche, consigne dans le
 * journal de la carte (créée si besoin) et pose la tâche suivante. Rejouable :
 * un message déjà marqué ne bouge plus. Une réponse de la tâche horaire
 * (`sortant`) a son propre marquage : markDmReplySent.
 */
export async function markDmSent(
  dmId: string,
  options: { at?: string } = {},
): Promise<DmMarked | { ok: false; error: string }> {
  const service = createServiceClient();
  const { data: raw } = await service.from("prospect_dm").select(DM_COLUMNS).eq("id", dmId).maybeSingle();
  if (!raw) return { ok: false, error: "Ce brouillon est introuvable." };
  const dm = mapDmMessage(raw);
  const lead = await readLead(service, dm.leadId);
  if (!lead) return { ok: false, error: "Ce lead est introuvable." };
  if (dm.status === "envoye") return { ok: true, dm, lead, already: true, next: "Déjà marqué, inchangé." };
  if (dm.status !== "brouillon") return { ok: false, error: `Ce message est « ${dm.status} », il ne peut plus partir.` };
  if (dm.kind === "sortant") return markDmReplySent(service, dm, lead, options.at ?? new Date().toISOString());
  if (!DM_OUTBOUND_SET.has(dm.kind)) return { ok: false, error: "Seuls les messages de la séquence se marquent ainsi." };

  const at = options.at ?? new Date().toISOString();
  const now = new Date(at);
  const kind = dm.kind as DmOutboundKind;
  const resumed = !!lead.dmPausedUntil && !dmPaused(lead, now);

  const patch: Record<string, unknown> = { dm_note: null };
  let next: { note: string; at: string } | null = null;
  let journal: { kind: "contact" | "event"; note: string };
  switch (kind) {
    case "commentaire":
      if (resumed) {
        // Retour de pause : la séquence précédente s'efface, on repart avec un autre angle.
        Object.assign(patch, {
          dm_sent_at: null,
          dm_variant: null,
          dm_relance1_at: null,
          dm_relance2_at: null,
          dm_replied_at: null,
          dm_paused_until: null,
          dm_cycle: lead.dmCycle + 1,
        });
      }
      patch.dm_commented_at = at;
      journal = { kind: "event", note: `Commentaire Instagram sur le dernier post : « ${excerpt(dm.body)} »${read(dm)}` };
      next = { note: "Envoyer le premier DM (la routine s'en charge dès demain)", at: inHours(DM_SEQUENCE.commentMinHours, now) };
      break;
    case "dm":
      patch.dm_sent_at = at;
      patch.dm_variant = dm.variant;
      journal = { kind: "contact", note: `DM Instagram, premier message (variante ${dm.variant ?? "?"}) : « ${excerpt(dm.body, 400)} »${read(dm)}` };
      next = { note: "Relance 1 par DM si toujours pas de réponse (routine)", at: inDays(DM_SEQUENCE.relance1Days, now) };
      break;
    case "relance1":
      patch.dm_relance1_at = at;
      journal = { kind: "contact", note: `DM Instagram, relance 1 : « ${excerpt(dm.body, 400)} »` };
      next = { note: "Relance 2 par DM si toujours pas de réponse (routine)", at: inDays(DM_SEQUENCE.relance2Days - DM_SEQUENCE.relance1Days, now) };
      break;
    case "relance2":
      patch.dm_relance2_at = at;
      journal = { kind: "contact", note: `DM Instagram, relance 2 (message de sortie) : « ${excerpt(dm.body, 400)} »` };
      next = { note: "Fin de séquence DM : pause de deux mois si toujours rien (routine)", at: inDays(DM_SEQUENCE.pauseAfterDays - DM_SEQUENCE.relance2Days, now) };
      break;
  }

  const { error } = await service.from("prospect_lead").update(patch).eq("id", lead.id);
  if (error) {
    console.warn("[prospection] marquage DM", error);
    return { ok: false, error: "L'enregistrement a échoué, réessaie." };
  }

  const prospectId = await ensureDmCard(service, lead);
  let contactId: string | null = null;
  if (prospectId) {
    contactId = await dmJournal(service, prospectId, { ...journal, at });
    await replaceDmTask(service, prospectId, next);
    if (kind === "dm") await advanceDmCard(service, prospectId, "relance");
  }
  await service.from("prospect_dm").update({ status: "envoye", at, contact_id: contactId }).eq("id", dmId);

  const after = (await readLead(service, lead.id)) ?? lead;
  revalidate();
  return {
    ok: true,
    dm: { ...dm, status: "envoye", at, contactId },
    lead: after,
    already: false,
    next: next ? `Tâche posée sur la carte : ${next.note}, le ${next.at.slice(0, 10)}.` : "",
  };
}

/**
 * Le message ne peut pas partir (bouton Message absent, messagerie fermée,
 * compte disparu) : on le dit sur la fiche et on la laisse en paix deux mois.
 * Les brouillons en attente sont abandonnés. La note n'invente aucune date.
 */
export async function failDm(leadId: string, note: string): Promise<{ ok: true; lead: ProspectLeadRow } | { ok: false; error: string }> {
  const trimmed = note.trim();
  if (!trimmed) return { ok: false, error: "Dis ce qui a bloqué." };
  if (trimmed.length > DM_NOTE_MAX) return { ok: false, error: `La note tient en ${DM_NOTE_MAX} signes.` };
  const service = createServiceClient();
  const lead = await readLead(service, leadId);
  if (!lead) return { ok: false, error: "Ce lead est introuvable." };

  const { error } = await service
    .from("prospect_lead")
    .update({ dm_note: trimmed, dm_paused_until: inDays(DM_SEQUENCE.pauseDays) })
    .eq("id", leadId);
  if (error) return { ok: false, error: "L'enregistrement a échoué, réessaie." };
  await service.from("prospect_dm").update({ status: "abandonne" }).eq("lead_id", leadId).eq("status", "brouillon");
  if (lead.prospectId) {
    await dmJournal(service, lead.prospectId, { kind: "event", note: `DM Instagram impossible : ${trimmed}` });
    await replaceDmTask(service, lead.prospectId, null);
  }
  const after = (await readLead(service, leadId)) ?? lead;
  revalidate();
  return { ok: true, lead: after };
}

/**
 * Les séquences arrivées à J+10 sans réponse passent en pause : deux mois de
 * silence, puis la maison revient en file. Appelé par la file elle-même,
 * pour que l'opération ne dépende d'aucun cron.
 */
export async function pauseExhaustedDms(leads: ProspectLeadRow[]): Promise<number> {
  if (!leads.length) return 0;
  const service = createServiceClient();
  const until = inDays(DM_SEQUENCE.pauseDays);
  let paused = 0;
  for (const lead of leads) {
    const { error } = await service
      .from("prospect_lead")
      .update({ dm_paused_until: until })
      .eq("id", lead.id)
      .is("dm_replied_at", null)
      .is("dm_paused_until", null);
    if (error) continue;
    paused += 1;
    if (lead.prospectId) {
      await dmJournal(service, lead.prospectId, { kind: "event", note: "Séquence de DM terminée sans réponse : pause de deux mois." });
      await replaceDmTask(service, lead.prospectId, null);
    }
  }
  if (paused) revalidate();
  return paused;
}

/**
 * La tâche [DM] que la séquence poserait à ce point, d'après ses dates — les
 * mêmes échéances que markDmSent, relues sur la fiche. Sert à la reprise : la
 * carte retrouve son rappel, en retard si l'échéance est passée.
 */
function dmTaskFor(lead: ProspectLeadRow): { note: string; at: string } | null {
  const from = (iso: string) => new Date(iso);
  switch (dmStage(lead)) {
    case "commente":
      return { note: "Envoyer le premier DM (la routine s'en charge dès demain)", at: inHours(DM_SEQUENCE.commentMinHours, from(lead.dmCommentedAt!)) };
    case "ecrit":
      return { note: "Relance 1 par DM si toujours pas de réponse (routine)", at: inDays(DM_SEQUENCE.relance1Days, from(lead.dmSentAt!)) };
    case "relance1":
      return { note: "Relance 2 par DM si toujours pas de réponse (routine)", at: inDays(DM_SEQUENCE.relance2Days, from(lead.dmSentAt!)) };
    case "relance2":
      return { note: "Fin de séquence DM : pause de deux mois si toujours rien (routine)", at: inDays(DM_SEQUENCE.pauseAfterDays, from(lead.dmSentAt!)) };
    default:
      return null;
  }
}

/**
 * Pierre coupe la séquence à la main, depuis la carte : la maison a appelé,
 * on s'est vus, elle a répondu ailleurs qu'en DM — la relance de la routine
 * contredirait la conversation. Plus rien d'automatique ne part (ni
 * commentaire, ni DM, ni relance), la fiche ne revient pas en file après une
 * pause, les brouillons sont abandonnés et la tâche [DM] refermée.
 *
 * `stopped: false` la rouvre : elle reprend où elle en était, la tâche [DM]
 * revient avec son échéance d'origine — une relance en retard part au
 * prochain passage de la routine. Rejouable dans les deux sens.
 */
export async function setDmStopped(leadId: string, stopped: boolean): Promise<{ ok: true; lead: ProspectLeadRow } | { ok: false; error: string }> {
  const service = createServiceClient();
  const lead = await readLead(service, leadId);
  if (!lead) return { ok: false, error: "Ce lead est introuvable." };
  if (!!lead.dmStoppedAt === stopped) return { ok: true, lead };

  const { error } = await service
    .from("prospect_lead")
    .update({ dm_stopped_at: stopped ? new Date().toISOString() : null })
    .eq("id", leadId);
  if (error) {
    console.warn("[prospection] coupure DM", error);
    return { ok: false, error: "L'enregistrement a échoué, réessaie." };
  }
  if (stopped) await service.from("prospect_dm").update({ status: "abandonne" }).eq("lead_id", leadId).eq("status", "brouillon");

  const after = (await readLead(service, leadId)) ?? lead;
  if (lead.prospectId) {
    await dmJournal(service, lead.prospectId, {
      kind: "event",
      note: stopped
        ? "Séquence de DM coupée à la main : plus de commentaire, de DM ni de relance automatique."
        : `Séquence de DM reprise à la main — ${dmStateLine(after)}.`,
    });
    // Seules les tâches de la routine bougent : un « répondre dans l'heure »
    // posé par une réponse reste à Pierre, coupure ou pas.
    const task = dmTaskFor(stopped ? lead : after);
    if (task) await replaceDmTask(service, lead.prospectId, stopped ? null : task);
  }
  revalidate();
  return { ok: true, lead: after };
}

/** La carte est « Perdu » : Pierre a clos la conversation. */
async function cardLost(service: Service, prospectId: string | null): Promise<boolean> {
  if (!prospectId) return false;
  const { data } = await service.from("prospect").select("stage").eq("id", prospectId).maybeSingle();
  return data?.stage === "perdu";
}

/**
 * Ce texte est-il déjà consigné depuis notre dernier envoi ? La tâche des
 * réponses relit la boîte toutes les heures, sans id Meta : le même texte
 * après notre dernier message est le même message (Pasta & Focaccia,
 * 09/10/2026 : le « pas besoin » du 03/10 reconsigné six jours plus tard).
 */
async function inboundAlreadyRecorded(service: Service, leadId: string, body: string): Promise<boolean> {
  const { data } = await service
    .from("prospect_dm")
    .select("body, status")
    .eq("lead_id", leadId)
    .in("status", ["recu", "envoye"])
    .order("at", { ascending: false })
    .limit(30);
  const same = foldText(body);
  for (const m of data ?? []) {
    if (m.status === "envoye") return false;
    if (foldText(m.body) === same) return true;
  }
  return false;
}

/**
 * La pizzeria a répondu. C'est l'événement que toute la séquence attend : la
 * fiche sort des relances, la carte passe « en discussion », la tâche devient
 * « répondre dans l'heure ». Idempotent sur l'id de message Meta, pour que la
 * synchro puisse relire une conversation sans la réécrire, et sur le texte
 * depuis notre dernier envoi. Sur une carte perdue, le message rejoint le fil
 * et rien d'autre : ni tâche, ni étape, ni email (`lost`, Pierre, 09/10/2026).
 */
export async function recordDmInbound(
  leadId: string,
  input: { body: string; at?: string; igMessageId?: string | null; igsid?: string | null },
): Promise<{ ok: true; lead: ProspectLeadRow; prospectId: string | null; first: boolean; duplicate: boolean; lost: boolean } | { ok: false; error: string }> {
  const body = input.body.trim();
  if (!body) return { ok: false, error: "Le message est vide." };
  const service = createServiceClient();
  const lead = await readLead(service, leadId);
  if (!lead) return { ok: false, error: "Ce lead est introuvable." };
  const lost = await cardLost(service, lead.prospectId);

  const dup = { ok: true as const, lead, prospectId: lead.prospectId, first: false, duplicate: true, lost };
  if (input.igMessageId) {
    const { data: hit } = await service.from("prospect_dm").select("id").eq("ig_message_id", input.igMessageId).maybeSingle();
    if (hit) return dup;
  }
  if (await inboundAlreadyRecorded(service, leadId, body)) return dup;

  const at = input.at ?? new Date().toISOString();
  const first = !lead.dmRepliedAt;
  const patch: Record<string, unknown> = {};
  if (first) patch.dm_replied_at = at;
  if (input.igsid && input.igsid !== lead.dmIgsid) patch.dm_igsid = input.igsid;
  if (Object.keys(patch).length) {
    const { error } = await service.from("prospect_lead").update(patch).eq("id", leadId);
    if (error) return { ok: false, error: "L'enregistrement a échoué, réessaie." };
  }

  const prospectId = await ensureDmCard(service, lead);
  let contactId: string | null = null;
  if (prospectId) {
    contactId = await dmJournal(service, prospectId, { kind: "contact", note: `Réponse par DM Instagram : « ${excerpt(body, 600)} »`, at });
    if (!lost) {
      await replaceDmTask(service, prospectId, { note: `Répondre au DM (la tâche des réponses s'en charge dans l'heure, sinon à toi) : « ${excerpt(body, 80)} »`, at: inHours(1, new Date(at)) });
      await advanceDmCard(service, prospectId, "discussion");
    }
  }
  const { error } = await service
    .from("prospect_dm")
    .insert({ lead_id: leadId, kind: "entrant", body, status: "recu", at, ig_message_id: input.igMessageId ?? null, contact_id: contactId });
  if (error && error.code !== "23505") console.warn("[prospection] réponse DM", error);

  const after = (await readLead(service, leadId)) ?? lead;
  revalidate();
  return { ok: true, lead: after, prospectId, first, duplicate: false, lost };
}

/**
 * Pierre a répondu dans la conversation (vu par la synchro, ou consigné à la
 * main) : le journal le garde et la tâche « répondre » se referme.
 */
export async function recordDmOutbound(
  leadId: string,
  input: { body: string; at?: string; igMessageId?: string | null },
): Promise<{ ok: true; duplicate: boolean } | { ok: false; error: string }> {
  const body = input.body.trim();
  if (!body) return { ok: false, error: "Le message est vide." };
  const service = createServiceClient();
  const lead = await readLead(service, leadId);
  if (!lead) return { ok: false, error: "Ce lead est introuvable." };
  if (input.igMessageId) {
    const { data: dup } = await service.from("prospect_dm").select("id").eq("ig_message_id", input.igMessageId).maybeSingle();
    if (dup) return { ok: true, duplicate: true };
  }
  const at = input.at ?? new Date().toISOString();
  let contactId: string | null = null;
  if (lead.prospectId) {
    contactId = await dmJournal(service, lead.prospectId, { kind: "contact", note: `Réponse de Pierre par DM : « ${excerpt(body, 600)} »`, at });
    await replaceDmTask(service, lead.prospectId, null);
  }
  const { error } = await service
    .from("prospect_dm")
    .insert({ lead_id: leadId, kind: "sortant", body, status: "envoye", at, ig_message_id: input.igMessageId ?? null, contact_id: contactId });
  if (error && error.code !== "23505") return { ok: false, error: "L'enregistrement a échoué, réessaie." };
  revalidate();
  return { ok: true, duplicate: false };
}

/* ------------------------------------------------ La réponse de la tâche */

/**
 * Rédige la réponse de la tâche horaire — le second message (crm-dm.ts,
 * DM_REPLY). `citation` est leur dernier message, tel que consigné par
 * prospection_dm_reponse : la tâche ne répond qu'à ce qui est au journal, une
 * fois par message, deux fois au plus par maison, et jamais dans une
 * conversation que Pierre a reprise (séquence coupée, carte gagnée ou perdue).
 */
export async function draftDmReply(
  leadId: string,
  input: { body: string; citation: string },
): Promise<{ ok: true; dm: DmMessageRow; lead: ProspectLeadRow; deliveryDay: string; promises: boolean } | { ok: false; error: string }> {
  const body = input.body.trim();
  const deliveryDay = siteDeliveryDay(new Date().toISOString());
  const issues = dmReplyIssues(body, deliveryDay);
  const citation = (input.citation ?? "").trim();
  if (!citation) issues.push("Donne `citation` : leur dernier message, mot pour mot, tel que consigné avec prospection_dm_reponse.");
  if (issues.length) return { ok: false, error: `Texte refusé :\n- ${issues.join("\n- ")}` };

  const service = createServiceClient();
  const lead = await readLead(service, leadId);
  if (!lead) return { ok: false, error: "Ce lead est introuvable." };
  if (lead.dismissedAt) return { ok: false, error: "Ce lead est écarté : on ne lui écrit pas." };
  if (lead.dmStoppedAt) {
    return { ok: false, error: `Pierre a repris cette conversation à la main le ${lead.dmStoppedAt.slice(0, 10)} : la tâche n'y répond plus.` };
  }
  if (lead.prospectId) {
    const { data: card } = await service.from("prospect").select("stage").eq("id", lead.prospectId).maybeSingle();
    if (card?.stage === "gagne" || card?.stage === "perdu") {
      return { ok: false, error: `La carte est « ${card.stage === "gagne" ? "Gagné" : "Perdu"} » : c'est la conversation de Pierre, la tâche n'y répond pas.` };
    }
  }

  const { data: thread } = await service
    .from("prospect_dm")
    .select("kind, body, at")
    .eq("lead_id", leadId)
    .in("kind", ["entrant", "sortant"])
    .in("status", ["recu", "envoye"])
    .order("at", { ascending: false });
  const messages = thread ?? [];
  if (!messages.length || messages[0].kind !== "entrant") {
    return {
      ok: false,
      error: messages.length
        ? "On a déjà répondu à leur dernier message : rien à envoyer tant qu'ils n'ont pas réécrit."
        : "Aucune réponse consignée : consigne d'abord leur message avec prospection_dm_reponse.",
    };
  }
  const replies = messages.filter((m) => m.kind === "sortant").length;
  if (replies >= DM_REPLY.maxPerLead) {
    return {
      ok: false,
      error: `La tâche a déjà répondu ${replies} fois à cette maison : la suite est la conversation de Pierre. Passe-lui la main (prospection_dm_reponse avec a_pierre).`,
    };
  }
  // Leur dernier message, ou leurs derniers s'ils en ont envoyé plusieurs d'affilée.
  const unanswered: string[] = [];
  for (const m of messages) {
    if (m.kind !== "entrant") break;
    unanswered.push(m.body);
  }
  if (!foldText(unanswered.reverse().join(" ")).includes(foldText(citation))) {
    return {
      ok: false,
      error: `La citation n'est pas leur dernier message consigné (« ${excerpt(unanswered.join(" "), 120)} ») : on répond à ce qui est au journal, mot pour mot.`,
    };
  }

  // Depuis le 08/10/2026, le premier DM ne dit plus qui écrit : c'est le
  // second qui présente Pierre avant de parler de leur site. Un premier DM
  // d'avant (« Je suis Pierre, je fais des sites… ») l'a déjà fait.
  if (/\bsites?\b/i.test(body) && !DM_PRESENTED_RE.test(body)) {
    const { data: ours } = await service
      .from("prospect_dm")
      .select("body")
      .eq("lead_id", leadId)
      .in("kind", ["dm", "relance1", "relance2"])
      .eq("status", "envoye");
    const presented = [...(ours ?? []), ...messages.filter((m) => m.kind === "sortant")].some((m) => DM_PRESENTED_RE.test(m.body));
    if (!presented) {
      return {
        ok: false,
        error: "Ils ne savent pas encore qui leur écrit : le premier DM ne l'a pas dit. Présente Pierre avant de parler de leur site, juste après le merci : « Je suis Pierre, je fais des sites de commande pour les pizzerias. »",
      };
    }
  }

  // Jamais deux messages identiques, même entre deux réponses.
  const since = new Date(Date.now() - 90 * 86_400_000).toISOString();
  const { data: sent } = await service
    .from("prospect_dm")
    .select("body")
    .eq("kind", "sortant")
    .eq("status", "envoye")
    .gte("at", since)
    .neq("lead_id", leadId)
    .limit(500);
  const same = normalizeDmBody(body);
  if ((sent ?? []).some((m) => normalizeDmBody(m.body) === same)) {
    return { ok: false, error: "Cette réponse est déjà partie telle quelle à une autre maison : reprends leurs mots, change au moins la première phrase." };
  }

  await service.from("prospect_dm").delete().eq("lead_id", leadId).eq("kind", "sortant").eq("status", "brouillon");
  const { data, error } = await service
    .from("prospect_dm")
    .insert({ lead_id: leadId, kind: "sortant", body, status: "brouillon", citation: citation.slice(0, 600) })
    .select(DM_COLUMNS)
    .maybeSingle();
  if (error || !data) {
    console.warn("[prospection] brouillon de réponse DM", error);
    return { ok: false, error: "L'enregistrement a échoué, réessaie." };
  }
  return { ok: true, dm: mapDmMessage(data), lead, deliveryDay, promises: promisesSite(body) };
}

/**
 * La réponse de la tâche est partie : le journal la garde, la tâche
 * « répondre » se referme, et Pierre hérite de la suite — monter le site
 * promis pour le jour annoncé (rappel le lendemain, 10 h), ou relire et classer
 * la carte quand aucun site n'a été promis (un non poli).
 */
async function markDmReplySent(service: Service, dm: DmMessageRow, lead: ProspectLeadRow, at: string): Promise<DmMarked> {
  const promised = promisesSite(dm.body) ? siteDeliveryDay(dm.createdAt) : null;
  // Une promesse plus ancienne de la tâche tient toujours : refermer les
  // tâches [DM] ne doit pas la faire oublier.
  const site = promised ? { day: promised, remindAt: siteReminderAt(dm.createdAt) } : await sitePromise(service, lead.id);
  const next = site
    ? { note: `Monter le site de ${lead.name} sur sa carte et lui envoyer le lien par DM — promis pour ${dayLabel(site.day)}`, at: site.remindAt }
    : { note: `Relire la réponse de la tâche à ${lead.name} (pas de site promis) et classer la carte`, at: siteReminderAt(at) };

  const prospectId = await ensureDmCard(service, lead);
  let contactId: string | null = null;
  if (prospectId) {
    contactId = await dmJournal(service, prospectId, {
      kind: "contact",
      note: `Réponse envoyée par DM Instagram (tâche des réponses) : « ${excerpt(dm.body, 700)} »${promised ? ` — site promis pour ${dayLabel(promised)}` : ""}`,
      at,
    });
    await replaceDmTask(service, prospectId, next);
    await advanceDmCard(service, prospectId, "discussion");
  }
  await service.from("prospect_dm").update({ status: "envoye", at, contact_id: contactId }).eq("id", dm.id);
  revalidate();
  return {
    ok: true,
    dm: { ...dm, status: "envoye", at, contactId },
    lead,
    already: false,
    next: `Tâche posée sur la carte : ${next.note}, le ${next.at.slice(0, 10)}.`,
    promised,
  };
}

/**
 * La tâche ne répond pas (cas hors de sa doctrine, doute, conversation de
 * Pierre) : la tâche « répondre » de la carte le dit, pour que Pierre sache
 * que personne d'autre ne le fera.
 */
export async function handDmToPierre(leadId: string, reason: string, body: string): Promise<{ already: boolean }> {
  const service = createServiceClient();
  const lead = await readLead(service, leadId);
  if (!lead?.prospectId) return { already: false };
  // La tâche repasse toutes les heures : un message déjà passé à Pierre ne
  // lui est pas repassé, ni par la carte ni par email — même quand il a
  // refermé la tâche sans répondre.
  const quoted = `« ${excerpt(body, 80)} »`;
  const { data: last } = await service
    .from("prospect_dm")
    .select("at")
    .eq("lead_id", leadId)
    .eq("kind", "entrant")
    .order("at", { ascending: false })
    .limit(1)
    .maybeSingle();
  let handed = service
    .from("prospect_contact")
    .select("note")
    .eq("prospect_id", lead.prospectId)
    .eq("kind", "reminder")
    .like("note", `${DM_TASK_PREFIX} À toi de répondre%`);
  if (last?.at) handed = handed.gte("contacted_at", last.at);
  const { data: tasks } = await handed;
  if ((tasks ?? []).some((t) => t.note?.includes(quoted))) return { already: true };
  const site = await sitePromise(service, leadId);
  await replaceDmTask(service, lead.prospectId, {
    note: `À toi de répondre au DM (la tâche ne le fait pas : ${excerpt(reason, 120)}) : ${quoted}${site ? ` — et leur site reste promis pour ${dayLabel(site.day)}` : ""}`,
    at: new Date().toISOString(),
  });
  return { already: false };
}

/** Le site que la tâche a promis à cette maison, s'il y en a un : le jour d'envoi et le rappel de Pierre. */
async function sitePromise(service: Service, leadId: string): Promise<{ day: string; remindAt: string } | null> {
  const { data } = await service
    .from("prospect_dm")
    .select("body, created_at")
    .eq("lead_id", leadId)
    .eq("kind", "sortant")
    .eq("status", "envoye")
    .order("created_at", { ascending: false });
  const prior = (data ?? []).find((m) => promisesSite(m.body));
  return prior ? { day: siteDeliveryDay(prior.created_at), remindAt: siteReminderAt(prior.created_at) } : null;
}

/** Le brouillon en attente d'une fiche, s'il en reste un de cette sorte. */
export async function pendingDmDraft(leadId: string, kind: DmOutboundKind): Promise<DmMessageRow | null> {
  const service = createServiceClient();
  const { data } = await service
    .from("prospect_dm")
    .select(DM_COLUMNS)
    .eq("lead_id", leadId)
    .eq("kind", kind)
    .eq("status", "brouillon")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!data) return null;
  const dm = mapDmMessage(data);
  // Un brouillon trop vieux ne vaut plus : le post qu'il cite a changé.
  if (Date.now() - new Date(dm.createdAt).getTime() > DM_SEQUENCE.draftMaxDays * 86_400_000) return null;
  return dm;
}

/** Les brouillons en attente d'une fiche : ce que l'écho de l'API peut reconnaître. */
export async function pendingDmDrafts(leadId: string): Promise<DmMessageRow[]> {
  const service = createServiceClient();
  const { data } = await service.from("prospect_dm").select(DM_COLUMNS).eq("lead_id", leadId).eq("status", "brouillon");
  return (data ?? []).map(mapDmMessage);
}

export { dmKindLabel };
