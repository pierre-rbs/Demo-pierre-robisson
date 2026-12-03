import type { Metadata } from "next";
import { TopicPage, buildTopicMetadata } from "@/components/forneria/forum/TopicPage";

// Lecture en service role : statique + ISR, invalidée par les actions du
// forum. Pas de generateStaticParams : un sujet se construit à la première
// visite, le build ne rend pas des milliers de fils.
export const revalidate = 3600;
export const dynamicParams = true;

type Params = Promise<{ categorie: string; sujet: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { sujet } = await params;
  return buildTopicMetadata(sujet, 1);
}

export default async function ForumTopicRoute({ params }: { params: Params }) {
  const { categorie, sujet } = await params;
  return <TopicPage categorie={categorie} sujet={sujet} page={1} />;
}
