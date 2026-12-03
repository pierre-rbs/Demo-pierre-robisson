import "server-only";
/**
 * Forneria — synchroniser l'agent partagé ElevenLabs avec le code.
 *
 * Le contrat des outils et la config de l'agent vivent dans le dépôt
 * (tools.ts, elevenlabs.ts) ; ElevenLabs n'en garde qu'une copie. Cette
 * synchro, idempotente, la remet d'aplomb : le secret des webhooks, les cinq
 * outils (créés ou mis à jour par leur nom), l'agent lui-même (prompt de
 * repli, overrides autorisés, variables déclarées, outils rattachés), puis
 * les réglages du workspace (webhook d'initiation, webhook post-appel).
 * Un agent par environnement : ELEVENLABS_AGENT_ID diffère entre local et
 * prod, et l'URL de base des webhooks aussi (tunnel en local).
 *
 * Sans ELEVENLABS_AGENT_ID, la synchro CRÉE l'agent et rend son id, à poser
 * dans l'environnement avant la synchro suivante. Avec
 * STANDARD_TEST_PIZZERIA_ID (local seulement), l'agent reçoit par défaut le
 * prompt complet de cette pizzeria : le bouton « Test » du tableau de bord
 * ElevenLabs — où le webhook d'initiation ne joue pas — parle alors comme un
 * vrai appel, outils compris.
 *
 * Déclenchée par le bouton admin de la page Standard, ou par
 * `curl -X POST <base>/api/platform/standard/sync -H "Authorization: Bearer $CRON_SECRET"`.
 */
import { createServiceClient } from "@/lib/supabase/service";
import { loadStandardContext } from "./context";
import { DEFAULT_STANDARD_LLM, buildAgentPatch, buildInitiationData, buildToolConfigs, type AgentDefaults } from "./elevenlabs";
import { elevenLabsApi } from "./elevenlabs-api";
import { DEFAULT_STANDARD_VOICE } from "./voices";

export type SyncReport = { ok: boolean; lines: string[] };

const SECRET_NAME = "forneria-standard";

export function webhookBaseUrl(): string {
  return (process.env.STANDARD_WEBHOOK_BASE_URL || process.env.NEXT_PUBLIC_SITE_URL || "").replace(/\/$/, "");
}

