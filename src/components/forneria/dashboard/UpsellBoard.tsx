"use client";
/**
 * Page Stats — deux cartes sœurs autour de l'upsell du checkout :
 * - UpsellStatsCard : mesure ce que le bloc « Et avec ça ? » ajoute
 *   réellement (CA, extras, taux, top) ;
 * - GrowthChecklistCard : les gestes hors-produit qui amènent les commandes
 *   en ligne (fiche Google Maps, QR code au comptoir), cochés à la main —
 *   persistés en DB via setGrowthStep.
 */
import * as React from "react";
import Link from "next/link";
import { ExternalLink, QrCode, Sparkles } from "lucide-react";
import { Button, Card, Checkbox } from "../ui";
import { fmtPrice } from "@/lib/forneria/format";
import { GROWTH_STEPS } from "@/lib/forneria/growth";
import { setGrowthStep } from "@/lib/forneria/actions/growth";
import type { UpsellStats } from "@/lib/forneria/upsell";

function Kpi({ value, label }: { value: string; label: string }) {
  return (
    <div>
      <div style={{ fontFamily: "var(--font-display)", fontWeight: 700, fontSize: 26, color: "var(--ink-900)", lineHeight: 1 }}>{value}</div>
      <div style={{ fontFamily: "var(--font-text)", fontSize: 13, color: "var(--text-muted)", marginTop: 4 }}>{label}</div>
    </div>
  );
}

export function UpsellStatsCard({ stats }: { stats: UpsellStats }) {
  const rate = stats.onlineOrderCount > 0 ? Math.round((stats.ordersWithUpsell / stats.onlineOrderCount) * 100) : null;

  return (
    <Card padding="lg">
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 4 }}>
        {/* <Sparkles size={18} style={{ color: "var(--tomato-500)" }} /> */}
        <h3 style={{ margin: "0 0 18px", fontFamily: "var(--font-display)", textTransform: "uppercase", fontSize: 18, color: "var(--ink-900)" }}>
          Ventes additionnelles
        </h3>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(110px,1fr))", gap: 16 }}>
        <Kpi value={fmtPrice(stats.revenue)} label="CA additionnel encaissé" />
        <Kpi value={String(stats.itemCount)} label="extras ajoutés au panier" />
        <Kpi value={rate == null ? "—" : `${rate} %`} label="des commandes en ligne prennent un extra" />
      </div>
      {stats.top.length > 0 ? (
        <div style={{ marginTop: 18 }}>
          <div style={{ fontFamily: "var(--font-text)", fontWeight: 700, fontSize: 12.5, textTransform: "uppercase", letterSpacing: "0.08em", color: "var(--text-subtle)", marginBottom: 8 }}>
            Top extras
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 7 }}>
            {stats.top.map((t) => (
              <div key={t.name} style={{ display: "flex", justifyContent: "space-between", gap: 10, fontFamily: "var(--font-text)", fontSize: 14 }}>
                <span style={{ color: "var(--ink-800)", fontWeight: 600 }}>
                  {t.qty}× {t.name}
                </span>
                <span style={{ color: "var(--text-muted)", fontVariantNumeric: "tabular-nums" }}>{fmtPrice(t.revenue)}</span>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <p style={{ margin: "16px 0 0", fontFamily: "var(--font-text)", fontSize: 13.5, color: "var(--text-muted)" }}>
          Pas encore d&apos;extra vendu en ligne — les chiffres se rempliront tout seuls dès les premières commandes.
        </p>
      )}
    </Card>
  );
}

export function GrowthChecklistCard({ checklist }: { checklist: Record<string, boolean> }) {
  const [done, setDone] = React.useState<Record<string, boolean>>(checklist);
  const toggle = (id: string, on: boolean) => {
    setDone((d) => ({ ...d, [id]: on }));
    void setGrowthStep(id, on);
  };

  return (
    <Card padding="lg">
      <h3 style={{ margin: "0 0 4px", fontFamily: "var(--font-display)", textTransform: "uppercase", fontSize: 18, color: "var(--ink-900)" }}>
        Mise en place
      </h3>
      <p style={{ margin: "0 0 18px", fontFamily: "var(--font-text)", fontSize: 13.5, color: "var(--text-muted)" }}>
        Les gestes qui amènent les commandes en ligne.
      </p>
      <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
        {GROWTH_STEPS.map((step) => (
          <div key={step.id}>
            <Checkbox
              label={step.title}
              checked={done[step.id] === true}
              onChange={(e) => toggle(step.id, e.target.checked)}
            />
            <div style={{ marginLeft: 26, marginTop: 6 }}>
              {step.id === "flyer_comptoir" ? (
                // Le kit comptoir vit dans Mes pages > QR code (chevalet, QR seul, affiche).
                <Link href="/dashboard/pages?tab=qr" style={{ textDecoration: "none" }}>
                  <Button variant="outline" size="sm" iconLeft={<QrCode size={15} />}>
                    Mon QR code et mon chevalet
                  </Button>
                </Link>
              ) : step.href ? (
                <a href={step.href} target="_blank" rel="noopener noreferrer" style={{ textDecoration: "none" }}>
                  <Button variant="outline" size="sm" iconLeft={<ExternalLink size={15} />}>
                    {step.hrefLabel}
                  </Button>
                </a>
              ) : null}
            </div>
          </div>
        ))}
      </div>
    </Card>
  );
}
