"use client";
import * as React from "react";
import Link from "next/link";
import { AlertTriangle, CreditCard, Hourglass } from "lucide-react";
import type { SubscriptionAccess } from "@/lib/forneria/subscription";
import { fmtDay } from "@/lib/forneria/subscription";

/**
 * Bandeau d'abonnement du dashboard (patron uniquement) : la fin d'essai qui
 * approche sans carte, un prélèvement refusé, une résiliation en cours.
 * Rien tant que tout va bien — un pizzaiolo en essai découvre l'outil, il n'a
 * pas à voir un compteur dès le premier jour (à partir de J-7).
 */
export function SubscriptionBanner({ access }: { access: SubscriptionAccess }) {
  let tone: "amber" | "tomato" | "neutral";
  let icon: React.ReactNode;
  let text: React.ReactNode;
  let cta: string;
  const href = "/dashboard/reglages?tab=abo";

  switch (access.phase) {
    case "trial": {
      if (access.hasCard || access.daysLeft === null || access.daysLeft > 7) return null;
      const n = Math.max(access.daysLeft, 0);
      tone = "amber";
      icon = <Hourglass size={16} />;
      text =
        n <= 0 ? (
          <>Ton essai gratuit se termine aujourd&apos;hui. Enregistre ta carte pour continuer sans coupure.</>
        ) : (
          <>
            Essai gratuit : encore <strong>{n} jour{n > 1 ? "s" : ""}</strong>. Enregistre ta carte pour continuer sans coupure.
          </>
        );
      cta = "Ajouter ma carte";
      break;
    }
    case "trial_ended":
      tone = "neutral";
      icon = <CreditCard size={16} />;
      text = <>Ton essai est terminé — le premier prélèvement est en cours sur ta carte.</>;
      cta = "Voir mon abonnement";
      break;
    case "past_due":
      tone = "tomato";
      icon = <AlertTriangle size={16} />;
      text = (
        <>
          Le prélèvement de ton abonnement a été refusé par ta banque.
          {access.until && access.daysLeft !== null && access.daysLeft > 0 ? <> Mets ta carte à jour sous {access.daysLeft} jour{access.daysLeft > 1 ? "s" : ""}, sinon l&apos;accès se ferme.</> : <> Mets ta carte à jour.</>}
        </>
      );
      cta = "Mettre à jour ma carte";
      break;
    case "ending":
      tone = "neutral";
      icon = <Hourglass size={16} />;
      text = <>Abonnement résilié : ton accès s&apos;arrête {access.until ? <>le <strong>{fmtDay(access.until)}</strong></> : "bientôt"}.</>;
      cta = "Reprendre mon abonnement";
      break;
    default:
      return null;
  }

  const palette = {
    amber: { bg: "var(--amber-100)", fg: "var(--ink-900)", border: "var(--amber-400)" },
    tomato: { bg: "var(--tomato-50)", fg: "var(--tomato-700)", border: "var(--tomato-500)" },
    neutral: { bg: "var(--cream-200)", fg: "var(--ink-800)", border: "var(--border-hair)" },
  }[tone];

  return (
    <div
      role="status"
      style={{
        margin: "14px 16px 0",
        padding: "10px 14px",
        borderRadius: "var(--radius-sm)",
        background: palette.bg,
        color: palette.fg,
        borderLeft: `4px solid ${palette.border}`,
        display: "flex",
        alignItems: "center",
        gap: 12,
        flexWrap: "wrap",
        fontFamily: "var(--font-text)",
        fontSize: 14,
      }}
    >
      <span style={{ display: "inline-flex", flex: "none" }}>{icon}</span>
      <span style={{ flex: "1 1 240px" }}>{text}</span>
      <Link
        href={href}
        style={{
          fontWeight: 700,
          color: palette.fg,
          textDecoration: "underline",
          textUnderlineOffset: 3,
          whiteSpace: "nowrap",
        }}
      >
        {cta}
      </Link>
    </div>
  );
}
