import "server-only";
/**
 * Forneria — les outils MCP de la prospection : le vivier (onglet « Base ») et
 * le kanban.
 *
 * PRINCIPE, repris de content-tools.ts : le MCP ne pense pas. Il donne le
 * contexte et il enregistre. Aucun appel LLM ici — le cerveau, c'est Claude
 * Desktop. C'est ce qui garde ce serveur gratuit à faire tourner (rien à
 * journaliser dans platform_cost) et prévisible.
 *
 * Ce que ce serveur N'EXPOSE PAS, et pourquoi :
 * — la recherche assistée de liens (enrichProspectLead) appelle un modèle et se
 *   paie ; Claude Desktop sait chercher un compte Instagram lui-même, puis
 *   poser le lien avec prospection_liens_lead. Le coût reste du côté qui l'a
 *   décidé.
 * — l'import d'un classeur : il lui faut un fichier, il vit dans l'écran.
 * — les suppressions (carte, entrée de journal) et l'envoi postal : irréversible
 *   ou payant, cela se fait à la main dans le dashboard.
 *
 * Toutes les écritures passent par prospection-store.ts, le même noyau que les
 * server actions : une seule implémentation des invariants, deux portes
 * d'entrée, et revalidatePath garde /dashboard/prospection à jour dans la
 * foulée.
 *
 * Les sorties sont du TEXTE, pas du JSON : c'est un modèle qui les lit. Les
 * identifiants restent bruts pour pouvoir être renvoyés en argument.
 */
import { fromJsonSchema, type McpServer } from "@modelcontextprotocol/server";

import {
  getDmStats,
  listAllReminders,
  listDismissReasons,
  listDmMessages,
  listDmQueue,
  listProspectEntries,
  listProspectLeadFacets,
  getProspectLeadById,
  listProspectLeads,
  listLinksTodo,
  listProspects,
  listSocialTodo,
} from "../crm";
import type { DmMessageRow } from "../crm";
import {
  DM_DAILY_DEFAULT,
  DM_DAILY_MAX,
  DM_DEFAULT_VARIANT,
  DM_NOTE_MAX,
  DM_OUTBOUND_KINDS,
  DM_QUESTION,
  DM_REPLY,
  DM_SEQUENCE,
  DM_VARIANTS,
  dayLabel,
  dmKindLabel,
  dmStateLine,
  siteDeliveryDay,
} from "../crm-dm";
import type { DmOutboundKind, DmVariant } from "../crm-dm";
import { cancelDmReplyNotice, notifyDmAutoReply, notifyDmReply } from "../instagram-dm";
import * as store from "../prospection-store";
import {
  LEAD_CONFIDENCES,
  LEAD_NETWORKS_UI,
  LEAD_SEGMENTS,
  LEAD_SORTS,
  LEAD_STATUSES,
  NO_SOCIAL_DISMISS_REASON,
  SOCIAL_GESTURES,
  SOCIAL_NETWORKS,
  SOCIAL_NOTE_MAX,
  departmentLabel,
  hasNameOnlySearch,
  pendingLinkSearches,
  pendingSocialGestures,
} from "../crm-leads";
import type { LeadSort, LeadStatus, ProspectLeadRow, ProspectLeadSource, SocialGesture, SocialNetwork } from "../crm-leads";
import { CONTACT_METHODS, ENTRY_KINDS, EVENT_TAGS, PROSPECT_STAGES } from "../crm-stages";
import type { ContactMethod, ProspectEntryKind, ProspectEntryRow, ProspectRow, ProspectStage } from "../crm-stages";
import { PROSPECT_OFFER_MONTHS, trialOfferFree } from "../subscription";

type JsonSchema = Parameters<typeof fromJsonSchema>[0];
/** Un schéma d'arguments, typé côté handler. */
const args = <T>(schema: JsonSchema) => fromJsonSchema<T>(schema);

const STAGE_ENUM = PROSPECT_STAGES.map((s) => s.value);
const STATUS_ENUM = LEAD_STATUSES.map((s) => s.value);
const SORT_ENUM = LEAD_SORTS.map((s) => s.value);
const SEGMENT_ENUM = [...LEAD_SEGMENTS];
const METHOD_ENUM = CONTACT_METHODS.map((m) => m.value);
const KIND_ENUM = ENTRY_KINDS.map((k) => k.value);
const GESTURE_ENUM = SOCIAL_GESTURES.map((g) => g.value);
// « reponse » = le second message, celui de la tâche des réponses (kind `sortant`).
const DM_KIND_ENUM = [...DM_OUTBOUND_KINDS, "reponse"];
const DM_VARIANT_ENUM = DM_VARIANTS.map((v) => v.value);
/** Les deux files du passage social : celles où il reste un geste à faire. */
const SOCIAL_QUEUE_STATES = ["todo", "partial"] as const;
type SocialQueueState = (typeof SOCIAL_QUEUE_STATES)[number];

const stageLabel = (v: string) => PROSPECT_STAGES.find((s) => s.value === v)?.label ?? v;
const gestureLabel = (v: string) => SOCIAL_GESTURES.find((g) => g.value === v)?.label ?? v;
const networkLabel = (v: string) => SOCIAL_NETWORKS.find((n) => n.value === v)?.label ?? v;

/* ------------------------------------------------------------- Rendus */

const text = (body: string) => ({ content: [{ type: "text" as const, text: body }] });

/** Un échec d'outil doit se voir comme un échec, pas comme un résultat vide. */
const fail = (message: string) => ({ content: [{ type: "text" as const, text: message }], isError: true });

const done = (r: store.CrmResult, message: string) => (r.ok ? text(message) : fail(r.error));

/** Une date ISO en jour lisible ; les heures n'aident personne ici. */
const day = (iso: string | null) => (iso ? iso.slice(0, 10) : null);

/** L'état du passage social, en une expression. */
function socialState(lead: ProspectLeadRow): string {
  if (!lead.instagramUrl && !lead.facebookUrl) return "aucun réseau connu";
  const todo = pendingSocialGestures(lead);
  if (!todo.length) return "passage social complet";
  return `reste à faire : ${todo.map(gestureLabel).join(", ")}`;
}

/** Où en est le repérage d'un réseau, en une ligne : le compte, la recherche
 *  vaine, ou ce qu'il reste à faire. */
function networkSearchLine(lead: ProspectLeadRow, network: (typeof SOCIAL_NETWORKS)[number]): string {
  const url = lead[network.urlField];
  if (url) return `${network.label} : ${url}`;
  const searched = day(lead[network.searchedField]);
  return `${network.label} : ${searched ? `introuvable (cherché le ${searched})` : "pas encore cherché"}`;
}

/** Ce qu'une fiche attend encore du repérage, dit comme une consigne. */
function linkSearchState(lead: ProspectLeadRow): string {
  const pending = pendingLinkSearches(lead);
  if (!pending.length) return "Repérage terminé : les deux réseaux sont tranchés, la fiche sort de la file.";
  return `Reste à chercher : ${pending.map(networkLabel).join(" et ")} — la fiche reste dans la file de repérage tant que ce n'est pas tranché.`;
}

function leadLine(lead: ProspectLeadRow): string {
  const bits: string[] = [];
  if (lead.score != null) bits.push(`score ${lead.score}`);
  if (lead.city) bits.push(`${lead.city}${lead.postalCode ? ` ${lead.postalCode}` : ""}`);
  if (lead.segment) bits.push(lead.segment);
  if (lead.phone) bits.push(lead.phone);
  const links = [
    lead.website ? "site" : null,
    lead.instagramUrl ? "instagram" : null,
    lead.facebookUrl ? "facebook" : null,
  ].filter(Boolean);
  bits.push(links.length ? links.join("+") : "aucun lien");
  if (lead.prospectId) bits.push("au pipeline");
  if (lead.dismissedAt) bits.push(`écarté${lead.dismissedReasons.length ? ` : ${lead.dismissedReasons.join(", ")}` : ""}`);
  return `- [${lead.id}] ${lead.name} · ${bits.join(" · ")}`;
}

