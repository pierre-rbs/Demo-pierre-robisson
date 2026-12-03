/**
 * Forneria — POST /api/dashboard/assistant : un message du pizzaiolo à
 * l'assistant, la réponse en flux NDJSON (texte au fil de l'eau, lignes
 * d'état, cartes Valider / Annuler, boutons « Y aller »).
 *
 * Contrôles, dans l'ordre, AVANT tout appel au modèle : origine de la requête,
 * assistant branché, compte et pizzeria active, abonnement (les actions
 * existantes ne vérifient pas le mur), budget du mois, débit horaire, puis le
 * verrou du tour. Le tour se termine même si l'onglet se ferme (after()) : un
 * téléphone qui revient au premier plan retrouve la réponse.
 */
import Anthropic from "@anthropic-ai/sdk";
import { after } from "next/server";
import sharp from "sharp";
import type { Json } from "@/types/supabase";
import { getPostHogClient } from "@/lib/posthog-server";
import { createServiceClient } from "@/lib/supabase/service";
import { getActivePizzeriaRow } from "@/lib/forneria/active-pizzeria";
import { claudeTurnCostEur, type ClaudeUsage } from "@/lib/forneria/api-pricing";
import { openingPastille } from "@/lib/forneria/availability";
import { activeClosure, closureLabel } from "@/lib/forneria/closures";
import { CUISINE_META } from "@/lib/forneria/cuisines";
import { mapPizzeria } from "@/lib/forneria/mappers";
import { recordPlatformCost } from "@/lib/forneria/platform-cost";
import { isPlatformAdmin, isPlatformAdminIgnoringView } from "@/lib/forneria/platform-admin";
import { publicBaseUrl } from "@/lib/forneria/public-url";
import { getSubscriptionAccessFor } from "@/lib/forneria/subscription-store";
import { tenantBlock, turnContext, type ResolvedCard } from "@/lib/forneria/assistant/context";
import { ASSISTANT_SYSTEM } from "@/lib/forneria/assistant/knowledge";
import { runAssistantTurn, type LoopResult } from "@/lib/forneria/assistant/loop";
import { assistantConfigured, assistantModel } from "@/lib/forneria/assistant/model";
import { encodeEvent } from "@/lib/forneria/assistant/ndjson";
import { pageLabel } from "@/lib/forneria/assistant/nav-targets";
import { HOURLY_MESSAGE_CAP, budgetExhausted, budgetPauseMessage, monthStart, monthlyCapEur } from "@/lib/forneria/assistant/quota";
import { messagesForReplay, shouldRotate } from "@/lib/forneria/assistant/replay";
import { conversationTurns, createConversation, finishTurn, getConversation, latestConversation, resolvedSince, spendSince, startTurn, turnsSince } from "@/lib/forneria/assistant/store";
import type { AssistantEvent, AssistantPhoto, CardPreview } from "@/lib/forneria/assistant/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

const MAX_MESSAGE_LENGTH = 2000;
const MAX_PHOTOS = 3;

/** Seules les photos envoyées depuis le panneau (bucket public, dossier « assistant ») :
 * le serveur les relit, il ne doit jamais aller chercher une adresse quelconque.
 * Le nom de fichier doit être celui que donne uploadImage (horodatage-hasard.ext) :
 * un simple « pas de .. » laissait passer « %2e%2e », que fetch lit comme « .. ». */
const ASSISTANT_PHOTO_NAME = /^\d+-\d+\.(?:png|jpe?g|webp)$/;
function isAssistantPhotoUrl(url: unknown): url is string {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, "");
  const prefix = `${base}/storage/v1/object/public/pizzeria-media/assistant/`;
  return typeof url === "string" && !!base && url.startsWith(prefix) && ASSISTANT_PHOTO_NAME.test(url.slice(prefix.length));
}

/** La photo, réduite en JPEG pour le modèle (il n'a pas besoin de la pleine résolution). */
async function imageBlock(url: string): Promise<Anthropic.Beta.Messages.BetaImageBlockParam | null> {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const input = Buffer.from(await res.arrayBuffer());
    const jpeg = await sharp(input).rotate().resize({ width: 1024, height: 1024, fit: "inside", withoutEnlargement: true }).jpeg({ quality: 75 }).toBuffer();
    return { type: "image", source: { type: "base64", media_type: "image/jpeg", data: jpeg.toString("base64") } };
  } catch (e) {
    console.error("[assistant] photo illisible", e);
    return null;
  }
}

