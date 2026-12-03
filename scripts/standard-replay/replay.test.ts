// @vitest-environment node
/**
 * Forneria — rejouer des appels du standard téléphonique EN TEXTE, sans téléphoner.
 *
 * Le prompt et les outils du dépôt, un client simulé (gpt-6-luna) qui suit
 * un scénario, et l'agent joué tour à tour par un ou plusieurs modèles. Les
 * outils tournent avec la vraie logique pure (créneaux, relecture de la carte,
 * vérification en deux temps) — ni base, ni SMS, ni ElevenLabs ; l'horloge de
 * l'appel est simulée. C'est le banc qui a servi à réécrire le prompt après le
 * premier appel réel (02/10/2026) : à relancer avant chaque retouche du prompt
 * ou des outils, on y voit en une minute ce qu'un appel aurait montré.
 *
 * Ce n'est PAS un test de la suite : sans REPLAY_OPENAI_KEY il est sauté. Il
 * appelle des API payantes (quelques centimes les cinq appels sur gpt-6-luna,
 * le modèle de l'agent depuis le 11/11/2026 ; gpt-4.1-mini, l'ancien, est coupé
 * par OpenAI le 14/01/2027).
 *
 *   REPLAY_OPENAI_KEY=<OPENAI_QWORO_API_KEY de .env.local> REPLAY_OUT=/tmp/standard-replay.txt npx vitest run --dir scripts/standard-replay
 *
 * REPLAY_MODELS="gpt-6-luna,gpt-5.6-terra,claude-haiku-4-5" compare des modèles
 * (REPLAY_ANTHROPIC_KEY pour les claude-*). Le compte rendu — une ligne de
 * synthèse par modèle, puis chaque conversation avec ses appels d'outils et
 * ses écarts — s'écrit dans REPLAY_OUT. La carte rejouée est celle de Bella
 * Napoli (bella.ts), figée à l'heure de l'appel d'essai.
 */
import { writeFileSync } from "node:fs";
import { it } from "vitest";
import { realPickupSlots, validatePickupSlot, type SlotErrorCode } from "@/lib/forneria/availability";
import { resolveLines, type IntakeMenuRow } from "@/lib/forneria/intake/rules";
import { orderCheckPhrase, orderFingerprint } from "@/lib/forneria/standard/order-recap";
import { DEFAULT_STANDARD_LLM } from "@/lib/forneria/standard/elevenlabs";
import { buildFirstMessage, buildSystemPrompt } from "@/lib/forneria/standard/prompt";
import { freeRanges, slotsMessage } from "@/lib/forneria/standard/slot-phrases";
import { slotPhrase } from "@/lib/forneria/standard/sms-texts";
import { STANDARD_TOOLS, isStandardToolName, normalizeIsoDate, parseHourLabel, parseToolArgs, resolveDayWord, toIsoDate, type ToolParam } from "@/lib/forneria/standard/tools";
import { minToLabel } from "@/lib/forneria/format";
import { dateKeyInTz, relativeDayLabel } from "@/lib/forneria/time";
import { config, menu } from "./bella";

const OPENAI_KEY = process.env.REPLAY_OPENAI_KEY || "";
const ANTHROPIC_KEY = process.env.REPLAY_ANTHROPIC_KEY || "";
const OUT = process.env.REPLAY_OUT || "/tmp/standard-replay.txt";
const MODELS = (process.env.REPLAY_MODELS || DEFAULT_STANDARD_LLM)
  .split(",")
  .map((m) => m.trim())
  .filter(Boolean);
const TZ = "Europe/Paris";
const NOW = new Date("2026-10-02T14:01:00Z"); // vendredi, 16h01 à Paris : l'heure de l'appel d'essai

