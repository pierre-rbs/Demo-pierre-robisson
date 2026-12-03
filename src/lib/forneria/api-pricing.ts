/**
 * Forneria — tarification des appels API externes, en euros.
 *
 * Module PUR (aucun I/O, pas de server-only) : les montants alimentent le
 * journal platform_cost via recordPlatformCost. Toutes les constantes
 * tarifaires vivent ICI et nulle part ailleurs.
 *
 * Tarifs relevés le 2026-08-04 :
 *  - OpenAI texte (relevé 2026-11-11, developers.openai.com/api/docs/models,
 *    par MILLION de tokens, USD) :
 *      gpt-5.6-terra : input 2 $, output 12 $ — remplaçant officiel de
 *      gpt-5-mini (0,25 $ / 2 $), coupé par OpenAI le 11/12/2026.
 *  - OpenAI images (relevé 2026-11-11, developers.openai.com/api/docs/pricing) :
 *      gpt-image-2.6-sunburst : input texte 5 $, input image 8 $, output
 *      image 30 $ — les mêmes que gpt-image-2, coupé par OpenAI le 10/02/2027 ;
 *      gpt-image-1 (10 $ / 40 $) l'a été le 23/10/2026.
 *  - SerpAPI (serpapi.com/pricing) : au forfait mensuel — coût marginal par
 *    recherche dérivé du plan (défaut : plan Developer 75 $/5 000 → 0,015 $).
 *  - Anthropic (relevé 2026-08-24, par MILLION de tokens, USD) :
 *      claude-haiku-4-5 : input 1 $, output 5 $ — le moins cher du catalogue,
 *      c'est lui qui fait tourner l'assistant de rédaction des posts.
 * Conversion USD→EUR à taux fixe : des montants de centimes ne justifient pas
 * un taux live. À rafraîchir occasionnellement à la main.
 */

export const USD_TO_EUR = 0.92;

/** Le modèle d'image de tous les appels OpenAI (photos de carte, boissons,
 * suppléments, blog). Il vit à côté de son tarif pour qu'on ne change jamais
 * l'un sans l'autre ; l'API donne sa date de fin (GET /v1/models/<id>,
 * shutdown_date) — gpt-image-1 a cassé la génération en silence à la sienne.
 * Sunburst plutôt que Flare (même tarif) : OpenAI le destine au travail visuel
 * détaillé, Flare à l'itération rapide ; à l'essai du 11/11/2026 sur nos
 * paramètres, rendus aussi fidèles, Flare 4× plus rapide (13 s contre 56 s). */
export const GPT_IMAGE_MODEL = "gpt-image-2.6-sunburst";
const GPT_IMAGE_USD_PER_M = { textInput: 5, imageInput: 8, output: 30 };
/** Le modèle qui lit les cartes importées (photos, PDF), à côté de son tarif
 * pour la même raison. À l'essai du 11/11/2026 (carte en PNG et en PDF, schéma
 * strict de l'import), même extraction que gpt-5-mini pour moins d'un centime
 * de plus par carte ; gpt-6-luna lisait aussi juste, près de vingt fois moins
 * cher, mais une vraie carte en photo est bien plus dure à lire. */
export const MENU_IMPORT_MODEL = "gpt-5.6-terra";
const MENU_IMPORT_USD_PER_M = { input: 2, output: 12 };
const CLAUDE_HAIKU_45_USD_PER_M = { input: 1, output: 5 };
const CLAUDE_SONNET_5_USD_PER_M = { input: 2, output: 10 };
/** text-embedding-3-small : entrée seule, pas de sortie facturée. */
const OPENAI_EMBEDDING_SMALL_USD_PER_M = 0.02;
export const SERPAPI_COST_PER_SEARCH_USD = 0.015;

