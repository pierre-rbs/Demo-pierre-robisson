import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { DEFAULT_CONFIG } from "../defaults";
import type { MenuItem, PizzeriaConfig } from "../types";
import { buildAgentPatch, buildInitiationData, buildToolConfigs, llmReasoningEffort, parseInitiationRequest, parsePostCallEvent, unavailableInitiationData, verifyBearer, verifyElevenLabsSignature } from "./elevenlabs";
import { STANDARD_TOOLS } from "./tools";

describe("verifyBearer", () => {
  it("accepte le bon jeton, refuse le reste", () => {
    expect(verifyBearer("Bearer s3cret", "s3cret")).toBe(true);
    expect(verifyBearer("bearer s3cret", "s3cret")).toBe(true);
    expect(verifyBearer("Bearer s3cre", "s3cret")).toBe(false);
    expect(verifyBearer("s3cret", "s3cret")).toBe(false);
    expect(verifyBearer(null, "s3cret")).toBe(false);
    expect(verifyBearer("Bearer x", "")).toBe(false);
  });
});

describe("verifyElevenLabsSignature", () => {
  const secret = "test_secret";
  const payload = '{"type":"post_call_transcription"}';
  const nowMs = 1_758_600_000_000;
  const t = String(Math.floor(nowMs / 1000) - 60);
  const sig = createHmac("sha256", secret).update(`${t}.${payload}`).digest("hex");
  it("valide un vecteur signé, y compris avec plusieurs v0 (rotation)", () => {
    expect(verifyElevenLabsSignature({ secret, header: `t=${t},v0=${sig}`, payload, nowMs })).toBe(true);
    expect(verifyElevenLabsSignature({ secret, header: `t=${t},v0=deadbeef,v0=${sig}`, payload, nowMs })).toBe(true);
  });
  it("refuse un corps altéré, un mauvais secret, un header absent ou mal formé", () => {
    expect(verifyElevenLabsSignature({ secret, header: `t=${t},v0=${sig}`, payload: payload + " ", nowMs })).toBe(false);
    expect(verifyElevenLabsSignature({ secret: "autre", header: `t=${t},v0=${sig}`, payload, nowMs })).toBe(false);
    expect(verifyElevenLabsSignature({ secret, header: null, payload, nowMs })).toBe(false);
    expect(verifyElevenLabsSignature({ secret, header: `v0=${sig}`, payload, nowMs })).toBe(false);
  });
  it("refuse un horodatage trop vieux (31 min) ou dans le futur", () => {
    const old = String(Math.floor(nowMs / 1000) - 31 * 60);
    const oldSig = createHmac("sha256", secret).update(`${old}.${payload}`).digest("hex");
    expect(verifyElevenLabsSignature({ secret, header: `t=${old},v0=${oldSig}`, payload, nowMs })).toBe(false);
    const future = String(Math.floor(nowMs / 1000) + 600);
    const futureSig = createHmac("sha256", secret).update(`${future}.${payload}`).digest("hex");
    expect(verifyElevenLabsSignature({ secret, header: `t=${future},v0=${futureSig}`, payload, nowMs })).toBe(false);
  });
});

describe("parseInitiationRequest", () => {
  it("lit les cinq champs, null quand ils manquent", () => {
    expect(parseInitiationRequest({ caller_id: "+33612345678", agent_id: "ag", called_number: "+33900000001", call_sid: "CA1", conversation_id: "conv" })).toEqual({ callerId: "+33612345678", agentId: "ag", calledNumber: "+33900000001", callSid: "CA1", conversationId: "conv" });
    expect(parseInitiationRequest(null)).toEqual({ callerId: null, agentId: null, calledNumber: null, callSid: null, conversationId: null });
  });
});

describe("parsePostCallEvent", () => {
  const sample = {
    type: "post_call_transcription",
    event_timestamp: 1758600000,
    data: {
      agent_id: "agent_x",
      conversation_id: "conv_1",
      status: "done",
      transcript: [
        { role: "agent", message: "Bonjour", time_in_call_secs: 0 },
        { role: "user", message: "Deux margherita", time_in_call_secs: 3 },
        { role: "user", message: "   ", time_in_call_secs: 5 },
      ],
      metadata: { start_time_unix_secs: 1758599800, call_duration_secs: 95.4, cost: 760, termination_reason: "" },
      analysis: { transcript_summary: "Commande de deux Margherita.", call_successful: "success" },
      conversation_initiation_client_data: { dynamic_variables: { pizzeria_id: "p1" } },
    },
  };
  it("rend un CallReport indépendant du fournisseur", () => {
    const ev = parsePostCallEvent(sample);
    expect(ev.kind).toBe("transcription");
    if (ev.kind !== "transcription") return;
    expect(ev.report).toEqual({
      conversationId: "conv_1",
      status: "done",
      transcript: [
        { role: "agent", text: "Bonjour", t: 0 },
        { role: "user", text: "Deux margherita", t: 3 },
      ],
      summary: "Commande de deux Margherita.",
      durationS: 95,
      costCredits: 760,
      endedReason: null,
      startedAt: new Date(1758599800 * 1000),
      pizzeriaId: "p1",
    });
  });
  it("reconnaît un échec d'initiation et ignore le reste", () => {
    expect(parsePostCallEvent({ type: "call_initiation_failure", data: { conversation_id: "c", agent_id: "a", reason: "busy" } })).toEqual({ kind: "initiation_failure", conversationId: "c", agentId: "a", reason: "busy" });
    expect(parsePostCallEvent({ type: "post_call_audio", data: {} })).toEqual({ kind: "ignored", type: "post_call_audio" });
    expect(parsePostCallEvent("rien")).toEqual({ kind: "ignored", type: "?" });
  });
});

