import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { getActivePizzeriaRow } from "@/lib/forneria/active-pizzeria";
import { getSubscriptionPayment } from "@/lib/forneria/subscription-store";
import { euros, fmtDay, vatMention } from "@/lib/forneria/subscription";
import { CONTACT_EMAIL } from "@/lib/forneria/marketing";
import { LEGAL_ENTITY, sirenOf } from "@/lib/forneria/legal";
import { PrintButton } from "@/components/forneria/dashboard/PrintButton";

export const metadata = { title: "Facture" };

/**
 * La facture d'un prélèvement d'abonnement, imprimable (le navigateur fait le
 * PDF). Émetteur : la plateforme (SUBSCRIPTION_ISSUER_*), client :
 * l'établissement. Réservée au patron ; lisible même derrière le mur, une
 * facture passée ne se referme pas.
 */
export default async function SubscriptionInvoicePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const active = await getActivePizzeriaRow();
  if (!active) redirect("/onboarding");
  if (active.membership.role !== "owner") redirect("/dashboard");
  const payment = await getSubscriptionPayment(active.row.id, id);
  if (!payment || payment.status === "pending") notFound();

  // Les env SUBSCRIPTION_ISSUER_* priment ; à défaut, l'identité légale du site.
  const issuer = {
    name: process.env.SUBSCRIPTION_ISSUER_NAME || `${LEGAL_ENTITY.brand} — ${LEGAL_ENTITY.name}`,
    address: process.env.SUBSCRIPTION_ISSUER_ADDRESS || LEGAL_ENTITY.address,
    siren: process.env.SUBSCRIPTION_ISSUER_SIREN || sirenOf(LEGAL_ENTITY.siret),
    email: CONTACT_EMAIL,
  };
  const paid = payment.status === "paid";
  const date = payment.paidAt ?? payment.createdAt;
  const period = `du ${fmtDay(payment.periodStart)} au ${fmtDay(payment.periodEnd)}`;

  const cell: React.CSSProperties = { padding: "10px 8px", fontFamily: "var(--font-text)", fontSize: 14, color: "var(--ink-800)", borderBottom: "1px solid var(--border-hair)" };
  const num: React.CSSProperties = { ...cell, textAlign: "right", fontVariantNumeric: "tabular-nums" };
  const label: React.CSSProperties = { fontFamily: "var(--font-text)", fontSize: 12, textTransform: "uppercase", letterSpacing: "0.08em", color: "var(--text-muted)", margin: "0 0 4px" };
  const body: React.CSSProperties = { fontFamily: "var(--font-text)", fontSize: 14, lineHeight: 1.55, color: "var(--ink-800)", margin: 0, whiteSpace: "pre-line" };

  return (
    <div style={{ maxWidth: 760, margin: "0 auto", padding: "clamp(12px,3vw,32px) 16px 60px" }}>
      <style>{`@media print { body * { visibility: hidden; } #invoice, #invoice * { visibility: visible; } #invoice { position: absolute; left: 0; top: 0; width: 100%; box-shadow: none; } .no-print { display: none !important; } }`}</style>
      <div className="no-print" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, marginBottom: 16, flexWrap: "wrap" }}>
        <Link href="/dashboard/reglages?tab=abo" style={{ display: "inline-flex", alignItems: "center", gap: 6, fontFamily: "var(--font-text)", fontSize: 14, fontWeight: 600, color: "var(--ink-800)", textDecoration: "none" }}>
          <ArrowLeft size={16} /> Retour à l&apos;abonnement
        </Link>
        <PrintButton />
      </div>

      <div id="invoice" style={{ background: "var(--surface-card, #fff)", borderRadius: "var(--radius-md, 14px)", padding: "clamp(20px,4vw,40px)", boxShadow: "0 1px 2px rgba(0,0,0,0.06)" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 16, flexWrap: "wrap", marginBottom: 28 }}>
          <div>
            <div style={{ fontFamily: "var(--font-display)", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.12em", fontSize: 22, color: "var(--tomato-600)" }}>Forneria</div>
            <div style={{ fontFamily: "var(--font-text)", fontSize: 13, color: "var(--text-muted)" }}>Abonnement à la plateforme</div>
          </div>
          <div style={{ textAlign: "right" }}>
            <div style={{ fontFamily: "var(--font-display)", fontWeight: 700, textTransform: "uppercase", fontSize: 26, color: "var(--ink-900)", lineHeight: 1 }}>{paid ? "Facture" : "Tentative de prélèvement"}</div>
            {paid && payment.invoiceNo && <div style={{ fontFamily: "var(--font-text)", fontSize: 14, color: "var(--ink-800)", marginTop: 6 }}>N° {payment.invoiceNo}</div>}
            <div style={{ fontFamily: "var(--font-text)", fontSize: 13, color: "var(--text-muted)", marginTop: 2 }}>{fmtDay(date)}</div>
          </div>
        </div>

        {!paid && (
          <p style={{ margin: "0 0 20px", padding: "10px 12px", borderRadius: 8, background: "var(--tomato-50)", color: "var(--tomato-700)", fontFamily: "var(--font-text)", fontSize: 13.5 }}>
            Ce prélèvement a été refusé par la banque{payment.error ? ` (${payment.error})` : ""}. Ce document n&apos;est pas une facture.
          </p>
        )}

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 20, marginBottom: 28 }}>
          <div>
            <p style={label}>Émetteur</p>
            <p style={body}>
              {issuer.name}
              {issuer.address ? `\n${issuer.address}` : ""}
              {issuer.siren ? `\nSIREN ${issuer.siren}` : ""}
              {`\n${issuer.email}`}
            </p>
          </div>
          <div>
            <p style={label}>Client</p>
            <p style={body}>
              {active.row.name}
              {active.row.address ? `\n${active.row.address}` : ""}
              {active.row.email ? `\n${active.row.email}` : ""}
            </p>
          </div>
        </div>

        <table style={{ width: "100%", borderCollapse: "collapse", marginBottom: 16 }}>
          <thead>
            <tr>
              <th style={{ ...cell, textAlign: "left", color: "var(--text-muted)", fontSize: 12, textTransform: "uppercase", letterSpacing: "0.06em" }}>Désignation</th>
              <th style={{ ...num, color: "var(--text-muted)", fontSize: 12, textTransform: "uppercase", letterSpacing: "0.06em" }}>Montant HT</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td style={cell}>
                Abonnement Forneria — formule unique
                <div style={{ fontSize: 12.5, color: "var(--text-muted)" }}>Période {period}</div>
              </td>
              <td style={num}>{euros(payment.amountHtCents)}</td>
            </tr>
          </tbody>
        </table>

        <div style={{ marginLeft: "auto", maxWidth: 320, display: "grid", gap: 6 }}>
          <div style={{ display: "flex", justifyContent: "space-between", fontFamily: "var(--font-text)", fontSize: 14, color: "var(--ink-800)" }}>
            <span>Total HT</span>
            <span style={{ fontVariantNumeric: "tabular-nums" }}>{euros(payment.amountHtCents)}</span>
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", fontFamily: "var(--font-text)", fontSize: 14, color: "var(--ink-800)" }}>
            <span>{payment.vatRate > 0 ? `TVA ${(payment.vatRate * 100).toLocaleString("fr-FR")} %` : "TVA"}</span>
            <span style={{ fontVariantNumeric: "tabular-nums" }}>{euros(payment.vatCents)}</span>
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", fontFamily: "var(--font-display)", fontWeight: 700, fontSize: 18, color: "var(--ink-900)", borderTop: "1px solid var(--border-hair)", paddingTop: 8 }}>
            <span>Total TTC</span>
            <span style={{ fontVariantNumeric: "tabular-nums" }}>{euros(payment.totalCents)}</span>
          </div>
        </div>

        <p style={{ margin: "24px 0 0", fontFamily: "var(--font-text)", fontSize: 12.5, color: "var(--text-muted)", lineHeight: 1.6 }}>
          {vatMention(payment.vatRate)}.{" "}
          {paid ? `Réglée par carte${payment.cardLast4 ? ` •••• ${payment.cardLast4}` : ""} le ${fmtDay(date)} — paiement traité par Stancer.` : ""} Abonnement mensuel sans engagement, résiliable à tout moment.
        </p>
      </div>
    </div>
  );
}