/**
 * Standard téléphonique (USD) :
 *  - ElevenLabs Agents : facturé en crédits, et le webhook post-appel donne
 *    le total exact — la voix (≈ 440 crédits la minute) ET le modèle de
 *    langage, refacturé en crédits (48 sur 1 393 à l'appel d'essai du
 *    02/10/2026) : aucune facture OpenAI ou Anthropic à part. Le compte est
 *    sur le plan Creator (22 $ pour 100 000 crédits, soit 0,00022 $ le
 *    crédit ; 0,0003 $ au-delà du forfait) — Pro : 99 $ pour 500 000.
 *  - Twilio France (relevé 2026-10-02 sur l'API Pricing du compte, mêmes
 *    tarifs pour un numéro « local » et « national ») : entrant 0,010 $/min,
 *    numéro 1,35 $/mois, SMS sortant 0,0798 $ par segment.
 */
export const ELEVENLABS_USD_PER_CREDIT = 0.00022;
export const TWILIO_FR_INBOUND_USD_PER_MIN = 0.01;
export const TWILIO_FR_NUMBER_USD_PER_MONTH = 1.35;
export const TWILIO_FR_SMS_USD_PER_SEGMENT = 0.08;

/** Estimations pour le backfill de l'historique (aucun usage archivé à
 * l'époque) : une image gpt-image-1 quality high 1024×1024 sort ~4 160 tokens
 * (~0,17 $) + inputs ; un import de carte gpt-5-mini coûte quelques centimes.
 * Volontairement dans la fourchette haute constatée, marquées estimated:true. */
export const BACKFILL_IMAGE_COST_EUR = 0.2;
export const BACKFILL_MENU_IMPORT_COST_EUR = 0.05;

/** Ordre de grandeur d'un enrichissement de lead, pour annoncer la note AVANT
 * de lancer un lot : une recherche SerpAPI + un aller-retour Haiku d'environ
 * 2 000 tokens d'entrée et 150 de sortie. Le coût réel, lui, est journalisé
 * d'après l'usage renvoyé. */
export const LEAD_ENRICH_ESTIMATE_EUR =
  Math.round((SERPAPI_COST_PER_SEARCH_USD + (2000 * CLAUDE_HAIKU_45_USD_PER_M.input + 150 * CLAUDE_HAIKU_45_USD_PER_M.output) / 1_000_000) * USD_TO_EUR * 10_000) / 10_000;

function usdToEur(usd: number): number {
  // 4 décimales, comme la colonne numeric(8,4) de platform_cost.
  return Math.round(usd * USD_TO_EUR * 10_000) / 10_000;
}

export type OpenAiImageUsage = {
  input_tokens?: number | null;
  output_tokens?: number | null;
  input_tokens_details?: { text_tokens?: number | null; image_tokens?: number | null } | null;
};

/** Coût EUR d'un appel GPT_IMAGE_MODEL depuis result.usage ; null si usage absent.
 * Sans détail input, tout l'input est compté au tarif image (majorant). */
export function gptImageCostEur(usage: OpenAiImageUsage | null | undefined): number | null {
  if (!usage) return null;
  const input = usage.input_tokens ?? 0;
  const output = usage.output_tokens ?? 0;
  if (input === 0 && output === 0) return null;
  const textInput = usage.input_tokens_details?.text_tokens ?? 0;
  const imageInput = usage.input_tokens_details?.image_tokens ?? Math.max(0, input - textInput);
  const usd =
    (textInput * GPT_IMAGE_USD_PER_M.textInput +
      imageInput * GPT_IMAGE_USD_PER_M.imageInput +
      output * GPT_IMAGE_USD_PER_M.output) /
    1_000_000;
  return usdToEur(usd);
}

export type OpenAiTextUsage = { input_tokens?: number | null; output_tokens?: number | null };

/** Coût EUR d'un appel MENU_IMPORT_MODEL (responses.create) ; null si usage absent. */
export function menuImportCostEur(usage: OpenAiTextUsage | null | undefined): number | null {
  if (!usage) return null;
  const input = usage.input_tokens ?? 0;
  const output = usage.output_tokens ?? 0;
  if (input === 0 && output === 0) return null;
  const usd = (input * MENU_IMPORT_USD_PER_M.input + output * MENU_IMPORT_USD_PER_M.output) / 1_000_000;
  return usdToEur(usd);
}

/** usage Anthropic (messages.create) : même forme que la Responses API. */
export type AnthropicTextUsage = { input_tokens?: number | null; output_tokens?: number | null };

