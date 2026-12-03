import { requireSection } from "@/lib/forneria/section-gate";
import { ReviewsClient } from "@/components/forneria/dashboard/ReviewsClient";
import { getOwnerReviews } from "@/lib/forneria/queries";

export default async function DashAvisPage() {
  const { config } = await requireSection("avis");
  const reviews = await getOwnerReviews(config.id);
  return <ReviewsClient config={config} reviews={reviews} />;
}
