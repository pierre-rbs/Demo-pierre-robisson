/**
 * Forneria — le flux RSS du blog.
 *
 * Route statique sous /blog : Next la sert avant /blog/[slug], donc aucun
 * article ne peut porter le slug « feed.xml ». Même posture d'ISR que l'index
 * du blog — lecture en service role, régénérée toutes les heures.
 */
import { listPublishedPosts } from "@/lib/forneria/blog";
import { BLOG_INDEX_DESCRIPTION, BLOG_INDEX_TITLE, buildBlogFeedXml } from "@/lib/forneria/blog-content";

export const revalidate = 3600;

export async function GET() {
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3100";
  const posts = await listPublishedPosts();
  const xml = buildBlogFeedXml(siteUrl, posts, new Date(), {
    title: BLOG_INDEX_TITLE,
    description: BLOG_INDEX_DESCRIPTION,
  });
  return new Response(xml, {
    headers: { "Content-Type": "application/rss+xml; charset=utf-8" },
  });
}
