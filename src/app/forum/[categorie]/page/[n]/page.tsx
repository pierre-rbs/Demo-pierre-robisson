import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import { categoryPath, parsePage } from "@/lib/forneria/forum-content";
import { CategoryPage, buildCategoryMetadata } from "@/components/forneria/forum/CategoryPage";

export const revalidate = 3600;
export const dynamicParams = true;

type Params = Promise<{ categorie: string; n: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { categorie, n } = await params;
  const page = parsePage(n);
  if (!page) return { title: "Page introuvable", robots: { index: false, follow: false } };
  return buildCategoryMetadata(categorie, page);
}

export default async function ForumCategoryPagedRoute({ params }: { params: Params }) {
  const { categorie, n } = await params;
  const page = parsePage(n);
  if (!page) notFound();
  // « /page/1 » est un doublon de la rubrique nue : une seule URL par page.
  if (page === 1) permanentRedirect(categoryPath(categorie));
  return <CategoryPage slug={categorie} page={page} />;
}
