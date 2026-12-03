/**
 * Forneria — l'adaptateur ElevenLabs Agents, côté PUR.
 *
 * Ce que le fournisseur de voix nous envoie et ce qu'on lui rend, sans I/O :
 *  - la signature HMAC du webhook post-appel (`elevenlabs-signature`) et le
 *    jeton porteur de nos propres webhooks (initiation, outils) ;
 *  - le corps du webhook d'initiation → la pizzeria appelée ;
 *  - le compte rendu de fin d'appel → un CallReport indépendant du fournisseur ;
 *  - la réponse d'initiation (prompt, première phrase, voix, mots-clés) et,
 *    pour la synchro, la config de l'agent partagé et de ses outils.
 *
 * Tout ce qui touche au réseau vit dans elevenlabs-api.ts. Ici on peut tester
 * chaque conversion avec des vecteurs figés.
 *
 * Contrat vérifié le 22/09/2026 (docs ElevenLabs) :
 *  - initiation : POST { caller_id, agent_id, called_number, call_sid,
 *    conversation_id } → { type: "conversation_initiation_client_data",
 *    dynamic_variables, conversation_config_override: { agent: { prompt:
 *    { prompt }, first_message, language }, tts: { voice_id }, asr: { keywords } } } ;
 *    pas de HMAC, un header configuré sur le webhook ;
 *  - post-appel : header `elevenlabs-signature: t=<unix>,v0=<hex>` avec
 *    v0 = HMAC-SHA256(secret, "<t>.<corps brut>"), tolérance 30 min ;
 *  - outils webhook : tool_config { type: "webhook", api_schema {
 *    url, method, request_headers, request_body_schema } }, où une propriété
 *    porte `description` (remplie par le modèle) ou `dynamic_variable`.
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import type { PhoneCallLine } from "../types";
import { callerPhoneFR } from "./caller";
import { buildFirstMessage, buildSystemPrompt, menuKeywords } from "./prompt";
import { STANDARD_TOOLS, type StandardToolDef, type ToolParam } from "./tools";
import type { CallReport, StandardContext } from "./types";
import { voiceFor, DEFAULT_STANDARD_VOICE } from "./voices";

/* ------------------------------------------------------------- sécurité */

function safeEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  return ba.length === bb.length && timingSafeEqual(ba, bb);
}

/** `Authorization: Bearer <secret>` sur nos webhooks d'initiation et d'outils. */
export function verifyBearer(header: string | null | undefined, secret: string): boolean {
  if (!header || !secret) return false;
  const m = header.match(/^\s*Bearer\s+(.+?)\s*$/i);
  return !!m && safeEqual(m[1], secret);
}

/**
 * Signature du webhook post-appel. Le header peut porter plusieurs `v0=`
 * (rotation de secret) : une seule qui colle suffit. `t` trop vieux (30 min)
 * ou dans le futur (5 min) = rejeu ou horloge fausse → refus.
 */
export function verifyElevenLabsSignature(input: { secret: string; header: string | null | undefined; payload: string; nowMs?: number; toleranceSec?: number }): boolean {
  const { secret, header, payload } = input;
  if (!secret || !header) return false;
  const parts = header.split(",").map((p) => p.trim());
  const t = parts.find((p) => p.startsWith("t="))?.slice(2);
  const sigs = parts.filter((p) => p.startsWith("v0=")).map((p) => p.slice(3));
  if (!t || !/^\d+$/.test(t) || !sigs.length) return false;
  const nowSec = Math.floor((input.nowMs ?? Date.now()) / 1000);
  const ts = Number(t);
  if (nowSec - ts > (input.toleranceSec ?? 1800) || ts - nowSec > 300) return false;
  const expected = createHmac("sha256", secret).update(`${t}.${payload}`).digest("hex");
  return sigs.some((s) => safeEqual(s, expected));
}

/* ---------------------------------------------------------- initiation */

export type InitiationRequest = { callerId: string | null; agentId: string | null; calledNumber: string | null; callSid: string | null; conversationId: string | null };

const strOrNull = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);

export function parseInitiationRequest(json: unknown): InitiationRequest {
  const b = (json && typeof json === "object" ? json : {}) as Record<string, unknown>;
  return {
    callerId: strOrNull(b.caller_id),
    agentId: strOrNull(b.agent_id),
    calledNumber: strOrNull(b.called_number),
    callSid: strOrNull(b.call_sid),
    conversationId: strOrNull(b.conversation_id),
  };
}

