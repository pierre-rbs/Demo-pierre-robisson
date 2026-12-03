import { notFound } from "next/navigation";
import { requireSection } from "@/lib/forneria/section-gate";
import { getSessionUser } from "@/lib/supabase/server";
import { getMemberByUserId } from "@/lib/forneria/forum";
import { getOfferBySlug } from "@/lib/forneria/forum-jobs";
import { offerRowToInput } from "@/components/forneria/forum/emploi/offer-text";
import { RecruterEditOffer } from "@/components/forneria/dashboard/RecruterClient";

/** Modifier une offre depuis le back-office. Une offre qui n'est pas la
 *  sienne est un 404, comme sur le forum. */
export const dynamic = "force-dynamic";

export default async function DashRecruterEditPage({ params }: { params: Promise<{ slug: string }> }) {
  await requireSection("recruter");
  const { slug } = await params;
  const user = await getSessionUser();
  const member = user ? await getMemberByUserId(user.id) : null;
  const offer = await getOfferBySlug(slug);
  if (!member || !offer || offer.member_id !== member.id || offer.status === "hidden") notFound();
  return <RecruterEditOffer offerId={offer.id} slug={offer.slug} initial={offerRowToInput(offer)} />;
}