/** Coût EUR d'un appel claude-haiku-4-5 ; null si usage absent. */
export function claudeHaiku45CostEur(usage: AnthropicTextUsage | null | undefined): number | null {
  if (!usage) return null;
  const input = usage.input_tokens ?? 0;
  const output = usage.output_tokens ?? 0;
  if (input === 0 && output === 0) return null;
  const usd =
    (input * CLAUDE_HAIKU_45_USD_PER_M.input + output * CLAUDE_HAIKU_45_USD_PER_M.output) / 1_000_000;
  return usdToEur(usd);
}

/** Coût EUR d'un appel claude-sonnet-5 (synthèses et réponses du forum) ; null si usage absent. */
export function claudeSonnet5CostEur(usage: AnthropicTextUsage | null | undefined): number | null {
  if (!usage) return null;
  const input = usage.input_tokens ?? 0;
  const output = usage.output_tokens ?? 0;
  if (input === 0 && output === 0) return null;
  const usd = (input * CLAUDE_SONNET_5_USD_PER_M.input + output * CLAUDE_SONNET_5_USD_PER_M.output) / 1_000_000;
  return usdToEur(usd);
}

/**
 * Tarifs Claude par MILLION de tokens (USD, relevé 2026-09-24), pour les tours de
 * l'assistant du tableau de bord : Sonnet 5.5 d'abord, et les modèles vers lesquels
 * le repli serveur (`fallbacks: "default"`) peut basculer. Le cache se facture
 * en multiple de l'entrée : lecture 0,1×, écriture 1,25× (5 min) ou 2× (1 h).
 * Un modèle absent de la table est compté au plus cher — un budget mensuel se
 * surestime, il ne se sous-estime pas.
 */
const CLAUDE_USD_PER_M: { prefix: string; input: number; output: number }[] = [
  { prefix: "claude-fable-5", input: 10, output: 50 },
  { prefix: "claude-opus-5-5", input: 4, output: 20 },
  { prefix: "claude-opus-5", input: 5, output: 25 },
  { prefix: "claude-opus-4", input: 5, output: 25 },
  { prefix: "claude-sonnet-5", input: 2, output: 10 },
  { prefix: "claude-sonnet-4", input: 3, output: 15 },
  { prefix: "claude-haiku-4", input: 1, output: 5 },
];
const CLAUDE_UNKNOWN_USD_PER_M = { input: 10, output: 50 };
const CACHE_READ_FACTOR = 0.1;
const CACHE_WRITE_5M_FACTOR = 1.25;
const CACHE_WRITE_1H_FACTOR = 2;

type ClaudeCacheCreation = { ephemeral_5m_input_tokens?: number | null; ephemeral_1h_input_tokens?: number | null };
type ClaudeUsageCore = {
  model?: string | null;
  input_tokens?: number | null;
  output_tokens?: number | null;
  cache_read_input_tokens?: number | null;
  cache_creation_input_tokens?: number | null;
  cache_creation?: ClaudeCacheCreation | null;
};
/** usage d'une réponse Messages API (beta) : `iterations` détaille chaque passe,
 * repli compris, avec son propre modèle. */
export type ClaudeUsage = ClaudeUsageCore & { iterations?: ClaudeUsageCore[] | null };

function claudeRates(model: string) {
  return CLAUDE_USD_PER_M.find((r) => model.startsWith(r.prefix)) ?? CLAUDE_UNKNOWN_USD_PER_M;
}

function claudeUsageUsd(u: ClaudeUsageCore, model: string): number {
  const rates = claudeRates(u.model || model);
  const input = u.input_tokens ?? 0;
  const output = u.output_tokens ?? 0;
  const cacheRead = u.cache_read_input_tokens ?? 0;
  const w5m = u.cache_creation?.ephemeral_5m_input_tokens ?? null;
  const w1h = u.cache_creation?.ephemeral_1h_input_tokens ?? null;
  // Sans le détail 5 min / 1 h, toute l'écriture au tarif 5 min.
  const cacheWriteUnits =
    w5m == null && w1h == null
      ? (u.cache_creation_input_tokens ?? 0) * CACHE_WRITE_5M_FACTOR
      : (w5m ?? 0) * CACHE_WRITE_5M_FACTOR + (w1h ?? 0) * CACHE_WRITE_1H_FACTOR;
  const inputUnits = input + cacheRead * CACHE_READ_FACTOR + cacheWriteUnits;
  return (inputUnits * rates.input + output * rates.output) / 1_000_000;
}