/** Les variables dynamiques déclarées sur l'agent : TOUTES doivent être rendues à chaque appel. */
export const DYNAMIC_VARIABLE_DEFAULTS: Record<string, string> = {
  pizzeria_id: "",
  pizzeria_name: "la pizzeria",
  persona_name: "l'assistante",
  validation_mode: "0",
};

export type InitiationData = {
  type: "conversation_initiation_client_data";
  dynamic_variables: Record<string, string>;
  conversation_config_override: {
    agent: { prompt: { prompt: string }; first_message: string; language: "fr" };
    tts: { voice_id: string };
    asr?: { keywords: string[] };
  };
};

/**
 * La réponse d'initiation pour une pizzeria : le prompt du moment, sa voix, les mots de sa carte.
 * `callerId` : le numéro de l'appelant tel que le fournisseur le donne — s'il est exploitable,
 * le prompt dit à l'agent de ne pas le demander (les outils le reprennent sur l'appel).
 */
export function buildInitiationData(ctx: StandardContext, now: Date, opts: { callerId?: string | null } = {}): InitiationData {
  const voice = voiceFor(ctx.config.standardVoice);
  const callerKnown = !!callerPhoneFR(opts.callerId, [ctx.config.phone, ctx.config.standardNumber]);
  return {
    type: "conversation_initiation_client_data",
    dynamic_variables: {
      ...DYNAMIC_VARIABLE_DEFAULTS,
      pizzeria_id: ctx.config.id,
      pizzeria_name: ctx.config.name,
      persona_name: voice.firstName,
      validation_mode: ctx.config.standardOrderValidation ? "1" : "0",
    },
    conversation_config_override: {
      agent: { prompt: { prompt: buildSystemPrompt(ctx, now, { callerKnown }) }, first_message: buildFirstMessage(ctx), language: "fr" },
      tts: { voice_id: voice.voiceId },
      asr: { keywords: menuKeywords(ctx.menu, 50) },
    },
  };
}

export type UnavailableReason = "unknown" | "disabled" | "cap";

/** Numéro inconnu, standard coupé ou plafond atteint : une phrase polie, puis l'agent raccroche. */
export function unavailableInitiationData(reason: UnavailableReason, pizzeriaName?: string): InitiationData {
  const sentence =
    reason === "cap"
      ? `${pizzeriaName ?? "Ce restaurant"} ne peut pas prendre d'appel supplémentaire pour le moment. Merci de rappeler un peu plus tard.`
      : "Ce numéro n'est pas en service actuellement. Merci de rappeler plus tard.";
  return {
    type: "conversation_initiation_client_data",
    dynamic_variables: { ...DYNAMIC_VARIABLE_DEFAULTS, pizzeria_name: pizzeriaName ?? DYNAMIC_VARIABLE_DEFAULTS.pizzeria_name },
    conversation_config_override: {
      agent: {
        prompt: { prompt: `Tu es un répondeur. Dis exactement : « ${sentence} » Puis raccroche avec end_call, sans rien enregistrer et sans répondre à d'autres questions.` },
        first_message: sentence,
        language: "fr",
      },
      tts: { voice_id: DEFAULT_STANDARD_VOICE.voiceId },
    },
  };
}

/* ------------------------------------------------------------ post-appel */

export type PostCallEvent =
  | { kind: "transcription"; report: CallReport; agentId: string | null }
  | { kind: "initiation_failure"; conversationId: string | null; agentId: string | null; reason: string | null }
  | { kind: "ignored"; type: string };

export function transcriptFromReport(raw: unknown): PhoneCallLine[] {
  if (!Array.isArray(raw)) return [];
  const out: PhoneCallLine[] = [];
  for (const turn of raw) {
    const t = (turn && typeof turn === "object" ? turn : {}) as Record<string, unknown>;
    const text = typeof t.message === "string" ? t.message.trim() : "";
    if (!text) continue;
    const role = t.role === "agent" ? "agent" : "user";
    const at = typeof t.time_in_call_secs === "number" ? t.time_in_call_secs : undefined;
    out.push(at != null ? { role, text, t: at } : { role, text });
  }
  return out;
}

