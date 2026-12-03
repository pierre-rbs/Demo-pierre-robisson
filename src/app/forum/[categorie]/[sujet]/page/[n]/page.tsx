import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import { parsePage, topicPath } from "@/lib/forneria/forum-content";
import { TopicPage, buildTopicMetadata } from "@/components/forneria/forum/TopicPage";

export const revalidate = 3600;
export const dynamicParams = true;

type Params = Promise<{ categorie: string; sujet: string; n: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { sujet, n } = await params;
  const page = parsePage(n);
  if (!page) return { title: "Page introuvable", robots: { index: false, follow: false } };
  return buildTopicMetadata(sujet, page);
}

export default async function ForumTopicPagedRoute({ params }: { params: Params }) {
  const { categorie, sujet, n } = await params;
  const page = parsePage(n);
  if (!page) notFound();
  if (page === 1) permanentRedirect(topicPath(categorie, sujet));
  return <TopicPage categorie={categorie} sujet={sujet} page={page} />;
}