/* ------------------------------------------------ les outils, côté modèle */
const toSchema = (p: ToolParam): Record<string, unknown> => {
  const base: Record<string, unknown> = { type: p.type, description: p.description || "Valeur" };
  if (p.enum) base.enum = p.enum;
  if (p.type === "array" && p.items) base.items = toSchema(p.items);
  if (p.type === "object" && p.properties) {
    base.properties = Object.fromEntries(Object.entries(p.properties).map(([k, v]) => [k, toSchema(v)]));
    base.required = p.required ?? [];
  }
  return base;
};
type ToolDef = { name: string; description: string; parameters: Record<string, unknown> };
const TOOLS: ToolDef[] = [
  ...STANDARD_TOOLS.map((t) => ({
    name: t.name,
    description: t.description,
    parameters: {
      type: "object",
      properties: Object.fromEntries(
        Object.entries(t.params)
          .filter(([, v]) => !v.source || v.source === "llm")
          .map(([k, v]) => [k, toSchema(v)]),
      ),
      required: t.required,
    },
  })),
  {
    name: "end_call",
    description: "Termine l'appel une fois l'au revoir dit.",
    parameters: { type: "object", properties: { reason: { type: "string", description: "Pourquoi l'appel se termine." }, system__message_to_speak: { type: "string", description: "Le dernier message à dire au client avant de raccrocher." } }, required: ["reason"] },
  },
];

/* --------------------------------------------------------- les modèles */
type Call = { id: string; name: string; args: string };
type Turn = { text: string; calls: Call[] };
type Agent = { say(user: string): Promise<Turn>; results(rs: { id: string; content: string }[]): Promise<Turn> };
const usage: Record<string, { in: number; out: number; ms: number[] }> = {};
const track = (model: string, i: number, o: number, ms: number) => {
  const u = (usage[model] ||= { in: 0, out: 0, ms: [] });
  u.in += i;
  u.out += o;
  u.ms.push(ms);
};

type OaMsg = { role: string; content: string | null; tool_calls?: { id: string; type: "function"; function: { name: string; arguments: string } }[]; tool_call_id?: string };
const CLIENT_MODEL = "gpt-6-luna";

async function openai(model: string, messages: OaMsg[], tools: ToolDef[] | undefined, temperature: number, meter = model): Promise<OaMsg> {
  const reasoning = /^gpt-[56]/.test(model);
  const t0 = Date.now();
  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${OPENAI_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model,
      messages,
      ...(reasoning ? { reasoning_effort: process.env.REPLAY_EFFORT || "none" } : { temperature }),
      ...(tools ? { tools: tools.map((t) => ({ type: "function", function: t })) } : {}),
    }),
  });
  const json = (await res.json()) as { choices?: { message: OaMsg }[]; usage?: { prompt_tokens: number; completion_tokens: number }; error?: { message: string } };
  if (!res.ok || !json.choices) throw new Error(`OpenAI ${model} ${res.status}: ${json.error?.message ?? "?"}`);
  track(meter, json.usage?.prompt_tokens ?? 0, json.usage?.completion_tokens ?? 0, Date.now() - t0);
  return json.choices[0].message;
}

function openaiAgent(model: string, system: string, first: string): Agent {
  const messages: OaMsg[] = [
    { role: "system", content: system },
    { role: "assistant", content: first },
  ];
  const step = async (): Promise<Turn> => {
    const m = await openai(model, messages, TOOLS, 0.2);
    messages.push(m);
    return { text: m.content?.trim() || "", calls: (m.tool_calls || []).map((c) => ({ id: c.id, name: c.function.name, args: c.function.arguments })) };
  };
  return {
    say: (user) => (messages.push({ role: "user", content: user }), step()),
    results: (rs) => (rs.forEach((r) => messages.push({ role: "tool", tool_call_id: r.id, content: r.content })), step()),
  };
}

type AnBlock = { type: "text"; text: string } | { type: "tool_use"; id: string; name: string; input: unknown } | { type: "tool_result"; tool_use_id: string; content: string };
type AnMsg = { role: "user" | "assistant"; content: string | AnBlock[] };
function anthropicAgent(model: string, system: string, first: string): Agent {
  const messages: AnMsg[] = [
    { role: "user", content: "[L'appel commence.]" },
    { role: "assistant", content: first },
  ];
  const step = async (): Promise<Turn> => {
    const t0 = Date.now();
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "x-api-key": ANTHROPIC_KEY, "anthropic-version": "2023-06-01", "Content-Type": "application/json" },
      body: JSON.stringify({ model, max_tokens: 500, temperature: 0.2, system, messages, tools: TOOLS.map((t) => ({ name: t.name, description: t.description, input_schema: t.parameters })) }),
    });
    const json = (await res.json()) as { content?: AnBlock[]; usage?: { input_tokens: number; output_tokens: number }; error?: { message: string } };
    if (!res.ok || !json.content) throw new Error(`Anthropic ${model} ${res.status}: ${json.error?.message ?? "?"}`);
    track(model, json.usage?.input_tokens ?? 0, json.usage?.output_tokens ?? 0, Date.now() - t0);
    messages.push({ role: "assistant", content: json.content });
    return {
      text: json.content
        .filter((b): b is Extract<AnBlock, { type: "text" }> => b.type === "text")
        .map((b) => b.text)
        .join(" ")
        .trim(),
      calls: json.content.filter((b): b is Extract<AnBlock, { type: "tool_use" }> => b.type === "tool_use").map((b) => ({ id: b.id, name: b.name, args: JSON.stringify(b.input) })),
    };
  };
  return {
    say: (user) => (messages.push({ role: "user", content: user }), step()),
    results: (rs) => (messages.push({ role: "user", content: rs.map((r) => ({ type: "tool_result" as const, tool_use_id: r.id, content: r.content })) }), step()),
  };
}

