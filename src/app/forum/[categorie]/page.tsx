import type { Metadata } from "next";
import { listCategories } from "@/lib/forneria/forum";
import { CategoryPage, buildCategoryMetadata } from "@/components/forneria/forum/CategoryPage";

// Lecture en service role : statique + ISR, invalidée par les actions du forum.
export const revalidate = 3600;
export const dynamicParams = true;

export async function generateStaticParams() {
  const categories = await listCategories();
  return categories.map((c) => ({ categorie: c.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ categorie: string }> }): Promise<Metadata> {
  const { categorie } = await params;
  return buildCategoryMetadata(categorie, 1);
}

export default async function ForumCategoryRoute({ params }: { params: Promise<{ categorie: string }> }) {
  const { categorie } = await params;
  return <CategoryPage slug={categorie} page={1} />;
}