function leadSheet(lead: ProspectLeadRow): string {
  const lines = [
    `# ${lead.name}`,
    `id : ${lead.id}`,
    `Score ${lead.score ?? "—"} · ${lead.segment ?? "segment inconnu"} · ${lead.confidence ?? "confiance inconnue"} · source « ${lead.source} »`,
    [lead.address, lead.postalCode, lead.city].filter(Boolean).join(", ") || "adresse inconnue",
    lead.department ? `Département ${lead.department} — ${departmentLabel(lead.department)}` : "",
    `Téléphone : ${lead.phone ?? "—"}`,
    lead.managerName ? `Gérant (SIRENE) : ${lead.managerName}` : "",
    lead.openedOn ? `Ouverte le ${lead.openedOn}` : "",
    "",
    "## Liens",
    `Site : ${lead.website ?? "—"}`,
    ...SOCIAL_NETWORKS.map((network) => networkSearchLine(lead, network)),
    linkSearchState(lead),
    lead.linkDetail ? `Détail du classeur : ${lead.linkDetail}` : "",
  ];

  if (lead.linkSuggestions && Object.keys(lead.linkSuggestions).length) {
    lines.push(
      "",
      "Propositions de la recherche assistée, en attente d'arbitrage dans le dashboard :",
      ...Object.entries(lead.linkSuggestions).map(
        ([field, f]) => `- ${field} : ${f?.url} (confiance ${f?.confidence}${f?.why ? ` — ${f.why}` : ""})`,
      ),
    );
  }
  if (lead.rejectedLinks.length) lines.push("", `Liens déjà refusés : ${lead.rejectedLinks.join(", ")}`);

  lines.push(
    "",
    "## Passage social",
    socialState(lead),
    `Instagram — abonné : ${day(lead.igFollowedAt) ?? "non"} · dernier like : ${day(lead.igLikedAt) ?? "non"}`,
    `Facebook — abonné : ${day(lead.fbFollowedAt) ?? "non"} · dernier like : ${day(lead.fbLikedAt) ?? "non"}`,
    lead.socialNote ? `Note : ${lead.socialNote}` : "",
    "",
    "## DM Instagram",
    dmStateLine(lead),
    "",
    "## État",
    lead.prospectId ? `Au pipeline depuis le ${day(lead.promotedAt) ?? "?"} — carte ${lead.prospectId}` : "Pas encore au pipeline",
    lead.dismissedAt
      ? `Écarté le ${day(lead.dismissedAt)}${lead.dismissedReasons.length ? ` : ${lead.dismissedReasons.join(", ")}` : " (avant le catalogue de motifs)"}`
      : "",
    lead.enrichedAt ? `Liens cherchés le ${day(lead.enrichedAt)}` : "Liens jamais cherchés",
    lead.notes ? `\nNote libre : ${lead.notes}` : "",
  );
  return lines.filter((l) => l !== "").join("\n");
}

function prospectLine(p: ProspectRow): string {
  const bits = [p.city ?? "ville inconnue"];
  if (p.phone) bits.push(p.phone);
  if (p.email) bits.push(p.email);
  if (p.pizzeriaSlug) bits.push(`démo /${p.pizzeriaSlug}${p.pizzeriaPublished === false ? " (fermée)" : ""}`);
  bits.push(p.lastContactAt ? `dernier contact ${day(p.lastContactAt)}` : "jamais contacté");
  bits.push(p.nextFollowupAt ? `prochaine tâche ${day(p.nextFollowupAt)}` : "AUCUNE tâche en cours");
  return `- [${p.id}] ${p.name} · ${bits.join(" · ")}`;
}

function entryLine(e: ProspectEntryRow): string {
  const kind = ENTRY_KINDS.find((k) => k.value === e.kind)?.label ?? e.kind;
  const bits = [day(e.at) ?? "", kind];
  if (e.method) bits.push(CONTACT_METHODS.find((m) => m.value === e.method)?.label ?? e.method);
  if (e.tag) bits.push(e.tag);
  if (e.kind === "reminder") bits.push(e.doneAt ? `faite le ${day(e.doneAt)}` : "À FAIRE");
  return `- [${e.id}] ${bits.filter(Boolean).join(" · ")}${e.note ? `\n  ${e.note}` : ""}`;
}

function dmLine(m: DmMessageRow): string {
  const status = m.status === "brouillon" ? "BROUILLON" : m.status === "abandonne" ? "abandonné" : (day(m.at) ?? "");
  const variant = m.variant ? ` (variante ${m.variant})` : "";
  return `- [${m.id}] ${status} · ${dmKindLabel(m.kind)}${variant}\n  ${m.body.replace(/\n+/g, " / ")}`;
}

/* -------------------------------------------------------------- Outils */