/** Coût EUR d'un tour de l'assistant : la somme de ses requêtes, chacune au tarif
 * du modèle qui l'a servie (itérations de repli comprises) ; null si aucun usage. */
export function claudeTurnCostEur(calls: { model: string; usage: ClaudeUsage | null | undefined }[]): number | null {
  let usd = 0;
  let seen = false;
  for (const { model, usage } of calls) {
    if (!usage) continue;
    const parts = usage.iterations?.length ? usage.iterations : [usage];
    for (const part of parts) {
      const tokens = (part.input_tokens ?? 0) + (part.output_tokens ?? 0) + (part.cache_read_input_tokens ?? 0) + (part.cache_creation_input_tokens ?? 0);
      if (!tokens) continue;
      seen = true;
      usd += claudeUsageUsd(part, model);
    }
  }
  return seen ? usdToEur(usd) : null;
}

/** Coût EUR d'un appel d'embeddings text-embedding-3-small ; null si usage absent. */
export function openAiEmbeddingSmallCostEur(totalTokens: number | null | undefined): number | null {
  if (!totalTokens) return null;
  return usdToEur((totalTokens * OPENAI_EMBEDDING_SMALL_USD_PER_M) / 1_000_000);
}

/** Coût EUR de n recherches SerpAPI (forfait du plan ramené à la recherche). */
export function serpApiCostEur(searchCount: number): number {
  if (!Number.isFinite(searchCount) || searchCount <= 0) return 0;
  return usdToEur(searchCount * SERPAPI_COST_PER_SEARCH_USD);
}

function parseAmount(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value !== "string") return null;
  const parsed = Number.parseFloat(value.replace(",", "."));
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * Parse res.data.price de sendCourrier — { total: { ht, ttc } } avec des
 * montants en strings ("1.52" ou "1,52"). null si la structure est absente ou
 * illisible : l'envoi (déjà parti) prime toujours sur la capture du prix.
 */
export function parseMerciFacteurPrice(price: unknown): { ht: number; ttc: number } | null {
  if (typeof price !== "object" || price === null) return null;
  const total = (price as Record<string, unknown>).total;
  if (typeof total !== "object" || total === null) return null;
  const ht = parseAmount((total as Record<string, unknown>).ht);
  const ttc = parseAmount((total as Record<string, unknown>).ttc);
  if (ht == null || ttc == null) return null;
  return { ht, ttc };
}

/* ------------------------------------------------------- standard téléphonique */

/** Coût EUR d'un appel ElevenLabs depuis `metadata.cost` (crédits) ; null si absent. */
export function elevenLabsCreditsCostEur(credits: number | null | undefined): number | null {
  if (credits == null || !Number.isFinite(credits) || credits <= 0) return null;
  return credits * ELEVENLABS_USD_PER_CREDIT * USD_TO_EUR;
}

/** Coût EUR des minutes Twilio entrantes d'un appel (facturées à la minute entamée). */
export function twilioInboundCostEur(seconds: number | null | undefined): number | null {
  if (seconds == null || !Number.isFinite(seconds) || seconds <= 0) return null;
  return Math.ceil(seconds / 60) * TWILIO_FR_INBOUND_USD_PER_MIN * USD_TO_EUR;
}

/** Location mensuelle d'un numéro français Twilio, en EUR. */
export function twilioFrNumberMonthlyCostEur(): number {
  return TWILIO_FR_NUMBER_USD_PER_MONTH * USD_TO_EUR;
}

/** Coût EUR d'un SMS Twilio de n segments (défaut 1). */
export function twilioSmsCostEur(segments: number | null | undefined): number {
  const n = segments && Number.isFinite(segments) && segments > 0 ? Math.ceil(segments) : 1;
  return n * TWILIO_FR_SMS_USD_PER_SEGMENT * USD_TO_EUR;
}
