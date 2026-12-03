import "server-only";
/**
 * Forneria — lectures du blog plateforme. La table blog_post n'a aucune
 * policy RLS (les brouillons ne doivent jamais être lisibles du navigateur) :
 * tout passe par le service role. Les fonctions « admin » ne filtrent pas sur
 * le statut et ne doivent être appelées QU'APRÈS un gate isPlatformAdmin —
 * même posture que crm.ts.
 */
import { createServiceClient } from "@/lib/supabase/service";
import type { Database } from "@/types/supabase";

export type BlogPostRow = Database["public"]["Tables"]["blog_post"]["Row"];
export type BlogAttachmentRow = Database["public"]["Tables"]["blog_post_attachment"]["Row"];
export type BlogGuidelineRow = Database["public"]["Tables"]["blog_guideline"]["Row"];

/** Articles publiés, les plus récents d'abord (index /blog, sitemap). */
export async function listPublishedPosts(): Promise<BlogPostRow[]> {
  const service = createServiceClient();
  const { data } = await service
    .from("blog_post")
    .select("*")
    .eq("status", "published")
    .order("published_at", { ascending: false });
  return data ?? [];
}

/** Articles publiés d'une catégorie (page /blog/categorie/[categorie]). */
export async function listPublishedPostsByCategory(category: string): Promise<BlogPostRow[]> {
  const service = createServiceClient();
  const { data } = await service
    .from("blog_post")
    .select("*")
    .eq("status", "published")
    .eq("category", category)
    .order("published_at", { ascending: false });
  return data ?? [];
}

/** Les N derniers articles publiés (section blog de la page de vente). */
export async function listLatestPublishedPosts(limit = 3): Promise<BlogPostRow[]> {
  const service = createServiceClient();
  const { data } = await service
    .from("blog_post")
    .select("*")
    .eq("status", "published")
    .order("published_at", { ascending: false })
    .limit(limit);
  return data ?? [];
}

/** Un article publié + ses pièces jointes + ses articles liés (publiés). */
export async function getPublishedPostBySlug(
  slug: string,
): Promise<{ post: BlogPostRow; attachments: BlogAttachmentRow[]; related: BlogPostRow[] } | null> {
  const service = createServiceClient();
  const { data: post } = await service
    .from("blog_post")
    .select("*")
    .eq("slug", slug)
    .eq("status", "published")
    .maybeSingle();
  if (!post) return null;

  const [{ data: attachments }, { data: related }] = await Promise.all([
    service.from("blog_post_attachment").select("*").eq("post_id", post.id).order("sort_order"),
    post.related_slugs.length
      ? service
          .from("blog_post")
          .select("*")
          .in("slug", post.related_slugs)
          .eq("status", "published")
          .order("published_at", { ascending: false })
      : Promise.resolve({ data: [] as BlogPostRow[] }),
  ]);
  return { post, attachments: attachments ?? [], related: related ?? [] };
}

/** Tous les articles (brouillons compris) pour la liste admin. */
export async function listPostsForAdmin(): Promise<BlogPostRow[]> {
  const service = createServiceClient();
  const { data } = await service.from("blog_post").select("*").order("updated_at", { ascending: false });
  return data ?? [];
}

/** La doctrine du blog : cadrage, structure, cibles SEO et règles rouges,
 *  chaque section dans son ordre. Lue par l'onglet « Règles » du dashboard et
 *  par blog_doctrine côté MCP. */
export async function listBlogGuidelines(): Promise<BlogGuidelineRow[]> {
  const service = createServiceClient();
  const { data } = await service
    .from("blog_guideline")
    .select("*")
    .order("section", { ascending: true })
    .order("position", { ascending: true });
  return data ?? [];
}

/** Un article (quel que soit son statut) + ses pièces jointes, pour l'éditeur. */
export async function getPostForAdmin(
  id: string,
): Promise<{ post: BlogPostRow; attachments: BlogAttachmentRow[] } | null> {
  const service = createServiceClient();
  const { data: post } = await service.from("blog_post").select("*").eq("id", id).maybeSingle();
  if (!post) return null;
  const { data: attachments } = await service
    .from("blog_post_attachment")
    .select("*")
    .eq("post_id", id)
    .order("sort_order");
  return { post, attachments: attachments ?? [] };
}