export function registerProspectionTools(server: McpServer): void {
  /* ================================================ Vivier — lecture */

  server.registerTool(
    "prospection_vivier",
    {
      title: "Chercher dans le vivier",
      description:
        "La Base : les ~6 000 pizzeries extraites de Google Places et appariées SIRENE. Par défaut, le vivier NON TRAITÉ (ni au pipeline ni écarté), du score le plus chaud au plus froid. Le score va de 6 (aucun site et ouverte depuis moins de 18 mois — la meilleure cible) à 1 (site propre, déjà équipée). 50 lignes par page.",
      inputSchema: args<{
        q?: string;
        departement?: string;
        scores?: number[];
        segment?: string;
        confiance?: string;
        source?: ProspectLeadSource;
        statut?: LeadStatus;
        tri?: LeadSort;
        avec_telephone?: boolean;
        motif_ecarte?: string;
        page?: number;
      }>({
        type: "object",
        properties: {
          q: { type: "string", description: "Nom, ville, code postal ou adresse." },
          departement: { type: "string", description: "Code à deux chiffres, « 34 »." },
          scores: { type: "array", items: { type: "number" }, description: "Ne garder que ces scores, ex. [6, 5]." },
          segment: { type: "string", enum: SEGMENT_ENUM },
          confiance: { type: "string", enum: [...LEAD_CONFIDENCES] },
          source: { type: "string", enum: ["prospects", "reserve"], description: "« reserve » = le nom ne dit pas si c'est une pizzeria." },
          statut: { type: "string", enum: STATUS_ENUM, description: "Défaut : pending (le vivier à traiter)." },
          tri: { type: "string", enum: SORT_ENUM, description: "Défaut : score." },
          avec_telephone: { type: "boolean", description: "Ne garder que les fiches qui portent un numéro." },
          motif_ecarte: { type: "string", description: "Vue « écartés » seulement : filtrer sur un motif." },
          page: { type: "number", description: "0-indexée." },
        },
      }),
    },
    async (a) => {
      const { rows, total, page, pageSize } = await listProspectLeads({
        q: a.q,
        department: a.departement,
        scores: a.scores,
        segment: a.segment,
        confidence: a.confiance,
        source: a.source,
        status: a.statut,
        sort: a.tri,
        withPhone: a.avec_telephone,
        dismissReason: a.motif_ecarte,
        page: a.page,
      });
      if (!rows.length) return text("Aucun lead ne répond à ces filtres.");
      const shown = page * pageSize + rows.length;
      return text(
        [
          `${total} lead(s) — page ${page + 1}, ${shown} vus.`,
          "",
          ...rows.map(leadLine),
          total > shown ? `\n… ${total - shown} de plus, page ${page + 2} pour la suite.` : "",
        ]
          .filter(Boolean)
          .join("\n"),
      );
    },
  );

  server.registerTool(
    "prospection_facettes",
    {
      title: "Où est le travail restant",
      description:
        "Les compteurs du vivier en un appel : traité / à traiter / écarté, et la répartition du vivier NON TRAITÉ par score, segment, confiance, source et département. Plus, sur le vivier vivant (écartées exclues), combien de maisons sont sur Instagram seul, sur Facebook seul, sur les deux, ou sans aucun compte repéré. À lire avant de choisir par où attaquer.",
      inputSchema: args<Record<string, never>>({ type: "object", properties: {} }),
    },
    async () => {
      const f = await listProspectLeadFacets();
      const block = (title: string, rows: { label: string; count: number }[]) =>
        rows.length ? [`## ${title}`, ...rows.map((r) => `- ${r.label} : ${r.count}`), ""].join("\n") : "";
      return text(
        [
          `# Vivier — ${f.total} fiches`,
          `À traiter : ${f.pending} · au pipeline : ${f.promoted} · écartées : ${f.dismissed}`,
          "",
          block("Par score (le vivier à traiter)", f.byScore.map((r) => ({ label: `score ${r.value}`, count: r.count }))),
          block("Par segment", f.bySegment.map((r) => ({ label: r.value, count: r.count }))),
          block("Par confiance", f.byConfidence.map((r) => ({ label: r.value, count: r.count }))),
          block("Par source", f.bySource.map((r) => ({ label: r.value, count: r.count }))),
          block("Par département", f.byDepartment.map((r) => ({ label: `${r.code} — ${r.label}`, count: r.count }))),
          // Le seul bloc qui porte sur le vivier VIVANT (écartées exclues,
          // cartes du pipeline comprises) : c'est le périmètre du passage
          // social, pas celui du vivier à traiter.
          block("Réseaux repérés (écartées exclues)", LEAD_NETWORKS_UI.map((n) => ({ label: n.label, count: f.network[n.key] }))),
          block("Motifs d'écartement", f.byDismissReason.map((r) => ({ label: r.value, count: r.count }))),
        ]
          .filter(Boolean)
          .join("\n"),
      );
    },
  );

  server.registerTool(
    "prospection_lead",
    {
      title: "La fiche complète d'un lead",
      description:
        "Tout ce que la Base sait d'une pizzeria : coordonnées, appariement SIRENE, liens, état du passage social, statut au pipeline. L'id vient de prospection_vivier.",
      inputSchema: args<{ id: string }>({
        type: "object",
        properties: { id: { type: "string" } },
        required: ["id"],
      }),
    },
    async ({ id }) => {
      const lead = await getProspectLeadById(id);
      if (!lead) return fail("Ce lead est introuvable.");
      const messages = await listDmMessages(id);
      if (!messages.length) return text(leadSheet(lead));
      return text([leadSheet(lead), "", "## Messages de la séquence", ...messages.map(dmLine)].join("\n"));
    },
  );

  /* ================================================ Vivier — écriture */

  server.registerTool(
    "prospection_liens_lead",
    {
      title: "Poser les liens d'un lead",
      description:
        "Le geste du repérage : enregistre le site, l'Instagram, la Facebook d'une pizzeria — ou déclare qu'un réseau a été cherché sans succès. Les DEUX réseaux se tranchent, chacun de son côté : un compte trouvé se pose, un réseau cherché en vain se déclare dans « introuvable ». Une fiche reste dans la file de repérage tant qu'Instagram ou Facebook n'est ni posé ni déclaré introuvable — trouver la Page Facebook ne dispense pas de chercher l'Instagram. Déclarer un réseau introuvable exige la liste des recherches tapées DANS l'application (recherches_instagram / recherches_facebook), dont au moins une avec le NOM SEUL, sans la ville ni le code postal : beaucoup de comptes n'ont pas de localisation et disparaissent dès qu'on ajoute la ville. Sans elle, l'appel est refusé. Quand les DEUX réseaux sont introuvables, la fiche est écartée d'office avec le motif « Aucun réseau social » (sauf si elle est déjà au pipeline). Vérifie toujours que c'est bien l'établissement (nom + ville). Une chaîne vide efface un lien et rend ce réseau à la file.",
      inputSchema: args<{
        id: string;
        site?: string;
        instagram?: string;
        facebook?: string;
        introuvable?: SocialNetwork[];
        recherches_instagram?: string[];
        recherches_facebook?: string[];
        rien_trouve?: boolean;
      }>({
        type: "object",
        properties: {
          id: { type: "string" },
          site: { type: "string", description: "L'URL du site. Chaîne vide pour effacer." },
          instagram: { type: "string", description: "L'URL du compte, ou juste le @handle. Chaîne vide pour effacer." },
          facebook: { type: "string", description: "L'URL de la page. Chaîne vide pour effacer." },
          introuvable: {
            type: "array",
            items: { type: "string", enum: SOCIAL_NETWORKS.map((n) => n.value) },
            description:
              "Les réseaux cherchés sans trouver de compte — web ET recherche dans l'application faits. Se combine avec le lien de l'autre réseau : { facebook: \"…\", introuvable: [\"instagram\"], recherches_instagram: [\"pasta focaccia\", …] }.",
          },
          recherches_instagram: {
            type: "array",
            items: { type: "string" },
            description:
              "Obligatoire si « instagram » est introuvable : les requêtes tapées dans la recherche Instagram, telles quelles. Au moins une doit être le nom seul, sans ville ni code postal.",
          },
          recherches_facebook: {
            type: "array",
            items: { type: "string" },
            description:
              "Obligatoire si « facebook » est introuvable : les requêtes tapées dans la recherche Facebook, telles quelles. Au moins une doit être le nom seul, sans ville ni code postal.",
          },
          rien_trouve: {
            type: "boolean",
            description: "Retiré : utiliser « introuvable » avec les recherches tapées.",
          },
        },
        required: ["id"],
      }),
    },
    async ({ id, site, instagram, facebook, introuvable, recherches_instagram, recherches_facebook, rien_trouve }) => {
      if (rien_trouve) {
        return fail(
          "« rien_trouve » n'est plus accepté : un réseau introuvable se déclare dans « introuvable », avec les recherches tapées dans l'application — { introuvable: [\"instagram\", \"facebook\"], recherches_instagram: [\"<nom>\", …], recherches_facebook: [\"<nom>\", …] }.",
        );
      }
      const notFound: SocialNetwork[] = (introuvable ?? []).filter((v): v is SocialNetwork => SOCIAL_NETWORKS.some((n) => n.value === v));
      if (introuvable && notFound.length !== introuvable.length) return fail("« introuvable » n'accepte que « instagram » et « facebook ».");

      if (notFound.length) {
        // Un « introuvable » peut écarter la fiche : on ne le prend que sur une
        // recherche qui avait une chance de trouver — le nom seul, dans
        // l'application. Le 15/09, « pasta focaccia capendu » a suffi à écarter
        // une maison dont le compte sortait en premier sur « pasta focaccia ».
        const lead = await getProspectLeadById(id);
        if (!lead) return fail("Ce lead est introuvable.");
        const queries: Record<SocialNetwork, string[] | undefined> = { instagram: recherches_instagram, facebook: recherches_facebook };
        const missing = notFound.filter((network) => !hasNameOnlySearch(lead, queries[network]));
        if (missing.length) {
          const where = [lead.city, lead.postalCode].filter(Boolean).join(" ni ");
          return fail(
            [
              `Refusé : ${missing.map(networkLabel).join(" et ")} ne peut pas être déclaré introuvable sur ces recherches.`,
              ...missing.map((network) => {
                const typed = queries[network] ?? [];
                return `- ${networkLabel(network)} : ${typed.length ? `tapé ${typed.map((q) => `« ${q} »`).join(", ")}` : "aucune recherche déclarée"}.`;
              }),
              `Tape d'abord « ${lead.name} » SEUL dans la recherche ${missing.map(networkLabel).join(" puis ")}${where ? ` — sans ${where}` : ""} —, lis les comptes proposés, puis rappelle l'outil avec toutes les requêtes tapées (recherches_${missing[0]}).`,
            ].join("\n"),
          );
        }
      }

      const r = await store.updateLeadLinks(
        id,
        {
          ...(site !== undefined ? { website: site } : {}),
          ...(instagram !== undefined ? { instagramUrl: instagram } : {}),
          ...(facebook !== undefined ? { facebookUrl: facebook } : {}),
        },
        notFound,
      );
      if (!r.ok) return fail(r.error);

      // Les deux réseaux cherchés, aucun compte : la maison sort du vivier avec
      // son motif. Sans ça, elle restait « à traiter » sans un mot, et rien ne
      // la distinguait d'une fiche jamais regardée. Une carte du pipeline est
      // laissée tranquille — c'est une décision prise ailleurs.
      const lead = r.lead;
      const nothing = SOCIAL_NETWORKS.every((n) => !lead[n.urlField] && lead[n.searchedField]);
      let dismissal = "";
      if (nothing && !lead.dismissedAt) {
        if (lead.prospectId) {
          dismissal = "Aucun compte sur les deux réseaux — fiche laissée telle quelle : elle est déjà au pipeline.";
        } else {
          const d = await store.dismissLeads([lead.id], [NO_SOCIAL_DISMISS_REASON]);
          dismissal = d.ok
            ? `Aucun compte sur les deux réseaux : fiche écartée avec le motif « ${NO_SOCIAL_DISMISS_REASON} ». Pierre peut la réintégrer depuis l'onglet Écartés.`
            : `Aucun compte sur les deux réseaux, mais l'écartement a échoué : ${d.error}`;
        }
      }

      return text(
        [
          `Repérage enregistré pour ${lead.name}${lead.city ? ` · ${lead.city}` : ""}.`,
          `Site : ${lead.website ?? "—"}`,
          ...SOCIAL_NETWORKS.map((network) => networkSearchLine(lead, network)),
          "",
          ...(dismissal ? [dismissal] : [linkSearchState(lead), `Passage social : ${socialState(lead)}`]),
        ].join("\n"),
      );
    },
  );

  server.registerTool(
    "prospection_promouvoir",
    {
      title: "Passer des leads au pipeline",
      description:
        "Fait entrer un ou plusieurs leads dans le kanban, en tête de « À prospecter » et dans l'ordre donné (le plus chaud en premier). Un lead dont le nom et le code postal correspondent à une carte existante est RATTACHÉ, pas dupliqué. 50 leads au maximum par appel.",
      inputSchema: args<{ ids: string[] }>({
        type: "object",
        properties: { ids: { type: "array", items: { type: "string" }, description: "Du plus chaud au plus froid." } },
        required: ["ids"],
      }),
    },
    async ({ ids }) => {
      const r = await store.promoteLeads(ids);
      if (!r.ok) return fail(r.error);
      const lines = [`${r.created} carte(s) créée(s), ${r.linked} rattachée(s) à une carte existante.`];
      if (r.skipped.length) lines.push("", "Non créés :", ...r.skipped.map((s) => `- ${s.name} : ${s.reason}`));
      return text(lines.join("\n"));
    },
  );

  server.registerTool(
    "prospection_motifs",
    {
      title: "Les motifs d'écartement",
      description:
        "Le catalogue des motifs, à citer tels quels dans prospection_ecarter. Passer « ajouter » enrichit le catalogue d'un motif qui manquait — il servira aussi les fois suivantes. Un doublon n'est pas une erreur.",
      inputSchema: args<{ ajouter?: string }>({
        type: "object",
        properties: { ajouter: { type: "string", description: "Un motif à créer, sans virgule ni accolade, 80 signes au plus." } },
      }),
    },
    async ({ ajouter }) => {
      if (ajouter) {
        const r = await store.addDismissReason(ajouter);
        if (!r.ok) return fail(r.error);
        return text([`Motif retenu : « ${r.reason.label} ».`, "", ...r.reasons.map((m) => `- ${m.label}`)].join("\n"));
      }
      const reasons = await listDismissReasons();
      return text(reasons.map((m) => `- ${m.label}`).join("\n") || "Le catalogue est vide.");
    },
  );

  server.registerTool(
    "prospection_ecarter",
    {
      title: "Écarter des leads",
      description:
        "Sort des leads des listes de travail sans les supprimer : ils ne reviendront pas au prochain import. Au moins un motif est exigé, et il doit venir du catalogue (prospection_motifs) — une fiche écartée sans raison lisible est une fiche perdue. Un lead déjà au pipeline se refuse : c'est sa carte qu'il faut passer en « Perdu ».",
      inputSchema: args<{ ids: string[]; motifs: string[] }>({
        type: "object",
        properties: {
          ids: { type: "array", items: { type: "string" } },
          motifs: { type: "array", items: { type: "string" }, description: "Les libellés exacts du catalogue." },
        },
        required: ["ids", "motifs"],
      }),
    },
    async ({ ids, motifs }) => done(await store.dismissLeads(ids, motifs), `${ids.length} lead(s) écarté(s).`),
  );

  server.registerTool(
    "prospection_reintegrer",
    {
      title: "Remettre un lead écarté dans le vivier",
      description: "Annule une mise à l'écart : le lead retrouve le vivier à traiter et perd ses motifs.",
      inputSchema: args<{ id: string }>({
        type: "object",
        properties: { id: { type: "string" } },
        required: ["id"],
      }),
    },
    async ({ id }) => done(await store.restoreLead(id), "Lead remis dans le vivier."),
  );

  /* ============================================== Passage social */

  server.registerTool(
    "prospection_liens_a_faire",
    {
      title: "La file du repérage des liens",
      description:
        "En amont du passage social : les pizzerias dont Instagram OU Facebook n'a encore été ni trouvé ni cherché, du plus chaud au plus froid — à score égal, celles dont un seul réseau manque passent devant. Chaque ligne dit quel(s) réseau(x) chercher. Cherche TOUJOURS les deux réseaux indiqués, au web puis dans l'application elle-même (nom + ville doivent concorder), puis tranche chacun avec prospection_liens_lead : le compte trouvé, ou « introuvable ». Une fiche ne sort de la file que quand ses deux réseaux sont tranchés — c'est ce qui empêche la session de demain de refaire celle d'aujourd'hui, et d'oublier un réseau. La première ligne annonce le total de la file. La réserve (source « reserve ») en est exclue : on ne cherche pas l'Instagram d'une maison dont on ignore encore si c'est une pizzeria.",
      inputSchema: args<{ combien?: number; departement?: string; retenter?: boolean }>({
        type: "object",
        properties: {
          combien: { type: "number", description: "Défaut 25, 50 au plus." },
          departement: { type: "string", description: "Code à deux chiffres." },
          retenter: {
            type: "boolean",
            description:
              "Repasser sur les réseaux DÉJÀ cherchés sans succès — une maison finit par ouvrir son Instagram. Ne se demande que si Pierre le demande.",
          },
        },
      }),
    },
    async ({ combien, departement, retenter }) => {
      const { rows, total } = await listLinksTodo({ limit: combien ?? 25, department: departement, retry: retenter });
      if (!rows.length)
        return text(
          retenter
            ? "Aucune fiche déjà fouillée à reprendre ici."
            : "Rien à repérer : Instagram et Facebook ont été tranchés sur toutes les pizzerias. Avec retenter, on repasse sur les réseaux qui n'avaient rien donné.",
        );
      return text(
        [
          `${rows.length} maison(s) à fouiller — ${total} dans la file « ${retenter ? "à reprendre" : "à repérer"} »${
            total > rows.length ? `, soit ${total - rows.length} au-delà de cet appel` : ""
          }.`,
          "",
          ...rows.map((lead) => {
            const toSearch = retenter
              ? SOCIAL_NETWORKS.filter((n) => !lead[n.urlField] && lead[n.searchedField]).map((n) => n.label)
              : pendingLinkSearches(lead).map(networkLabel);
            const known = SOCIAL_NETWORKS.filter((n) => lead[n.urlField]).map((n) => `${n.label} connu : ${lead[n.urlField]}`);
            const bits = [
              `À CHERCHER : ${toSearch.join(" + ")}`,
              ...known,
              lead.city ? `${lead.city}${lead.postalCode ? ` ${lead.postalCode}` : ""}` : "ville inconnue",
              lead.score != null ? `score ${lead.score}` : null,
              lead.phone,
              lead.website ? `site ${lead.website}` : null,
              lead.enrichedAt ? `déjà fouillée le ${day(lead.enrichedAt)}` : null,
            ].filter(Boolean);
            return `- [${lead.id}] ${lead.name} · ${bits.join(" · ")}`;
          }),
          "",
          "Méthode : la skill forneria-growth:forneria-reperage-liens — chaque réseau cherché au web PUIS dans l'application (panneau Rechercher d'Instagram, recherche de Pages Facebook), en tapant d'abord le NOM SEUL, sans la ville. Un « introuvable » exige les requêtes tapées (recherches_instagram / recherches_facebook), dont le nom seul. Deux réseaux introuvables = fiche écartée « Aucun réseau social ».",
          "Après CHAQUE maison, chaque réseau « à chercher » tranché : prospection_liens_lead { id, instagram: \"…\", facebook: \"…\" }, ou le réseau vain dans introuvable avec ses requêtes — { id, facebook: \"…\", introuvable: [\"instagram\"], recherches_instagram: [\"<nom seul>\", …] }.",
        ].join("\n"),
      );
    },
  );

  server.registerTool(
    "prospection_social_a_faire",
    {
      title: "La file du passage social",
      description:
        "Avant d'écrire à une pizzeria, on se présente : on s'abonne à son compte et on aime sa dernière publication. Le DM qui suit arrive alors d'un compte que le pizzaiolo a déjà vu passer. Cet outil rend les leads dont on connaît un réseau et qu'on n'a pas encore suivis, du plus chaud au plus froid — et, avec etat: \"partial\", ceux qu'on a suivis sans réussir à aimer (compte privé, session interrompue), qui autrement ne reviendraient jamais. Il annonce aussi le total de la file, pour savoir ce qui reste après une session. Enchaîne avec prospection_social_fait après chaque compte, pour que l'opération soit rejouable.",
      inputSchema: args<{ combien?: number; departement?: string; etat?: SocialQueueState }>({
        type: "object",
        properties: {
          combien: { type: "number", description: "Défaut 25, 50 au plus." },
          departement: { type: "string", description: "Code à deux chiffres." },
          etat: {
            type: "string",
            enum: [...SOCIAL_QUEUE_STATES],
            description:
              "Défaut « todo » : on ne s'est pas encore abonné. « partial » : la file de rattrapage — abonné partout, une publication reste à aimer.",
          },
        },
      }),
    },
    async ({ combien, departement, etat }) => {
      const state: SocialQueueState = etat === "partial" ? "partial" : "todo";
      const { rows, total } = await listSocialTodo({ limit: combien ?? 25, department: departement, state });
      if (!rows.length)
        return text(
          state === "partial"
            ? "Rien à rattraper : partout où l'on s'est abonné, la dernière publication a été aimée."
            : "Rien à faire : tous les leads dont on connaît un réseau ont été suivis.",
        );
      return text(
        [
          `${rows.length} lead(s) à visiter — ${total} dans la file « ${state === "partial" ? "à rattraper" : "à faire"} »${
            total > rows.length ? `, soit ${total - rows.length} au-delà de cet appel` : ""
          }.`,
          "",
          ...rows.map((lead) => {
            const links = [
              lead.instagramUrl ? `IG ${lead.instagramUrl}` : null,
              lead.facebookUrl ? `FB ${lead.facebookUrl}` : null,
            ].filter(Boolean);
            return [
              `- [${lead.id}] ${lead.name}${lead.city ? ` · ${lead.city}` : ""}${lead.score != null ? ` · score ${lead.score}` : ""}`,
              `  ${links.join(" · ")}`,
              `  ${pendingSocialGestures(lead).map(gestureLabel).join(", ")}`,
              lead.socialNote ? `  note : ${lead.socialNote}` : "",
            ]
              .filter(Boolean)
              .join("\n");
          }),
        ].join("\n"),
      );
    },
  );

  server.registerTool(
    "prospection_social_fait",
    {
      title: "Marquer le passage social d'un lead",
      description:
        "Horodate ce qui vient d'être fait sur un lead : abonnement et like, par réseau. Repasser sur un geste déjà daté ne l'écrase pas (c'est ce qui rend l'opération rejouable) — sauf « refaire », pour un like qui se refait à chaque nouvelle publication. La note dit ce qui a bloqué : compte privé, lien mort, aucune publication. Une note vide efface la précédente.",
      inputSchema: args<{ id: string; gestes?: SocialGesture[]; note?: string; refaire?: boolean }>({
        type: "object",
        properties: {
          id: { type: "string" },
          gestes: {
            type: "array",
            items: { type: "string", enum: GESTURE_ENUM },
            description: "ig_follow, ig_like, fb_follow, fb_like.",
          },
          note: { type: "string", description: `Ce qui a bloqué, ${SOCIAL_NOTE_MAX} signes au plus. Vide = effacer.` },
          refaire: { type: "boolean", description: "Réécrire la date d'un geste déjà daté." },
        },
        required: ["id"],
      }),
    },
    async ({ id, gestes, note, refaire }) => {
      const r = await store.markLeadSocial(id, {
        gestures: gestes ?? [],
        ...(note !== undefined ? { note } : {}),
        redo: refaire ?? false,
      });
      if (!r.ok) return fail(r.error);
      const lines = [`${r.lead.name} — ${socialState(r.lead)}`];
      if (r.applied.length) lines.push(`Enregistré : ${r.applied.map(gestureLabel).join(", ")}.`);
      if (r.skipped.length) lines.push(`Déjà fait, inchangé : ${r.skipped.map(gestureLabel).join(", ")}.`);
      if (r.lead.socialNote) lines.push(`Note : ${r.lead.socialNote}`);
      return text(lines.join("\n"));
    },
  );

  /* ============================================== Séquence de DM */

  server.registerTool(
    "prospection_dm_a_faire",
    {
      title: "La file des DM du jour",
      description:
        "Ce que la séquence de DM Instagram demande aujourd'hui, dans l'ordre où la routine le traite : 1) les RELANCES dues (J+3 puis J+8 après le premier DM, sans réponse), 2) les PREMIERS DM des maisons commentées la veille, 3) les maisons À COMMENCER aujourd'hui — un commentaire sincère sur leur dernier post, pour le DM de demain — suivies sur Instagram, jamais approchées ou revenues de pause, du plus chaud au plus froid. Met d'elle-même en pause deux mois les séquences arrivées à J+10 sans réponse. Chaque message se rédige avec prospection_dm_brouillon (qui vérifie le texte AVANT l'envoi), part du navigateur intégré, puis se marque avec prospection_dm_fait. Le premier DM est la variante C, la question seule — le fil de la veille, puis « Actuellement, vous prenez toutes les commandes au téléphone ? », sans détail redit ni présentation : il cherche une réponse, pas une vente ; Pierre se présente et l'offre part dans le second message, après leur réponse. `combien` = maisons à commencer aujourd'hui (défaut 5, 10 au plus) ; les relances et DM dus sont rendus en entier, ils ne se choisissent pas.",
      inputSchema: args<{ combien?: number; departement?: string }>({
        type: "object",
        properties: {
          combien: { type: "number", description: `Maisons à commencer aujourd'hui. Défaut ${DM_DAILY_DEFAULT}, ${DM_DAILY_MAX} au plus.` },
          departement: { type: "string", description: "Code à deux chiffres." },
        },
      }),
    },
    async ({ combien, departement }) => {
      const limit = Math.min(Math.max(Math.trunc(combien ?? DM_DAILY_DEFAULT), 1), DM_DAILY_MAX);
      const queue = await listDmQueue({ limit, department: departement });
      const paused = await store.pauseExhaustedDms(queue.exhausted);
      const ig = (url: string | null) => url ?? "Instagram inconnu";
      const lines: string[] = [
        `${queue.relances.length} relance(s) due(s), ${queue.dms.length} DM à envoyer, ${queue.candidates.length} maison(s) à commencer — ${queue.totals.candidates} prête(s) dans le vivier, ${queue.totals.inSequence} séquence(s) en cours, ${queue.totals.paused} en pause, ${queue.totals.replied} ont répondu.` +
          (paused ? ` ${paused} séquence(s) mise(s) en pause à l'instant (J+10 sans réponse).` : ""),
        "",
        "## 1. Relances dues",
      ];
      if (!queue.relances.length) lines.push("Aucune.");
      for (const { lead, due } of queue.relances) {
        const messages = await listDmMessages(lead.id);
        const first = messages.find((m) => m.kind === "dm" && m.status === "envoye");
        const draft = await store.pendingDmDraft(lead.id, due);
        const days = lead.dmSentAt ? Math.floor((Date.now() - new Date(lead.dmSentAt).getTime()) / 86_400_000) : 0;
        lines.push(
          `- [${lead.id}] ${lead.name}${lead.city ? ` · ${lead.city}` : ""} · ${ig(lead.instagramUrl)}`,
          `  À ENVOYER : ${dmKindLabel(due)} — DM du ${day(lead.dmSentAt)} (variante ${lead.dmVariant ?? "?"}), ${days} jours sans réponse`,
          first ? `  premier DM : « ${first.body.replace(/\n+/g, " / ")} »` : "",
          draft ? `  brouillon en attente [${draft.id}] : « ${draft.body.replace(/\n+/g, " / ")} »` : "",
        );
      }
      lines.push("", "## 2. Premiers DM à envoyer (commentaire posé la veille)");
      if (!queue.dms.length) lines.push("Aucun.");
      else {
        lines.push(
          `La question, en deux phrases : le fil de la veille (« je vous ai laissé un mot hier sous votre post sur … »), puis « ${DM_QUESTION.example} » Ni leur détail redit (il est dans le commentaire), ni présentation (Pierre se présente au second message).`,
        );
      }
      queue.dms.forEach((lead, i) => {
        lines.push(
          `- [${lead.id}] ${lead.name}${lead.city ? ` · ${lead.city}` : ""}${lead.score != null ? ` · score ${lead.score}` : ""} · ${ig(lead.instagramUrl)}`,
          `  commenté le ${day(lead.dmCommentedAt)} · VARIANTE À ENVOYER : ${DM_DEFAULT_VARIANT} (${DM_VARIANTS.find((v) => v.value === DM_DEFAULT_VARIANT)?.label})${lead.dmCycle ? ` · ${lead.dmCycle} séquence(s) déjà sans réponse : un autre angle` : ""}`,
        );
      });
      // Le commentaire posé et le brouillon éventuel, pour reprendre le fil sans relire le compte.
      for (let i = 0; i < queue.dms.length; i += 1) {
        const lead = queue.dms[i];
        const messages = await listDmMessages(lead.id);
        const comment = [...messages].reverse().find((m) => m.kind === "commentaire" && m.status === "envoye");
        const draft = await store.pendingDmDraft(lead.id, "dm");
        const at = lines.findIndex((l) => l.startsWith(`- [${lead.id}]`));
        const extra = [
          comment ? `  commentaire de la veille : « ${comment.body} »` : "",
          draft ? `  brouillon en attente [${draft.id}] (variante ${draft.variant ?? "?"}) : « ${draft.body.replace(/\n+/g, " / ")} »` : "",
        ].filter(Boolean);
        if (at >= 0 && extra.length) lines.splice(at + 2, 0, ...extra);
      }
      lines.push("", `## 3. À commencer aujourd'hui — le commentaire de la veille (${queue.candidates.length})`);
      if (!queue.candidates.length) lines.push("Aucune maison prête : le passage social (prospection_social_a_faire) remplit cette file.");
      for (const lead of queue.candidates) {
        lines.push(
          `- [${lead.id}] ${lead.name}${lead.city ? ` · ${lead.city}` : ""}${lead.score != null ? ` · score ${lead.score}` : ""} · ${ig(lead.instagramUrl)}`,
          `  suivi le ${day(lead.igFollowedAt)} · dernier post aimé : ${day(lead.igLikedAt) ?? "non"}${lead.dmCycle ? ` · retour de pause, ${lead.dmCycle} séquence(s) déjà sans réponse : un autre angle que la dernière fois` : ""}${lead.dmNote ? ` · note : ${lead.dmNote}` : ""}`,
        );
      }
      lines.push(
        "",
        `Méthode : la skill forneria-growth:forneria-dm-pilotes — les scripts (commentaire, variantes A/B/C, relances) y sont, et le rythme : ${DM_SEQUENCE.relance1Days} jours avant la relance 1, ${DM_SEQUENCE.relance2Days} avant la relance 2, pause de ${DM_SEQUENCE.pauseDays} jours à J+${DM_SEQUENCE.pauseAfterDays}.`,
        "Chaque message : prospection_dm_brouillon { id, type, variante, texte } → coller dans le navigateur → prospection_dm_fait { brouillon }. Un envoi impossible : prospection_dm_fait { id, echec: \"…\" }. Une réponse lue dans la boîte : prospection_dm_reponse { id, texte }.",
      );
      return text(lines.filter((l) => l !== "").join("\n").replace(/\n\n\n+/g, "\n\n"));
    },
  );

  server.registerTool(
    "prospection_dm_brouillon",
    {
      title: "Rédiger un message de la séquence",
      description:
        "Enregistre le texte d'un commentaire, d'un premier DM ou d'une relance AVANT de l'envoyer, et le refuse s'il enfreint le plan : trop long (200 signes pour la question — variante C —, 380 pour A et B, 200 pour un commentaire), un lien ou un prix dans le premier DM, pas de question fermée à la fin ou plus de deux questions — pour la question : plus de deux phrases (le fil de la veille, puis la question ; leur détail est déjà dans le commentaire), plus d'une question, une question qui ne porte pas simplement sur les commandes au téléphone, ou quelqu'un de présenté (Pierre, Forneria, « je fais des sites » : c'est trop tôt) — un mot de vendeur (plateforme, démo, feedback, partenariat…), un texte déjà envoyé mot pour mot à une autre maison — ou une GARNITURE QUE TU N'AS PAS LUE. Pour un commentaire et un premier DM, `citation` est obligatoire : ce que tu as relevé mot pour mot (la légende du post, la ligne de la carte, la bio), ou une chaîne vide si tu n'as que la photo ; chaque ingrédient ou recette nommé dans le texte doit s'y trouver, sinon c'est deviné et l'outil refuse (« saucisse émiettée » sous une photo légendée « Pizza Kebab » : le pizzaiolo lit ça comme quelqu'un qui n'a pas regardé). Vérifie aussi l'état de la fiche : pas de relance sans premier DM, pas de DM à qui a répondu. Le premier DM porte sa variante : C (la question seule) par défaut ; A (offre directe) et B (le chiffre) restent acceptées. Rend l'id du brouillon, à passer à prospection_dm_fait une fois le message parti. Un nouveau brouillon de même sorte remplace le précédent. Avec `type: \"reponse\"` : le SECOND message, la réponse de la tâche horaire à une pizzeria qui a répondu — `citation` = leur dernier message, mot pour mot, déjà consigné avec prospection_dm_reponse. Refusée si elle chiffre un calcul, propose une heure, une visio ou un créneau (l'agenda est celui de Pierre), demande au lieu d'annoncer, met un lien hors de forneria.fr, un emoji ou un mot de vendeur — si elle annonce leur site sans nommer LE jour d'envoi (deux jours après, donné par prospection_dm_reponse), et si elle parle de leur site sans dire qui écrit quand aucun de nos messages ne l'a encore dit (« Je suis Pierre, je fais des sites de commande pour les pizzerias. », juste après le merci). Refusée aussi quand la conversation est celle de Pierre : séquence coupée, carte gagnée ou perdue, deux réponses de la tâche déjà parties.",
      inputSchema: args<{ id: string; type: DmOutboundKind | "reponse"; variante?: DmVariant; texte: string; citation?: string }>({
        type: "object",
        properties: {
          id: { type: "string", description: "L'id du lead." },
          type: { type: "string", enum: DM_KIND_ENUM, description: "commentaire, dm, relance1, relance2 — ou reponse (le second message, tâche des réponses)." },
          variante: { type: "string", enum: DM_VARIANT_ENUM, description: "Pour le premier DM seulement : A, B ou C." },
          texte: { type: "string", description: "Le message, tel qu'il sera collé. Les crochets du script remplis, jamais deux fois la même première phrase." },
          citation: {
            type: "string",
            description:
              "Commentaire et premier DM : ce que tu as LU mot pour mot avant d'écrire — légende du post, ligne de la carte (site, Google, Instagram), bio. Chaîne vide = la photo seule, et le texte ne nomme alors aucune garniture. Gardée dans le journal de la carte.",
          },
        },
        required: ["id", "type", "texte"],
      }),
    },
    async ({ id, type, variante, texte, citation }) => {
      if (type === "reponse") {
        const reply = await store.draftDmReply(id, { body: texte, citation: citation ?? "" });
        if (!reply.ok) return fail(reply.error);
        return text(
          [
            `Brouillon [${reply.dm.id}] enregistré pour ${reply.lead.name} — réponse de la tâche (${reply.dm.body.length} signes)${reply.promises ? `, site promis pour ${dayLabel(reply.deliveryDay)}` : ", sans site promis"}.`,
            `Envoie-le tel quel dans le fil, paragraphe par paragraphe, puis marque-le : prospection_dm_fait { brouillon: "${reply.dm.id}" }.`,
            "",
            reply.dm.body,
          ].join("\n"),
        );
      }
      const r = await store.draftDm(id, { kind: type, variant: variante ?? null, body: texte, citation });
      if (!r.ok) return fail(r.error);
      return text(
        [
          `Brouillon [${r.dm.id}] enregistré pour ${r.lead.name} — ${dmKindLabel(r.dm.kind)}${r.dm.variant ? `, variante ${r.dm.variant}` : ""} (${r.dm.body.length} signes).`,
          `Colle-le tel quel dans le navigateur, puis marque-le : prospection_dm_fait { brouillon: "${r.dm.id}" }.`,
          "",
          r.dm.body,
        ].join("\n"),
      );
    },
  );

  server.registerTool(
    "prospection_dm_fait",
    {
      title: "Marquer un message parti, ou un envoi impossible",
      description:
        "Avec `brouillon` : le message vient d'être envoyé depuis le navigateur — horodate l'étape sur la fiche (commentaire, DM, relance), consigne dans le journal de la carte (créée au pipeline si besoin) et pose la tâche suivante. Rejouable : un message déjà marqué ne bouge plus. Avec `id` + `echec` : le message n'a pas pu partir (bouton Message absent, messagerie fermée, compte disparu) — la note est gardée, les brouillons abandonnés, et la maison laissée en paix deux mois. Ne marque JAMAIS un message qui n'est pas réellement parti : demain, la séquence s'appuierait sur une date fausse.",
      inputSchema: args<{ brouillon?: string; id?: string; echec?: string; quand?: string }>({
        type: "object",
        properties: {
          brouillon: { type: "string", description: "L'id rendu par prospection_dm_brouillon." },
          id: { type: "string", description: "L'id du lead, avec echec." },
          echec: { type: "string", description: `Ce qui a bloqué, ${DM_NOTE_MAX} signes au plus.` },
          quand: { type: "string", description: "Date ISO de l'envoi. Défaut : maintenant." },
        },
      }),
    },
    async ({ brouillon, id, echec, quand }) => {
      if (brouillon) {
        const r = await store.markDmSent(brouillon, quand ? { at: quand } : {});
        if (!r.ok) return fail(r.error);
        if (r.dm.kind === "sortant" && !r.already) {
          // Pierre lit ce que la tâche a écrit en son nom, et ce qui lui revient ;
          // l'email « réponse reçue », en attente, n'a plus rien à lui apprendre.
          await cancelDmReplyNotice(r.lead);
          const sent = await notifyDmAutoReply({ lead: r.lead, inbound: r.dm.citation ?? "", reply: r.dm.body, at: r.dm.at ?? new Date().toISOString(), promised: r.promised ?? null });
          return text([`${r.lead.name} — réponse envoyée.`, r.next, sent ? `Email envoyé à Pierre (${sent} adresse(s)).` : "L'email à Pierre n'a pas pu être mis en file."].join("\n"));
        }
        return text([`${r.lead.name} — ${dmStateLine(r.lead)}`, r.already ? r.next : `Enregistré : ${dmKindLabel(r.dm.kind)}. ${r.next}`].join("\n"));
      }
      if (id && echec) {
        const r = await store.failDm(id, echec);
        if (!r.ok) return fail(r.error);
        return text(`${r.lead.name} — ${dmStateLine(r.lead)}\nBrouillons abandonnés, maison laissée en paix jusqu'au ${day(r.lead.dmPausedUntil)}.`);
      }
      return fail("Donne soit `brouillon` (le message est parti), soit `id` + `echec` (il n'a pas pu partir).");
    },
  );

  server.registerTool(
    "prospection_dm_reponse",
    {
      title: "Consigner une réponse reçue par DM",
      description:
        "La pizzeria a répondu — lu dans la boîte de réception Instagram, ou rapporté par Pierre. La fiche sort des relances, la carte passe « en discussion » avec une tâche « répondre dans l'heure », et un email prévient Pierre sur ses deux adresses (prevenir: false pour s'en passer, quand c'est lui qui consigne). La synchro automatique (toutes les 5 minutes, par l'API Meta) fait la même chose d'elle-même quand le compte Meta porte la permission de messagerie : un texte déjà consigné depuis notre dernier message ne fait pas de doublon, quelle que soit sa date. Le texte se garde mot pour mot : c'est l'objection qu'on relira. Carte « Perdu » : le message rejoint le fil et c'est tout — ni tâche, ni changement d'étape, ni email, `a_pierre` compris. La tâche des réponses (toutes les heures) consigne puis répond elle-même ; l'email dit à Pierre qu'elle s'en charge. Quand elle NE répond PAS (cas hors de sa doctrine, doute, conversation de Pierre), `a_pierre` dit pourquoi : l'email et la tâche de la carte disent alors « à toi ». Rappelé avec `a_pierre` sur un message déjà consigné, il prévient Pierre une seule fois par message, même si Pierre a refermé la tâche. La réponse rend aussi le jour où un site promis partirait.",
      inputSchema: args<{ id: string; texte: string; quand?: string; prevenir?: boolean; a_pierre?: string }>({
        type: "object",
        properties: {
          id: { type: "string", description: "L'id du lead." },
          texte: { type: "string", description: "Le message reçu, tel quel." },
          quand: { type: "string", description: "Date ISO de réception. Défaut : maintenant." },
          prevenir: { type: "boolean", description: "Envoyer l'email à Pierre. Défaut : oui." },
          a_pierre: { type: "string", description: "La tâche des réponses ne répond pas : pourquoi, en une ligne (« il demande un appel », « question sur la caisse »). L'email et la tâche de la carte passent la main à Pierre." },
        },
        required: ["id", "texte"],
      }),
    },
    async ({ id, texte, quand, prevenir, a_pierre }) => {
      const at = quand ?? new Date().toISOString();
      const r = await store.recordDmInbound(id, { body: texte, at });
      if (!r.ok) return fail(r.error);
      const toPierre = a_pierre?.trim() || undefined;
      const lines = [`${r.lead.name} — ${dmStateLine(r.lead)}`];
      // Pierre, 09/10/2026 : une carte perdue ne lui remonte plus, même passée avec a_pierre.
      if (r.lost) {
        lines.push(
          r.duplicate ? "Déjà consignée, inchangé." : "Message gardé au fil de la carte.",
          "Carte « Perdu » : la conversation est close. Ni tâche, ni email, ni réponse — candidat suivant.",
        );
        return text(lines.join("\n"));
      }
      if (r.duplicate) lines.push("Déjà consignée, inchangé.");
      else lines.push(r.first ? "Première réponse de la séquence : plus de relance, la carte passe en discussion, tâche « répondre » posée." : "Message ajouté au fil de la carte.");
      const handed = toPierre ? await store.handDmToPierre(id, toPierre, texte) : null;
      if (handed?.already) lines.push("Déjà passé à Pierre : ni tâche ni email en double.");
      // « À toi » remplace l'email « réponse reçue » encore en attente.
      if (toPierre && !handed?.already) await cancelDmReplyNotice(r.lead);
      // Un message déjà consigné ne renvoie d'email que pour passer la main à Pierre, une fois.
      if (prevenir !== false && (!r.duplicate || (toPierre && !handed?.already))) {
        const sent = await notifyDmReply({ lead: r.lead, body: texte, at, first: r.first, toPierre });
        lines.push(
          !sent
            ? "L'email n'a pas pu être mis en file."
            : toPierre
              ? "Email envoyé à Pierre : à lui de répondre."
              : "Email à Pierre en attente : il ne part que si personne ne répond ni ne lui passe la main d'ici une heure.",
        );
      }
      if (!toPierre) {
        lines.push(`Si la tâche répond et annonce leur site, il part ${dayLabel(siteDeliveryDay(new Date().toISOString()))} : c'est ce jour-là, et lui seul, que la réponse nomme (deux réponses de la tâche au plus par maison, ${DM_REPLY.max} signes).`);
      }
      return text(lines.join("\n"));
    },
  );

  server.registerTool(
    "prospection_dm_bilan",
    {
      title: "Le bilan de la séquence de DM",
      description:
        "Un seul chiffre juge la campagne : les réponses (puis les rendez-vous) pour 100 DM. Ce bilan compte, en tout et sur sept jours, les commentaires, premiers DM, relances et réponses, et compare les variantes A, B et C — envoyées et répondues. Le test se lit par lots de 30 DM par variante ; en dessous, l'écart tient du hasard.",
      inputSchema: args<Record<string, never>>({ type: "object", properties: {} }),
    },
    async () => {
      const s = await getDmStats();
      const pct = (n: number, d: number) => (d ? `${Math.round((100 * n) / d)} %` : "—");
      return text(
        [
          `En tout : ${s.comments} commentaire(s), ${s.dms} premier(s) DM, ${s.relances} relance(s), ${s.replies} réponse(s) — ${pct(s.replies, s.dms)} de réponses pour ${s.dms} DM.`,
          `Sept derniers jours : ${s.week.comments} commentaire(s), ${s.week.dms} DM, ${s.week.relances} relance(s), ${s.week.replies} réponse(s).`,
          `${s.inSequence} séquence(s) en cours, ${s.paused} maison(s) en pause.`,
          "",
          "## Par variante (premiers DM envoyés → maisons ayant répondu)",
          ...s.byVariant.map(
            (v) => `- ${v.variant} (${DM_VARIANTS.find((d) => d.value === v.variant)?.label}) : ${v.sent} envoyé(s), ${v.replied} réponse(s), ${pct(v.replied, v.sent)}${v.sent < 30 ? " — lot incomplet, pas de conclusion" : ""}`,
          ),
        ].join("\n"),
      );
    },
  );

  /* ==================================================== Kanban */

  server.registerTool(
    "prospection_kanban",
    {
      title: "Le kanban de prospection",
      description:
        "Les cartes du pipeline, par étape. Une carte sans tâche en cours est une carte qu'on est en train d'oublier : c'est le premier signal à regarder. Les étapes, dans l'ordre : à prospecter, relance / contact, en discussion, gagné, perdu. Une démo montée ou un courrier posté ne sont pas des étapes : ils se lisent dans le journal de la carte.",
      inputSchema: args<{ etape?: ProspectStage }>({
        type: "object",
        properties: { etape: { type: "string", enum: STAGE_ENUM, description: "Omis = toutes." } },
      }),
    },
    async ({ etape }) => {
      const all = await listProspects();
      const stages = etape ? PROSPECT_STAGES.filter((s) => s.value === etape) : PROSPECT_STAGES;
      const parts = stages.map((s) => {
        const cards = all.filter((p) => p.stage === s.value);
        if (!cards.length) return `## ${s.label} — vide`;
        const orphans = cards.filter((p) => !p.nextFollowupAt && s.value !== "gagne" && s.value !== "perdu").length;
        return [
          `## ${s.label} — ${cards.length} carte(s)${orphans ? ` · ${orphans} sans tâche en cours` : ""}`,
          ...cards.map(prospectLine),
        ].join("\n");
      });
      return text([`${all.length} carte(s) au total.`, "", ...parts].join("\n\n"));
    },
  );

  server.registerTool(
    "prospection_carte",
    {
      title: "Une carte et son journal",
      description:
        "Le détail d'une carte du kanban et tout son journal : contacts, événements, tâches. À lire avant de rappeler quelqu'un — ce qui s'est dit la dernière fois y est.",
      inputSchema: args<{ id: string }>({
        type: "object",
        properties: { id: { type: "string" } },
        required: ["id"],
      }),
    },
    async ({ id }) => {
      const card = (await listProspects()).find((p) => p.id === id);
      if (!card) return fail("Cette carte est introuvable.");
      const entries = await listProspectEntries(id);
      const head = [
        `# ${card.name}`,
        `id : ${card.id} · étape : ${stageLabel(card.stage)}`,
        [card.address, card.postalCode, card.city].filter(Boolean).join(", ") || "adresse inconnue",
        `Téléphone : ${card.phone ?? "—"} · Email : ${card.email ?? "—"}`,
        `Site : ${card.website ?? "—"}`,
        card.pizzeriaSlug ? `Démo : /${card.pizzeriaSlug}${card.pizzeriaPublished === false ? " (fermée)" : ""}` : "Pas de démo liée",
        card.inviteUrl ? `Invitation en cours : ${card.inviteUrl} (offre : ${trialOfferFree(card.inviteTrialMonths ?? PROSPECT_OFFER_MONTHS)})` : "",
        `Dernier contact : ${day(card.lastContactAt) ?? "jamais"} · Prochaine tâche : ${day(card.nextFollowupAt) ?? "AUCUNE"}`,
        card.notes ? `\nNotes : ${card.notes}` : "",
      ].filter(Boolean);

      const open = entries.filter((e) => e.kind === "reminder" && !e.doneAt);
      const rest = entries.filter((e) => !(e.kind === "reminder" && !e.doneAt));
      return text(
        [
          head.join("\n"),
          open.length ? ["", "## Tâches en cours", ...open.map(entryLine)].join("\n") : "",
          rest.length ? ["", "## Journal", ...rest.map(entryLine)].join("\n") : "\n(journal vide)",
        ]
          .filter(Boolean)
          .join("\n"),
      );
    },
  );

  server.registerTool(
    "prospection_creer_carte",
    {
      title: "Créer une carte",
      description:
        "Ajoute une carte en tête de « À prospecter ». Pour une pizzeria qui vient de la Base, préférer prospection_promouvoir : la carte reste alors reliée à sa fiche du vivier.",
      inputSchema: args<{
        nom: string;
        ville?: string;
        adresse?: string;
        code_postal?: string;
        telephone?: string;
        email?: string;
        site?: string;
        notes?: string;
      }>({
        type: "object",
        properties: {
          nom: { type: "string" },
          ville: { type: "string" },
          adresse: { type: "string" },
          code_postal: { type: "string" },
          telephone: { type: "string" },
          email: { type: "string" },
          site: { type: "string" },
          notes: { type: "string" },
        },
        required: ["nom"],
      }),
    },
    async (a) => {
      const r = await store.createProspect({
        name: a.nom,
        city: a.ville,
        address: a.adresse,
        postalCode: a.code_postal,
        phone: a.telephone,
        email: a.email,
        website: a.site,
        notes: a.notes,
      });
      return r.ok ? text(`Carte créée (id ${r.id}).`) : fail(r.error);
    },
  );

  server.registerTool(
    "prospection_modifier_carte",
    {
      title: "Modifier une carte",
      description:
        "Corrige les coordonnées ou les notes d'une carte. Seuls les champs fournis changent ; une chaîne vide efface le champ.",
      inputSchema: args<{
        id: string;
        nom?: string;
        ville?: string;
        adresse?: string;
        code_postal?: string;
        telephone?: string;
        email?: string;
        site?: string;
        notes?: string;
      }>({
        type: "object",
        properties: {
          id: { type: "string" },
          nom: { type: "string" },
          ville: { type: "string" },
          adresse: { type: "string" },
          code_postal: { type: "string" },
          telephone: { type: "string" },
          email: { type: "string" },
          site: { type: "string" },
          notes: { type: "string" },
        },
        required: ["id"],
      }),
    },
    async (a) => {
      const r = await store.updateProspect(a.id, {
        ...(a.nom !== undefined ? { name: a.nom } : {}),
        ...(a.ville !== undefined ? { city: a.ville } : {}),
        ...(a.adresse !== undefined ? { address: a.adresse } : {}),
        ...(a.code_postal !== undefined ? { postalCode: a.code_postal } : {}),
        ...(a.telephone !== undefined ? { phone: a.telephone } : {}),
        ...(a.email !== undefined ? { email: a.email } : {}),
        ...(a.site !== undefined ? { website: a.site } : {}),
        ...(a.notes !== undefined ? { notes: a.notes } : {}),
      });
      return done(r, "Carte enregistrée.");
    },
  );

  server.registerTool(
    "prospection_deplacer_carte",
    {
      title: "Changer l'étape d'une carte",
      description:
        "Déplace une carte vers une autre étape ; elle se pose en tête de sa colonne d'arrivée. Entrer en « Perdu » ferme automatiquement le site démo lié ; en sortir le rouvre.",
      inputSchema: args<{ id: string; etape: ProspectStage }>({
        type: "object",
        properties: { id: { type: "string" }, etape: { type: "string", enum: STAGE_ENUM } },
        required: ["id", "etape"],
      }),
    },
    async ({ id, etape }) => done(await store.moveProspect(id, etape), `Carte déplacée en « ${stageLabel(etape)} ».`),
  );

  server.registerTool(
    "prospection_journal",
    {
      title: "Consigner un échange, un événement ou une tâche",
      description:
        "Le geste de fond du CRM. « contact » = un échange réel (la méthode est alors obligatoire) et repousse le dernier contact de la carte. « event » = un fait à retenir. « reminder » = une tâche, dont « quand » est l'échéance — c'est ce qui empêche une carte d'être oubliée. Une carte sans tâche en cours est un trou dans le suivi : après un contact, en poser une.",
      inputSchema: args<{
        carte: string;
        type: ProspectEntryKind;
        methode?: ContactMethod;
        note?: string;
        quand?: string;
        issue?: string;
      }>({
        type: "object",
        properties: {
          carte: { type: "string", description: "L'id de la carte." },
          type: { type: "string", enum: KIND_ENUM, description: "contact, event ou reminder." },
          methode: { type: "string", enum: METHOD_ENUM, description: "Obligatoire pour un contact." },
          note: { type: "string", description: "Ce qui s'est dit, ou ce qu'il faut faire." },
          quand: { type: "string", description: "Date ISO. Défaut : maintenant. Pour une tâche, c'est l'échéance." },
          issue: { type: "string", enum: [...EVENT_TAGS], description: "L'issue d'un contact ou d'un événement." },
        },
        required: ["carte", "type"],
      }),
    },
    async (a) =>
      done(
        await store.logProspectEntry(a.carte, {
          kind: a.type,
          method: a.methode,
          note: a.note,
          at: a.quand,
          tag: a.issue,
        }),
        "Entrée consignée.",
      ),
  );

  server.registerTool(
    "prospection_modifier_entree",
    {
      title: "Corriger une entrée du journal",
      description: "Change la note, la date, la méthode ou l'issue d'une entrée déjà consignée. L'id vient de prospection_carte.",
      inputSchema: args<{ id: string; note?: string; quand?: string; methode?: ContactMethod; issue?: string }>({
        type: "object",
        properties: {
          id: { type: "string" },
          note: { type: "string" },
          quand: { type: "string", description: "Date ISO." },
          methode: { type: "string", enum: METHOD_ENUM },
          issue: { type: "string", enum: [...EVENT_TAGS] },
        },
        required: ["id"],
      }),
    },
    async (a) =>
      done(
        await store.updateProspectEntry(a.id, {
          ...(a.note !== undefined ? { note: a.note } : {}),
          ...(a.quand !== undefined ? { at: a.quand } : {}),
          ...(a.methode !== undefined ? { method: a.methode } : {}),
          ...(a.issue !== undefined ? { tag: a.issue } : {}),
        }),
        "Entrée enregistrée.",
      ),
  );

  server.registerTool(
    "prospection_taches",
    {
      title: "Les tâches de prospection",
      description:
        "Toutes les tâches en cours, tous prospects confondus, échéance croissante : ce qui est en retard d'abord. C'est la liste par laquelle commencer une session.",
      inputSchema: args<{ inclure_faites?: boolean }>({
        type: "object",
        properties: { inclure_faites: { type: "boolean", description: "Défaut : non." } },
      }),
    },
    async ({ inclure_faites }) => {
      const rows = await listAllReminders();
      const kept = inclure_faites ? rows : rows.filter((r) => !r.doneAt);
      if (!kept.length) return text("Aucune tâche en cours.");
      // Le jour se lit sur la date d'échéance elle-même : pas d'horloge à
      // introduire dans un rendu, le modèle sait ce qu'on est aujourd'hui.
      return text(
        [
          `${kept.length} tâche(s), la plus urgente d'abord.`,
          "",
          ...kept.map(
            (r) =>
              `- [${r.id}] ${day(r.at)} · ${r.prospectName} (${stageLabel(r.prospectStage)}) · carte ${r.prospectId}${r.doneAt ? ` · faite le ${day(r.doneAt)}` : ""}${r.note ? `\n  ${r.note}` : ""}`,
          ),
        ].join("\n"),
      );
    },
  );

  server.registerTool(
    "prospection_tache_faite",
    {
      title: "Valider une tâche",
      description:
        "Marque une tâche comme faite : elle sort des listes « à faire » et de la carte. « faite: false » la remet en cours.",
      inputSchema: args<{ id: string; faite?: boolean }>({
        type: "object",
        properties: { id: { type: "string" }, faite: { type: "boolean", description: "Défaut : true." } },
        required: ["id"],
      }),
    },
    async ({ id, faite }) => {
      const value = faite ?? true;
      return done(await store.setProspectEntryDone(id, value), value ? "Tâche validée." : "Tâche remise en cours.");
    },
  );
}
