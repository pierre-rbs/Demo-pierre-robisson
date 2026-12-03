import "server-only";
/**
 * Forneria — l'appel Anthropic de l'assistant de rédaction des posts.
 *
 * Calqué sur menu-import.ts : client instancié DANS la fonction (jamais en
 * singleton de module), timeout explicite, clé absente = dégradation propre, et
 * coût journalisé AVANT le parse — l'appel est facturé même si la sortie est
 * inutilisable.
 *
 * Modèle : claude-haiku-4-5, le moins cher du catalogue Anthropic. On n'envoie
 * ni `thinking` ni `output_config.effort` : Haiku 4.5 ne les prend pas, et
 * s'en passer est de toute façon ce qui coûte le moins.
 *
 * La clé s'appelle ANTHROPIC_QWORO_API_KEY et non ANTHROPIC_API_KEY, pour la
 * même raison que OPENAI_QWORO_API_KEY : éviter qu'une variable globale
 * exportée dans le shell (Claude Code exporte justement celle-là) ne se
 * substitue silencieusement à la clé du projet.
 */
import Anthropic from "@anthropic-ai/sdk";
import { createServiceClient } from "@/lib/supabase/service";
import { claudeHaiku45CostEur } from "../api-pricing";
import { recordPlatformCost } from "../platform-cost";
import { ASSISTANT_SCHEMA, normalizeReply, type AssistantReply } from "../content-assistant";

const ASSISTANT_MODEL = "claude-haiku-4-5";
/** Une réponse de chat, une légende de 2 200 signes ET un découpage complet
 * peuvent tomber dans le même JSON : le plafond borne le coût d'un tour, mais
 * une sortie tronquée serait du JSON invalide — donc de la marge. */
const ASSISTANT_MAX_TOKENS = 3000;

export type AssistantTurn = { role: "user" | "assistant"; content: string };

export type AssistantResult = { ok: true; reply: AssistantReply } | { ok: false; error: string };

export async function runContentAssistant(input: {
  system: string;
  messages: AssistantTurn[];
}): Promise<AssistantResult> {
  const apiKey = process.env.ANTHROPIC_QWORO_API_KEY;
  if (!apiKey) return { ok: false, error: "Assistant indisponible (clé Anthropic manquante)." };
  if (!input.messages.length) return { ok: false, error: "Aucun message à envoyer." };

  const client = new Anthropic({ apiKey, timeout: 60_000 });

  let response;
  try {
    response = await client.messages.create({
      model: ASSISTANT_MODEL,
      max_tokens: ASSISTANT_MAX_TOKENS,
      system: input.system,
      messages: input.messages.map((m) => ({ role: m.role, content: m.content })),
      output_config: { format: { type: "json_schema", schema: ASSISTANT_SCHEMA } },
    });
  } catch (e) {
    // Rien n'est journalisé : un appel refusé n'est pas facturé.
    if (e instanceof Anthropic.RateLimitError) {
      return { ok: false, error: "L'assistant est saturé, réessaie dans un instant." };
    }
    if (e instanceof Anthropic.AuthenticationError) {
      return { ok: false, error: "Clé Anthropic refusée — vérifie ANTHROPIC_QWORO_API_KEY." };
    }
    console.error("[content-assistant] appel Anthropic échoué", e);
    return { ok: false, error: "L'assistant n'a pas répondu, réessaie." };
  }

  // Coût journalisé avant le parse : la réponse est facturée même si son JSON
  // est inutilisable. Ni pizzeria ni prospect → frais plateforme mutualisés,
  // comme les bibliothèques boissons/suppléments.
  await recordPlatformCost(createServiceClient(), {
    provider: "anthropic",
    kind: "content-assist",
    amountEur: claudeHaiku45CostEur(response.usage),
    detail: { usage: response.usage, model: ASSISTANT_MODEL },
  });

  const text = response.content.find((b) => b.type === "text");
  if (!text || text.type !== "text") return { ok: false, error: "Réponse vide de l'assistant." };

  let parsed: unknown;
  try {
    parsed = JSON.parse(text.text);
  } catch {
    return { ok: false, error: "Réponse illisible de l'assistant, réessaie." };
  }

  const reply = normalizeReply(parsed);
  if (!reply) return { ok: false, error: "Réponse incomplète de l'assistant, réessaie." };
  return { ok: true, reply };
}
