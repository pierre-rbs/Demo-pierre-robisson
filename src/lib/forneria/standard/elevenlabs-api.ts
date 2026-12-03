import "server-only";
/**
 * Forneria — le client HTTP ElevenLabs Agents, en fetch brut (posture du
 * dépôt : jamais de SDK fournisseur). Chaque appel rend { ok, data } ou
 * { ok: false, status, error } — rien ne lève, l'appelant décide.
 *
 * Endpoints (vérifiés le 22/09/2026) :
 *  - POST   /v1/convai/phone-numbers              import d'un numéro Twilio
 *  - PATCH  /v1/convai/phone-numbers/{id}         rattacher un agent
 *  - DELETE /v1/convai/phone-numbers/{id}
 *  - POST   /v1/convai/twilio/outbound-call       appel sortant (test)
 *  - GET/POST/PATCH /v1/convai/tools              les outils webhook
 *  - PATCH  /v1/convai/agents/{id}                l'agent partagé
 *  - GET/PATCH /v1/convai/settings                webhook d'initiation, post-appel
 *  - GET/POST /v1/convai/secrets                  le secret des headers d'outils
 */
import type { InitiationData } from "./elevenlabs";

const BASE = "https://api.elevenlabs.io";

export type ApiResult<T> = { ok: true; data: T } | { ok: false; status: number; error: string };

export function elevenLabsConfigured(): boolean {
  return !!(process.env.ELEVENLABS_API_KEY && process.env.ELEVENLABS_AGENT_ID);
}

async function call<T>(method: "GET" | "POST" | "PATCH" | "DELETE", path: string, body?: unknown): Promise<ApiResult<T>> {
  const key = process.env.ELEVENLABS_API_KEY;
  if (!key) return { ok: false, status: 0, error: "ELEVENLABS_API_KEY manquante" };
  try {
    const res = await fetch(`${BASE}${path}`, {
      method,
      headers: { "xi-api-key": key, ...(body !== undefined ? { "Content-Type": "application/json" } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(20_000),
    });
    const text = await res.text();
    let data: unknown = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = text;
    }
    if (!res.ok) {
      const detail = data && typeof data === "object" && "detail" in data ? JSON.stringify((data as { detail: unknown }).detail) : text.slice(0, 300);
      return { ok: false, status: res.status, error: `ElevenLabs ${method} ${path} → ${res.status} ${detail}` };
    }
    return { ok: true, data: data as T };
  } catch (e) {
    return { ok: false, status: 0, error: e instanceof Error ? e.message : "ElevenLabs injoignable" };
  }
}

export const elevenLabsApi = {
  importTwilioNumber(input: { phoneNumber: string; label: string; twilioSid: string; twilioToken: string; agentId: string }) {
    return call<{ phone_number_id: string }>("POST", "/v1/convai/phone-numbers", {
      phone_number: input.phoneNumber,
      label: input.label,
      sid: input.twilioSid,
      token: input.twilioToken,
      provider: "twilio",
      agent_id: input.agentId,
      // Les 09 français n'ont que la voix : sans ce drapeau (actif par défaut), ElevenLabs
      // tente de brancher les SMS entrants sur un numéro qui n'en reçoit pas.
      enable_sms: false,
    });
  },
  assignNumberToAgent(phoneNumberId: string, agentId: string) {
    return call<unknown>("PATCH", `/v1/convai/phone-numbers/${encodeURIComponent(phoneNumberId)}`, { agent_id: agentId });
  },
  deleteNumber(phoneNumberId: string) {
    return call<unknown>("DELETE", `/v1/convai/phone-numbers/${encodeURIComponent(phoneNumberId)}`);
  },
  startOutboundCall(input: { agentId: string; agentPhoneNumberId: string; toNumber: string; initiation: InitiationData }) {
    return call<{ success: boolean; message?: string; conversation_id: string | null; callSid: string | null }>("POST", "/v1/convai/twilio/outbound-call", {
      agent_id: input.agentId,
      agent_phone_number_id: input.agentPhoneNumberId,
      to_number: input.toNumber,
      conversation_initiation_client_data: { dynamic_variables: input.initiation.dynamic_variables, conversation_config_override: input.initiation.conversation_config_override },
    });
  },
  listTools() {
    return call<{ tools: { id: string; tool_config: { name: string } }[] }>("GET", "/v1/convai/tools");
  },
  createTool(toolConfig: Record<string, unknown>) {
    return call<{ id: string }>("POST", "/v1/convai/tools", { tool_config: toolConfig });
  },
  updateTool(id: string, toolConfig: Record<string, unknown>) {
    return call<{ id: string }>("PATCH", `/v1/convai/tools/${encodeURIComponent(id)}`, { tool_config: toolConfig });
  },
  updateAgent(agentId: string, patch: Record<string, unknown>) {
    return call<{ agent_id: string }>("PATCH", `/v1/convai/agents/${encodeURIComponent(agentId)}`, patch);
  },
  createAgent(patch: Record<string, unknown>) {
    return call<{ agent_id: string }>("POST", "/v1/convai/agents/create", patch);
  },
  getSettings() {
    return call<Record<string, unknown>>("GET", "/v1/convai/settings");
  },
  updateSettings(patch: Record<string, unknown>) {
    return call<Record<string, unknown>>("PATCH", "/v1/convai/settings", patch);
  },
  listSecrets() {
    return call<{ secrets: { secret_id: string; name: string }[] }>("GET", "/v1/convai/secrets");
  },
  createSecret(name: string, value: string) {
    return call<{ secret_id: string; name: string }>("POST", "/v1/convai/secrets", { type: "new", name, value });
  },
};
