import "server-only";
/**
 * Forneria — le NOYAU d'écriture du blog plateforme.
 *
 * Pourquoi ce module existe : les server actions de actions/blog.ts étaient
 * bâties sur requireAdmin(), qui lit la session dans les cookies. Le serveur
 * MCP (/api/mcp), lui, s'authentifie par jeton : il n'a pas de session à
 * présenter. Séparer LE GATE de L'ÉCRITURE évite deux implémentations qui
 * divergent — les invariants (published_at posé à la première publication et
 * jamais remis à zéro, temps de lecture recalculé, ancien slug revalidé quand
 * l'article est renommé) restent tenus à un seul endroit. Même posture que
 * content-store.ts et prospection-store.ts.
 *
 * Ce module ne vérifie AUCUN droit. Chaque appelant est responsable de son
 * propre gate AVANT d'entrer ici : isPlatformAdminEmail côté actions,
 * vérification du jeton côté MCP. Les tables blog_* n'ont aucune policy RLS —
 * un appel non gardé écrirait sans filet, et les brouillons ne doivent jamais
 * être lisibles du navigateur.
 *
 * revalidatePath reste ici : il fonctionne aussi bien depuis une action que
 * depuis un route handler, et c'est ce qui garde /blog, le sitemap et
 * /dashboard/blog à jour quand Claude écrit depuis Claude Desktop.
 */
import { revalidatePath } from "next/cache";
import { createServiceClient } from "@/lib/supabase/service";
import { slugify } from "./slug";
import { BLOG_CATEGORIES, BLOG_GUIDELINE_SECTIONS, readingTimeMinutes } from "./blog-content";
import { LANDING_PATHS } from "./marketing";
import { PUBLIC_BUCKET } from "./integrations/ai-image-generate";
import { ensureBlogTopic } from "./forum-store";
import { indexBlogArticle, queueForumAi } from "./forum-ai";
import type { BlogGuidelineSection } from "./blog-content";
import type { Database } from "@/types/supabase";

type BlogPostWrite = Omit<Database["public"]["Tables"]["blog_post"]["Insert"], "id" | "created_at" | "updated_at">;

export type BlogActionResult = { ok: true; id?: string } | { ok: false; error: string };

export type BlogPostInput = {
  title: string;
  slug: string;
  description: string;
  contentHtml: string;
  coverImageUrl: string | null;
  coverImageAlt: string;
  category: string;
  tags: string[];
  authorName: string;
  relatedSlugs: string[];
};

export type BlogGuidelineInput = {
  id?: string;
  section: BlogGuidelineSection;
  title: string;
  body: string;
};

const ATTACHMENT_FOLDER = "platform/blog/files";
export const ATTACHMENT_MAX_BYTES = 5 * 1024 * 1024;
export const ATTACHMENT_MIMES = new Set([
  "application/pdf",
  "application/zip",
  "image/jpeg",
  "image/png",
  "image/webp",
]);

const CATEGORY_VALUES = new Set<string>(BLOG_CATEGORIES.map((c) => c.value));

function rand() {
  return Math.random().toString(36).slice(2, 10);
}

export function parseDataUrl(dataUrl: string): { buffer: Buffer; mime: string; ext: string } | null {
  const m = /^data:([^;]+);base64,([\s\S]+)$/.exec(dataUrl);
  if (!m) return null;
  const mime = m[1];
  const buffer = Buffer.from(m[2], "base64");
  const ext = mime.split("/")[1]?.split("+")[0] || "bin";
  return { buffer, mime, ext };
}

/** Champs colonne ← input validé, partagé entre create et update. */
function toRow(input: BlogPostInput): { row: BlogPostWrite } | { error: string } {
  const title = input.title.trim();
  if (!title) return { error: "Le titre est obligatoire." };
  const slug = slugify(input.slug || title);
  if (!slug) return { error: "Le slug est obligatoire." };
  if (!CATEGORY_VALUES.has(input.category)) return { error: "Catégorie inconnue." };
  const tags = [...new Set(input.tags.map((t) => t.trim().toLowerCase()).filter(Boolean))];
  return {
    row: {
      title,
      slug,
      description: input.description.trim(),
      content_html: input.contentHtml,
      cover_image_url: input.coverImageUrl,
      cover_image_alt: input.coverImageAlt.trim(),
      category: input.category,
      tags,
      author_name: input.authorName.trim() || "L'équipe Forneria",
      related_slugs: input.relatedSlugs.filter((s) => s !== slug),
      reading_time_minutes: readingTimeMinutes(input.contentHtml),
    },
  };
}