type MessageParam = Anthropic.Beta.Messages.BetaMessageParam;

/** Réponse d'une ligne, sans appel au modèle (budget, verrou, assistant coupé…). */
function noticeResponse(kind: "budget" | "busy" | "disabled" | "limit", message: string, status = 200): Response {
  const body = encodeEvent({ type: "notice", kind, message }) + encodeEvent({ type: "done" });
  return new Response(body, { status, headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store" } });
}

function friendlyError(e: unknown): string {
  if (e instanceof Anthropic.RateLimitError) return "Je suis très demandé en ce moment : réessaie dans un instant.";
  if (e instanceof Anthropic.AuthenticationError) return "L'assistant est indisponible pour le moment. Pierre est prévenu.";
  if (e instanceof Anthropic.APIConnectionError) return "Je n'arrive pas à répondre pour l'instant : réessaie dans un instant.";
  return "Je n'ai pas pu répondre, réessaie dans un instant.";
}

export async function POST(req: Request) {
  // Requête du même site seulement (le chat agit avec le cookie de session).
  const origin = req.headers.get("origin");
  const host = req.headers.get("x-forwarded-host") || req.headers.get("host");
  if (origin && host && new URL(origin).host !== host) return new Response("Origine refusée", { status: 403 });

  const body = (await req.json().catch(() => null)) as { message?: unknown; photos?: unknown; pathname?: unknown; search?: unknown; conversationId?: unknown; newConversation?: unknown } | null;
  const photoUrls = Array.isArray(body?.photos) ? body.photos.filter(isAssistantPhotoUrl).slice(0, MAX_PHOTOS) : [];
  const typed = typeof body?.message === "string" ? body.message.trim() : "";
  const text = typed || (photoUrls.length > 1 ? "Voici des photos." : photoUrls.length ? "Voici une photo." : "");
  if (!text) return new Response("Message vide", { status: 400 });
  if (text.length > MAX_MESSAGE_LENGTH) return noticeResponse("limit", `Ton message est un peu long : ${MAX_MESSAGE_LENGTH} caractères au plus. Découpe-le en deux ?`);

  if (!assistantConfigured()) return noticeResponse("disabled", "L'assistant est en pause pour le moment. Pierre répond à tes questions en attendant.");

  const active = await getActivePizzeriaRow();
  if (!active) return new Response("Non autorisé", { status: 401 });
  const config = mapPizzeria(active.row);
  const pizzeriaId = active.row.id;

  const { access } = await getSubscriptionAccessFor(pizzeriaId, !!active.row.is_demo);
  if (access.locked) return noticeResponse("disabled", "Ton accès est en pause : règle ton abonnement pour retrouver l'assistant.");

  const now = new Date();
  const svc = createServiceClient();
  // Admin plateforme : ses tours sortent du budget de la pizzeria. Déguisé en
  // pizzaiolo (captures, démo), l'assistant lui parle comme à un pizzaiolo.
  const [isAdmin, adminView] = await Promise.all([isPlatformAdminIgnoringView(), isPlatformAdmin()]);
  if (!isAdmin) {
    const spent = await spendSince(svc, pizzeriaId, monthStart(now));
    if (budgetExhausted(spent, monthlyCapEur())) return noticeResponse("budget", budgetPauseMessage(now));
  }
  if ((await turnsSince(svc, pizzeriaId, new Date(now.getTime() - 60 * 60 * 1000))) >= HOURLY_MESSAGE_CAP) {
    return noticeResponse("limit", "On a beaucoup échangé cette dernière heure : je reprends dans un moment.");
  }

  // La conversation : celle demandée par le panneau, sinon la plus récente ;
  // une nouvelle si elle a tourné (inactivité, autre pizzeria, trop longue).
  const model = assistantModel();
  const timezone = config.timezone || "Europe/Paris";
  const requested = typeof body?.conversationId === "string" ? await getConversation(svc, body.conversationId) : null;
  let conv = requested && requested.user_id === active.userId && requested.pizzeria_id === pizzeriaId ? requested : await latestConversation(svc, active.userId, pizzeriaId);
  let priorTurns = conv ? await conversationTurns(svc, conv.id) : [];
  const rotate =
    !conv ||
    body?.newConversation === true ||
    shouldRotate({ now, lastTurnAt: conv.last_turn_at, turnCount: priorTurns.length, conversationPizzeriaId: conv.pizzeria_id, activePizzeriaId: pizzeriaId, conversationModel: conv.model, model });
  if (rotate) {
    conv = await createConversation(svc, {
      pizzeriaId,
      userId: active.userId,
      model,
      tenantBlock: tenantBlock({
        pizzeriaName: config.name,
        cuisineLabel: CUISINE_META[config.cuisine]?.label ?? "Restaurant",
        siteUrl: publicBaseUrl({ slug: active.row.slug, custom_domain: active.row.custom_domain, domain_status: active.row.domain_status }).replace(/^https?:\/\//, ""),
        published: config.published !== false,
        userName: active.membership.displayName,
        role: active.membership.role,
        sections: active.membership.sections,
        isAdmin: adminView,
        standardEnabled: config.standardEnabled,
      }),
    });
    priorTurns = [];
  }
  const conversation = conv!;

  // Ce qui s'est passé depuis le message précédent : les cartes validées ou annulées.
  const previous = priorTurns.at(-1);
  const resolved: ResolvedCard[] = previous
    ? (await resolvedSince(svc, conversation.id, previous.created_at)).map((a) => ({
        title: ((a.preview ?? {}) as unknown as CardPreview).title ?? a.kind,
        status: a.status as ResolvedCard["status"],
        message: ((a.result ?? null) as { message?: string } | null)?.message ?? null,
      }))
    : [];

  const pathname = typeof body?.pathname === "string" ? body.pathname.slice(0, 200) : "/dashboard";
  const search = typeof body?.search === "string" ? body.search.slice(0, 200) : "";
  const page = pageLabel(pathname, search);

  // Les photos sont numérotées sur toute la conversation : « Photo 3 » reste la même.
  const photoMap = new Map<number, string>();
  for (const t of priorTurns) for (const ph of ((t.photos ?? []) as unknown as AssistantPhoto[])) photoMap.set(ph.n, ph.url);
  const firstN = Math.max(0, ...photoMap.keys()) + 1;
  const newPhotos: AssistantPhoto[] = photoUrls.map((url, i) => ({ n: firstN + i, url }));
  for (const ph of newPhotos) photoMap.set(ph.n, ph.url);

  const started = await startTurn(svc, { conversationId: conversation.id, pizzeriaId, userId: active.userId, userText: text, page, photos: newPhotos as unknown as Json, byAdmin: isAdmin });
  if (!started.ok) return noticeResponse("busy", "Je te réponds encore sur ton message précédent : une seconde.");
  const turn = started.turn;

  // Dans le fuseau de la pizzeria (le serveur tourne en UTC) : ouverte ou non, et quand elle rouvre.
  const closure = activeClosure(config, now);
  const pastille = openingPastille(config, now);
  const openStatus = config.forceClosed
    ? "fermée (fermeture exceptionnelle active, sans date de fin)"
    : closure
      ? `fermée (fermeture programmée ${closureLabel(closure)})`
      : pastille?.open
        ? `ouverte (${pastille.text.toLowerCase()})`
        : `fermée en ce moment (${pastille ? pastille.text.toLowerCase() : "aucun horaire d'ouverture"})`;
  const images = await Promise.all(newPhotos.map(async (ph) => ({ ph, block: await imageBlock(ph.url) })));
  const userMessage: MessageParam = {
    role: "user",
    content: [
      { type: "text", text: turnContext({ now, timezone, page, openStatus, resolved, photos: newPhotos.map((p) => p.n) }) },
      ...images.flatMap(({ ph, block }) => (block ? [{ type: "text" as const, text: `Photo ${ph.n} :` }, block] : [{ type: "text" as const, text: `(Photo ${ph.n} illisible.)` }])),
      { type: "text", text },
    ],
  };
  const history = messagesForReplay(priorTurns.map((t) => ({ messages: (t.messages ?? []) as unknown as MessageParam[] })));

  const encoder = new TextEncoder();
  const sink: { controller: ReadableStreamDefaultController<Uint8Array> | null; closed: boolean } = { controller: null, closed: false };
  const emit = (event: AssistantEvent) => {
    if (sink.closed || !sink.controller) return;
    try {
      sink.controller.enqueue(encoder.encode(encodeEvent(event)));
    } catch {
      sink.closed = true; // onglet fermé : la suite du tour continue sans écouteur
    }
  };
  const stream = new ReadableStream<Uint8Array>({
    start(c) {
      sink.controller = c;
    },
    cancel() {
      sink.closed = true;
    },
  });

  const progress: NonNullable<Parameters<typeof runAssistantTurn>[0]["progress"]> = { appended: [], display: [], usages: [] };
  const work = (async () => {
    emit({ type: "turn", conversationId: conversation.id, turnId: turn.id, seq: turn.seq });
    let result: LoopResult | null = null;
    let error: string | null = null;
    const startedAt = Date.now();
    try {
      const client = new Anthropic({ apiKey: process.env.ANTHROPIC_QWORO_API_KEY, timeout: 90_000, maxRetries: 1 });
      result = await runAssistantTurn({
        client,
        model,
        system: [
          // Cache 5 min, pas 1 h : l'écriture 1 h coûte 2× l'entrée (5 min : 1,25×)
          // et ne se rembourse que si quelqu'un relit le préfixe entre 5 et 60 min
          // plus tard. Au trafic actuel, presque chaque conversation part à froid —
          // le 24/09, cette écriture faisait 71 % d'un message à 0,27 €. Entre deux
          // messages d'une conversation, 5 min suffisent (chaque relecture relance
          // le délai). Repasser à 1 h quand plusieurs pizzerias s'en servent dans
          // la même heure : le préfixe est commun à toutes.
          { type: "text", text: ASSISTANT_SYSTEM, cache_control: { type: "ephemeral" } },
          { type: "text", text: conversation.tenant_block },
        ],
        history,
        userMessage,
        env: {
          svc,
          userId: active.userId,
          pizzeriaId,
          slug: active.row.slug,
          cuisine: config.cuisine,
          config,
          access: { role: active.membership.role, sections: active.membership.sections },
          now,
          timezone,
          conversationId: conversation.id,
          turnId: turn.id,
          photos: photoMap,
        },
        emit,
        progress,
      });
    } catch (e) {
      console.error("[assistant] tour en échec", e);
      error = friendlyError(e);
      emit({ type: "error", message: error });
    } finally {
      const appended = result?.appended ?? (progress.appended.length ? progress.appended : [userMessage]);
      const display = result?.display ?? progress.display;
      const usages = result?.usages ?? progress.usages;
      const cost = claudeTurnCostEur(usages as { model: string; usage: ClaudeUsage | null }[]);
      await finishTurn(svc, turn.id, {
        status: error ? "error" : (result?.status ?? "done"),
        messages: appended as unknown as Json,
        display: display as unknown as Json,
        usage: { calls: usages } as unknown as Json,
        costEur: cost,
        error,
      });
      await recordPlatformCost(svc, {
        provider: "anthropic",
        kind: "dashboard-assistant",
        amountEur: cost,
        pizzeriaId,
        detail: { model, calls: usages.length, conversation_id: conversation.id, turn_id: turn.id, by_admin: isAdmin },
      });
      try {
        const posthog = getPostHogClient();
        posthog.capture({
          distinctId: active.userId,
          event: "assistant_turn_completed",
          properties: { pizzeria_id: pizzeriaId, page, ok: !error, calls: usages.length, cards: display.filter((d) => d.type === "card").length, cost_eur: cost, duration_ms: Date.now() - startedAt },
        });
        await posthog.flush();
      } catch (e) {
        console.error("[assistant] PostHog", e);
      }
      emit({ type: "done" });
      if (!sink.closed && sink.controller) {
        sink.closed = true;
        sink.controller.close();
      }
    }
  })();
  // Le tour va au bout même si le panneau se ferme : la plateforme attend `work`.
  after(() => work);

  return new Response(stream, {
    headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store, no-transform", "X-Accel-Buffering": "no" },
  });
}
