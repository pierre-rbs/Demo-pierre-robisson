import { redirect } from "next/navigation";
import { isPlatformAdmin } from "@/lib/forneria/platform-admin";
import { listBlogGuidelines, listPostsForAdmin } from "@/lib/forneria/blog";
import { BlogClient } from "@/components/forneria/dashboard/blog/BlogClient";

/** Blog plateforme (forneria.fr/blog) — super admin uniquement (le lien NAV
 * est masqué pour les tenants, ce gate serveur fait foi). Deux onglets : les
 * articles, et la doctrine que Claude lit avant d'en écrire un. */
export default async function DashBlogPage() {
  if (!(await isPlatformAdmin())) redirect("/dashboard");
  const [posts, guidelines] = await Promise.all([listPostsForAdmin(), listBlogGuidelines()]);
  return <BlogClient posts={posts} guidelines={guidelines} />;
}
