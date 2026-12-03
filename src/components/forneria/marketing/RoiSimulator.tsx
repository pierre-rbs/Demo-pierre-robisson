"use client";
/**
 * Simulateur de ROI — répond à une seule question : « est-ce que ça me
 * rapporte plus que ça me coûte ? ». On ouvre sur le manque à gagner annuel,
 * on termine par le remboursement — jamais l'inverse.
 * Deux usages : section de la landing (avant les tarifs) et page /simulateur.
 * Aucun appel réseau, aucune persistance : chaque visite repart des défauts.
 */
import * as React from "react";
import Link from "next/link";
import posthog from "posthog-js";
import { Button, Card } from "../ui";
import { BOOKING_URL } from "@/lib/forneria/marketing";

/* Hypothèses du modèle — moyennes sectorielles, à revalider avec les données
   du premier pilote (surtout la part de clients qui basculent en ligne). */
const DEFAULT_OPENING_DAYS = 22; // ~5 soirs/semaine — ajustable au curseur
const UPLIFT_RATE = 0.15; // +15 % de panier en ligne (hypothèse prudente)
// On parle en CA brut, jamais en marge : la marge varie d'un business à l'autre,
// et c'est au pizzaiolo de la connaître — pas à nous de la deviner pour lui.
const MONTHLY_PRICE = 79; // formule Complet — alignée avec la section Tarifs de la landing

const fmtEuro = new Intl.NumberFormat("fr-FR", {
  style: "currency",
  currency: "EUR",
  maximumFractionDigits: 0,
});
// Seule exception à l'arrondi à l'euro : le supplément par commande (~3,30 €),
// illisible sans décimales dans le détail du calcul.
const fmtEuroCents = new Intl.NumberFormat("fr-FR", {
  style: "currency",
  currency: "EUR",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const fmtInt = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 });

function SliderRow({
  label,
  value,
  display,
  min,
  max,
  onChange,
}: {
  label: string;
  value: number;
  display: string;
  min: number;
  max: number;
  onChange: (v: number) => void;
}) {
  const pct = ((value - min) / (max - min)) * 100;
  return (
    <div>
      <div
        style={{
          display: "flex",
          alignItems: "baseline",
          justifyContent: "space-between",
          gap: 12,
          marginBottom: 2,
        }}
      >
        <label
          style={{
            fontFamily: "var(--font-text)",
            fontWeight: 600,
            fontSize: 15,
            color: "var(--ink-900)",
          }}
        >
          {label}
        </label>
        <span
          style={{
            fontFamily: "var(--font-display)",
            fontWeight: 600,
            fontSize: 20,
            color: "var(--tomato-600)",
            whiteSpace: "nowrap",
          }}
        >
          {display}
        </span>
      </div>
      <input
        type="range"
        className="fr-sim-range"
        min={min}
        max={max}
        step={1}
        value={value}
        aria-label={label}
        onChange={(e) => onChange(Number(e.target.value))}
        style={{ "--fill": `${pct}%` } as React.CSSProperties}
      />
    </div>
  );
}

function DetailLine({ label, value }: { label: string; value: string }) {
  return (
    <div
      style={{
        display: "flex",
        justifyContent: "space-between",
        alignItems: "baseline",
        gap: 16,
        padding: "9px 0",
        borderBottom: "1px solid var(--border-hair)",
        fontFamily: "var(--font-text)",
        fontSize: 14.5,
      }}
    >
      <span style={{ color: "var(--text-body)" }}>{label}</span>
      <span style={{ color: "var(--ink-900)", fontWeight: 600, whiteSpace: "nowrap" }}>{value}</span>
    </div>
  );
}

/** Libellés des curseurs — les landings verticales parlent « soir » ou « jour »
 *  selon le service (cantine du midi vs pizzeria du soir). */
export type RoiSimulatorLabels = { ordersLabel: string; daysLabel: string; daysUnit: string };
const DEFAULT_LABELS: RoiSimulatorLabels = {
  ordersLabel: "Commandes par soir d'ouverture",
  daysLabel: "Soirs d'ouverture par mois",
  daysUnit: "soirs d'ouverture",
};

