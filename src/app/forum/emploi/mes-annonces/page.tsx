import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/supabase/server";
import { getMemberByUserId } from "@/lib/forneria/forum";
import { listApplicationsForMember, listOffersForMember } from "@/lib/forneria/forum-jobs";
import { myOffersPath, publishOfferPath } from "@/lib/forneria/forum-jobs-content";
import { MyOffers } from "@/components/forneria/forum/emploi/MyOffers";

/**
 * Forneria — « Mes annonces » : les offres du membre et leurs candidatures.
 * Page dynamique (session), jamais indexée.
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Mes annonces",
  robots: { index: false, follow: false },
};

export default async function MyOffersPage() {
  const user = await getSessionUser();
  if (!user) redirect(`/forum/connexion?redirectTo=${encodeURIComponent(myOffersPath())}`);
  const member = await getMemberByUserId(user.id);
  if (!member) redirect(`/forum/bienvenue?next=${encodeURIComponent(myOffersPath())}`);
  const [offers, applications] = await Promise.all([listOffersForMember(member.id), listApplicationsForMember(member.id)]);

  return (
    <div className="jobs-wrap" style={{ paddingTop: 32, paddingBottom: 56 }}>
      <div style={{ display: "flex", alignItems: "flex-end", gap: 16, flexWrap: "wrap", marginBottom: 24 }}>
        <div style={{ flex: 1, minWidth: 240 }}>
          <p className="jobs-eyebrow jobs-eyebrow--accent">Recrutement</p>
          <h1 className="jobs-h1" style={{ fontSize: "clamp(28px, 4vw, 40px)", marginBottom: 0 }}>
            Mes annonces
          </h1>
        </div>
        {offers.length ? (
          <Link href={publishOfferPath()} className="jobs-btn jobs-btn--primary">
            Publier une offre
          </Link>
        ) : null}
      </div>

      {offers.length === 0 ? (
        <div
          style={{
            background: "var(--surface-card)",
            border: "1px solid var(--border-hair)",
            borderRadius: "var(--radius-md)",
            padding: "40px 24px",
            textAlign: "center",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: 10,
          }}
        >
          <strong style={{ fontFamily: "var(--font-display)", fontWeight: 500, fontSize: 24, color: "var(--ink-900)" }}>Tu n&apos;as pas encore d&apos;annonce</strong>
          <p style={{ margin: 0, fontFamily: "var(--font-text)", fontSize: 16, lineHeight: 1.6, color: "var(--ink-700)", maxWidth: 480 }}>
            Une offre se dépose en cinq minutes, gratuitement. Elle est visible 30 jours et les candidatures arrivent ici, avec le CV.
          </p>
          <Link href={publishOfferPath()} className="jobs-btn jobs-btn--primary" style={{ marginTop: 8 }}>
            Publier une offre
          </Link>
        </div>
      ) : (
        <MyOffers offers={offers} applications={applications} />
      )}
    </div>
  );
}
