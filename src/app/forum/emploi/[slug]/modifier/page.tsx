import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { getSessionUser } from "@/lib/supabase/server";
import { getMemberByUserId } from "@/lib/forneria/forum";
import { getOfferBySlug } from "@/lib/forneria/forum-jobs";
import { offerPath } from "@/lib/forneria/forum-jobs-content";
import { OfferForm } from "@/components/forneria/forum/emploi/OfferForm";
import { offerRowToInput } from "@/components/forneria/forum/emploi/offer-text";

/**
 * Forneria — modifier une offre. Le recruteur, et lui seul : une offre qui
 * n'est pas la sienne est un 404, pas un 403 (on ne confirme pas qu'elle
 * existe). Le formulaire reçoit la ligne traduite en OfferInput.
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Modifier une offre d'emploi",
  robots: { index: false, follow: false },
};


export default async function EditOfferPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const target = `${offerPath(slug)}/modifier`;
  const user = await getSessionUser();
  if (!user) redirect(`/forum/connexion?redirectTo=${encodeURIComponent(target)}`);
  const member = await getMemberByUserId(user.id);
  if (!member) redirect(`/forum/bienvenue?next=${encodeURIComponent(target)}`);
  const offer = await getOfferBySlug(slug);
  if (!offer || offer.member_id !== member.id) notFound();

  return (
    <div className="jobs-wrap" style={{ paddingTop: 32, paddingBottom: 56 }}>
      <p className="jobs-eyebrow jobs-eyebrow--accent">Recrutement</p>
      <h1 className="jobs-h1" style={{ fontSize: "clamp(28px, 4vw, 40px)" }}>
        Modifier l&apos;offre
      </h1>
      <p style={{ margin: "0 0 28px", fontFamily: "var(--font-text)", fontSize: 16, lineHeight: 1.6, color: "var(--ink-700)", maxWidth: 640 }}>
        L&apos;adresse de l&apos;offre ne change pas : les candidats qui ont le lien le gardent.
      </p>
      <OfferForm mode="edit" offerId={offer.id} initial={offerRowToInput(offer)} />
    </div>
  );
}
