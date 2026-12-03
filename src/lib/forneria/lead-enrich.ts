/**
 * Forneria — contrat de l'enrichissement des liens d'un lead : ce qu'on
 * demande au modèle, et comment on relit sa réponse.
 *
 * Module PUR (pas de server-only) : le schéma et la normalisation se testent
 * sans clé d'API, et l'UI a besoin des mêmes types pour afficher ce qui a été
 * proposé. L'appel lui-même vit dans integrations/lead-enrich.ts.
 */
import { LEAD_LINK_FIELDS, LINK_CONFIDENCES, normalizeLeadUrl } from "./crm-leads";
import type { LeadEnrichment, LeadLinkField, LinkConfidence } from "./crm-leads";

/** Résultat de recherche réduit à ce qui aide à trancher. */
export type SearchHit = { title: string; link: string; snippet?: string };

const LINK_SCHEMA = {
  type: ["object", "null"],
  properties: {
    url: { type: "string" },
    confidence: { type: "string", enum: [...LINK_CONFIDENCES] },
    why: { type: "string" },
  },
  required: ["url", "confidence", "why"],
  additionalProperties: false,
} as const;

export const ENRICH_SCHEMA = {
  type: "object",
  properties: {
    website: LINK_SCHEMA,
    instagram: LINK_SCHEMA,
    facebook: LINK_SCHEMA,
  },
  required: ["website", "instagram", "facebook"],
  additionalProperties: false,
} as const;

/** Les clés du modèle (lisibles) → les champs du lead. */
const FIELD_BY_KEY: Record<string, LeadLinkField> = {
  website: "website",
  instagram: "instagramUrl",
  facebook: "facebookUrl",
};

export const ENRICH_SYSTEM = `Tu identifies la présence en ligne d'un restaurant à partir de résultats de recherche Google.

Pour chaque canal — site officiel, compte Instagram, page Facebook — tu rends soit null, soit l'URL avec ton niveau de certitude.

Ce qui compte :
- C'est l'établissement EXACT qui est demandé, pas un homonyme. Des dizaines de pizzerias s'appellent « La Dolce Vita » ou simplement « Pizzeria » : la ville et l'adresse tranchent.
- Une page d'annuaire (TripAdvisor, PagesJaunes, Yelp, TheFork, Uber Eats, Deliveroo, JustEat), un agrégateur ou une fiche Google ne sont PAS un site officiel. Rends null plutôt qu'un lien d'annuaire.
- Un compte régional, une chaîne ou le compte d'une autre ville ne sont pas le bon compte.
- confidence "haute" : le nom ET la ville (ou l'adresse) concordent, sans ambiguïté possible. Ce niveau déclenche un enregistrement automatique — ne l'emploie que si tu parierais dessus.
- confidence "moyenne" : c'est probablement eux, mais un détail manque ou un homonyme reste possible.
- confidence "faible" : tu proposes faute de mieux.
- Dans le doute, null. Un lien manquant se rattrape ; un mauvais lien envoie un message à quelqu'un d'autre.

"why" : une phrase courte en français, factuelle, qui dit ce qui a emporté la décision.`;

export function enrichUserPrompt(
  lead: { name: string; city?: string | null; postalCode?: string | null; address?: string | null },
  hits: SearchHit[],
): string {
  const where = [lead.address, lead.postalCode, lead.city].filter(Boolean).join(", ");
  const results = hits
    .map((hit, i) => `${i + 1}. ${hit.title}\n   ${hit.link}${hit.snippet ? `\n   ${hit.snippet}` : ""}`)
    .join("\n");
  return `Établissement recherché :\n- Nom : ${lead.name}\n- Adresse : ${where || "inconnue"}\n\nRésultats de recherche :\n${results || "(aucun)"}`;
}

/**
 * Relit la sortie du modèle : URL normalisée, niveau connu, justification
 * bornée. Tout ce qui ne tient pas debout est jeté — une réponse partielle vaut
 * mieux qu'une réponse inventée.
 */
export function normalizeEnrichment(raw: unknown): LeadEnrichment {
  if (!raw || typeof raw !== "object") return {};
  const out: LeadEnrichment = {};
  for (const [key, field] of Object.entries(FIELD_BY_KEY)) {
    const value = (raw as Record<string, unknown>)[key];
    if (!value || typeof value !== "object") continue;
    const { url, confidence, why } = value as Record<string, unknown>;
    if (typeof url !== "string" || typeof confidence !== "string") continue;
    if (!LINK_CONFIDENCES.includes(confidence as LinkConfidence)) continue;
    const normalized = normalizeLeadUrl(url, field);
    if (!normalized) continue;
    out[field] = {
      url: normalized,
      confidence: confidence as LinkConfidence,
      why: typeof why === "string" ? why.trim().slice(0, 300) : "",
    };
  }
  return out;
}

/**
 * Répartit ce que le modèle a trouvé : ce qui s'écrit tout seul, ce qui reste
 * à valider. Un lien déjà connu n'est JAMAIS remplacé — celui que l'admin a
 * saisi à la main fait foi, même contre une trouvaille sûre.
 *
 * `rejected` : les URL que l'admin a regardées et refusées. Une recherche coûte
 * quelques centimes ; reproposer ce qui a déjà été écarté à la main, c'est la
 * repayer pour rien et refaire perdre le même arbitrage.
 */
export function splitEnrichment(
  lead: Partial<Record<LeadLinkField, string | null>>,
  found: LeadEnrichment,
  rejected: string[] = [],
): { apply: Partial<Record<LeadLinkField, string>>; suggest: LeadEnrichment } {
  const apply: Partial<Record<LeadLinkField, string>> = {};
  const suggest: LeadEnrichment = {};
  const refused = new Set(rejected);
  for (const field of LEAD_LINK_FIELDS) {
    const finding = found[field];
    if (!finding) continue;
    if (lead[field]) continue;
    if (refused.has(finding.url)) continue;
    if (finding.confidence === "haute") apply[field] = finding.url;
    else suggest[field] = finding;
  }
  return { apply, suggest };
}
