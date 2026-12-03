/**
 * Forneria — la tuile « Offres d'emploi » de la colonne du hub : le nombre
 * d'offres ouvertes, les trois dernières, et le lien vers toutes. Sans offre,
 * la tuile invite à publier la première plutôt que d'afficher un vide.
 */
import Link from "next/link";
import { countOpenOffers, listOpenOffers } from "@/lib/forneria/forum-jobs";
import { departmentLabel, jobContractLabel, jobsPath, offerPath, publishOfferPath } from "@/lib/forneria/forum-jobs-content";
import { plural } from "./format";

export async function JobsTile() {
  const [count, offers] = await Promise.all([countOpenOffers(), listOpenOffers({ limit: 3 })]);
  return (
    <div className="forum-card" style={{ overflow: "hidden" }}>
      <div
        style={{
          padding: "14px 18px",
          borderBottom: "1px solid var(--tomato-100)",
          background: "var(--tomato-50)",
          display: "flex",
          alignItems: "baseline",
          justifyContent: "space-between",
          gap: 8,
        }}
      >
        <h3 style={{ margin: 0, fontFamily: "var(--font-display)", fontWeight: 500, fontSize: 16, lineHeight: 1.2, textTransform: "uppercase", letterSpacing: "0.04em", color: "var(--ink-900)" }}>
          Offres d&apos;emploi
        </h3>
        <small style={{ fontSize: 13, fontWeight: 600, color: "var(--tomato-700)" }}>
          {count === 0 ? "les premières offres arrivent" : `${plural(count, "offre")} en ce moment`}
        </small>
      </div>
      <div style={{ padding: "6px 18px 14px" }}>
        {offers.length === 0 ? (
          <div style={{ padding: "12px 0 4px", display: "flex", flexDirection: "column", gap: 10 }}>
            <p style={{ margin: 0, fontSize: 14, lineHeight: 1.5, color: "var(--ink-700)" }}>
              Tu cherches un pizzaiolo ? Ton annonce sera lue par ceux qui vivent le métier.
            </p>
            <Link href={publishOfferPath()} className="forum-btn forum-btn--primary" style={{ alignSelf: "flex-start" }}>
              Publier la première offre
            </Link>
          </div>
        ) : (
          <>
            {offers.map((offer) => (
              <Link key={offer.id} href={offerPath(offer.slug)} className="forum-mini">
                <b>{offer.title}</b>
                <span>
                  {jobContractLabel(offer.contract)} · {offer.city}
                  {offer.department ? ` (${departmentLabel(offer.department)})` : ""}
                </span>
              </Link>
            ))}
            <div style={{ display: "flex", paddingTop: 10, borderTop: "1px solid var(--stone-100)", fontSize: 14 }}>
              <Link href={jobsPath()} className="forum-link">
                Voir toutes les offres →
              </Link>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
