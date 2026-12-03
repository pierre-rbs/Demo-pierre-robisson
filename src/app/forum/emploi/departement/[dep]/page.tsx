import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronRight } from "lucide-react";
import { listOpenDepartments, listOpenOffers } from "@/lib/forneria/forum-jobs";
import { DEPARTMENTS, departmentBySlug, departmentPath, jobsPath, publishOfferPath } from "@/lib/forneria/forum-jobs-content";
import { breadcrumbJsonLd, jsonLdScript } from "@/lib/forneria/forum-seo";
import { DepartmentNav } from "@/components/forneria/forum/emploi/DepartmentNav";
import { OfferFilters } from "@/components/forneria/forum/emploi/OfferFilters";
import { OfferList } from "@/components/forneria/forum/emploi/OfferList";

/**
 * Forneria — les offres d'un département : « Emploi pizzaiolo Rhône (69) ».
 * Les 96 pages sont pré-générées (dynamicParams = false : un slug inconnu
 * est un 404 sans requête) et revalidées comme le hub. Un département sans
 * offre garde sa page — le lien circule, la pastille reviendra — mais en
 * noindex : Google n'a rien à y lire.
 */
export const revalidate = 3600;
export const dynamicParams = false;

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3100";

export function generateStaticParams() {
  return DEPARTMENTS.map((d) => ({ dep: d.slug }));
}

const label = (d: { name: string; code: string }) => `${d.name} (${d.code})`;

export async function generateMetadata({ params }: { params: Promise<{ dep: string }> }): Promise<Metadata> {
  const { dep } = await params;
  const department = departmentBySlug(dep);
  if (!department) return { title: "Département introuvable", robots: { index: false, follow: false } };
  const offers = await listOpenOffers({ department: department.code });
  const title = `Emploi pizzaiolo ${label(department)} : offres en pizzeria`;
  const description = offers.length
    ? `${offers.length} offre${offers.length > 1 ? "s" : ""} d'emploi en pizzeria — ${label(department)} : pizzaiolo, commis, apprenti, livreur. Postule directement auprès du patron, sans intermédiaire.`
    : `Les pizzerias du département ${label(department)} recrutent ici, sans intermédiaire. Publie ton offre gratuitement ou postule directement auprès du patron.`;
  return {
    title,
    description,
    alternates: { canonical: departmentPath(department.slug) },
    openGraph: { title, description, url: departmentPath(department.slug) },
    ...(offers.length ? {} : { robots: { index: false, follow: true } }),
  };
}

export default async function DepartmentJobsPage({ params }: { params: Promise<{ dep: string }> }) {
  const { dep } = await params;
  const department = departmentBySlug(dep);
  if (!department) notFound();
  const [offers, departments] = await Promise.all([listOpenOffers({ department: department.code }), listOpenDepartments()]);
  const title = `Offres d'emploi pizzaiolo — ${label(department)}`;

  const jsonLd = [
    {
      "@context": "https://schema.org",
      "@type": "CollectionPage",
      name: `Emploi pizzaiolo ${label(department)} : offres en pizzeria`,
      url: `${SITE_URL.replace(/\/$/, "")}${departmentPath(department.slug)}`,
      inLanguage: "fr-FR",
      isPartOf: { "@type": "WebSite", name: "Forneria", url: SITE_URL },
    },
    breadcrumbJsonLd(SITE_URL, [
      { name: "Forum", path: "/forum" },
      { name: "Emploi", path: jobsPath() },
      { name: label(department), path: departmentPath(department.slug) },
    ]),
  ];

  return (
    <>
      {jsonLd.map((schema, i) => (
        <script key={i} type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdScript(schema) }} />
      ))}

      <section className="jobs-band">
        <div className="jobs-wrap">
          <nav aria-label="Fil d'Ariane" className="jobs-crumbs" style={{ marginBottom: 18 }}>
            <Link href="/forum">Forum</Link>
            <ChevronRight size={14} aria-hidden />
            <Link href={jobsPath()}>Emploi</Link>
            <ChevronRight size={14} aria-hidden />
            <span aria-current="page">{label(department)}</span>
          </nav>
          <p className="jobs-eyebrow jobs-eyebrow--accent">Recrutement</p>
          <h1 className="jobs-h1">{title}</h1>
          <p style={{ margin: 0, fontFamily: "var(--font-text)", fontSize: 17, lineHeight: 1.6, color: "var(--ink-700)", maxWidth: 640 }}>
            {offers.length
              ? `${offers.length} pizzeria${offers.length > 1 ? "s" : ""} du département recrute${offers.length > 1 ? "nt" : ""} en ce moment. Gratuit, sans intermédiaire.`
              : "Aucune pizzeria du département ne recrute ici pour l'instant."}
          </p>
          <div style={{ marginTop: 24 }}>
            <Link href={publishOfferPath()} className="jobs-btn jobs-btn--primary">
              Publier une offre
            </Link>
          </div>
        </div>
      </section>

      <section className="jobs-wrap" style={{ paddingTop: 32, paddingBottom: 56 }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          <DepartmentNav departments={departments} active={department.code} />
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
              <strong style={{ fontFamily: "var(--font-display)", fontWeight: 500, fontSize: 24, color: "var(--ink-900)" }}>
                Aucune offre dans le département {label(department)}
              </strong>
              <p style={{ margin: 0, fontFamily: "var(--font-text)", fontSize: 16, lineHeight: 1.6, color: "var(--ink-700)", maxWidth: 480 }}>
                Tu recrutes ? Publie la première offre : elle sera visible sur Google en quelques jours.
              </p>
              <div style={{ display: "flex", gap: 12, flexWrap: "wrap", justifyContent: "center", marginTop: 8 }}>
                <Link href={publishOfferPath()} className="jobs-btn jobs-btn--primary">
                  Publier une offre
                </Link>
                <Link href={jobsPath()} className="jobs-btn jobs-btn--ghost">
                  Toutes les offres
                </Link>
              </div>
            </div>
          ) : (
            <>
              <OfferFilters items={offers.map((o) => ({ contract: o.contract, dep: o.department ?? "" }))} departments={[]} />
              <OfferList offers={offers} />
            </>
          )}
        </div>
      </section>
    </>
  );
}