export function RoiSimulator({
  standalone = false,
  defaultAvgTicket = 22,
  labels = DEFAULT_LABELS,
}: {
  standalone?: boolean;
  defaultAvgTicket?: number;
  labels?: RoiSimulatorLabels;
}) {
  const [ordersPerDay, setOrdersPerDay] = React.useState(35);
  const [openingDays, setOpeningDays] = React.useState(DEFAULT_OPENING_DAYS);
  const [avgTicket, setAvgTicket] = React.useState(defaultAvgTicket);
  const [switchRate, setSwitchRate] = React.useState(50);

  const r = React.useMemo(() => {
    const monthlyOrders = ordersPerDay * openingDays;
    const onlineOrders = monthlyOrders * (switchRate / 100);
    const onlineOrdersPerDay = ordersPerDay * (switchRate / 100);
    const upliftPerOrder = avgTicket * UPLIFT_RATE;
    const extraRevenue = onlineOrders * upliftPerOrder;
    const netGain = extraRevenue - MONTHLY_PRICE;
    const breakEvenOrders = Math.ceil(MONTHLY_PRICE / upliftPerOrder);
    const breakEvenDays = Math.ceil(breakEvenOrders / onlineOrdersPerDay);
    const annualLoss = extraRevenue * 12;
    return {
      monthlyOrders,
      onlineOrders,
      upliftPerOrder,
      extraRevenue,
      netGain,
      breakEvenDays,
      annualLoss,
    };
  }, [ordersPerDay, openingDays, avgTicket, switchRate]);

  const freeDays = openingDays - r.breakEvenDays;

  return (
    <div style={{ maxWidth: 720, margin: "0 auto" }}>
      <style>{`
        .fr-sim-range{
          -webkit-appearance:none;
          appearance:none;
          display:block;
          width:100%;
          height:44px;
          margin:0;
          background:transparent;
          cursor:pointer;
        }
        .fr-sim-range::-webkit-slider-runnable-track{
          height:6px;
          border-radius:999px;
          background:linear-gradient(to right, var(--tomato-600) var(--fill), var(--border-hair) var(--fill));
        }
        .fr-sim-range::-webkit-slider-thumb{
          -webkit-appearance:none;
          width:26px;
          height:26px;
          margin-top:-10px;
          border-radius:50%;
          background:var(--surface-card);
          border:2.5px solid var(--tomato-600);
          box-shadow:var(--shadow-sm);
        }
        .fr-sim-range::-moz-range-track{
          height:6px;
          border-radius:999px;
          background:var(--border-hair);
        }
        .fr-sim-range::-moz-range-progress{
          height:6px;
          border-radius:999px;
          background:var(--tomato-600);
        }
        .fr-sim-range::-moz-range-thumb{
          width:26px;
          height:26px;
          border-radius:50%;
          background:var(--surface-card);
          border:2.5px solid var(--tomato-600);
          box-shadow:var(--shadow-sm);
        }
        .fr-sim-cards{display:grid;grid-template-columns:1fr;gap:16px}
        /* Colonnes à largeur bornée + justify-content:center : la carte unique
           est centrée, et une éventuelle 2e carte formerait une paire centrée. */
        @media (min-width:640px){.fr-sim-cards{grid-template-columns:repeat(auto-fit,minmax(280px,360px));justify-content:center}}
      `}</style>

      {/* Les curseurs d'abord : la crédibilité vient de l'entrée — ce sont
          ses chiffres à lui, pas les nôtres. */}
      <Card padding="lg" style={{ display: "grid", gap: 18 }}>
        <SliderRow
          label={labels.ordersLabel}
          value={ordersPerDay}
          display={fmtInt.format(ordersPerDay)}
          min={10}
          max={120}
          onChange={setOrdersPerDay}
        />
        <SliderRow
          label={labels.daysLabel}
          value={openingDays}
          display={fmtInt.format(openingDays)}
          min={8}
          max={30}
          onChange={setOpeningDays}
        />
        <SliderRow
          label="Panier moyen actuel"
          value={avgTicket}
          display={fmtEuro.format(avgTicket)}
          min={10}
          max={60}
          onChange={setAvgTicket}
        />
        <SliderRow
          label="Part des clients qui commanderont en ligne"
          value={switchRate}
          display={`${switchRate} %`}
          min={5}
          max={100}
          onChange={setSwitchRate}
        />
      </Card>

      {/* Bloc 1 — le manque à gagner annuel, dominant et en premier. */}
      <div style={{ textAlign: "center", margin: "44px 0 40px" }}>
        <p
          style={{
            margin: "0 0 6px",
            fontFamily: "var(--font-text)",
            fontSize: 17,
            lineHeight: 1.6,
            color: "var(--text-body)",
          }}
        >
          Ces desserts et ces boissons, aujourd&apos;hui, tu ne les vends pas.
        </p>
        <div
          style={{
            fontFamily: "var(--font-display)",
            fontWeight: 700,
            fontSize: "clamp(44px, 7vw, 64px)",
            lineHeight: 1.05,
            letterSpacing: "-0.01em",
            color: "var(--tomato-600)",
          }}
        >
          ≈ {fmtEuro.format(r.annualLoss)} par an
        </div>
        <p
          style={{
            margin: "6px 0 0",
            fontFamily: "var(--font-text)",
            fontSize: 17,
            color: "var(--text-body)",
          }}
        >
          restent sur la table.
        </p>
      </div>

      {/* Bloc 2 — le gain mensuel. */}
      <div className="fr-sim-cards">
        {[
          { label: "Chiffre d'affaires supplémentaire estimé", value: r.extraRevenue },
          // { label: "Net, abonnement déduit", value: r.netGain },
        ].map((c) => (
          <Card key={c.label} padding="md" style={{ textAlign: "center" }}>
            <div
              style={{
                fontFamily: "var(--font-display)",
                fontWeight: 700,
                fontSize: 28,
                lineHeight: 1.1,
                color: c.value < 0 ? "var(--tomato-600)" : "var(--ink-900)",
              }}
            >
              {fmtEuro.format(c.value)} <span style={{ fontSize: 16, fontWeight: 500 }}>/ mois</span>
            </div>
            <div
              style={{
                marginTop: 6,
                fontFamily: "var(--font-text)",
                fontSize: 14,
                color: "var(--text-subtle)",
              }}
            >
              {c.label}
            </div>
          </Card>
        ))}
      </div>

      {/* Bloc 3 — le remboursement, en soirs (jamais en commandes), en dernier. */}
      {/* <p
        style={{
          margin: "28px 0 0",
          textAlign: "center",
          fontFamily: "var(--font-text)",
          fontSize: 16,
          lineHeight: 1.6,
          color: "var(--text-body)",
        }}
      >
        {r.breakEvenDays > openingDays ? (
          <>À ce rythme, l&apos;abonnement se rembourse en plus d&apos;un mois.</>
        ) : (
          <>
            Abonnement remboursé en{" "}
            <strong style={{ color: "var(--basil-500)" }}>
              {r.breakEvenDays} soir{r.breakEvenDays > 1 ? "s" : ""}
            </strong>
            {freeDays >= 2 && <>. Les {freeDays} autres sont pour toi.</>}
          </>
        )}
      </p> */}

      {switchRate < 10 && (
        <p
          style={{
            margin: "14px 0 0",
            textAlign: "center",
            fontFamily: "var(--font-text)",
            fontSize: 14,
            color: "var(--text-subtle)",
          }}
        >
          À ce niveau d&apos;adoption, l&apos;abonnement est à peine couvert.
        </p>
      )}

      {/* Bloc 4 — le détail du calcul, vérifiable ligne à ligne. */}
      <details style={{ margin: "32px 0 0" }}>
        <summary
          style={{
            cursor: "pointer",
            fontFamily: "var(--font-text)",
            fontWeight: 600,
            fontSize: 14.5,
            color: "var(--text-body)",
          }}
        >
          Voir le détail du calcul
        </summary>
        <div style={{ marginTop: 10 }}>
          <DetailLine
            label={`${fmtInt.format(ordersPerDay)} commandes × ${fmtInt.format(openingDays)} ${labels.daysUnit}`}
            value={`${fmtInt.format(r.monthlyOrders)} commandes / mois`}
          />
          <DetailLine
            label={`dont ${switchRate} % passées en ligne`}
            value={`${fmtInt.format(r.onlineOrders)} commandes / mois`}
          />
          <DetailLine
            label={`Panier en ligne : ${fmtEuro.format(avgTicket)} + ${Math.round(UPLIFT_RATE * 100)} %`}
            value={`+ ${fmtEuroCents.format(r.upliftPerOrder)} / commande`}
          />
          <DetailLine
            label="Ventes supplémentaires"
            value={`${fmtEuro.format(r.extraRevenue)} / mois`}
          />
        </div>
      </details>

      {/* Bloc 5 — mention obligatoire. Jamais « tu gagneras ». */}
      <p
        style={{
          margin: "20px 0 0",
          fontFamily: "var(--font-text)",
          fontSize: 13,
          lineHeight: 1.55,
          color: "var(--text-subtle)",
        }}
      >
        Estimation basée sur des moyennes du secteur (panier moyen en ligne supérieur de 15 à 25 %
        selon les études). Tes chiffres réels dépendront de ta carte et de tes clients.
      </p>

      <div style={{ marginTop: 28, textAlign: "center" }}>
        {standalone ? (
          <a
            href={BOOKING_URL}
            target="_blank"
            rel="noopener noreferrer"
            style={{ textDecoration: "none" }}
            onClick={() => posthog.capture("booking_click", { placement: "simulator" })}
          >
            <Button size="lg">Prendre rendez-vous</Button>
          </a>
        ) : (
          <Link href="#tarifs" style={{ textDecoration: "none" }}>
            <Button size="lg">Voir les formules</Button>
          </Link>
        )}
      </div>
    </div>
  );
}
