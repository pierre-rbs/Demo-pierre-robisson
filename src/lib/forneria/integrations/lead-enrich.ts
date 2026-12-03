import "server-only";
/**
 * Forneria — enrichissement des liens d'un lead : une recherche Google (SerpAPI)
 * relue par Claude Haiku.
 *
 * Calqué sur claude-assistant.ts et menu-photos.ts : clients instanciés DANS la
 * fonction, timeouts explicites, clé absente = dégradation propre, coûts
 * journalisés avant le parse — un appel est facturé même quand sa sortie est
 * inutilisable — et jamais de throw vers l'appelant.
 *
 * Une passe = une recherche + un appel modèle, soit ~1,6 centime. C'est peu,
 * mais c'est payé à chaque lead : l'appelant décide qui enrichir, jamais ce
 * module.
 */
import Anthropic from "@anthropic-ai/sdk";
import { createServiceClient } from "@/lib/supabase/service";
import { claudeHaiku45CostEur, serpApiCostEur } from "../api-pricing";
import { recordPlatformCost } from "../platform-cost";
import { ENRICH_SCHEMA, ENRICH_SYSTEM, enrichUserPrompt, normalizeEnrichment } from "../lead-enrich";
import type { SearchHit } from "../lead-enrich";
import type { LeadEnrichment } from "../crm-leads";

const ENRICH_MODEL = "claude-haiku-4-5";
/** Trois liens, trois justifications d'une phrase : large, mais une sortie
 * tronquée serait du JSON invalide. */
const ENRICH_MAX_TOKENS = 700;
const SERPAPI_TIMEOUT_MS = 20_000;
/** Au-delà, on paie des tokens pour des résultats que personne ne lit. */
const MAX_HITS = 10;

export type LeadEnrichTarget = {
  id: string;
  name: string;
  city?: string | null;
  postalCode?: string | null;
  address?: string | null;
};

export type LeadEnrichResult = { ok: true; found: LeadEnrichment } | { ok: false; error: string };

type SerpResult = { title?: string; link?: string; snippet?: string };
type SerpPage = {
  error?: string;
  organic_results?: SerpResult[];
  knowledge_graph?: { title?: string; website?: string; profiles?: { name?: string; link?: string }[] };
};

/**
 * Les résultats Google du lead, réduits à titre/lien/extrait. Le knowledge
 * graph passe en tête : quand Google a identifié l'établissement, son site et
 * ses réseaux y sont déjà, et c'est la source la plus fiable de la page.
 */
async function search(lead: LeadEnrichTarget): Promise<{ hits: SearchHit[] } | { error: string }> {
  const apiKey = process.env.SERPAPI_KEY;
  if (!apiKey) return { error: "Recherche indisponible (clé SerpAPI manquante)." };

  const q = [lead.name, lead.city ?? lead.postalCode].filter(Boolean).join(" ");
  const qs = new URLSearchParams({ engine: "google", q, hl: "fr", gl: "fr", num: "10", api_key: apiKey });

  let page: SerpPage;
  try {
    const res = await fetch(`https://serpapi.com/search.json?${qs}`, { signal: AbortSignal.timeout(SERPAPI_TIMEOUT_MS) });
    page = (await res.json().catch(() => ({}))) as SerpPage;
    if (!res.ok || page.error) {
      console.error(`[lead-enrich] SerpAPI KO : ${res.status} ${page.error ?? ""}`);
      return { error: "La recherche a échoué, réessaie." };
    }
  } catch (e) {
    console.error("[lead-enrich] SerpAPI injoignable", e);
    return { error: "La recherche n'a pas répondu, réessaie." };
  }

  // Facturé dès que SerpAPI a répondu, quel que soit ce qu'on en tire.
  await recordPlatformCost(createServiceClient(), {
    provider: "serpapi",
    kind: "lead-enrich",
    amountEur: serpApiCostEur(1),
    detail: { leadId: lead.id, q },
  });

  const hits: SearchHit[] = [];
  const kg = page.knowledge_graph;
  if (kg?.website) hits.push({ title: `${kg.title ?? lead.name} — site officiel (fiche Google)`, link: kg.website });
  for (const profile of kg?.profiles ?? []) {
    if (profile.link) hits.push({ title: `${profile.name ?? "Réseau"} (fiche Google)`, link: profile.link });
  }
  for (const result of page.organic_results ?? []) {
    if (!result.link) continue;
    hits.push({ title: result.title ?? "", link: result.link, snippet: result.snippet });
    if (hits.length >= MAX_HITS) break;
  }
  return { hits };
}

/** Recherche + relecture. `found` peut être vide : c'est une réponse valable. */
export async function enrichLeadLinks(lead: LeadEnrichTarget): Promise<LeadEnrichResult> {
  const apiKey = process.env.ANTHROPIC_QWORO_API_KEY;
  // Vérifié AVANT la recherche : payer SerpAPI pour ne pas pouvoir relire les
  // résultats serait de l'argent jeté.
  if (!apiKey) return { ok: false, error: "Enrichissement indisponible (clé Anthropic manquante)." };

  const found = await search(lead);
  if ("error" in found) return { ok: false, error: found.error };
  if (!found.hits.length) return { ok: true, found: {} };

  const client = new Anthropic({ apiKey, timeout: 45_000 });
  let response;
  try {
    response = await client.messages.create({
      model: ENRICH_MODEL,
      max_tokens: ENRICH_MAX_TOKENS,
      system: ENRICH_SYSTEM,
      messages: [{ role: "user", content: enrichUserPrompt(lead, found.hits) }],
      output_config: { format: { type: "json_schema", schema: ENRICH_SCHEMA } },
    });
  } catch (e) {
    // Rien n'est journalisé côté modèle : un appel refusé n'est pas facturé.
    if (e instanceof Anthropic.RateLimitError) return { ok: false, error: "Trop de demandes d'un coup, réessaie dans un instant." };
    if (e instanceof Anthropic.AuthenticationError) return { ok: false, error: "Clé Anthropic refusée — vérifie ANTHROPIC_QWORO_API_KEY." };
    console.error("[lead-enrich] appel Anthropic échoué", e);
    return { ok: false, error: "L'analyse des résultats a échoué, réessaie." };
  }

  await recordPlatformCost(createServiceClient(), {
    provider: "anthropic",
    kind: "lead-enrich",
    amountEur: claudeHaiku45CostEur(response.usage),
    detail: { leadId: lead.id, usage: response.usage, model: ENRICH_MODEL },
  });

  const text = response.content.find((b) => b.type === "text");
  if (!text || text.type !== "text") return { ok: false, error: "Réponse vide du modèle." };
  try {
    return { ok: true, found: normalizeEnrichment(JSON.parse(text.text)) };
  } catch {
    return { ok: false, error: "Réponse illisible du modèle, réessaie." };
  }
}