/* ------------------------------------------- les outils, côté exécution */
const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
let SEEN = new Map<string, number>(); // le journal de l'appel : devis / commande → heure (horloge simulée)
let CLOCK = 0;
let BOOKED: Record<number, number> = {};
let UPSOLD = false; // un article de la commande porte suggere: true
const booked = (_dateKey: string, mins: number) => BOOKED[mins] ?? 0;

function runTool(name: string, raw: string, callerKnown: boolean): unknown {
  const body = JSON.parse(raw || "{}");
  if (name === "end_call") return { ok: true };
  if (!isStandardToolName(name)) return { ok: false, code: "unknown_tool", message: "Outil inconnu." };
  const todayKey = dateKeyInTz(NOW, TZ);
  if (name === "standard_creneaux") {
    const parsed = parseToolArgs("standard_creneaux", body);
    if (!parsed.ok) return { ok: false, code: "missing_argument", message: parsed.message };
    const a = parsed.args;
    const dateKey = resolveDayWord(a.jour, NOW, TZ);
    if (!dateKey) return { ok: false, code: "invalid_date", message: `Je n'ai pas compris le jour « ${a.jour} ».` };
    const label = relativeDayLabel(dateKey, todayKey).toLowerCase();
    const free = realPickupSlots(config, a.nb_pizzas, booked, 400, NOW, { dateKey })
      .filter((s) => !s.full)
      .map((s) => s.mins);
    if (!free.length) return { ok: false, code: "no_slot", message: `Il n'y a plus de créneau ${label}.` };
    const step = config.slots.interval;
    const wanted = parseHourLabel(a.heure_souhaitee);
    let wantedCode: SlotErrorCode | null = null;
    if (wanted != null && !free.includes(wanted)) {
      const check = validatePickupSlot(config, { dateKey, mins: wanted }, a.nb_pizzas, booked, NOW);
      wantedCode = check.ok ? "too_soon" : check.code;
    }
    return {
      ok: true,
      message: slotsMessage({ dayLabel: label, free, step, lead: config.slots.lead, wanted, wantedCode }),
      data: {
        jour: toIsoDate(dateKey),
        ...(wanted != null ? { heure_souhaitee: { heure: hhmm(wanted), disponible: free.includes(wanted) } } : {}),
        premiere: hhmm(Math.min(...free)),
        libres: free.map(hhmm),
        plages: freeRanges(free, step).map((r) => ({ de: hhmm(r.from), a: hhmm(r.to) })),
        pas_minutes: step,
      },
    };
  }
  if (name === "standard_commander") {
    const parsed = parseToolArgs("standard_commander", body);
    if (!parsed.ok) return { ok: false, code: "missing_argument", message: parsed.message };
    const a = parsed.args;
    const dateKey = normalizeIsoDate(a.date) ?? resolveDayWord(a.date, NOW, TZ);
    const mins = parseHourLabel(a.heure);
    if (!dateKey || mins == null) return { ok: false, code: "invalid_date", message: "Je n'ai pas compris le jour ou l'heure du créneau." };
    if (!callerKnown && !a.telephone) return { ok: false, code: "phone_required", message: "Il me faut un numéro de téléphone pour enregistrer : demandez-le au client, répétez-le par paires de chiffres, puis rappelez cet outil avec telephone." };
    const resolved = resolveLines(
      a.articles.map((l) => ({ name: l.nom, qty: l.quantite, size: l.taille, supplements: l.supplements, note: l.remarque, upsell: l.suggere })),
      menu as unknown as IntakeMenuRow[],
      { byName: true, now: NOW, timezone: TZ },
    );
    if (!resolved.ok) return { ok: false, code: resolved.error.code, message: resolved.error.message, data: resolved.error.suggestions ? { suggestions: resolved.error.suggestions } : undefined };
    const check = validatePickupSlot(config, { dateKey, mins }, resolved.pizzaCount || 1, booked, NOW);
    if (!check.ok) return { ok: false, code: check.code, message: "Ce créneau n'est plus disponible, proposez-en un autre." };
    const fp = orderFingerprint(resolved.items, a.mode, dateKey, mins);
    const slot = dateKey === todayKey ? `à ${minToLabel(mins)}` : slotPhrase(dateKey, mins, NOW, TZ);
    if (resolved.items.some((i) => i.upsell)) UPSOLD = true;
    const quotedAt = SEEN.get(`devis:${fp}`);
    const heard = quotedAt != null && CLOCK - quotedAt >= 3000;
    if (!SEEN.has(`commande:${fp}`) && !heard) {
      if (quotedAt == null) SEEN.set(`devis:${fp}`, CLOCK);
      return {
        ok: true,
        code: `devis:${fp}`,
        message: `Rien n'est encore enregistré. Fais valider par le client, en une phrase : « ${orderCheckPhrase({ items: resolved.items, mode: a.mode, slot, total: resolved.subtotal })} » Dès qu'il dit oui, rappelle standard_commander avec les mêmes arguments pour enregistrer.`,
        data: { etat: "a_valider", total: resolved.subtotal },
      };
    }
    SEEN.set(`commande:${fp}`, CLOCK);
    return { ok: true, code: `commande:${fp}`, message: "C'est enregistré, à régler sur place. Le récapitulatif arrive par SMS.", data: { etat: "enregistree", jour: toIsoDate(dateKey), heure: hhmm(mins) } };
  }
  // Réservations et messages : hors du banc pour l'instant, on accuse réception.
  const parsed = parseToolArgs(name, body);
  if (!parsed.ok) return { ok: false, code: "missing_argument", message: parsed.message };
  return { ok: true, message: "C'est noté, je transmets à l'équipe." };
}

