"use client";
/**
 * Demandes de site sur-mesure (499 € HT) reçues des pizzaiolos — en tête de
 * l'annuaire admin. Chaque ligne porte le brief, de quoi rappeler, et le
 * statut : c'est le seul endroit d'où il se change (le pizzaiolo le lit dans
 * « Mes pages », il ne l'écrit jamais).
 *
 * La facturation reste hors produit : devis et facture à la main, les jalons
 * quoted_at / delivered_at se posent tout seuls au changement de statut.
 */
import * as React from "react";
import { useRouter } from "next/navigation";
import { ExternalLink, Phone } from "lucide-react";
import { Badge, Card, Select } from "../../ui";
import { AdminZone } from "../../AdminMark";
import { setSiteRequestStatus } from "@/lib/forneria/actions/sites";
import {
  SITE_REQUEST_ADMIN_LABEL,
  SITE_REQUEST_STATUSES,
  isOpenRequest,
  type SiteRequestStatus,
} from "@/lib/forneria/custom-site";
import type { SiteRequestRow } from "@/lib/forneria/sites";

const fmtDate = (iso: string) => new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" });

export function SiteRequestsBoard({ requests }: { requests: SiteRequestRow[] }) {
  const router = useRouter();
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  // Les demandes closes restent consultables, mais repliées : l'écran sert au
  // traitement des demandes vivantes.
  const [showClosed, setShowClosed] = React.useState(false);

  if (requests.length === 0) return null;

  const open = requests.filter((r) => isOpenRequest(r.status));
  const closed = requests.filter((r) => !isOpenRequest(r.status));
  const shown = showClosed ? requests : open;
  if (shown.length === 0 && !showClosed) {
    return (
      <p style={{ margin: "0 0 18px", fontFamily: "var(--font-text)", fontSize: 13, color: "var(--text-muted)" }}>
        Aucune demande de site sur-mesure en cours ·{" "}
        <button type="button" onClick={() => setShowClosed(true)} style={linkBtn}>
          voir les {closed.length} close{closed.length > 1 ? "s" : ""}
        </button>
      </p>
    );
  }

  const change = async (id: string, status: SiteRequestStatus) => {
    setBusyId(id);
    setError(null);
    const res = await setSiteRequestStatus(id, status);
    setBusyId(null);
    if (!res.ok) setError(res.error);
    else router.refresh();
  };

  return (
    <AdminZone label="Demandes sur-mesure" style={{ marginBottom: 22, display: "flex", flexDirection: "column", gap: 10 }}>
      <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
        <span style={{ fontFamily: "var(--font-text)", fontSize: 13, color: "var(--text-muted)" }}>
          {open.length} demande{open.length > 1 ? "s" : ""} en cours · devis et facture à établir à la main.
        </span>
        {closed.length > 0 && (
          <button type="button" onClick={() => setShowClosed((v) => !v)} style={linkBtn}>
            {showClosed ? "Masquer les closes" : `Voir les ${closed.length} close${closed.length > 1 ? "s" : ""}`}
          </button>
        )}
      </div>

      {error && <p style={{ margin: 0, fontFamily: "var(--font-text)", fontSize: 13.5, color: "var(--tomato-600)" }}>{error}</p>}

      {shown.map((r) => (
        <Card key={r.id} padding="sm" style={{ display: "flex", gap: 14, flexWrap: "wrap", alignItems: "flex-start" }}>
          <div style={{ flex: 1, minWidth: 260 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <span style={{ fontFamily: "var(--font-text)", fontWeight: 700, fontSize: 15, color: "var(--ink-900)" }}>{r.pizzeriaName}</span>
              <Badge tone={isOpenRequest(r.status) ? "amber" : "neutral"}>{SITE_REQUEST_ADMIN_LABEL[r.status]}</Badge>
              <span style={{ fontFamily: "var(--font-text)", fontSize: 12.5, color: "var(--text-muted)" }}>
                {r.priceHt} € HT · reçue le {fmtDate(r.createdAt)}
              </span>
            </div>
            <p style={{ margin: "6px 0 0", fontFamily: "var(--font-text)", fontSize: 13.5, lineHeight: 1.6, color: "var(--text-body)", whiteSpace: "pre-wrap" }}>
              {r.brief}
            </p>
            {r.refs && (
              <p style={{ margin: "6px 0 0", fontFamily: "var(--font-text)", fontSize: 13, color: "var(--text-muted)" }}>
                Aime : {r.refs}
              </p>
            )}
            <div style={{ marginTop: 8, display: "flex", gap: 14, flexWrap: "wrap", fontFamily: "var(--font-text)", fontSize: 13 }}>
              {r.phone && (
                <a href={`tel:${r.phone.replace(/\s/g, "")}`} style={{ display: "inline-flex", alignItems: "center", gap: 6, color: "var(--text-link)", textDecoration: "none" }}>
                  <Phone size={14} /> {r.phone}
                </a>
              )}
              {r.ownerEmail && (
                <a href={`mailto:${r.ownerEmail}`} style={{ color: "var(--text-link)", textDecoration: "none" }}>
                  {r.ownerEmail}
                </a>
              )}
              <a href={`/${r.slug}`} target="_blank" rel="noreferrer" style={{ display: "inline-flex", alignItems: "center", gap: 6, color: "var(--text-link)", textDecoration: "none" }}>
                /{r.slug} <ExternalLink size={13} />
              </a>
            </div>
          </div>
          <Select
            value={r.status}
            disabled={busyId === r.id}
            onChange={(e) => change(r.id, e.target.value as SiteRequestStatus)}
            containerStyle={{ minWidth: 170 }}
            style={{ padding: "9px 36px 9px 12px", fontSize: 13.5 }}
          >
            {SITE_REQUEST_STATUSES.map((st) => (
              <option key={st} value={st}>
                {SITE_REQUEST_ADMIN_LABEL[st]}
              </option>
            ))}
          </Select>
        </Card>
      ))}
    </AdminZone>
  );
}

const linkBtn: React.CSSProperties = {
  cursor: "pointer",
  background: "none",
  border: "none",
  padding: 0,
  fontFamily: "var(--font-text)",
  fontSize: 13,
  color: "var(--text-link)",
  textDecoration: "underline",
};