describe("buildInitiationData", () => {
  const item = (over: Partial<MenuItem>): MenuItem => ({ id: "x", name: "X", type: "pizza", ingredients: "", price: 10, dispo: true, ...over });
  const config: PizzeriaConfig = { ...DEFAULT_CONFIG, id: "p1", slug: "bella", name: "Bella Napoli", standardVoice: "lucie", standardOrderValidation: true, timezone: "Europe/Paris" };
  const menu = [item({ id: "m1", name: "Margherita" }), item({ id: "m2", name: "Diavola", dispo: false })];
  const now = new Date(Date.UTC(2026, 8, 22, 17, 5));
  it("rend toutes les variables déclarées, le prompt, la voix et les mots-clés", () => {
    const d = buildInitiationData({ config, menu }, now);
    expect(d.type).toBe("conversation_initiation_client_data");
    expect(d.dynamic_variables).toEqual({ pizzeria_id: "p1", pizzeria_name: "Bella Napoli", persona_name: "Lucie", validation_mode: "1" });
    expect(d.conversation_config_override.agent.language).toBe("fr");
    expect(d.conversation_config_override.agent.prompt.prompt).toContain("Tu es Lucie");
    expect(d.conversation_config_override.agent.first_message).toContain("Lucie, l'assistante vocale automatique");
    expect(d.conversation_config_override.tts.voice_id.length).toBeGreaterThan(5);
    expect(d.conversation_config_override.asr?.keywords).toEqual(["Margherita", "Diavola"]);
  });
  it("le numéro de l'appelant décide si l'agent demande un numéro", () => {
    const prompt = (callerId?: string | null, over: Partial<PizzeriaConfig> = {}) => buildInitiationData({ config: { ...config, ...over }, menu }, now, { callerId }).conversation_config_override.agent.prompt.prompt;
    expect(prompt("+33612345678")).toContain("Tu connais déjà le numéro du client");
    // Masqué, absent, ou la ligne de la pizzeria elle-même (renvoi d'appel) : il faut le demander.
    for (const p of [prompt("anonymous"), prompt(null), prompt(), prompt("+33442000000", { phone: "04 42 00 00 00" }), prompt("+33973900000", { standardNumber: "+33973900000" })]) {
      expect(p).toContain("Le numéro du client est masqué");
      expect(p).not.toContain("Tu connais déjà le numéro du client");
    }
  });
  it("hors service : une phrase, et l'ordre de raccrocher", () => {
    const d = unavailableInitiationData("cap", "Bella Napoli");
    expect(d.conversation_config_override.agent.first_message).toContain("Bella Napoli ne peut pas prendre d'appel");
    expect(d.conversation_config_override.agent.prompt.prompt).toContain("end_call");
    expect(Object.keys(d.dynamic_variables)).toEqual(["pizzeria_id", "pizzeria_name", "persona_name", "validation_mode"]);
  });
});

