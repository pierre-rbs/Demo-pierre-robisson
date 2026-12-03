"use client";
/**
 * Forneria — « Mes annonces » : chaque offre du membre avec son état (ouverte
 * jusqu'au…, pourvue, expirée), ses compteurs, ses boutons (pourvue / rouvrir,
 * prolonger, modifier) et, dessous, les candidatures reçues : nom, email,
 * téléphone, message, CV, statut, suppression. Chaque action passe par une
 * server action puis router.refresh() : la page reste la source de vérité.
 */
import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { CheckCircle2, Eye, ExternalLink, FileText, Mail, Pencil, Phone, RefreshCw, Trash2, Users } from "lucide-react";
import { deleteJobApplication, renewJobOffer, setJobApplicationStatus, setJobOfferStatus } from "@/lib/forneria/actions/forum-jobs";
import { relativeDateFr } from "@/lib/forneria/forum-content";
import { isOfferOpen, jobContractLabel, offerPath } from "@/lib/forneria/forum-jobs-content";
import { Button } from "@/components/forneria/ui";
import { OfferChip, type JobApplication, type JobOffer } from "./OfferCard";

const SHORT_DATE = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short" });

const APPLICATION_STATUSES: { value: "new" | "seen" | "contacted" | "declined"; label: string }[] = [
  { value: "new", label: "Nouvelle" },
  { value: "seen", label: "Vue" },
  { value: "contacted", label: "Contactée" },
  { value: "declined", label: "Refusée" },
];

type Tone = "open" | "filled" | "expired";

function offerState(o: JobOffer): { tone: Tone; label: string } {
  if (o.status === "filled") return { tone: "filled", label: "Pourvue" };
  if (isOfferOpen(o)) return { tone: "open", label: `Ouverte jusqu'au ${SHORT_DATE.format(new Date(o.valid_through))}` };
  return { tone: "expired", label: "Expirée" };
}

const TONE_STYLE: Record<Tone, React.CSSProperties> = {
  open: { background: "var(--basil-50)", color: "var(--basil-700)", border: "1px solid var(--basil-100)" },
  filled: { background: "var(--cream-200)", color: "var(--ink-800)", border: "1px solid transparent" },
  expired: { background: "transparent", color: "var(--text-muted)", border: "1px solid var(--border-hair)" },
};

type Result = { ok: true } | { ok: false; error: string; code?: string };

