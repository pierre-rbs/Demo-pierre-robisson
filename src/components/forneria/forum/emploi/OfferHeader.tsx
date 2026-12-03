/**
 * Forneria — l'en-tête d'une fiche d'offre : chips, intitulé, pizzeria,
 * méta, et l'encart salaire. Quand l'offre n'est plus ouverte, un bandeau
 * basilic le dit en premier et le reste s'estompe (variante « pourvue » de
 * la maquette) — l'encart salaire disparaît, on ne postule plus.
 */
import Link from "next/link";
import { CheckCircle2, Clock, ArrowRight } from "lucide-react";
import { relativeDateFr } from "@/lib/forneria/forum-content";
import { departmentByCode, departmentPath, formatSalary, jobContractLabel, jobsPath } from "@/lib/forneria/forum-jobs-content";
import { LogoDisc } from "./LogoDisc";
import { OfferChip, type JobOffer } from "./OfferCard";

export type OfferState = "open" | "filled" | "expired";

const LONG_DATE = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long" });

function websiteLabel(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "site web";
  }
}

export function OfferHeader({ offer, state }: { offer: JobOffer; state: OfferState }) {
  const open = state === "open";
  const salary = formatSalary(offer);
  const dep = offer.department ? departmentByCode(offer.department) : undefined;
  const closedLink = dep ? departmentPath(dep.slug) : jobsPath();
  const closedLabel = dep ? `Voir les offres ouvertes — ${dep.name}` : "Voir les offres ouvertes";
  const metaParts = [`publiée ${relativeDateFr(offer.published_at)}`];
  if (state === "filled" && offer.filled_at) metaParts.push(`pourvue le ${LONG_DATE.format(new Date(offer.filled_at))}`);
  else if (state === "expired") metaParts.push(`expirée le ${LONG_DATE.format(new Date(offer.valid_through))}`);
  else if (offer.applications_count > 0) {
    metaParts.push(`${offer.applications_count} candidature${offer.applications_count > 1 ? "s" : ""}`);
  }

  return (
    <div
      className={`jobs-head${open ? "" : " jobs-head--closed"}`}
      style={{ background: "var(--surface-card)", border: "1px solid var(--border-hair)", borderRadius: "var(--radius-md)" }}
    >
      <div style={{ minWidth: 0 }}>
        {!open ? (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 10,
              flexWrap: "wrap",
              background: "var(--basil-50)",
              border: "1px solid var(--basil-100)",
              color: "var(--basil-700)",
              borderRadius: "var(--radius-sm)",
              padding: "12px 14px",
              fontFamily: "var(--font-text)",
              fontSize: 14.5,
              marginBottom: 18,
            }}
          >
            {state === "filled" ? <CheckCircle2 size={18} strokeWidth={2.25} /> : <Clock size={18} strokeWidth={2.25} />}
            <b style={{ fontWeight: 700 }}>{state === "filled" ? "Cette offre est pourvue" : "Cette offre a expiré"}</b>
            <Link
              href={closedLink}
              style={{ marginLeft: "auto", color: "var(--basil-600)", fontWeight: 600, display: "inline-flex", alignItems: "center", gap: 4, textDecoration: "none" }}
            >
              {closedLabel}
              <ArrowRight size={14} />
            </Link>
          </div>
        ) : null}
        <div style={{ opacity: open ? 1 : 0.6 }}>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            <OfferChip>{jobContractLabel(offer.contract)}</OfferChip>
            {offer.work_time ? <OfferChip soft>{offer.work_time}</OfferChip> : null}
          </div>
          <h1
            className="jobs-head__title"
            style={{
              fontFamily: "var(--font-display)",
              fontWeight: 500,
              lineHeight: 1.15,
              color: "var(--ink-900)",
              margin: "12px 0 16px",
              textWrap: "balance",
              overflowWrap: "anywhere",
            }}
          >
            {offer.title}
          </h1>
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <LogoDisc name={offer.pizzeria_name} logoUrl={offer.logo_url} size={48} />
            <div style={{ display: "flex", flexDirection: "column", gap: 2, minWidth: 0 }}>
              <b style={{ fontFamily: "var(--font-text)", fontSize: 16, fontWeight: 700, color: "var(--ink-900)" }}>{offer.pizzeria_name}</b>
              <span style={{ fontFamily: "var(--font-text)", fontSize: 14, color: "var(--text-muted)" }}>
                {offer.city} ({offer.department ?? "—"})
                {offer.pizzeria_website ? (
                  <>
                    {" · "}
                    <a
                      href={offer.pizzeria_website}
                      rel="nofollow ugc noopener"
                      target="_blank"
                      style={{ color: "var(--tomato-600)", fontWeight: 600, textDecoration: "none" }}
                    >
                      {websiteLabel(offer.pizzeria_website)}
                    </a>
                  </>
                ) : null}
              </span>
            </div>
          </div>
          <p style={{ margin: "14px 0 0", fontFamily: "var(--font-text)", fontSize: 13, color: "var(--text-muted)" }}>
            {metaParts.join(" · ")}
          </p>
        </div>
      </div>

      {open ? (
        <div
          style={{
            background: "var(--cream-100)",
            borderRadius: "var(--radius-sm)",
            padding: "16px 18px",
            display: "flex",
            flexDirection: "column",
            gap: 2,
            minWidth: 0,
          }}
          className="jobs-salary"
        >
          {salary ? (
            <>
              <b
                style={{
                  fontFamily: "var(--font-display)",
                  fontWeight: 500,
                  fontSize: 24,
                  lineHeight: 1.1,
                  color: "var(--ink-900)",
                  fontVariantNumeric: "tabular-nums",
                }}
              >
                {salary}
              </b>
              <span style={{ fontFamily: "var(--font-text)", fontSize: 13, color: "var(--ink-700)" }}>salaire annoncé par la pizzeria</span>
            </>
          ) : (
            <>
              <b style={{ fontFamily: "var(--font-display)", fontWeight: 500, fontSize: 20, lineHeight: 1.1, color: "var(--text-muted)" }}>
                Salaire non précisé
              </b>
              <span style={{ fontFamily: "var(--font-text)", fontSize: 13, color: "var(--ink-700)" }}>à voir avec la pizzeria</span>
            </>
          )}
          {offer.starts_at ? (
            <small
              style={{
                fontFamily: "var(--font-text)",
                fontSize: 12.5,
                lineHeight: 1.4,
                color: "var(--text-muted)",
                marginTop: 10,
                paddingTop: 10,
                borderTop: "1px solid var(--cream-300)",
              }}
            >
              Prise de poste le {LONG_DATE.format(new Date(`${offer.starts_at}T12:00:00`))}
            </small>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
