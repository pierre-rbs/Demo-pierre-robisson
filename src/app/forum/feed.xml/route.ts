/**
 * Forneria — le flux RSS du forum : les trente derniers sujets, avec pour
 * description le début de leur message d'ouverture. Route statique sous
 * /forum, servie avant /forum/[categorie] : aucune rubrique ne peut porter le
 * slug « feed.xml ». Même ISR que le hub, lecture en service role.
 */
import { createServiceClient } from "@/lib/supabase/service";
import { listLatestTopics } from "@/lib/forneria/forum";
import { FORUM_DESCRIPTION, FORUM_TITLE, forumPath, topicMetaDescription, topicPath } from "@/lib/forneria/forum-content";

export const revalidate = 3600;

function escapeXml(value: string): string {
  return value.replace(/[<>&'"]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", "'": "&apos;", '"': "&quot;" })[c] ?? c);
}

export async function GET() {
  const base = (process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3100").replace(/\/$/, "");
  const topics = await listLatestTopics(30);

  // Les ouvertures en une requête : la liste des sujets ne porte pas le corps.
  const openings = new Map<string, string>();
  if (topics.length) {
    const service = createServiceClient();
    const { data } = await service
      .from("forum_post")
      .select("topic_id, body_text")
      .in(
        "topic_id",
        topics.map((t) => t.id),
      )
      .eq("position", 0);
    for (const row of data ?? []) openings.set(row.topic_id, row.body_text);
  }

  const items = topics
    .map((topic) => {
      const url = `${base}${topicPath(topic.category?.slug ?? "", topic.slug)}`;
      const description = topicMetaDescription(openings.get(topic.id) ?? topic.title, 300);
      return [
        "    <item>",
        `      <title>${escapeXml(topic.title)}</title>`,
        `      <link>${escapeXml(url)}</link>`,
        `      <guid isPermaLink="true">${escapeXml(url)}</guid>`,
        `      <pubDate>${new Date(topic.created_at).toUTCString()}</pubDate>`,
        ...(topic.category ? [`      <category>${escapeXml(topic.category.name)}</category>`] : []),
        ...(topic.author ? [`      <dc:creator>${escapeXml(topic.author.username)}</dc:creator>`] : []),
        `      <description>${escapeXml(description)}</description>`,
        "    </item>",
      ].join("\n");
    })
    .join("\n");

  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:dc="http://purl.org/dc/elements/1.1/">',
    "  <channel>",
    `    <title>${escapeXml(FORUM_TITLE)}</title>`,
    `    <link>${escapeXml(`${base}${forumPath()}`)}</link>`,
    `    <description>${escapeXml(FORUM_DESCRIPTION)}</description>`,
    "    <language>fr-FR</language>",
    `    <lastBuildDate>${new Date().toUTCString()}</lastBuildDate>`,
    `    <atom:link href="${escapeXml(`${base}/forum/feed.xml`)}" rel="self" type="application/rss+xml"/>`,
    items,
    "  </channel>",
    "</rss>",
  ]
    .filter((line) => line !== "")
    .join("\n")
    .concat("\n");

  return new Response(xml, { headers: { "Content-Type": "application/rss+xml; charset=utf-8" } });
}
