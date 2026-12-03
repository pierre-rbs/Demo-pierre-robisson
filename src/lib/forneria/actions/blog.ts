"use server";
/**
 * Forneria — écritures du blog plateforme (éditeur super admin).
 *
 * Ce fichier n'est plus qu'un GATE : la logique d'écriture vit dans
 * ../blog-store.ts, partagée avec le serveur MCP (/api/mcp) qui, lui,
 * s'authentifie par jeton et n'a pas de session à présenter. Une seule
 * implémentation des invariants, deux portes d'entrée.
 *
 * Les tables blog_* n'ont aucune policy RLS : le gate isPlatformAdminEmail est
 * systématique PUIS service role. L'entrée de NAV est masquée pour les
 * tenants, mais le masquage n'est que cosmétique — ne jamais s'y fier, c'est
 * requireAdmin() ci-dessous qui fait foi.
 *
 * Les covers et images inline partent du navigateur via uploadImage() (policy
 * media_auth_insert) ; seules les pièces jointes passent ici en data-URL, car
 * l'insert de la ligne blog_post_attachment exige de toute façon le service
 * role.
 */
import { createClient } from "@/lib/supabase/server";
import { isPlatformAdminEmail } from "../platform-admin";
import * as store from "../blog-store";
import { blogCategoryLabel } from "../blog-content";
import {
  buildBlogCoverPrompt,
  buildBlogInlinePrompt,
  normalizeDescription,
  normalizeScene,
  type InlineBriefInput,
} from "../blog-image-prompt";
import { generateBlogCover, generateBlogImage, loadBlogVisionImage } from "../blog-media";
import {
  runBlogCoverBrief,
  runBlogInlineBrief,
  runBlogSourceAnalysis,
} from "../integrations/blog-image-brief";

export type { BlogActionResult, BlogPostInput, BlogGuidelineInput } from "../blog-store";

type Result = store.BlogActionResult;

/** user connecté + admin plateforme, sinon null. */
async function requireAdmin() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user && isPlatformAdminEmail(user.email) ? user : null;
}

/* ------------------------------------------------------------- Articles */

export async function createBlogPost(input: store.BlogPostInput): Promise<Result> {
  if (!(await requireAdmin())) return { ok: false, error: "Non autorisé." };
  return store.createPost(input);
}

export async function updateBlogPost(id: string, input: store.BlogPostInput): Promise<Result> {
  if (!(await requireAdmin())) return { ok: false, error: "Non autorisé." };
  return store.updatePost(id, input);
}

export async function setBlogPostStatus(id: string, status: "draft" | "published"): Promise<Result> {
  if (!(await requireAdmin())) return { ok: false, error: "Non autorisé." };
  return store.setPostStatus(id, status);
}

export async function scheduleBlogPost(id: string, scheduledAtIso: string): Promise<Result> {
  if (!(await requireAdmin())) return { ok: false, error: "Non autorisé." };
  return store.schedulePost(id, scheduledAtIso);
}

export async function cancelBlogPostSchedule(id: string): Promise<Result> {
  if (!(await requireAdmin())) return { ok: false, error: "Non autorisé." };
  return store.cancelSchedule(id);
}

export async function deleteBlogPost(id: string): Promise<Result> {
  if (!(await requireAdmin())) return { ok: false, error: "Non autorisé." };
  return store.deletePost(id);
}

/* ------------------------------------------------------- La couverture */

/**
 * Le geste se fait en DEUX temps, et c'est délibéré : proposer le sujet est
 * gratuit, générer l'image ne l'est pas. L'admin voit donc ce qu'il va payer,
 * et corrige la scène avant plutôt qu'après.
 *
 * Ni l'une ni l'autre n'écrit en base : elles rendent leur résultat au
 * formulaire, qui le garde dans son état et l'enregistre avec le reste. C'est
 * ce qui fait marcher le bouton sur un article pas encore créé.
 */
export async function proposeBlogCover(input: {
  title: string;
  description?: string | null;
  category?: string | null;
  contentHtml?: string | null;
}): Promise<{ ok: true; scene: string } | { ok: false; error: string }> {
  if (!(await requireAdmin())) return { ok: false, error: "Non autorisé." };
  return runBlogCoverBrief({
    title: input.title,
    description: input.description,
    categoryLabel: input.category ? blogCategoryLabel(input.category) : null,
    contentHtml: input.contentHtml,
  });
}

/**
 * La scène passe par buildBlogCoverPrompt : la grammaire visuelle est ajoutée
 * ici, jamais confiée à l'appelant. Un prompt libre venu du navigateur
 * rouvrirait exactement la dérive de style qu'on ferme.
 */