function revalidateBlog(slugs: (string | null | undefined)[]) {
  revalidatePath("/blog");
  revalidatePath("/blog/feed.xml");
  revalidatePath("/sitemap.xml");
  revalidatePath("/dashboard/blog");
  // Les six pages de catégorie plutôt que celle de l'article : changer la
  // catégorie d'un article vide une page et en remplit une autre, et on ne
  // connaît ici que les slugs.
  for (const category of BLOG_CATEGORIES) revalidatePath(`/blog/categorie/${category.value}`);
  // Les pages de vente affichent les derniers articles : sans ça, leur section
  // blog resterait figée jusqu'à l'échéance de l'ISR (1 h).
  for (const path of LANDING_PATHS) revalidatePath(path);
  for (const slug of new Set(slugs)) {
    if (slug) revalidatePath(`/blog/${slug}`);
  }
}

function isUniqueViolation(error: { code?: string } | null): boolean {
  return error?.code === "23505";
}

/* ------------------------------------------------------------- Articles */

/** Crée un article (toujours en brouillon) et renvoie son id pour rediriger new → [id]. */
export async function createPost(input: BlogPostInput): Promise<BlogActionResult> {
  const parsed = toRow(input);
  if ("error" in parsed) return { ok: false, error: parsed.error };

  const service = createServiceClient();
  const { data, error } = await service.from("blog_post").insert(parsed.row).select("id").single();
  if (error || !data) {
    if (isUniqueViolation(error)) return { ok: false, error: "Ce slug est déjà utilisé par un autre article." };
    return { ok: false, error: error?.message || "Création impossible." };
  }
  revalidateBlog([parsed.row.slug]);
  return { ok: true, id: data.id };
}

export async function updatePost(id: string, input: BlogPostInput): Promise<BlogActionResult> {
  const parsed = toRow(input);
  if ("error" in parsed) return { ok: false, error: parsed.error };

  const service = createServiceClient();
  // Slug d'avant : si l'article est renommé, l'ancienne URL doit être revalidée aussi.
  const { data: before } = await service.from("blog_post").select("slug, status").eq("id", id).maybeSingle();
  if (!before) return { ok: false, error: "Article introuvable." };

  const { error } = await service.from("blog_post").update(parsed.row).eq("id", id);
  if (error) {
    if (isUniqueViolation(error)) return { ok: false, error: "Ce slug est déjà utilisé par un autre article." };
    return { ok: false, error: error.message };
  }
  revalidateBlog([before.slug, parsed.row.slug]);
  // Un article publié qu'on retouche : son vecteur suit (empreinte inchangée = aucun appel).
  if (before.status === "published") queueForumAi(() => indexBlogArticle(id));
  return { ok: true, id };
}

/** Publie/dépublie immédiatement (et annule une éventuelle programmation).
 * published_at est posé à la première publication, jamais reset. */
export async function setPostStatus(id: string, status: "draft" | "published"): Promise<BlogActionResult> {
  const service = createServiceClient();
  const { data: post } = await service.from("blog_post").select("slug, published_at").eq("id", id).maybeSingle();
  if (!post) return { ok: false, error: "Article introuvable." };

  const patch: Database["public"]["Tables"]["blog_post"]["Update"] = { status, scheduled_at: null };
  if (status === "published" && !post.published_at) patch.published_at = new Date().toISOString();
  const { error } = await service.from("blog_post").update(patch).eq("id", id);
  if (error) return { ok: false, error: error.message };
  // Pont forum : un article publié reçoit son fil « Le blog en discussion ».
  // ensureBlogTopic n'échoue jamais ; le try/catch est une ceinture de plus,
  // la publication ne doit pas dépendre du forum.
  if (status === "published") {
    try {
      await ensureBlogTopic(id);
    } catch {
      /* se rattrape depuis /dashboard/forum → Outils → Synchroniser */
    }
    // L'article entre dans l'index du forum (articles proches, comptoir).
    queueForumAi(() => indexBlogArticle(id));
  }
  revalidateBlog([post.slug]);
  return { ok: true };
}