describe("synchro de l'agent", () => {
  it("chaque outil pointe sur notre route, porte le secret et les deux variables dynamiques", () => {
    const cfgs = buildToolConfigs({ baseUrl: "https://forneria.fr/" }, "sec_1");
    expect(cfgs).toHaveLength(STANDARD_TOOLS.length);
    for (const c of cfgs) {
      const schema = (c.api_schema as { url: string; request_headers: unknown; request_body_schema: { properties: Record<string, unknown>; required: string[] } });
      expect(schema.url).toBe(`https://forneria.fr/api/standard/tools/${c.name}`);
      expect(schema.request_headers).toEqual({ Authorization: { secret_id: "sec_1" }, "ngrok-skip-browser-warning": "true" });
      expect(schema.request_body_schema.properties.conversation_id).toEqual({ type: "string", dynamic_variable: "system__conversation_id" });
      expect(schema.request_body_schema.properties.pizzeria_id).toEqual({ type: "string", dynamic_variable: "pizzeria_id" });
      expect(schema.request_body_schema.required).toContain("conversation_id");
      // Pas de « un instant, je vérifie » — sauf la commande, où un mot couvre l'aller-retour.
      expect(c.pre_tool_speech).toBe(c.name === "standard_commander" ? "force" : "off");
    }
    const commander = cfgs.find((c) => c.name === "standard_commander")!;
    const articles = (commander.api_schema as { request_body_schema: { properties: { articles: { type: string; items: { properties: Record<string, unknown>; required: string[] } } } } }).request_body_schema.properties.articles;
    expect(articles.type).toBe("array");
    expect(articles.items.required).toEqual(["nom", "quantite"]);
  });
  it("l'agent partagé autorise les overrides que l'initiation utilise et déclare ses variables", () => {
    const patch = buildAgentPatch({ baseUrl: "https://forneria.fr", llm: "gpt-6-luna", agentName: "Forneria — standard", defaultVoiceId: "v" }, ["t1", "t2"]);
    const withDefaults = buildAgentPatch({ baseUrl: "https://forneria.fr", llm: "gpt-6-luna", agentName: "x", defaultVoiceId: "v" }, [], { prompt: "P", firstMessage: "F", voiceId: "V2", dynamicVariables: { pizzeria_id: "p1" } });
    const cd = withDefaults.conversation_config as { agent: { first_message: string; prompt: { prompt: string }; dynamic_variables: { dynamic_variable_placeholders: Record<string, string> } }; tts: { voice_id: string } };
    expect(cd.agent.first_message).toBe("F");
    expect(cd.agent.prompt.prompt).toBe("P");
    expect(cd.tts.voice_id).toBe("V2");
    expect(cd.agent.dynamic_variables.dynamic_variable_placeholders.pizzeria_id).toBe("p1");
    const ps = patch.platform_settings as { overrides: { enable_conversation_initiation_client_data_from_webhook: boolean; conversation_config_override: { agent: { prompt: { prompt: boolean }; first_message: boolean }; tts: { voice_id: boolean } } }; privacy: { record_voice: boolean } };
    expect(ps.overrides.enable_conversation_initiation_client_data_from_webhook).toBe(true);
    expect(ps.overrides.conversation_config_override.agent.prompt.prompt).toBe(true);
    expect(ps.overrides.conversation_config_override.tts.voice_id).toBe(true);
    expect(ps.privacy.record_voice).toBe(false);
    const cc = patch.conversation_config as { agent: { prompt: { tool_ids: string[]; llm: string; reasoning_effort?: string }; dynamic_variables: { dynamic_variable_placeholders: Record<string, string> } } };
    expect(cc.agent.prompt.tool_ids).toEqual(["t1", "t2"]);
    expect(cc.agent.prompt.llm).toBe("gpt-6-luna");
    expect(cc.agent.prompt.reasoning_effort).toBe("none");
    expect(Object.keys(cc.agent.dynamic_variables.dynamic_variable_placeholders)).toEqual(["pizzeria_id", "pizzeria_name", "persona_name", "validation_mode"]);
  });
  it("l'agent prend la voix v4 Turbo, rattrape un « oui » manqué, et résume les appels en français", () => {
    const env = { baseUrl: "https://forneria.fr", llm: "gpt-6-luna", agentName: "x", defaultVoiceId: "v" };
    const patch = buildAgentPatch(env, []);
    const cc = patch.conversation_config as { tts: { speed: number; model_id: string }; turn: { turn_timeout: number; speculative_turn: boolean; retranscribe_on_turn_timeout: boolean } };
    expect(cc.tts.model_id).toBe("eleven_v4_turbo");
    expect(cc.tts.speed).toBe(1);
    expect(cc.turn).toMatchObject({ turn_timeout: 5, speculative_turn: true, retranscribe_on_turn_timeout: true });
    expect((patch.platform_settings as { summary_language: string }).summary_language).toBe("fr");
    // STANDARD_TTS_MODEL permet de revenir à l'ancien modèle sans toucher au code.
    expect((buildAgentPatch({ ...env, ttsModel: "eleven_flash_v2_5" }, []).conversation_config as { tts: { model_id: string } }).tts.model_id).toBe("eleven_flash_v2_5");
  });
  it("pas de raisonnement au téléphone, sauf pour un modèle qui n'en a pas", () => {
    expect(llmReasoningEffort("gpt-6-luna")).toBe("none");
    expect(llmReasoningEffort("gpt-5.6-terra")).toBe("none");
    expect(llmReasoningEffort("gpt-5.4-mini")).toBe("none");
    expect(llmReasoningEffort("gpt-4.1-mini")).toBeUndefined();
    expect(llmReasoningEffort("gpt-5-mini")).toBeUndefined();
    expect(llmReasoningEffort("claude-haiku-4-5")).toBeUndefined();
  });
  it("le téléphone n'est exigé par aucun outil : c'est celui de l'appelant", () => {
    for (const c of buildToolConfigs({ baseUrl: "https://forneria.fr" }, "sec_1")) {
      expect((c.api_schema as { request_body_schema: { required: string[] } }).request_body_schema.required).not.toContain("telephone");
    }
  });
});