export function parsePostCallEvent(json: unknown): PostCallEvent {
  const b = (json && typeof json === "object" ? json : {}) as Record<string, unknown>;
  const type = typeof b.type === "string" ? b.type : "";
  const data = (b.data && typeof b.data === "object" ? b.data : {}) as Record<string, unknown>;
  if (type === "call_initiation_failure") {
    return { kind: "initiation_failure", conversationId: strOrNull(data.conversation_id), agentId: strOrNull(data.agent_id), reason: strOrNull(data.reason) ?? strOrNull(data.error) };
  }
  if (type !== "post_call_transcription") return { kind: "ignored", type: type || "?" };
  const metadata = (data.metadata && typeof data.metadata === "object" ? data.metadata : {}) as Record<string, unknown>;
  const analysis = (data.analysis && typeof data.analysis === "object" ? data.analysis : {}) as Record<string, unknown>;
  const init = (data.conversation_initiation_client_data && typeof data.conversation_initiation_client_data === "object" ? data.conversation_initiation_client_data : {}) as Record<string, unknown>;
  const vars = (init.dynamic_variables && typeof init.dynamic_variables === "object" ? init.dynamic_variables : {}) as Record<string, unknown>;
  const status = typeof data.status === "string" && /fail|error/i.test(data.status) ? "failed" : "done";
  const started = typeof metadata.start_time_unix_secs === "number" ? new Date(metadata.start_time_unix_secs * 1000) : null;
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
  return {
    kind: "transcription",
    agentId: strOrNull(data.agent_id),
    report: {
      conversationId: strOrNull(data.conversation_id) ?? "",
      status,
      transcript: transcriptFromReport(data.transcript),
      summary: strOrNull(analysis.transcript_summary),
      durationS: num(metadata.call_duration_secs) != null ? Math.round(num(metadata.call_duration_secs)!) : null,
      costCredits: num(metadata.cost) != null ? Math.round(num(metadata.cost)!) : null,
      endedReason: strOrNull(metadata.termination_reason),
      startedAt: started,
      pizzeriaId: strOrNull(vars.pizzeria_id),
    },
  };
}

/* ----------------------------------------------------- synchro de l'agent */

export type SyncEnv = { baseUrl: string; llm: string; agentName: string; defaultVoiceId: string; /** Modèle de voix (STANDARD_TTS_MODEL), DEFAULT_TTS_MODEL sinon. */ ttsModel?: string };

/**
 * Eleven v4 Turbo, sorti le 28/09/2026 pour les agents : plus naturel et plus
 * expressif que Flash v2.5 (jugé « haché » au téléphone le 02/10), pour un
 * délai du même ordre (~150 ms avant le premier son).
 */
export const DEFAULT_TTS_MODEL = "eleven_v4_turbo";

/**
 * Le modèle de langage de l'agent (STANDARD_LLM pour en changer sans toucher
 * au code, puis resynchroniser). gpt-6-luna depuis le 11/11/2026 : remplaçant
 * officiel de gpt-4.1-mini, coupé par OpenAI le 14/01/2027. Au banc de rejeu
 * (scripts/standard-replay, trois passes), aucune commande perdue par sa faute,
 * mais la boisson ou le dessert rarement proposés ; gpt-5.6-terra, vingt fois
 * plus cher au token, n'a pas fait mieux sur deux passes.
 */
export const DEFAULT_STANDARD_LLM = "gpt-6-luna";

/** Les modèles OpenAI à raisonnement qui acceptent l'effort « none » (gpt-5.1
 * et suivants, gpt-6…). Au téléphone, pas de raisonnement : il retarde chaque
 * réponse, et OpenAI refuse les outils avec un autre effort en Chat Completions. */
export function llmReasoningEffort(llm: string): "none" | undefined {
  return /^gpt-(5\.\d|[6-9])/.test(llm) ? "none" : undefined;
}

/** Le format ElevenLabs d'une propriété de schéma d'outil. */
function toElevenLabsProp(p: ToolParam): Record<string, unknown> {
  if (p.source === "conversation_id") return { type: "string", dynamic_variable: "system__conversation_id" };
  if (p.source === "pizzeria_id") return { type: "string", dynamic_variable: "pizzeria_id" };
  // ElevenLabs exige une description NON VIDE sur chaque propriété, éléments de tableau compris.
  const base: Record<string, unknown> = { type: p.type, description: p.description || "Valeur" };
  if (p.enum) base.enum = p.enum;
  if (p.type === "array" && p.items) base.items = toElevenLabsProp(p.items);
  if (p.type === "object" && p.properties) {
    base.properties = Object.fromEntries(Object.entries(p.properties).map(([k, v]) => [k, toElevenLabsProp(v)]));
    base.required = p.required ?? [];
  }
  return base;
}