export async function generateBlogCoverImage(
  scene: string,
): Promise<{ ok: true; url: string } | { ok: false; error: string }> {
  if (!(await requireAdmin())) return { ok: false, error: "Non autorisé." };
  const clean = normalizeScene(scene);
  if (!clean) return { ok: false, error: "Décris d'abord ce que la couverture doit montrer." };

  const res = await generateBlogCover(buildBlogCoverPrompt(clean));
  if (!res.ok) return { ok: false, error: res.error };
  return { ok: true, url: res.url };
}

/* ----------------------------------------- Les images DANS le corps */

/**
 * Le sujet d'une image inventée de zéro. Le contexte est LOCAL — la légende, le
 * texte qui précède — parce que c'est ce passage-là que l'image illustre, pas
 * l'article entier.
 */
export async function proposeBlogInlineImage(
  ctx: InlineBriefInput,
): Promise<{ ok: true; scene: string } | { ok: false; error: string }> {
  if (!(await requireAdmin())) return { ok: false, error: "Non autorisé." };
  return runBlogInlineBrief(ctx);
}

/**
 * L'image déjà en place, relue par Claude avant d'être refaite.
 *
 * C'est ce que le régime « partir de cette image » faisait à l'aveugle jusqu'ici :
 * gpt-image-1 recevait bien l'image, mais la consigne qui l'accompagnait était
 * écrite à partir du seul texte alentour. Sur un schéma légendé, la construction
 * se perdait et les repères étaient condamnés à disparaître. La description
 * rendue ici est un TEXTE, pas une décision : elle remonte au panneau, qui la
 * donne à corriger avant le seul geste payant.
 */
export async function analyzeBlogInlineSource(
  input: InlineBriefInput & { sourceUrl: string },
): Promise<{ ok: true; description: string } | { ok: false; error: string }> {
  if (!(await requireAdmin())) return { ok: false, error: "Non autorisé." };

  const image = await loadBlogVisionImage(input.sourceUrl);
  if ("error" in image) return { ok: false, error: image.error };

  return runBlogSourceAnalysis(image, {
    title: input.title,
    caption: input.caption,
    alt: input.alt,
    before: input.before,
  });
}

/**
 * L'image de corps générée. `sourceUrl` bascule en images.edit : l'image déjà
 * en place devient la référence et n'est pas remplacée par autre chose, elle
 * est refaite — c'est ce qui permet de partir d'un schéma déjà dessiné.
 *
 * La description passe par buildBlogInlinePrompt, jamais autrement : c'est là
 * que la grammaire s'ajoute, et là que les mots laissés entre guillemets par
 * l'admin obtiennent le droit d'être écrits dans l'image.
 *
 * Pas de recadrage 2:1 ici : une image de corps s'affiche à sa hauteur
 * naturelle dans l'article, contrairement à la couverture.
 */
export async function generateBlogInlineImage(input: {
  description: string;
  sourceUrl?: string | null;
}): Promise<{ ok: true; url: string } | { ok: false; error: string }> {
  if (!(await requireAdmin())) return { ok: false, error: "Non autorisé." };
  const clean = normalizeDescription(input.description);
  if (!clean) return { ok: false, error: "Décris d'abord ce que l'image doit montrer." };

  const fromSource = Boolean(input.sourceUrl);
  const res = await generateBlogImage(buildBlogInlinePrompt(clean, { fromSource }), {
    sourceUrl: input.sourceUrl ?? null,
  });
  if (!res.ok) return { ok: false, error: res.error };
  return { ok: true, url: res.url };
}

/* -------------------------------------------------------- Pièces jointes */

export async function addBlogAttachment(
  postId: string,
  file: { fileName: string; displayName: string; dataUrl: string },
): Promise<Result> {
  if (!(await requireAdmin())) return { ok: false, error: "Non autorisé." };
  return store.addAttachment(postId, file);
}

export async function deleteBlogAttachment(id: string): Promise<Result> {
  if (!(await requireAdmin())) return { ok: false, error: "Non autorisé." };
  return store.deleteAttachment(id);
}

/* ---------------------------------------------------------- La doctrine */

export async function upsertBlogGuideline(input: store.BlogGuidelineInput): Promise<Result> {
  if (!(await requireAdmin())) return { ok: false, error: "Non autorisé." };
  return store.upsertGuideline(input);
}

export async function deleteBlogGuideline(id: string): Promise<Result> {
  if (!(await requireAdmin())) return { ok: false, error: "Non autorisé." };
  return store.deleteGuideline(id);
}

export async function reorderBlogGuidelines(orderedIds: string[]): Promise<Result> {
  if (!(await requireAdmin())) return { ok: false, error: "Non autorisé." };
  return store.reorderGuidelines(orderedIds);
}
