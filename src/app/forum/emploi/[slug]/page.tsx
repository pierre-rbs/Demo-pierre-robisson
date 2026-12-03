import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronRight, Mail, Phone } from "lucide-react";
import { getOfferBySlug, listSimilarOffers } from "@/lib/forneria/forum-jobs";
import { departmentLabel, isOfferOpen, jobsPath, offerPath } from "@/lib/forneria/forum-jobs-content";
import { breadcrumbJsonLd, jobPostingJsonLd, jsonLdScript } from "@/lib/forneria/forum-seo";
import { ApplyForm } from "@/components/forneria/forum/emploi/ApplyForm";
import { OfferCard } from "@/components/forneria/forum/emploi/OfferCard";
import { OfferHeader, type OfferState } from "@/components/forneria/forum/emploi/OfferHeader";
import { StickyApplyBar } from "@/components/forneria/forum/emploi/StickyApplyBar";

/**
 * Forneria — la fiche d'une offre. Statique + ISR (service role, pas de
 * cookies) ; les slugs ne sont pas pré-générés, chaque fiche se construit à
 * la première visite puis vit dans le cache jusqu'à l'action qui l'invalide.
 * Une offre masquée par l'admin est un 404 ; une offre pourvue ou expirée
 * reste lisible (le lien circule) mais sans JobPosting, et passe en noindex
 * un mois après sa clôture.
 */
export const revalidate = 3600;
export const dynamicParams = true;

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3100";
const MONTH_MS = 30 * 86400e3;

function metaDescription(text: string, max = 160): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max - 1);
  const at = cut.lastIndexOf(" ");
  return `${(at > 80 ? cut.slice(0, at) : cut).trim()}…`;
}

function stateOf(offer: { status: string; valid_through: string }): OfferState {
  if (offer.status === "filled") return "filled";
  return isOfferOpen(offer) ? "open" : "expired";
}

function closedSince(offer: { filled_at: string | null; valid_through: string }, state: OfferState): number {
  const ref = state === "filled" && offer.filled_at ? offer.filled_at : offer.valid_through;
  return Date.now() - new Date(ref).getTime();
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const offer = await getOfferBySlug(slug);
  if (!offer || offer.status === "hidden") return { title: "Offre introuvable", robots: { index: false, follow: false } };
  const state = stateOf(offer);
  const title = `${offer.title} — ${offer.pizzeria_name}, ${offer.city} (${offer.department ?? offer.postal_code.slice(0, 2)}) · Forneria`;
  const description = metaDescription(offer.description_text);
  const stale = state !== "open" && closedSince(offer, state) > MONTH_MS;
  return {
    title: { absolute: title },
    description,
    alternates: { canonical: offerPath(offer.slug) },
    openGraph: { title, description, url: offerPath(offer.slug), type: "article" },
    ...(stale ? { robots: { index: false, follow: true } } : {}),
  };
}