export function toolConfigFor(def: StandardToolDef, env: Pick<SyncEnv, "baseUrl">, secretId: string): Record<string, unknown> {
  return {
    type: "webhook",
    name: def.name,
    description: def.description,
    response_timeout_secs: def.timeoutSecs,
    // Pas de « un instant, je vérifie » : nos outils répondent vite. Sauf la commande, où l'agent
    // dit un mot (« Je récapitule. », « Parfait ! ») pendant l'aller-retour au lieu de laisser un blanc.
    pre_tool_speech: def.preSpeech ?? "off",
    api_schema: {
      url: `${env.baseUrl.replace(/\/$/, "")}/api/standard/tools/${def.name}`,
      method: "POST",
      // Le header ngrok est inerte en prod ; en local il évite la page d'avertissement du tunnel gratuit.
      request_headers: { Authorization: { secret_id: secretId }, "ngrok-skip-browser-warning": "true" },
      request_body_schema: {
        type: "object",
        description: `Arguments de ${def.name}`,
        properties: Object.fromEntries(Object.entries(def.params).map(([k, v]) => [k, toElevenLabsProp(v)])),
        required: [...def.required, "conversation_id", "pizzeria_id"],
      },
    },
  };
}

export function buildToolConfigs(env: Pick<SyncEnv, "baseUrl">, secretId: string): Record<string, unknown>[] {
  return STANDARD_TOOLS.map((t) => toolConfigFor(t, env, secretId));
}

const FALLBACK_PROMPT = `Tu es le répondeur de {{pizzeria_name}}. Le standard est momentanément indisponible : dis-le poliment, propose de rappeler dans quelques minutes, n'enregistre rien, ne réponds à aucune autre question, puis raccroche avec end_call.`;
const FALLBACK_FIRST = `Bonjour, {{pizzeria_name}}. Notre standard est momentanément indisponible, merci de rappeler dans quelques minutes.`;

/**
 * Ce que l'agent dit quand AUCUN appel ne l'a configuré : le repli (« standard
 * indisponible »), ou — en mode test, depuis le tableau de bord ElevenLabs
 * où le webhook d'initiation ne joue pas — le prompt complet d'une pizzeria.
 */
export type AgentDefaults = { prompt: string; firstMessage: string; voiceId: string; dynamicVariables: Record<string, string> };

/** L'agent partagé : tout ce qui ne dépend pas de la pizzeria — le reste est écrasé à chaque appel. */
export function buildAgentPatch(env: SyncEnv, toolIds: string[], defaults?: AgentDefaults): Record<string, unknown> {
  return {
    name: env.agentName,
    conversation_config: {
      agent: {
        language: "fr",
        first_message: defaults?.firstMessage ?? FALLBACK_FIRST,
        prompt: {
          prompt: defaults?.prompt ?? FALLBACK_PROMPT,
          llm: env.llm,
          reasoning_effort: llmReasoningEffort(env.llm),
          temperature: 0.2,
          tool_ids: toolIds,
          built_in_tools: { end_call: { name: "end_call", description: "Termine l'appel une fois l'au revoir dit." } },
        },
        dynamic_variables: { dynamic_variable_placeholders: { ...DYNAMIC_VARIABLE_DEFAULTS, ...(defaults?.dynamicVariables ?? {}) } },
      },
      // Débit laissé à 1,0 : c'est le naturel de la voix qui a été reproché, pas sa lenteur.
      tts: { voice_id: defaults?.voiceId ?? env.defaultVoiceId, model_id: env.ttsModel || DEFAULT_TTS_MODEL, speed: 1 },
      // - speculative_turn : la réponse se prépare pendant le silence du client, avant la certitude
      //   qu'il a fini — moins d'attente perçue.
      // - retranscribe_on_turn_timeout : un « oui » très court, dit sur la fin de la phrase de l'agent,
      //   peut échapper à la détection de voix ; à l'échéance, l'audio accumulé est retranscrit au
      //   lieu d'être pris pour un silence (deuxième appel réel : sept secondes de blanc, puis
      //   « Êtes-vous toujours là ? »).
      // - turn_timeout 5 s : assez pour hésiter devant la carte, pas assez pour croire la ligne coupée.
      turn: { turn_timeout: 5, silence_end_call_timeout: 20, speculative_turn: true, retranscribe_on_turn_timeout: true },
      conversation: { max_duration_seconds: 480 },
    },
    platform_settings: {
      // Sans ça, le résumé d'appel affiché au pizzaiolo sort en anglais.
      summary_language: "fr",
      overrides: {
        enable_conversation_initiation_client_data_from_webhook: true,
        conversation_config_override: {
          agent: { prompt: { prompt: true }, first_message: true, language: true },
          tts: { voice_id: true },
          asr: { keywords: true },
        },
      },
      privacy: { record_voice: false, retention_days: 30, delete_audio: true, delete_transcript_and_pii: true },
      call_limits: { daily_limit: 300, agent_concurrency_limit: 5 },
    },
  };
}
