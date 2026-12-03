import "server-only";
/**
 * Forneria — un tour de l'assistant : la boucle modèle ↔ outils, en streaming.
 *
 * Boucle écrite à la main plutôt que le tool runner du SDK : il faut garder
 * EXACTEMENT les messages ajoutés pendant le tour (ils sont rejoués tels quels
 * aux tours suivants), dire au panneau ce qui se passe (texte au fil de l'eau,
 * ligne d'état par outil, cartes, boutons « Y aller »), vérifier la raison
 * d'arrêt AVANT d'exécuter un outil, et toujours finir sur une phrase.
 *
 * Au plus six appels au modèle par message ; le dernier est forcé en texte
 * (tool_choice « none ») pour ne jamais laisser le pizzaiolo sans réponse.
 */
import type Anthropic from "@anthropic-ai/sdk";
import type { ClaudeUsage } from "../api-pricing";
import { runAssistantTool, type ToolEnv } from "./handlers";
import { requestProfile } from "./model";
import { runnableToolUses, sanitizeAssistantContent } from "./replay";
import { TOOL_BY_NAME, toApiTools } from "./tools";
import type { AssistantEvent, DisplayBlock } from "./types";

type MessageParam = Anthropic.Beta.Messages.BetaMessageParam;
type TextBlockParam = Anthropic.Beta.Messages.BetaTextBlockParam;
type ToolResult = Anthropic.Beta.Messages.BetaToolResultBlockParam;

export const MAX_MODEL_CALLS = 6;
/** Borne haute d'une réponse (coût d'un tour emballé) ; les réponses utiles font quelques centaines de tokens. */
const MAX_TOKENS = 16000;

export type LoopResult = {
  /** Les messages ajoutés pendant le tour, message du pizzaiolo compris. */
  appended: MessageParam[];
  display: DisplayBlock[];
  usages: { model: string; usage: ClaudeUsage | null }[];
  status: "done" | "refused";
};

export async function runAssistantTurn(input: {
  client: Anthropic;
  model: string;
  system: TextBlockParam[];
  history: MessageParam[];
  userMessage: MessageParam;
  env: ToolEnv;
  emit: (event: AssistantEvent) => void;
  /** Rendu partiel si la boucle casse en route : ce qui a déjà été ajouté est gardé. */
  progress?: { appended: MessageParam[]; display: DisplayBlock[]; usages: { model: string; usage: ClaudeUsage | null }[] };
}): Promise<LoopResult> {
  const { client, model, emit } = input;
  const state = input.progress ?? { appended: [], display: [], usages: [] };
  state.appended.push(input.userMessage);
  const tools = toApiTools();
  const profile = requestProfile(model);

  const addText = (text: string) => {
    const last = state.display.at(-1);
    if (last?.type === "text") last.text += text;
    else state.display.push({ type: "text", text });
  };

  for (let call = 0; call < MAX_MODEL_CALLS; call++) {
    const lastCall = call === MAX_MODEL_CALLS - 1;
    let firstDelta = true;
    const stream = client.beta.messages.stream({
      model,
      max_tokens: MAX_TOKENS,
      system: input.system,
      messages: [...input.history, ...state.appended],
      tools: tools as Anthropic.Beta.Messages.BetaToolUnion[],
      // La queue de la conversation est mise en cache automatiquement ; le prompt
      // fixe, lui, porte son propre point de cache dans `system` (voir la route).
      cache_control: { type: "ephemeral" },
      ...(lastCall ? { tool_choice: { type: "none" as const } } : {}),
      ...(profile.thinking ? { thinking: profile.thinking } : {}),
      ...(profile.output_config ? { output_config: profile.output_config } : {}),
      ...(profile.fallbacks ? { fallbacks: profile.fallbacks } : {}),
      ...(profile.betas.length ? { betas: profile.betas } : {}),
    });

    for await (const event of stream) {
      if (event.type === "content_block_start" && event.content_block.type === "tool_use") {
        const label = TOOL_BY_NAME.get(event.content_block.name)?.status;
        if (label) emit({ type: "status", label });
      } else if (event.type === "content_block_delta" && event.delta.type === "text_delta") {
        let delta = event.delta.text;
        // Un nouvel appel qui reprend la parole ouvre un nouveau paragraphe.
        if (firstDelta && call > 0 && state.display.at(-1)?.type === "text" && delta.trim()) delta = `\n\n${delta.trimStart()}`;
        if (delta) firstDelta = false;
        emit({ type: "text", delta });
        addText(delta);
      }
    }
    const message = await stream.finalMessage();
    state.usages.push({ model: message.model || model, usage: message.usage as ClaudeUsage });
    state.appended.push({ role: "assistant", content: sanitizeAssistantContent(message.content) });

    if (message.stop_reason === "refusal") {
      const text = "\n\nJe ne peux pas t'aider sur ce point. Pour tout ce qui touche à ton tableau de bord, je suis là.";
      emit({ type: "text", delta: text });
      addText(text);
      return { ...state, status: "refused" };
    }

    const toolUses = runnableToolUses(message.content);
    if (!toolUses.length) return { ...state, status: "done" };

    // Une réponse coupée par max_tokens en plein appel d'outil : son entrée est
    // peut-être tronquée, on n'exécute rien.
    if (message.stop_reason === "max_tokens") {
      state.appended.push({
        role: "user",
        content: toolUses.map((t): ToolResult => ({ type: "tool_result", tool_use_id: t.id, is_error: true, content: "Réponse coupée avant la fin : rien n'a été fait." })),
      });
      const text = "\n\nMa réponse a été coupée en route. Redis-moi ta demande en plus court ?";
      emit({ type: "text", delta: text });
      addText(text);
      return { ...state, status: "done" };
    }

    const results: ToolResult[] = [];
    for (const tu of toolUses) {
      const outcome = await runAssistantTool(input.env, { id: tu.id, name: tu.name, input: tu.input });
      for (const id of outcome.superseded ?? []) emit({ type: "card_status", id, status: "superseded" });
      if (outcome.card) {
        emit({ type: "card", card: outcome.card });
        state.display.push({ type: "card", actionId: outcome.card.id });
      }
      if (outcome.nav) {
        emit({ type: "nav", ...outcome.nav });
        state.display.push({ type: "nav", ...outcome.nav });
      }
      results.push({ type: "tool_result", tool_use_id: tu.id, content: outcome.content, ...(outcome.isError ? { is_error: true } : {}) });
    }
    // Tous les résultats dans UN message : les répartir apprendrait au modèle à
    // ne plus appeler ses outils en parallèle.
    state.appended.push({ role: "user", content: results });
  }
  return { ...state, status: "done" };
}
