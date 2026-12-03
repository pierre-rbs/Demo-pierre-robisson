import "server-only";
/**
 * Forneria — les appels Anthropic qui préparent un visuel d'article : proposer
 * le SUJET d'une couverture ou d'une image de corps, et RELIRE l'image qu'on
 * s'apprête à refaire.
 *
 * Calqué sur claude-assistant.ts : client instancié DANS la fonction (jamais en
 * singleton de module), timeout explicite, clé absente = dégradation propre, et
 * coût journalisé AVANT le parse — l'appel est facturé même si la sortie est
 * inutilisable.
 *
 * Modèle : claude-haiku-4-5, comme l'assistant de rédaction. Le travail demandé
 * est petit — lire un article et nommer quatre objets, ou lire un schéma et en
 * relever la construction — et il précède un geste qui, lui, coûte cent fois
 * plus (la génération d'image).
 *
 * ⚠ LE SEUL APPEL VISION DU DÉPÔT est ici. Partout ailleurs, les messages
 * Anthropic sont du texte pur ; runBlogSourceAnalysis joint un bloc image en
 * base64. On envoie les octets plutôt qu'une URL, bien que l'URL soit publique :
 * un SVG doit de toute façon être rastérisé chez nous (loadBlogVisionImage),
 * donc le chemin des octets existe déjà et un second régime ne servirait à rien.
 *
 * Le coût part en `blog-cover`, le même kind que l'image : c'est le provider
 * qui distingue les deux lignes (anthropic pour le brief, openai-image pour
 * l'image), et le journal montre ainsi le coût complet d'une couverture sans
 * qu'il faille ajouter un kind — donc sans migration sur
 * platform_cost_kind_check.
 */
import Anthropic from "@anthropic-ai/sdk";
import { createServiceClient } from "@/lib/supabase/service";
import { claudeHaiku45CostEur } from "../api-pricing";
import { recordPlatformCost } from "../platform-cost";
import type { VisionImage } from "../blog-media";
import {
  COVER_BRIEF_SCHEMA,
  COVER_BRIEF_SYSTEM,
  INLINE_BRIEF_SCHEMA,
  INLINE_BRIEF_SYSTEM,
  SOURCE_ANALYSIS_SCHEMA,
  SOURCE_ANALYSIS_SYSTEM,
  buildCoverBriefUser,
  buildInlineBriefUser,
  buildSourceAnalysisUser,
  normalizeDescription,
  normalizeScene,
  type CoverBriefInput,
  type InlineBriefInput,
} from "../blog-image-prompt";

const BRIEF_MODEL = "claude-haiku-4-5";
/** Une phrase et rien d'autre : le plafond borne le coût sans risquer de
 *  tronquer le JSON. */
const BRIEF_MAX_TOKENS = 400;
/** Une construction relevée fait douze puces et des libellés : 400 jetons
 *  couperaient le JSON au milieu, et un JSON coupé est un appel payé pour rien. */
const ANALYSIS_MAX_TOKENS = 1200;

export type BriefResult = { ok: true; scene: string } | { ok: false; error: string };
export type AnalysisResult = { ok: true; description: string } | { ok: false; error: string };

/** La couverture : le brief lit l'article entier. */
export function runBlogCoverBrief(post: CoverBriefInput): Promise<BriefResult> {
  if (!post.title.trim()) return Promise.resolve({ ok: false, error: "Donne d'abord un titre à l'article." });
  return runScene(COVER_BRIEF_SYSTEM, COVER_BRIEF_SCHEMA, buildCoverBriefUser(post));
}

/** Une image du corps inventée de zéro : le brief ne lit que ce qui l'entoure. */
export function runBlogInlineBrief(ctx: InlineBriefInput): Promise<BriefResult> {
  return runScene(INLINE_BRIEF_SYSTEM, INLINE_BRIEF_SCHEMA, buildInlineBriefUser(ctx));
}

/**
 * L'image déjà en place, relue avant d'être refaite. Le voisinage textuel
 * accompagne l'image : elle dit ce qu'elle est, le passage dit pourquoi elle est
 * là — un schéma de flux se décrit autrement selon le paragraphe qu'il sert.
 */
export async function runBlogSourceAnalysis(
  image: VisionImage,
  ctx: InlineBriefInput,
): Promise<AnalysisResult> {
  const res = await runStructured({
    system: SOURCE_ANALYSIS_SYSTEM,
    schema: SOURCE_ANALYSIS_SCHEMA,
    maxTokens: ANALYSIS_MAX_TOKENS,
    step: "analyse",
    content: [
      { type: "image", source: { type: "base64", media_type: image.mediaType, data: image.base64 } },
      { type: "text", text: buildSourceAnalysisUser(ctx) },
    ],
  });
  if (!res.ok) return res;

  const description = normalizeDescription((res.value as { description?: unknown })?.description);
  if (!description) return { ok: false, error: "Rien n'a été relevé sur cette image, réessaie." };
  return { ok: true, description };
}

async function runScene(
  system: string,
  schema: Record<string, unknown>,
  user: string,
): Promise<BriefResult> {
  const res = await runStructured({
    system,
    schema,
    content: user,
    maxTokens: BRIEF_MAX_TOKENS,
    step: "brief",
  });
  if (!res.ok) return res;

  const scene = normalizeScene((res.value as { scene?: unknown })?.scene);
  if (!scene) return { ok: false, error: "Aucun sujet proposé, réessaie." };
  return { ok: true, scene };
}

async function runStructured(opts: {
  system: string;
  schema: Record<string, unknown>;
  content: Anthropic.MessageParam["content"];
  maxTokens: number;
  step: "brief" | "analyse";
}): Promise<{ ok: true; value: unknown } | { ok: false; error: string }> {
  const apiKey = process.env.ANTHROPIC_QWORO_API_KEY;
  if (!apiKey) return { ok: false, error: "Proposition indisponible (clé Anthropic manquante)." };

  const client = new Anthropic({ apiKey, timeout: 60_000 });

  let response;
  try {
    response = await client.messages.create({
      model: BRIEF_MODEL,
      max_tokens: opts.maxTokens,
      system: opts.system,
      messages: [{ role: "user", content: opts.content }],
      output_config: { format: { type: "json_schema", schema: opts.schema } },
    });
  } catch (e) {
    // Rien n'est journalisé : un appel refusé n'est pas facturé.
    if (e instanceof Anthropic.RateLimitError) {
      return { ok: false, error: "Le service est saturé, réessaie dans un instant." };
    }
    if (e instanceof Anthropic.AuthenticationError) {
      return { ok: false, error: "Clé Anthropic refusée — vérifie ANTHROPIC_QWORO_API_KEY." };
    }
    console.error("[blog-image-brief] appel Anthropic échoué", e);
    return { ok: false, error: "La proposition n'a pas abouti, réessaie." };
  }

  await recordPlatformCost(createServiceClient(), {
    provider: "anthropic",
    kind: "blog-cover",
    amountEur: claudeHaiku45CostEur(response.usage),
    detail: { usage: response.usage, model: BRIEF_MODEL, step: opts.step },
  });

  const text = response.content.find((b) => b.type === "text");
  if (!text || text.type !== "text") return { ok: false, error: "Réponse vide, réessaie." };

  try {
    return { ok: true, value: JSON.parse(text.text) };
  } catch {
    return { ok: false, error: "Réponse illisible, réessaie." };
  }
}
