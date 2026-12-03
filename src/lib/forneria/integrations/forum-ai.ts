import "server-only";
/**
 * Forneria — les appels modèles de l'IA du forum. Calqué sur
 * claude-assistant.ts : client instancié DANS la fonction, timeout explicite,
 * clé absente = dégradation propre (null), coût journalisé AVANT le parse —
 * l'appel est facturé même si la sortie est inutilisable.
 *
 * - Embeddings : OpenAI text-embedding-3-small (Claude n'en fournit pas),
 *   clé OPENAI_QWORO_API_KEY, déjà utilisée par le projet.
 * - Synthèse des fils et « Demande au comptoir » : claude-sonnet-5, effort
 *   bas — un résumé sourcé n'a pas besoin de longue réflexion.
 * - Modération : claude-haiku-4-5, le moins cher, pour un classement en trois
 *   cases.
 */
import Anthropic from "@anthropic-ai/sdk";
import OpenAI from "openai";
import { createServiceClient } from "@/lib/supabase/service";
import { claudeHaiku45CostEur, claudeSonnet5CostEur, openAiEmbeddingSmallCostEur } from "../api-pricing";
import { recordPlatformCost } from "../platform-cost";
import { EMBEDDING_MODEL } from "../forum-ai-content";

export const SUMMARY_MODEL = "claude-sonnet-5";
export const ANSWER_MODEL = "claude-sonnet-5";
export const MODERATION_MODEL = "claude-haiku-4-5";

export function forumAiStatus(): { embeddings: boolean; claude: boolean } {
  return { embeddings: !!process.env.OPENAI_QWORO_API_KEY, claude: !!process.env.ANTHROPIC_QWORO_API_KEY };
}

/** Vecteurs de plusieurs textes en un appel, dans l'ordre ; null si indisponible. */
export async function embedTexts(texts: string[]): Promise<number[][] | null> {
  const apiKey = process.env.OPENAI_QWORO_API_KEY;
  if (!apiKey || texts.length === 0) return null;
  const client = new OpenAI({ apiKey, timeout: 30_000 });
  try {
    const res = await client.embeddings.create({ model: EMBEDDING_MODEL, input: texts });
    const amountEur = openAiEmbeddingSmallCostEur(res.usage?.total_tokens);
    // Une question tapée dans le formulaire coûte moins d'un dix-millième
    // d'euro : arrondie à zéro, elle n'encombre pas le journal.
    if (amountEur) {
      await recordPlatformCost(createServiceClient(), {
        provider: "openai-text",
        kind: "forum-embedding",
        amountEur,
        detail: { tokens: res.usage?.total_tokens, count: texts.length, model: EMBEDDING_MODEL },
      });
    }
    return [...res.data].sort((a, b) => a.index - b.index).map((d) => d.embedding);
  } catch (e) {
    console.error("[forum-ai] embeddings échoués", e);
    return null;
  }
}

export async function embedText(text: string): Promise<number[] | null> {
  return (await embedTexts([text]))?.[0] ?? null;
}

type ClaudeKind = "forum-summary" | "forum-answer" | "forum-moderation";
export type ClaudeJson = { ok: true; value: unknown } | { ok: false; error: string; unavailable?: true };

/**
 * Un appel Claude qui rend un objet JSON conforme au schéma
 * (output_config.format). Ne lève jamais.
 */
export async function claudeJson(input: {
  model: string;
  kind: ClaudeKind;
  system: string;
  user: string;
  schema: Record<string, unknown>;
  maxTokens: number;
  /** Sonnet 5 : effort bas. Haiku 4.5 ne prend pas d'effort : ne rien passer. */
  effort?: "low" | "medium";
}): Promise<ClaudeJson> {
  const apiKey = process.env.ANTHROPIC_QWORO_API_KEY;
  if (!apiKey) return { ok: false, error: "Clé Anthropic absente.", unavailable: true };
  const client = new Anthropic({ apiKey, timeout: 60_000 });

  let response;
  try {
    response = await client.messages.create({
      model: input.model,
      max_tokens: input.maxTokens,
      system: input.system,
      messages: [{ role: "user", content: input.user }],
      output_config: {
        format: { type: "json_schema", schema: input.schema },
        ...(input.effort ? { effort: input.effort } : {}),
      },
    });
  } catch (e) {
    // Un appel refusé n'est pas facturé : rien à journaliser.
    if (e instanceof Anthropic.RateLimitError) return { ok: false, error: "Modèle saturé, réessaie dans un instant." };
    if (e instanceof Anthropic.AuthenticationError) return { ok: false, error: "Clé Anthropic refusée.", unavailable: true };
    console.error(`[forum-ai] ${input.kind} : appel Anthropic échoué`, e);
    return { ok: false, error: "Le modèle n'a pas répondu." };
  }

  await recordPlatformCost(createServiceClient(), {
    provider: "anthropic",
    kind: input.kind,
    amountEur: input.model === MODERATION_MODEL ? claudeHaiku45CostEur(response.usage) : claudeSonnet5CostEur(response.usage),
    detail: { usage: response.usage, model: input.model },
  });

  if (response.stop_reason === "refusal") return { ok: false, error: "Le modèle a décliné la demande." };
  if (response.stop_reason === "max_tokens") return { ok: false, error: "Réponse tronquée." };
  const text = response.content.find((b) => b.type === "text");
  if (!text || text.type !== "text") return { ok: false, error: "Réponse vide." };
  try {
    return { ok: true, value: JSON.parse(text.text) };
  } catch {
    return { ok: false, error: "Réponse illisible." };
  }
}
