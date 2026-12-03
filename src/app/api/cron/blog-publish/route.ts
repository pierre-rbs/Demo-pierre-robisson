import { revalidatePath } from "next/cache";
import { createServiceClient } from "@/lib/supabase/service";
import { LANDING_PATHS } from "@/lib/forneria/marketing";
import { ensureBlogTopic } from "@/lib/forneria/forum-store";
import { indexBlogArticle, queueForumAi } from "@/lib/forneria/forum-ai";

/**
 * Cron — publication programmée des articles de blog (cf. vercel.json,
 * toutes les 5 min). Bascule en 'published' les articles 'scheduled' dont
 * scheduled_at est échu, avec published_at = scheduled_at (la date choisie
 * par l'admin, pas l'instant du tick — Google et les lecteurs voient la date
 * voulue). Idempotent : un article publié n'est plus 'scheduled'.
 *
 * Protégé par CRON_SECRET : Vercel injecte automatiquement le header
 * `Authorization: Bearer <CRON_SECRET>` sur les invocations planifiées.
 */

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  const auth = request.headers.get("authorization");
  if (!secret || auth !== `Bearer ${secret}`) {
    return Response.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const service = createServiceClient();
  const { data: due, error } = await service
    .from("blog_post")
    .select("id, slug, scheduled_at, published_at")
    .eq("status", "scheduled")
    .lte("scheduled_at", new Date().toISOString());
  if (error) return Response.json({ ok: false, error: error.message }, { status: 500 });
  if (!due?.length) return Response.json({ ok: true, published: 0 });

  const published: string[] = [];
  const publishedIds: string[] = [];
  for (const post of due) {
    const { error: updateError } = await service
      .from("blog_post")
      .update({
        status: "published",
        published_at: post.published_at ?? post.scheduled_at,
        scheduled_at: null,
      })
      .eq("id", post.id)
      .eq("status", "scheduled");
    if (!updateError) {
      published.push(post.slug);
      publishedIds.push(post.id);
    }
  }

  // Pont forum : chaque article paru reçoit son fil « Le blog en discussion »
  // (idempotent, n'échoue jamais — le cron ne doit pas caler sur le forum).
  for (const id of publishedIds) {
    await ensureBlogTopic(id);
    queueForumAi(() => indexBlogArticle(id));
  }

  if (published.length) {
    revalidatePath("/blog");
    revalidatePath("/sitemap.xml");
    revalidatePath("/dashboard/blog");
    // Idem revalidateBlog() : les pages de vente listent les derniers articles.
    for (const path of LANDING_PATHS) revalidatePath(path);
    for (const slug of published) revalidatePath(`/blog/${slug}`);
  }
  return Response.json({ ok: true, published: published.length, slugs: published });
}
