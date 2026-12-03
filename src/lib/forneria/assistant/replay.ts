/**
 * Forneria — l'historique d'une conversation, tel qu'on le renvoie au modèle.
 * Module pur.
 *
 * Règle d'or : on rejoue ce que l'API a rendu, tel quel et dans l'ordre (les
 * blocs de réflexion compris — les retirer provoque des 400 de signature, et
 * c'est ce qui garde le cache chaud). Trois exceptions, toutes ici :
 *  - après un repli en cours de réponse (bloc `fallback`), ce qui précède le
 *    dernier bloc `fallback` est une réponse abandonnée : ses blocs de
 *    réflexion et ses appels d'outils ne se renvoient pas (et ne s'exécutent
 *    pas), seul son texte reste ;
 *  - un appel d'outil resté sans résultat (tour interrompu) reçoit un résultat
 *    d'erreur, sinon la requête suivante serait refusée ;
 *  - une conversation trop longue, trop ancienne ou tenue sur une autre
 *    pizzeria (ou un autre modèle) repart de zéro.
 */
import type Anthropic from "@anthropic-ai/sdk";

type ContentBlock = Anthropic.Beta.Messages.BetaContentBlock;
type ContentBlockParam = Anthropic.Beta.Messages.BetaContentBlockParam;
type MessageParam = Anthropic.Beta.Messages.BetaMessageParam;

/** Types de blocs à ne pas renvoyer quand ils précèdent le dernier `fallback`. */
const DROPPED_BEFORE_FALLBACK = new Set(["thinking", "redacted_thinking", "tool_use", "server_tool_use"]);

/** Index du dernier bloc `fallback` (-1 s'il n'y en a pas). */
function lastFallbackIndex(content: readonly { type: string }[]): number {
  for (let i = content.length - 1; i >= 0; i--) if (content[i].type === "fallback") return i;
  return -1;
}

/**
 * Le contenu d'une réponse, prêt à être rejoué : ce qui précède le dernier bloc
 * `fallback` perd ses blocs de réflexion et ses appels d'outils (le texte reste).
 */
export function sanitizeAssistantContent(content: readonly ContentBlock[]): ContentBlockParam[] {
  const boundary = lastFallbackIndex(content);
  return content.filter((block, i) => i >= boundary || !DROPPED_BEFORE_FALLBACK.has(block.type)) as ContentBlockParam[];
}

/** Les appels d'outils d'une réponse à exécuter : ceux qui suivent le dernier `fallback`. */
export function runnableToolUses(content: readonly ContentBlock[]): Anthropic.Beta.Messages.BetaToolUseBlock[] {
  const boundary = lastFallbackIndex(content);
  return content.filter((block, i): block is Anthropic.Beta.Messages.BetaToolUseBlock => i > boundary && block.type === "tool_use");
}

const INTERRUPTED_RESULT = "Interrompu : ce tour s'est arrêté avant d'avoir le résultat. Ne suppose pas que l'action a eu lieu.";

/**
 * Chaque appel d'outil d'un message assistant doit trouver son résultat dans le
 * message suivant. Un tour coupé en plein vol en laisse sans réponse : on les
 * ferme par un résultat d'erreur, inséré juste après.
 */
export function closeDangling(messages: readonly MessageParam[]): MessageParam[] {
  const out: MessageParam[] = [];
  for (let i = 0; i < messages.length; i++) {
    const msg = messages[i];
    out.push(msg);
    if (msg.role !== "assistant" || typeof msg.content === "string") continue;
    const ids = msg.content.filter((b) => b.type === "tool_use").map((b) => (b as { id: string }).id);
    if (!ids.length) continue;
    const next = messages[i + 1];
    const answered = new Set(
      next && next.role === "user" && typeof next.content !== "string"
        ? next.content.filter((b) => b.type === "tool_result").map((b) => (b as { tool_use_id: string }).tool_use_id)
        : [],
    );
    const missing = ids.filter((id) => !answered.has(id));
    if (!missing.length) continue;
    const results = missing.map((id) => ({ type: "tool_result" as const, tool_use_id: id, is_error: true, content: INTERRUPTED_RESULT }));
    if (next && next.role === "user" && typeof next.content !== "string") {
      // Les résultats manquants rejoignent ceux du message suivant (toujours en tête).
      out.push({ role: "user", content: [...next.content.filter((b) => b.type === "tool_result"), ...results, ...next.content.filter((b) => b.type !== "tool_result")] });
      i++;
    } else {
      out.push({ role: "user", content: results });
    }
  }
  return out;
}

/** L'historique d'une conversation, tour après tour, prêt à précéder le nouveau message. */
export function messagesForReplay(turns: readonly { messages: readonly MessageParam[] }[]): MessageParam[] {
  return closeDangling(turns.flatMap((t) => t.messages));
}

export const CONVERSATION_IDLE_MS = 6 * 60 * 60 * 1000;
export const CONVERSATION_MAX_TURNS = 30;

/** Faut-il ouvrir une nouvelle conversation plutôt que de continuer celle-ci ? */
export function shouldRotate(input: {
  now: Date;
  lastTurnAt: string | Date;
  turnCount: number;
  conversationPizzeriaId: string;
  activePizzeriaId: string;
  conversationModel: string;
  model: string;
}): boolean {
  if (input.conversationPizzeriaId !== input.activePizzeriaId) return true;
  // Changer de modèle en route invaliderait le cache et ses blocs de réflexion.
  if (input.conversationModel !== input.model) return true;
  if (input.turnCount >= CONVERSATION_MAX_TURNS) return true;
  const last = new Date(input.lastTurnAt).getTime();
  return !Number.isFinite(last) || input.now.getTime() - last > CONVERSATION_IDLE_MS;
}