export async function syncStandardAgent(): Promise<SyncReport> {
  const lines: string[] = [];
  let agentId = process.env.ELEVENLABS_AGENT_ID || null;
  const secretValue = process.env.STANDARD_WEBHOOK_SECRET;
  const baseUrl = webhookBaseUrl();
  if (!process.env.ELEVENLABS_API_KEY || !secretValue || !baseUrl) {
    return { ok: false, lines: ["Variables manquantes : ELEVENLABS_API_KEY, STANDARD_WEBHOOK_SECRET et NEXT_PUBLIC_SITE_URL (ou STANDARD_WEBHOOK_BASE_URL) sont requises."] };
  }

  // Mode test : l'agent parle comme cette pizzeria même sans webhook d'initiation.
  let defaults: AgentDefaults | undefined;
  const testPizzeriaId = process.env.STANDARD_TEST_PIZZERIA_ID;
  if (testPizzeriaId) {
    const ctx = await loadStandardContext(createServiceClient(), testPizzeriaId);
    if (!ctx) return { ok: false, lines: [`STANDARD_TEST_PIZZERIA_ID : pizzeria ${testPizzeriaId} introuvable.`] };
    const init = buildInitiationData(ctx, new Date());
    defaults = {
      prompt: init.conversation_config_override.agent.prompt.prompt,
      firstMessage: init.conversation_config_override.agent.first_message,
      voiceId: init.conversation_config_override.tts.voice_id,
      dynamicVariables: init.dynamic_variables,
    };
    lines.push(`Mode test : l'agent parle par défaut comme ${ctx.config.name} (${ctx.config.slug}) — à retirer avant la prod.`);
  }

  // 1. Le secret que les outils et le webhook d'initiation envoient en Authorization.
  const secrets = await elevenLabsApi.listSecrets();
  if (!secrets.ok) return { ok: false, lines: [secrets.error] };
  let secretId = secrets.data.secrets?.find((s) => s.name === SECRET_NAME)?.secret_id ?? null;
  if (secretId) lines.push(`Secret « ${SECRET_NAME} » : déjà présent (${secretId}) — sa valeur n'est pas relue : si STANDARD_WEBHOOK_SECRET a changé, supprime-le dans l'UI et relance.`);
  else {
    const created = await elevenLabsApi.createSecret(SECRET_NAME, `Bearer ${secretValue}`);
    if (!created.ok) return { ok: false, lines: [...lines, created.error] };
    secretId = created.data.secret_id;
    lines.push(`Secret « ${SECRET_NAME} » créé (${secretId}).`);
  }

  // 2. Les outils, par nom.
  const existing = await elevenLabsApi.listTools();
  if (!existing.ok) return { ok: false, lines: [...lines, existing.error] };
  const byName = new Map((existing.data.tools ?? []).map((t) => [t.tool_config?.name, t.id]));
  const toolIds: string[] = [];
  for (const cfg of buildToolConfigs({ baseUrl }, secretId)) {
    const name = String(cfg.name);
    const known = byName.get(name);
    const res = known ? await elevenLabsApi.updateTool(known, cfg) : await elevenLabsApi.createTool(cfg);
    if (!res.ok) return { ok: false, lines: [...lines, res.error] };
    toolIds.push(known ?? res.data.id);
    lines.push(`Outil ${name} : ${known ? "mis à jour" : "créé"} (${known ?? res.data.id}).`);
  }

  // 3. L'agent partagé — créé s'il n'existe pas encore.
  const patch = buildAgentPatch(
    {
      baseUrl,
      llm: process.env.STANDARD_LLM || DEFAULT_STANDARD_LLM,
      // Le libellé suit l'URL des webhooks, pas la machine qui lance la synchro :
      // lancée depuis un poste vers forneria.fr, elle configure bien l'agent de prod.
      agentName: `Forneria — standard (${/forneria\.fr/.test(baseUrl) ? "prod" : process.env.VERCEL_ENV || "local"})`,
      defaultVoiceId: DEFAULT_STANDARD_VOICE.voiceId,
      ttsModel: process.env.STANDARD_TTS_MODEL || undefined,
    },
    toolIds,
    defaults,
  );
  if (agentId) {
    const agent = await elevenLabsApi.updateAgent(agentId, patch);
    if (!agent.ok) return { ok: false, lines: [...lines, agent.error] };
    lines.push(`Agent ${agentId} mis à jour (${toolIds.length} outils, overrides et variables déclarés).`);
  } else {
    const created = await elevenLabsApi.createAgent(patch);
    if (!created.ok) return { ok: false, lines: [...lines, created.error] };
    agentId = created.data.agent_id;
    lines.push(`Agent CRÉÉ : ${agentId} — pose ELEVENLABS_AGENT_ID=${agentId} dans l'environnement (sinon la prochaine synchro en créera un autre).`);
  }

  // 4. Le workspace : d'où ElevenLabs nous appelle.
  const settings: Record<string, unknown> = {
    conversation_initiation_client_data_webhook: {
      url: `${baseUrl}/api/standard/initiation`,
      request_headers: { Authorization: { secret_id: secretId }, "ngrok-skip-browser-warning": "true" },
    },
  };
  if (process.env.ELEVENLABS_POST_CALL_WEBHOOK_ID) settings.webhooks = { post_call_webhook_id: process.env.ELEVENLABS_POST_CALL_WEBHOOK_ID, events: ["transcript", "call_initiation_failure"] };
  const updated = await elevenLabsApi.updateSettings(settings);
  if (!updated.ok) return { ok: false, lines: [...lines, updated.error] };
  lines.push(`Webhook d'initiation → ${baseUrl}/api/standard/initiation${process.env.ELEVENLABS_POST_CALL_WEBHOOK_ID ? ", webhook post-appel rattaché" : " (ELEVENLABS_POST_CALL_WEBHOOK_ID absent : crée le webhook post-appel dans l'UI, puis relance)"}.`);
  return { ok: true, lines };
}