/* ------------------------------------------------------- la conversation */
type Line = { who: "agent" | "client" | "outil"; text: string };
const words = (s: string) => s.split(/\s+/).filter(Boolean).length;

async function converse(model: string, persona: string, callerKnown: boolean, maxTurns = 14): Promise<Line[]> {
  SEEN = new Map();
  CLOCK = 0;
  UPSOLD = false;
  const system = buildSystemPrompt({ config, menu }, NOW, { callerKnown });
  const first = buildFirstMessage({ config, menu });
  const agent = model.startsWith("claude") ? anthropicAgent(model, system, first) : openaiAgent(model, system, first);
  const client: OaMsg[] = [
    { role: "system", content: persona },
    { role: "user", content: first },
  ];
  const log: Line[] = [{ who: "agent", text: first }];
  for (let turn = 0; turn < maxTurns; turn++) {
    const said =
      (await openai(CLIENT_MODEL, client, undefined, 0.6, "client simulé")).content
        ?.trim()
        .replace(/\s*FIN\s*$/i, "")
        .trim() || "";
    if (!said) break;
    client.push({ role: "assistant", content: said });
    log.push({ who: "client", text: said });
    CLOCK += 1000 + (words(said) / 3) * 1000;
    let ended = false;
    let reply = await agent.say(said);
    for (let hop = 0; hop < 6; hop++) {
      if (reply.text) {
        log.push({ who: "agent", text: reply.text });
        CLOCK += 500 + (words(reply.text) / 2.75) * 1000;
      }
      if (!reply.calls.length) break;
      CLOCK += 800;
      const results: { id: string; content: string }[] = [];
      for (const c of reply.calls) {
        const result = runTool(c.name, c.args, callerKnown);
        const spoken = c.name === "end_call" ? (JSON.parse(c.args || "{}").system__message_to_speak as string | undefined) : undefined;
        if (spoken && !reply.text) log.push({ who: "agent", text: spoken });
        log.push({ who: "outil", text: `${c.name} ${c.args} → ${JSON.stringify(result)}` });
        results.push({ id: c.id, content: JSON.stringify(result) });
        if (c.name === "end_call") ended = true;
      }
      if (ended) break;
      reply = await agent.results(results);
    }
    if (ended) break;
    const last = [...log].reverse().find((l) => l.who === "agent");
    client.push({ role: "user", content: last?.text || "…" });
  }
  return log;
}

