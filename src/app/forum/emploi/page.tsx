import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { listOpenDepartments, listOpenOffers } from "@/lib/forneria/forum-jobs";
import { JOBS_DESCRIPTION, JOBS_H1, JOBS_TITLE, jobsPath, publishOfferPath } from "@/lib/forneria/forum-jobs-content";
import { breadcrumbJsonLd, jobsHubJsonLd, jsonLdScript } from "@/lib/forneria/forum-seo";
import { DepartmentNav } from "@/components/forneria/forum/emploi/DepartmentNav";
import { OfferFilters } from "@/components/forneria/forum/emploi/OfferFilters";
import { OfferList } from "@/components/forneria/forum/emploi/OfferList";

/**
 * Forneria — le hub Emploi : les offres ouvertes, partout en France. Lecture
 * en service role, page statique revalidée toutes les heures et invalidée
 * par les actions (revalidateJobs). Aucun cookie, aucun searchParams : les
 * filtres se font côté client sur les cartes déjà rendues.
 */
export const revalidate = 3600;

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3100";

export const metadata: Metadata = {
  title: JOBS_TITLE,
  description: JOBS_DESCRIPTION,
  alternates: { canonical: jobsPath() },
  openGraph: { title: JOBS_TITLE, description: JOBS_DESCRIPTION, url: jobsPath() },
};

export default async function JobsHubPage() {
  const [offers, departments] = await Promise.all([listOpenOffers(), listOpenDepartments()]);
  const jsonLd = [jobsHubJsonLd(SITE_URL), breadcrumbJsonLd(SITE_URL, [{ name: "Forum", path: "/forum" }, { name: "Emploi", path: jobsPath() }])];

  return (
    <>
      {jsonLd.map((schema, i) => (
        <script key={i} type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdScript(schema) }} />
      ))}

      <section className="jobs-band">
        <div className="jobs-wrap">
          <p className="jobs-eyebrow jobs-eyebrow--accent">Recrutement</p>
          <h1 className="jobs-h1">{JOBS_H1}</h1>
          <p style={{ margin: 0, fontFamily: "var(--font-text)", fontSize: 17, lineHeight: 1.6, color: "var(--ink-700)", maxWidth: 640 }}>
            Des pizzerias qui recrutent, partout en France. Gratuit, sans intermédiaire.
          </p>
          <div style={{ marginTop: 24, display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
            <Link href={publishOfferPath()} className="jobs-btn jobs-btn--primary">
              Publier une offre
            </Link>
            <span style={{ fontFamily: "var(--font-text)", fontSize: 13.5, color: "var(--text-muted)" }}>
              {offers.length
                ? `${offers.length} offre${offers.length > 1 ? "s" : ""} en ce moment`
                : "Visible 30 jours, balisée pour Google."}
            </span>
          </div>
        </div>
      </section>

      <section className="jobs-wrap" style={{ paddingTop: 32, paddingBottom: 56 }}>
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
            <strong style={{ fontFamily: "var(--font-display)", fontWeight: 500, fontSize: 24, color: "var(--ink-900)" }}>Aucune offre pour l&apos;instant</strong>
            <p style={{ margin: 0, fontFamily: "var(--font-text)", fontSize: 16, lineHeight: 1.6, color: "var(--ink-700)", maxWidth: 480 }}>
              Tu recrutes ? Publie la première offre : elle sera visible sur Google en quelques jours.
            </p>
            <Link href={publishOfferPath()} className="jobs-btn jobs-btn--primary" style={{ marginTop: 8 }}>
              Publier une offre
            </Link>
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
            <DepartmentNav departments={departments} />
            <OfferFilters items={offers.map((o) => ({ contract: o.contract, dep: o.department ?? "" }))} departments={departments} />
            <OfferList offers={offers} />
          </div>
        )}

        <div
          style={{
            marginTop: 44,
            background: "var(--cream-100)",
            border: "1px solid var(--border-hair)",
            borderRadius: "var(--radius-md)",
            padding: "24px 26px",
            display: "flex",
            alignItems: "center",
            gap: 24,
            flexWrap: "wrap",
          }}
        >
          <div style={{ flex: 1, minWidth: 240 }}>
            <h2 style={{ margin: "0 0 6px", fontFamily: "var(--font-display)", fontWeight: 500, fontSize: 20, lineHeight: 1.2, color: "var(--ink-900)" }}>
              Tu cherches quelqu&apos;un pour ton four ?
            </h2>
            <p style={{ margin: 0, fontFamily: "var(--font-text)", fontSize: 15, color: "var(--ink-700)" }}>
              Une offre se dépose en cinq minutes, gratuitement. Les candidatures arrivent directement chez toi, avec le CV.
            </p>
          </div>
          <Link href={publishOfferPath()} className="jobs-btn jobs-btn--primary">
            Publier une offre <ArrowRight size={16} />
          </Link>
        </div>
      </section>
    </>
  );
}