/** Programme la publication : statut 'scheduled', le cron blog-publish bascule
 * en 'published' à l'échéance. Refusé sur un article déjà publié. */
export async function schedulePost(id: string, scheduledAtIso: string): Promise<BlogActionResult> {
  const when = new Date(scheduledAtIso);
  if (Number.isNaN(when.getTime())) return { ok: false, error: "Date invalide." };
  if (when.getTime() <= Date.now()) return { ok: false, error: "La date de publication doit être dans le futur." };

  const service = createServiceClient();
  const { data: post } = await service.from("blog_post").select("slug, status").eq("id", id).maybeSingle();
  if (!post) return { ok: false, error: "Article introuvable." };
  if (post.status === "published") return { ok: false, error: "Cet article est déjà publié." };

  const { error } = await service
    .from("blog_post")
    .update({ status: "scheduled", scheduled_at: when.toISOString() })
    .eq("id", id);
  if (error) return { ok: false, error: error.message };
  revalidatePath("/dashboard/blog");
  return { ok: true };
}

/** Annule une programmation : retour en brouillon. */
export async function cancelSchedule(id: string): Promise<BlogActionResult> {
  const service = createServiceClient();
  const { data: post } = await service.from("blog_post").select("status").eq("id", id).maybeSingle();
  if (!post) return { ok: false, error: "Article introuvable." };
  if (post.status !== "scheduled") return { ok: false, error: "Cet article n'est pas programmé." };

  const { error } = await service.from("blog_post").update({ status: "draft", scheduled_at: null }).eq("id", id);
  if (error) return { ok: false, error: error.message };
  revalidatePath("/dashboard/blog");
  return { ok: true };
}

/** Supprime l'article, ses lignes de PJ (cascade) et leurs fichiers storage. */
export async function deletePost(id: string): Promise<BlogActionResult> {
  const service = createServiceClient();
  const { data: post } = await service.from("blog_post").select("slug").eq("id", id).maybeSingle();
  if (!post) return { ok: false, error: "Article introuvable." };

  const { data: attachments } = await service.from("blog_post_attachment").select("file_name").eq("post_id", id);
  if (attachments?.length) {
    // Best-effort : un fichier orphelin ne doit pas bloquer la suppression.
    await service.storage.from(PUBLIC_BUCKET).remove(attachments.map((a) => a.file_name));
  }
  const { error } = await service.from("blog_post").delete().eq("id", id);
  if (error) return { ok: false, error: error.message };
  revalidateBlog([post.slug]);
  return { ok: true };
}

/** Pose ou retire la couverture sans toucher au reste de l'article — le MCP
 * l'appelle après blog_importer_image, sans avoir à réécrire tout le corps. */
export async function setPostCover(id: string, url: string | null): Promise<BlogActionResult> {
  const service = createServiceClient();
  const { data: post } = await service.from("blog_post").select("slug").eq("id", id).maybeSingle();
  if (!post) return { ok: false, error: "Article introuvable." };

  const { error } = await service.from("blog_post").update({ cover_image_url: url }).eq("id", id);
  if (error) return { ok: false, error: error.message };
  revalidateBlog([post.slug]);
  return { ok: true, id };
}

/* -------------------------------------------------------- Pièces jointes */

/** Le vrai geste : l'appelant a déjà un binaire en mémoire. Le navigateur
 * passe par addAttachment (data-URL), le MCP arrive directement ici. */
export async function addAttachmentFromBuffer(
  postId: string,
  file: { buffer: Buffer; mime: string; displayName: string },
): Promise<BlogActionResult> {
  if (!ATTACHMENT_MIMES.has(file.mime)) return { ok: false, error: "Format non accepté (PDF, zip ou image)." };
  if (file.buffer.length > ATTACHMENT_MAX_BYTES) return { ok: false, error: "Fichier trop lourd (5 Mo max)." };

  const service = createServiceClient();
  const { data: post } = await service.from("blog_post").select("slug").eq("id", postId).maybeSingle();
  if (!post) return { ok: false, error: "Article introuvable." };

  const ext = file.mime.split("/")[1]?.split("+")[0] || "bin";
  const path = `${ATTACHMENT_FOLDER}/${postId}/${rand()}.${ext}`;
  const up = await service.storage.from(PUBLIC_BUCKET).upload(path, file.buffer, {
    contentType: file.mime,
    upsert: false,
  });
  if (up.error) return { ok: false, error: `Envoi du fichier : ${up.error.message}` };

  const { data: last } = await service
    .from("blog_post_attachment")
    .select("sort_order")
    .eq("post_id", postId)
    .order("sort_order", { ascending: false })
    .limit(1)
    .maybeSingle();
  const { error } = await service.from("blog_post_attachment").insert({
    post_id: postId,
    file_url: service.storage.from(PUBLIC_BUCKET).getPublicUrl(path).data.publicUrl,
    file_name: path,
    display_name: file.displayName.trim() || path.split("/").pop() || "Fichier",
    mime_type: file.mime,
    file_size: file.buffer.length,
    sort_order: (last?.sort_order ?? -1) + 1,
  });
  if (error) return { ok: false, error: error.message };
  revalidateBlog([post.slug]);
  return { ok: true };
}