export function MyOffers({
  offers,
  applications,
  editHref = (slug) => `${offerPath(slug)}/modifier`,
}: {
  offers: JobOffer[];
  applications: Record<string, JobApplication[]>;
  /** Où mène « Modifier » : la page du forum par défaut, le back-office depuis Recruter. */
  editHref?: (slug: string) => string;
}) {
  const router = useRouter();
  const [busy, setBusy] = React.useState<string | null>(null);

  const run = async (key: string, action: () => Promise<Result>, success: string) => {
    if (busy) return;
    setBusy(key);
    try {
      const res = await action();
      if (!res.ok) {
        if (res.code === "needs_login") {
          router.push(`/forum/connexion?redirectTo=${encodeURIComponent("/forum/emploi/mes-annonces")}`);
          return;
        }
        toast.error(res.error);
        return;
      }
      toast.success(success);
      router.refresh();
    } catch {
      toast.error("L'action n'a pas abouti. Réessaie.");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      {offers.map((offer) => {
        const state = offerState(offer);
        const apps = applications[offer.id] ?? [];
        const acceptsForm = offer.contact_mode === "form" || offer.contact_mode === "both";
        return (
          <article
            key={offer.id}
            style={{ background: "var(--surface-card)", border: "1px solid var(--border-hair)", borderRadius: "var(--radius-md)", overflow: "hidden" }}
          >
            <div style={{ padding: "20px 22px", display: "flex", flexDirection: "column", gap: 12 }}>
              <div style={{ display: "flex", alignItems: "flex-start", gap: 12, flexWrap: "wrap" }}>
                <div style={{ flex: 1, minWidth: 220, display: "flex", flexDirection: "column", gap: 6 }}>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                    <OfferChip>{jobContractLabel(offer.contract)}</OfferChip>
                    <span
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        padding: "3px 9px",
                        borderRadius: "var(--radius-pill)",
                        fontFamily: "var(--font-text)",
                        fontSize: 12.5,
                        fontWeight: 600,
                        whiteSpace: "nowrap",
                        ...TONE_STYLE[state.tone],
                      }}
                    >
                      {state.label}
                    </span>
                  </div>
                  <Link
                    href={offerPath(offer.slug)}
                    style={{
                      fontFamily: "var(--font-display)",
                      fontWeight: 500,
                      fontSize: 20,
                      lineHeight: 1.15,
                      color: "var(--ink-900)",
                      textDecoration: "none",
                      overflowWrap: "anywhere",
                    }}
                  >
                    {offer.title}
                  </Link>
                  <span style={{ fontFamily: "var(--font-text)", fontSize: 13.5, color: "var(--text-muted)" }}>
                    {offer.pizzeria_name} · {offer.city} ({offer.department ?? "—"}) · publiée {relativeDateFr(offer.published_at)}
                  </span>
                </div>
                <div
                  style={{
                    display: "flex",
                    gap: 16,
                    fontFamily: "var(--font-text)",
                    fontSize: 13.5,
                    color: "var(--ink-700)",
                    fontVariantNumeric: "tabular-nums",
                  }}
                >
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }} title="Vues">
                    <Eye size={16} style={{ color: "var(--text-muted)" }} /> {offer.views_count} vue{offer.views_count > 1 ? "s" : ""}
                  </span>
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }} title="Candidatures">
                    <Users size={16} style={{ color: "var(--text-muted)" }} /> {apps.length} candidature{apps.length > 1 ? "s" : ""}
                  </span>
                </div>
              </div>

              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                {state.tone === "open" ? (
                  <>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      iconLeft={<CheckCircle2 size={15} />}
                      loading={busy === `filled:${offer.id}`}
                      onClick={() => run(`filled:${offer.id}`, () => setJobOfferStatus(offer.id, "filled"), "Offre marquée pourvue")}
                    >
                      Pourvue
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      iconLeft={<RefreshCw size={15} />}
                      loading={busy === `renew:${offer.id}`}
                      onClick={() => run(`renew:${offer.id}`, () => renewJobOffer(offer.id), "Offre prolongée de 30 jours")}
                    >
                      Prolonger 30 jours
                    </Button>
                  </>
                ) : (
                  <Button
                    type="button"
                    variant="olive"
                    size="sm"
                    iconLeft={<RefreshCw size={15} />}
                    loading={busy === `reopen:${offer.id}`}
                    onClick={() => run(`reopen:${offer.id}`, () => setJobOfferStatus(offer.id, "open"), "Offre rouverte pour 30 jours")}
                  >
                    Rouvrir
                  </Button>
                )}
                <Link
                  href={editHref(offer.slug)}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 7,
                    padding: "8px 16px",
                    borderRadius: "var(--radius-sm)",
                    border: "1px solid transparent",
                    color: "var(--tomato-600)",
                    fontFamily: "var(--font-display)",
                    fontWeight: 600,
                    fontSize: 13,
                    textTransform: "uppercase",
                    letterSpacing: "0.04em",
                    textDecoration: "none",
                  }}
                >
                  <Pencil size={15} /> Modifier
                </Link>
                <Link
                  href={offerPath(offer.slug)}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 7,
                    padding: "8px 16px",
                    borderRadius: "var(--radius-sm)",
                    border: "1px solid transparent",
                    color: "var(--text-muted)",
                    fontFamily: "var(--font-display)",
                    fontWeight: 600,
                    fontSize: 13,
                    textTransform: "uppercase",
                    letterSpacing: "0.04em",
                    textDecoration: "none",
                    marginLeft: "auto",
                  }}
                >
                  Voir l&apos;offre <ExternalLink size={14} />
                </Link>
              </div>
            </div>

            <div style={{ borderTop: "1px solid var(--border-hair)", background: "var(--cream-50)", padding: "16px 22px 20px" }}>
              <h3
                style={{
                  margin: "0 0 12px",
                  fontFamily: "var(--font-display)",
                  fontWeight: 600,
                  fontSize: 14,
                  textTransform: "uppercase",
                  letterSpacing: "0.06em",
                  color: "var(--ink-900)",
                }}
              >
                Candidatures
              </h3>
              {apps.length === 0 ? (
                <p style={{ margin: 0, fontFamily: "var(--font-text)", fontSize: 14, color: "var(--text-muted)" }}>
                  {acceptsForm
                    ? "Pas encore de candidature. Elles arrivent aussi par email, dès qu'un candidat envoie le formulaire."
                    : "Cette offre renvoie les candidats vers ton téléphone ou ton email : rien ne passe par ici."}
                </p>
              ) : (
                <ApplicationsList applications={apps} busy={busy} run={run} />
              )}
            </div>
          </article>
        );
      })}
    </div>
  );
}

