/**
 * Forneria — la carte d'une offre d'emploi : disque de la pizzeria, contrat
 * en chip, intitulé en Oswald, puis « Toulon (83) · 2 200 – 2 500 € brut /
 * mois · il y a 2 j ». Toute la carte est le lien. Module pur : la liste
 * (serveur) et l'aperçu du formulaire (client) rendent la même carte.
 *
 * `data-contract` et `data-dep` portent les critères que le filtre client
 * lit pour masquer une carte sans requête.
 */
import Link from "next/link";
import type { CSSProperties } from "react";
import type { Database } from "@/types/supabase";
import { relativeDateFr } from "@/lib/forneria/forum-content";
import { formatSalary, jobContractLabel, offerPath } from "@/lib/forneria/forum-jobs-content";
import { LogoDisc } from "./LogoDisc";

export type JobOffer = Database["public"]["Tables"]["forum_job_offer"]["Row"];
export type JobApplication = Database["public"]["Tables"]["forum_job_application"]["Row"];

export type OfferCardData = Pick<
  JobOffer,
  | "slug"
  | "title"
  | "contract"
  | "city"
  | "department"
  | "salary_min"
  | "salary_max"
  | "salary_period"
  | "salary_gross"
  | "published_at"
  | "pizzeria_name"
  | "logo_url"
>;

/** Le chip Oswald capitales de la maquette (« CDI », « Temps plein »). */
export function OfferChip({ children, soft = false, style }: { children: React.ReactNode; soft?: boolean; style?: CSSProperties }) {
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        padding: "3px 9px",
        borderRadius: "var(--radius-pill)",
        background: soft ? "transparent" : "var(--cream-200)",
        border: soft ? "1px solid var(--border-hair)" : "1px solid transparent",
        fontFamily: "var(--font-display)",
        fontWeight: 500,
        fontSize: 11,
        lineHeight: 1.5,
        textTransform: "uppercase",
        letterSpacing: "0.07em",
        color: "var(--ink-800)",
        whiteSpace: "nowrap",
        ...style,
      }}
    >
      {children}
    </span>
  );
}

/** « Toulon (83) · 2 200 – 2 500 € brut / mois · il y a 2 j » — sans la
 *  ligne salaire quand l'annonce n'en donne pas. */
export function offerLine(offer: OfferCardData, now?: Date): string {
  const parts = [`${offer.city} (${offer.department ?? "—"})`];
  const salary = formatSalary(offer);
  if (salary) parts.push(salary);
  if (offer.published_at) parts.push(relativeDateFr(offer.published_at, now));
  return parts.join(" · ");
}

export function OfferCard({ offer, preview = false }: { offer: OfferCardData; preview?: boolean }) {
  const body = (
    <>
      <span style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
        <LogoDisc name={offer.pizzeria_name || "?"} logoUrl={offer.logo_url} size={36} />
        <span
          style={{
            flex: 1,
            minWidth: 0,
            fontFamily: "var(--font-text)",
            fontSize: 14,
            fontWeight: 600,
            color: "var(--ink-800)",
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
          }}
        >
          {offer.pizzeria_name || "Ta pizzeria"}
        </span>
        <OfferChip>{jobContractLabel(offer.contract)}</OfferChip>
      </span>
      <span
        className="jobs-card__title"
        style={{
          fontFamily: "var(--font-display)",
          fontWeight: 500,
          fontSize: 20,
          lineHeight: 1.15,
          color: "var(--ink-900)",
          overflowWrap: "anywhere",
          transition: "color var(--dur-fast) var(--ease-out)",
        }}
      >
        {offer.title || "Intitulé du poste"}
      </span>
      <span style={{ fontFamily: "var(--font-text)", fontSize: 13.5, lineHeight: 1.45, color: "var(--text-muted)" }}>
        {offer.city ? offerLine(offer) : "Ville (département)"}
      </span>
    </>
  );
  if (preview) {
    return (
      <div className="jobs-card" aria-live="polite">
        {body}
      </div>
    );
  }
  return (
    <Link
      href={offerPath(offer.slug)}
      className="jobs-card"
      data-jobs-card
      data-contract={offer.contract}
      data-dep={offer.department ?? ""}
      aria-label={`${offer.title} — ${offer.pizzeria_name}, ${offer.city}`}
    >
      {body}
    </Link>
  );
}