export default async function JobOfferPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const offer = await getOfferBySlug(slug);
  if (!offer || offer.status === "hidden") notFound();
  const state = stateOf(offer);
  const open = state === "open";
  const similar = await listSimilarOffers(offer, 3);
  const depLabel = departmentLabel(offer.department ?? offer.postal_code.slice(0, 2));

  const jsonLd: unknown[] = [
    breadcrumbJsonLd(SITE_URL, [
      { name: "Forum", path: "/forum" },
      { name: "Emploi", path: jobsPath() },
      { name: offer.title, path: offerPath(offer.slug) },
    ]),
  ];
  if (open) jsonLd.push(jobPostingJsonLd(offer, SITE_URL));

  const hasForm = open && (offer.contact_mode === "form" || offer.contact_mode === "both");
  const showPhone = !!offer.contact_phone && (offer.contact_mode === "phone" || offer.contact_mode === "both");
  const showEmail = !!offer.contact_email && (offer.contact_mode === "email" || offer.contact_mode === "both");

  return (
    <>
      {jsonLd.map((schema, i) => (
        <script key={i} type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdScript(schema) }} />
      ))}

      <div className="jobs-wrap" style={{ paddingTop: 28, paddingBottom: 48 }}>
        <nav aria-label="Fil d'Ariane" className="jobs-crumbs">
          <Link href="/forum">Forum</Link>
          <ChevronRight size={14} aria-hidden />
          <Link href={jobsPath()}>Emploi</Link>
          <ChevronRight size={14} aria-hidden />
          <span aria-current="page">{depLabel}</span>
        </nav>

        <OfferHeader offer={offer} state={state} />

        <div className="jobs-layout">
          <article
            className="jobs-desc"
            style={{ background: "var(--surface-card)", border: "1px solid var(--border-hair)", borderRadius: "var(--radius-md)", minWidth: 0 }}
          >
            <h2 className="jobs-h2">Le poste</h2>
            <div className="forn-post jobs-post" dangerouslySetInnerHTML={{ __html: offer.description_html }} />
          </article>

          <aside id="postuler" className="jobs-apply" style={{ minWidth: 0 }}>
            <div style={{ background: "var(--surface-card)", border: "1px solid var(--border-hair)", borderRadius: "var(--radius-md)", padding: 22 }}>
              <h2 className="jobs-h2" style={{ fontSize: 20, fontWeight: 500, marginBottom: 16 }}>
                {hasForm ? "Postuler" : "Comment postuler"}
              </h2>

              {!open ? (
                <p style={{ margin: 0, fontFamily: "var(--font-text)", fontSize: 15, lineHeight: 1.55, color: "var(--ink-700)" }}>
                  Cette offre n&apos;accepte plus de candidatures.{" "}
                  <Link href={jobsPath()} style={{ color: "var(--tomato-600)", fontWeight: 600, textDecoration: "none" }}>
                    Voir les offres ouvertes
                  </Link>
                </p>
              ) : null}

              {open && (showPhone || showEmail) ? (
                <div style={{ display: "flex", flexDirection: "column", gap: 10, marginBottom: hasForm ? 18 : 0 }}>
                  {showPhone ? (
                    <a
                      href={`tel:${(offer.contact_phone as string).replace(/\s+/g, "")}`}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 12,
                        padding: "12px 14px",
                        borderRadius: "var(--radius-sm)",
                        background: "var(--cream-100)",
                        color: "var(--ink-900)",
                        textDecoration: "none",
                        fontFamily: "var(--font-text)",
                      }}
                    >
                      <Phone size={18} style={{ color: "var(--tomato-600)", flex: "none" }} />
                      <span style={{ display: "flex", flexDirection: "column", gap: 1, minWidth: 0 }}>
                        <span style={{ fontSize: 12.5, color: "var(--text-muted)" }}>Appelle la pizzeria</span>
                        <b style={{ fontSize: 16, fontWeight: 700 }}>{offer.contact_phone}</b>
                      </span>
                    </a>
                  ) : null}
                  {showEmail ? (
                    <a
                      href={`mailto:${offer.contact_email}?subject=${encodeURIComponent(`Candidature : ${offer.title}`)}`}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 12,
                        padding: "12px 14px",
                        borderRadius: "var(--radius-sm)",
                        background: "var(--cream-100)",
                        color: "var(--ink-900)",
                        textDecoration: "none",
                        fontFamily: "var(--font-text)",
                      }}
                    >
                      <Mail size={18} style={{ color: "var(--tomato-600)", flex: "none" }} />
                      <span style={{ display: "flex", flexDirection: "column", gap: 1, minWidth: 0 }}>
                        <span style={{ fontSize: 12.5, color: "var(--text-muted)" }}>Écris à la pizzeria</span>
                        <b style={{ fontSize: 15, fontWeight: 700, overflowWrap: "anywhere" }}>{offer.contact_email}</b>
                      </span>
                    </a>
                  ) : null}
                  {hasForm ? (
                    <p style={{ margin: "4px 0 0", fontFamily: "var(--font-text)", fontSize: 13, color: "var(--text-muted)" }}>
                      Ou envoie ta candidature ici :
                    </p>
                  ) : null}
                </div>
              ) : null}

              {hasForm ? <ApplyForm offerId={offer.id} pizzeriaName={offer.pizzeria_name} /> : null}
            </div>
          </aside>
        </div>

        {similar.length ? (
          <section style={{ marginTop: 44 }}>
            <div className="jobs-group-head">
              <p className="jobs-eyebrow">Offres similaires</p>
            </div>
            <div className="jobs-grid">
              {similar.map((o) => (
                <OfferCard key={o.id} offer={o} />
              ))}
            </div>
          </section>
        ) : null}
      </div>

      {open ? <StickyApplyBar label={hasForm ? "Postuler" : "Contacter la pizzeria"} /> : null}
    </>
  );
}