function ApplicationsList({
  applications,
  busy,
  run,
}: {
  applications: JobApplication[];
  busy: string | null;
  run: (key: string, action: () => Promise<Result>, success: string) => Promise<void>;
}) {
  return (
    <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 10 }}>
      {applications.map((app) => (
        <li
          key={app.id}
          style={{
            background: "var(--surface-card)",
            border: "1px solid var(--border-hair)",
            borderLeft: app.status === "new" ? "3px solid var(--tomato-500)" : "1px solid var(--border-hair)",
            borderRadius: "var(--radius-sm)",
            padding: "14px 16px",
            display: "flex",
            flexDirection: "column",
            gap: 10,
            opacity: app.status === "declined" ? 0.7 : 1,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <b style={{ fontFamily: "var(--font-text)", fontSize: 15.5, fontWeight: 700, color: "var(--ink-900)" }}>{app.candidate_name}</b>
            <span style={{ fontFamily: "var(--font-text)", fontSize: 13, color: "var(--text-muted)" }}>{relativeDateFr(app.created_at)}</span>
            <label style={{ marginLeft: "auto", display: "inline-flex", alignItems: "center", gap: 8, fontFamily: "var(--font-text)", fontSize: 13, color: "var(--text-muted)" }}>
              Statut
              <select
                value={app.status}
                disabled={busy === `status:${app.id}`}
                onChange={(e) => {
                  const status = e.target.value as (typeof APPLICATION_STATUSES)[number]["value"];
                  void run(`status:${app.id}`, () => setJobApplicationStatus(app.id, status), "Statut mis à jour");
                }}
                style={{
                  padding: "6px 10px",
                  borderRadius: "var(--radius-xs)",
                  border: "1px solid var(--border-hair)",
                  background: "var(--surface-card)",
                  fontFamily: "var(--font-text)",
                  fontSize: 13,
                  fontWeight: 600,
                  color: "var(--ink-800)",
                  cursor: "pointer",
                }}
              >
                {APPLICATION_STATUSES.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div style={{ display: "flex", gap: 16, flexWrap: "wrap", fontFamily: "var(--font-text)", fontSize: 14 }}>
            <a
              href={`mailto:${app.candidate_email}`}
              style={{ display: "inline-flex", alignItems: "center", gap: 6, color: "var(--tomato-600)", fontWeight: 600, textDecoration: "none", overflowWrap: "anywhere" }}
            >
              <Mail size={15} /> {app.candidate_email}
            </a>
            {app.candidate_phone ? (
              <a
                href={`tel:${app.candidate_phone.replace(/\s+/g, "")}`}
                style={{ display: "inline-flex", alignItems: "center", gap: 6, color: "var(--tomato-600)", fontWeight: 600, textDecoration: "none" }}
              >
                <Phone size={15} /> {app.candidate_phone}
              </a>
            ) : null}
          </div>
          {app.message ? (
            <p
              style={{
                margin: 0,
                fontFamily: "var(--font-text)",
                fontSize: 14.5,
                lineHeight: 1.55,
                color: "var(--ink-700)",
                whiteSpace: "pre-wrap",
                overflowWrap: "anywhere",
                background: "var(--cream-100)",
                borderRadius: "var(--radius-xs)",
                padding: "10px 12px",
              }}
            >
              {app.message}
            </p>
          ) : null}
          <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
            {app.cv_path ? (
              <a
                href={`/api/forum/emploi/cv/${app.id}`}
                target="_blank"
                rel="noopener"
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 7,
                  padding: "7px 12px",
                  borderRadius: "var(--radius-sm)",
                  border: "1.5px solid var(--ink-900)",
                  color: "var(--ink-900)",
                  fontFamily: "var(--font-display)",
                  fontWeight: 600,
                  fontSize: 13,
                  textTransform: "uppercase",
                  letterSpacing: "0.04em",
                  textDecoration: "none",
                }}
              >
                <FileText size={15} /> CV
              </a>
            ) : (
              <span style={{ fontFamily: "var(--font-text)", fontSize: 13, color: "var(--text-muted)" }}>Sans CV</span>
            )}
            <button
              type="button"
              disabled={busy === `delete:${app.id}`}
              onClick={() => {
                if (!window.confirm(`Supprimer la candidature de ${app.candidate_name} ? Le CV est effacé avec.`)) return;
                void run(`delete:${app.id}`, () => deleteJobApplication(app.id), "Candidature supprimée");
              }}
              style={{
                marginLeft: "auto",
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                background: "none",
                border: 0,
                padding: "6px 8px",
                color: "var(--text-muted)",
                fontFamily: "var(--font-text)",
                fontSize: 13,
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              <Trash2 size={15} /> Supprimer
            </button>
          </div>
        </li>
      ))}
    </ul>
  );
}