/** Ajoute une pièce jointe téléchargeable (PDF, zip, image — 5 Mo max). */
export async function addAttachment(
  postId: string,
  file: { fileName: string; displayName: string; dataUrl: string },
): Promise<BlogActionResult> {
  const parsed = parseDataUrl(file.dataUrl);
  if (!parsed) return { ok: false, error: "Fichier invalide." };
  return addAttachmentFromBuffer(postId, {
    buffer: parsed.buffer,
    mime: parsed.mime,
    displayName: file.displayName.trim() || file.fileName,
  });
}

export async function deleteAttachment(id: string): Promise<BlogActionResult> {
  const service = createServiceClient();
  const { data: attachment } = await service
    .from("blog_post_attachment")
    .select("file_name, post_id, blog_post(slug)")
    .eq("id", id)
    .maybeSingle();
  if (!attachment) return { ok: false, error: "Pièce jointe introuvable." };

  await service.storage.from(PUBLIC_BUCKET).remove([attachment.file_name]);
  const { error } = await service.from("blog_post_attachment").delete().eq("id", id);
  if (error) return { ok: false, error: error.message };
  revalidateBlog([attachment.blog_post?.slug]);
  return { ok: true };
}

/* --------------------------------------------------------- La doctrine */

const SECTION_VALUES = new Set<string>(BLOG_GUIDELINE_SECTIONS.map((s) => s.value));

export async function upsertGuideline(input: BlogGuidelineInput): Promise<BlogActionResult> {
  if (!input.title.trim()) return { ok: false, error: "Le titre est obligatoire." };
  if (!SECTION_VALUES.has(input.section)) return { ok: false, error: "Section inconnue." };

  const service = createServiceClient();

  if (input.id) {
    const { error } = await service
      .from("blog_guideline")
      .update({ section: input.section, title: input.title.trim(), body: input.body })
      .eq("id", input.id);
    if (error) return { ok: false, error: "L'enregistrement a échoué, réessaie." };
    revalidatePath("/dashboard/blog");
    return { ok: true, id: input.id };
  }

  // Nouvelle règle : en fin de sa section.
  const { count } = await service
    .from("blog_guideline")
    .select("id", { count: "exact", head: true })
    .eq("section", input.section);

  const { data, error } = await service
    .from("blog_guideline")
    .insert({ section: input.section, title: input.title.trim(), body: input.body, position: (count ?? 0) + 1 })
    .select("id")
    .single();
  if (error || !data) return { ok: false, error: "Création impossible." };
  revalidatePath("/dashboard/blog");
  return { ok: true, id: data.id };
}

export async function deleteGuideline(id: string): Promise<BlogActionResult> {
  const service = createServiceClient();
  const { error } = await service.from("blog_guideline").delete().eq("id", id);
  if (error) return { ok: false, error: "La suppression a échoué, réessaie." };
  revalidatePath("/dashboard/blog");
  return { ok: true };
}

/** Réordonne une section (l'ordre reçu fait foi) — calqué sur reorderGuidelines. */
export async function reorderGuidelines(orderedIds: string[]): Promise<BlogActionResult> {
  const service = createServiceClient();
  for (let i = 0; i < orderedIds.length; i++) {
    const { error } = await service.from("blog_guideline").update({ position: i + 1 }).eq("id", orderedIds[i]);
    if (error) return { ok: false, error: "Le réordonnancement a échoué, réessaie." };
  }
  revalidatePath("/dashboard/blog");
  return { ok: true };
}
