import { notFound, redirect } from "next/navigation";
import { isPlatformAdmin } from "@/lib/forneria/platform-admin";
import { getPostForAdmin, listPostsForAdmin } from "@/lib/forneria/blog";
import { BlogPostForm } from "@/components/forneria/dashboard/blog/BlogPostForm";

/** Éditeur d'un article du blog plateforme ("new" = création) — super admin
 * uniquement, même gate que la liste. */
export default async function DashBlogPostPage({ params }: { params: Promise<{ id: string }> }) {
  if (!(await isPlatformAdmin())) redirect("/dashboard");
  const { id } = await params;

  const all = await listPostsForAdmin();
  const isNew = id === "new";
  const data = isNew ? null : await getPostForAdmin(id);
  if (!isNew && !data) notFound();

  // Sélecteur « À lire aussi » : les articles publiés, sauf l'article courant.
  const publishedPosts = all
    .filter((p) => p.status === "published" && p.id !== id)
    .map((p) => ({ slug: p.slug, title: p.title }));

  return <BlogPostForm post={data?.post ?? null} attachments={data?.attachments ?? []} publishedPosts={publishedPosts} />;
}
