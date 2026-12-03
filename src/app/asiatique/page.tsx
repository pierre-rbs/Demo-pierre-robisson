import type { Metadata } from "next";
import { Landing } from "@/components/forneria/marketing/Landing";
import { landingJsonLd, landingMetadata } from "@/lib/forneria/marketing";
import { getPublishedTestimonials } from "@/lib/forneria/testimonials";
import { listLatestPublishedPosts } from "@/lib/forneria/blog";

const CUISINE = "asiatique" as const;

export const metadata: Metadata = landingMetadata(CUISINE);

// Même régime que la home : lecture service role (pas de cookies), ISR 1 h.
export const revalidate = 3600;

export default async function Page() {
  const site = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3100";
  const [testimonials, posts] = await Promise.all([getPublishedTestimonials(CUISINE), listLatestPublishedPosts(3)]);
  return (
    <>
      {landingJsonLd(CUISINE, site).map((schema, i) => (
        <script key={i} type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(schema) }} />
      ))}
      <Landing cuisine={CUISINE} testimonials={testimonials} posts={posts} />
    </>
  );
}