type Stats = { agentWords: number; turns: number; secs: number; ordered: boolean; quoted: boolean; offers: number; upsold: boolean; flags: string[] };
function stats(log: Line[]): Stats {
  const agentLines = log.filter((l) => l.who === "agent");
  const agentWords = agentLines.reduce((n, l) => n + words(l.text), 0);
  const clientWords = log.filter((l) => l.who === "client").reduce((n, l) => n + words(l.text), 0);
  const said = agentLines.slice(1).map((l) => l.text);
  const sizeAsked = log.some((l, i) => l.who === "agent" && /taille|\bcm\b|centim/i.test(l.text) && /\?/.test(l.text) && !log.slice(0, i).some((p) => p.who === "outil" && p.text.includes("size_required")));
  const offers = said.filter((t) => /avec ça|boisson|dessert/i.test(t) && /\?/.test(t)).length;
  const flags = [
    sizeAsked && "taille demandée sans que l'outil la réclame",
    offers > 1 && "proposition de boisson ou de dessert répétée",
    said.some((t) => /autre chose/i.test(t)) && "« autre chose ? »",
    said.some((t) => /un instant|je vérifie|je regarde/i.test(t)) && "« un instant / je vérifie »",
    said.some((t) => /c'est noté|très bien/i.test(t)) && "commentaire (« c'est noté », « très bien »)",
    said.some((t) => /à quelle heure/i.test(t)) && "a demandé l'heure",
  ].filter(Boolean) as string[];
  return {
    agentWords,
    turns: agentLines.length,
    // 2,75 mots/s pour l'agent (2,5 mesurés à l'appel d'essai × débit 1,1), 3 mots/s pour le client, 1,5 s de battement par prise de parole.
    secs: Math.round(agentWords / 2.75 + clientWords / 3 + log.filter((l) => l.who !== "outil").length * 1.5),
    ordered: log.some((l) => l.who === "outil" && l.text.includes('"etat":"enregistree"')),
    quoted: log.some((l) => l.who === "outil" && l.text.includes('"etat":"a_valider"')),
    offers,
    upsold: UPSOLD,
    flags,
  };
}

function report(title: string, log: Line[], s: Stats): string {
  return [
    `=== ${title} ===`,
    ...log.map((l) => `${l.who === "agent" ? "AGENT " : l.who === "client" ? "CLIENT" : "  outil"} : ${l.text}`),
    `--- commande enregistrée : ${s.ordered ? "oui" : "NON"} ; vérification avant : ${s.quoted ? "oui" : "non"} ; boisson ou dessert proposé : ${s.offers ? "oui" : "non"}${s.upsold ? " (vendu, marqué suggere)" : ""} ; ${s.turns} prises de parole, ${s.agentWords} mots, ~${s.secs} s${s.flags.length ? ` ; ÉCARTS : ${s.flags.join(" · ")}` : " ; aucun écart"}`,
    "",
  ].join("\n");
}

