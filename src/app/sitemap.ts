import { MetadataRoute } from "next";
import { createServiceClient } from "@/lib/supabase/service";
import { buildSitemapEntries } from "@/lib/forneria/seo";
import { buildBlogSitemapEntries } from "@/lib/forneria/blog-content";
import { buildForumSitemapEntries, buildJobSitemapEntries } from "@/lib/forneria/forum-seo";
import { departmentByCode } from "@/lib/forneria/forum-jobs-content";

// ISR : pas de force-static (lecture Supabase), régénéré toutes les heures.
export const revalidate = 3600;

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3100";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  // Service role hors cookies : le rendu reste statique/ISR.
  const service = createServiceClient();
  const now = new Date();
  const [{ data }, { data: posts }, { data: forumCategories }, { data: forumTopics }, { data: offers }] = await Promise.all([
    // is_demo exclu : les vitrines de démonstration ne sont pas de vrais
    // commerces (et l'une d'elles porte le nom d'un restaurant réel).
    service
      .from("pizzeria")
      .select("slug, custom_domain, domain_status")
      .eq("published", true)
      .eq("is_demo", false)
      .order("created_at"),
    service
      .from("blog_post")
      .select("slug, published_at, updated_at, category")
      .eq("status", "published")
      .order("published_at"),
    // Forum : rubriques, sujets visibles (avec le slug de leur rubrique) et
    // annonces d'emploi encore valides — sans cookie, comme le reste.
    service.from("forum_category").select("slug, last_post_at").order("position"),
    service
      .from("forum_topic")
      .select("slug, last_post_at, updated_at, category:forum_category!forum_topic_category_id_fkey(slug)")
      .eq("status", "visible")
      .order("last_post_at", { ascending: false }),
    service
      .from("forum_job_offer")
      .select("slug, updated_at, department")
      .eq("status", "open")
      .gte("valid_through", now.toISOString()),
  ]);
  type TopicRow = { slug: string; last_post_at: string | null; updated_at: string; category: { slug: string } | null };
  const topics = ((forumTopics ?? []) as unknown as TopicRow[]).flatMap((t) =>
    t.category ? [{ slug: t.slug, category_slug: t.category.slug, last_post_at: t.last_post_at, updated_at: t.updated_at }] : [],
  );
  // Seuls les départements qui ont une annonce ouverte : une page vide n'a rien à dire à Google.
  const departmentSlugs = [
    ...new Set((offers ?? []).flatMap((o) => (o.department ? (departmentByCode(o.department)?.slug ?? []) : []))),
  ];
  return [
    ...buildSitemapEntries(SITE_URL, data ?? [], now),
    ...buildBlogSitemapEntries(SITE_URL, posts ?? [], now),
    ...buildForumSitemapEntries(SITE_URL, forumCategories ?? [], topics, now),
    { url: `${SITE_URL}/forum/charte`, lastModified: now, changeFrequency: "monthly", priority: 0.4 },
    ...buildJobSitemapEntries(SITE_URL, offers ?? [], departmentSlugs, now),
  ];
}
