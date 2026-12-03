"use server";
/**
 * Forneria — écritures de l'espace « Contenu » (planning éditorial Instagram).
 *
 * Ce fichier n'est plus qu'un GATE : la logique d'écriture vit dans
 * ../content-store.ts, partagée avec le serveur MCP (/api/mcp) qui, lui,
 * s'authentifie par jeton et n'a pas de session à présenter. Une seule
 * implémentation des invariants, deux portes d'entrée.
 *
 * Les trois tables content_* n'ont aucune policy RLS : le gate
 * isPlatformAdminEmail est systématique PUIS service role. L'entrée de NAV est
 * masquée pour les tenants, mais le masquage n'est que cosmétique — ne jamais
 * s'y fier, c'est requireAdmin() ci-dessous qui fait foi.
 */
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { disconnectPlatformMeta } from "../platform-meta";
import { isPlatformAdminEmail } from "../platform-admin";
import * as store from "../content-store";
import { listGuidelines, listPostTypes } from "../content";
import { buildAssistantSystem, buildPostContext, type AssistantReply } from "../content-assistant";
import { runContentAssistant, type AssistantTurn } from "../integrations/claude-assistant";
import type { ContentSlide, ContentStatus } from "../content-types";

export type {
  ContentActionResult,
  ContentPostInput,
  ContentPostTypePatch,
  ContentGuidelineInput,
} from "../content-store";

type Result = store.ContentActionResult;

/** user connecté + admin plateforme, sinon null. */
async function requireAdmin() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user && isPlatformAdminEmail(user.email) ? user : null;
}

/* ------------------------------------------------------------- Planning */

export async function upsertPost(input: store.ContentPostInput): Promise<Result> {
  if (!(await requireAdmin())) return { ok: false, error: "Non autorisé." };
  return store.upsertPost(input);
}

export async function deletePost(id: string): Promise<Result> {
  if (!(await requireAdmin())) return { ok: false, error: "Non autorisé." };
  return store.deletePost(id);
}

export async function duplicatePost(id: string, scheduledFor: string): Promise<Result> {
  if (!(await requireAdmin())) return { ok: false, error: "Non autorisé." };
  return store.duplicatePost(id, scheduledFor);
}

export async function generateNextMonth(): Promise<Result & { created?: number; month?: string }> {
  if (!(await requireAdmin())) return { ok: false, error: "Non autorisé." };
  return store.generateNextMonth();
}

/** Changer le seul statut — le geste le plus fréquent du planning. */
export async function setPostStatus(id: string, status: ContentStatus): Promise<Result> {
  if (!(await requireAdmin())) return { ok: false, error: "Non autorisé." };
  return store.setPostStatus(id, status);
}

/* ---------------------------------------------------------- Publication */

export async function schedulePublish(id: string, when: string): Promise<Result> {
  if (!(await requireAdmin())) return { ok: false, error: "Non autorisé." };
  return store.schedulePublish(id, when);
}

export async function cancelPublish(id: string): Promise<Result> {
  if (!(await requireAdmin())) return { ok: false, error: "Non autorisé." };
  return store.cancelPublish(id);
}

/**
 * Retire les publications en ligne et remet le post dans la file pour un
 * nouvel envoi. Destructif et irréversible (likes et commentaires perdus) : le
 * dashboard exige une confirmation avant d'appeler.
 *
 * `igAlreadyRemoved` saute le retrait Instagram, que l'auteur déclare avoir
 * fait à la main — la sortie de secours quand Meta refuse le DELETE.
 */
export async function reschedulePublish(
  id: string,
  when: string,
  opts: { igAlreadyRemoved?: boolean } = {},
): Promise<Result & { igDeleteRefused?: boolean }> {
  if (!(await requireAdmin())) return { ok: false, error: "Non autorisé." };
  return store.reschedulePublish(id, when, opts);
}

/**
 * Délie le compte Meta de Forneria (Page Facebook + Instagram rattaché). Le
 * relier passe par le parcours OAuth (/api/platform/meta/connect) — une action
 * serveur ne peut pas porter une redirection vers Meta.
 */
export async function disconnectForneriaMeta(): Promise<Result> {
  if (!(await requireAdmin())) return { ok: false, error: "Non autorisé." };
  await disconnectPlatformMeta();
  revalidatePath("/dashboard/contenu");
  return { ok: true };
}

/* ------------------------------------------------------- Types de posts */

export async function updatePostType(id: string, patch: store.ContentPostTypePatch): Promise<Result> {
  if (!(await requireAdmin())) return { ok: false, error: "Non autorisé." };
  return store.updatePostType(id, patch);
}

/* -------------------------------------------------------------- Règles */

export async function upsertGuideline(input: store.ContentGuidelineInput): Promise<Result> {
  if (!(await requireAdmin())) return { ok: false, error: "Non autorisé." };
  return store.upsertGuideline(input);
}

export async function deleteGuideline(id: string): Promise<Result> {
  if (!(await requireAdmin())) return { ok: false, error: "Non autorisé." };
  return store.deleteGuideline(id);
}

export async function reorderGuidelines(orderedIds: string[]): Promise<Result> {
  if (!(await requireAdmin())) return { ok: false, error: "Non autorisé." };
  return store.reorderGuidelines(orderedIds);
}

/* ---------------------------------------------------------- Assistant IA */

/**
 * Un tour de conversation avec l'assistant de rédaction. La doctrine (fiche du
 * type, invariants, règles rouges) est relue EN BASE à chaque appel : elle ne
 * transite jamais par le client, qui pourrait la maquiller.
 *
 * L'historique arrive du client à chaque tour — la conversation est éphémère,
 * rien n'est stocké. Aucune écriture sur le post non plus : l'assistant
 * propose, c'est l'auteur qui applique.
 *
 * Reste ici, et pas dans content-store : cet appel n'a de sens que devant
 * quelqu'un. Depuis Claude Desktop, c'est Claude lui-même qui rédige — le MCP
 * ne rappelle pas un modèle par-dessus.
 */
export async function assistPost(input: {
  typeId: string;
  post: { headline: string; caption: string; visualNote: string; slides: ContentSlide[] | null };
  messages: AssistantTurn[];
}): Promise<{ ok: true; reply: AssistantReply } | { ok: false; error: string }> {
  if (!(await requireAdmin())) return { ok: false, error: "Non autorisé." };
  if (!input.messages.length) return { ok: false, error: "Aucun message à envoyer." };

  const [types, guidelines] = await Promise.all([listPostTypes(), listGuidelines()]);
  const type = types.find((t) => t.id === input.typeId);
  if (!type) return { ok: false, error: "Type de post introuvable." };

  // L'état du post est réinjecté en tête de conversation : sans historique
  // persistant, c'est lui qui ancre l'échange sur le texte réellement en cours.
  const messages: AssistantTurn[] = [
    { role: "user", content: `${buildPostContext(input.post)}\n\n---\n\n${input.messages[0].content}` },
    ...input.messages.slice(1),
  ];

  return runContentAssistant({ system: buildAssistantSystem(type, guidelines), messages });
}