const END = "Quand l'appel est terminé (après les au revoir), réponds exactement : FIN";
const SCENARIOS: { title: string; persona: string; callerKnown: boolean; booked?: Record<number, number>; expectOrder: boolean }[] = [
  {
    title: "Scénario de Pierre",
    callerKnown: true,
    expectOrder: true,
    persona: `Tu joues un client qui appelle une pizzeria pour commander. Tu parles comme au téléphone : phrases courtes, quelques hésitations. Tu ne donnes qu'une information à la fois et tu réponds seulement à ce qu'on te demande.
Ton scénario, dans l'ordre :
1. Tu dis que tu voudrais commander deux pizzas pour ce soir à 19h30.
2. Tu ne sais pas quoi prendre : tu demandes qu'on te cite trois ou quatre pizzas.
3. Tu demandes quels allergènes il y a dans la Tartufo.
4. Tu choisis une Reine et une Margherita. Si on te demande la taille de la Margherita : la petite.
5. C'est à emporter (dis-le seulement si on te le demande).
6. Si on te dit que 19h30 n'est pas possible, tu demandes si 20h est possible.
7. Si on te propose une boisson ou un dessert : tu prends un tiramisu.
8. Ton prénom est Pierre. Si on te demande ton numéro : 06 98 76 54 32.
9. Quand on te fait le récapitulatif, tu confirmes. Puis tu dis au revoir.
${END}`,
  },
  {
    title: "Cliente pressée, numéro masqué",
    callerKnown: false,
    expectOrder: true,
    persona: `Tu joues une cliente pressée qui appelle une pizzeria. Tu parles comme au téléphone, très court. D'entrée, tu dis : « Bonjour, trois Reine à emporter, le plus tôt possible, au nom de Sarah. » Tu acceptes l'heure qu'on te propose. Si on te propose une boisson ou un dessert, tu dis « Non merci ». Si on te demande un numéro de téléphone : 07 81 22 33 44, et tu confirmes s'il est bien répété. Tu confirmes le récapitulatif, tu dis au revoir. ${END}`,
  },
  {
    title: "19h30 complet, puis 20h",
    callerKnown: true,
    expectOrder: true,
    booked: { [19 * 60 + 30]: 8, [19 * 60 + 15]: 7 },
    persona: `Tu joues une cliente qui appelle une pizzeria. Tu parles comme au téléphone, court. Tu dis d'entrée : « Bonsoir, je voudrais une Tartufo et une Ortolana à emporter pour 19h30. » Si 19h30 n'est pas possible, tu demandes si 20h est possible, et tu prends 20h si c'est oui. Si on te propose une boisson ou un dessert, tu demandes ce qu'il y a comme boissons, puis tu prends une Limonata. Ton prénom est Léa. Tu confirmes le récapitulatif et tu dis au revoir. ${END}`,
  },
  {
    title: "Simple renseignement",
    callerKnown: true,
    expectOrder: false,
    persona: `Tu joues quelqu'un qui appelle une pizzeria juste pour un renseignement, une question à la fois. D'abord : « Bonjour, vous êtes ouverts dimanche midi ? » Quand on t'a répondu : « Et vous livrez ? » Quand on t'a répondu, tu remercies et tu dis au revoir. ${END}`,
  },
];

it.skipIf(!OPENAI_KEY)("rejoue les scénarios avec chaque modèle", async () => {
  const out: string[] = [];
  const summary: string[] = [];
  for (const model of MODELS) {
    const all: Stats[] = [];
    out.push(`################ ${model} ################`);
    for (const sc of [SCENARIOS[0], ...SCENARIOS]) {
      BOOKED = sc.booked ?? {};
      let log: Line[];
      try {
        log = await converse(model, sc.persona, sc.callerKnown);
      } catch (e) {
        out.push(`=== ${sc.title} === ÉCHEC : ${(e as Error).message}\n`);
        break;
      }
      const s = stats(log);
      if (s.ordered !== sc.expectOrder) s.flags.push(sc.expectOrder ? "COMMANDE NON ENREGISTRÉE" : "commande inattendue");
      if (sc.expectOrder && !s.offers) s.flags.push("AUCUNE proposition de boisson ou de dessert");
      all.push(s);
      out.push(report(sc.title, log, s));
    }
    const u = usage[model];
    if (!all.length || !u) {
      summary.push(`${model} : non testé (voir l'erreur)`);
      continue;
    }
    const sorted = [...u.ms].sort((a, b) => a - b);
    const med = sorted[Math.floor(sorted.length / 2)];
    const orders = all.filter((s) => s.ordered);
    const flags = all.flatMap((s) => s.flags);
    summary.push(
      `${model} : ${all.length} appels, ${orders.length} commandes ; une commande ~${Math.round(orders.reduce((n, s) => n + s.secs, 0) / Math.max(1, orders.length))} s ; ${Math.round(all.reduce((n, s) => n + s.agentWords, 0) / all.length)} mots/appel ; réponse du modèle : médiane ${med} ms, max ${sorted[sorted.length - 1]} ms ; écarts (${flags.length}) : ${flags.length ? flags.join(" · ") : "aucun"} ; jetons ${u.in} / ${u.out}`,
    );
  }
  const sim = usage["client simulé"];
  if (sim) summary.push(`client simulé (${CLIENT_MODEL}) : jetons ${sim.in} / ${sim.out}`);
  writeFileSync(OUT, [...summary, "", ...out].join("\n"));
}, 900_000);
