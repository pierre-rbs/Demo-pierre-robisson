"use client";
import * as React from "react";
import { TriangleAlert } from "lucide-react";

/**
 * Prévient le patron qu'il manque des mentions légales à sa vitrine. Stancer
 * les contrôle avant d'ouvrir un compte de paiement : l'avertissement vit donc
 * à côté des champs (réglages) ET à côté de l'onboarding Stancer.
 */
export function LegalGapsNotice({ gaps, action }: { gaps: string[]; action?: React.ReactNode }) {
  if (!gaps.length) return null;
  return (
    <div
      role="status"
      style={{
        display: "flex",
        gap: 10,
        alignItems: "flex-start",
        padding: "12px 14px",
        marginBottom: 16,
        borderRadius: "var(--radius-sm)",
        background: "var(--amber-100)",
        border: "1px solid var(--amber-400)",
        fontFamily: "var(--font-text)",
        fontSize: 13.5,
        lineHeight: 1.5,
        color: "var(--ink-900)",
      }}
    >
      <TriangleAlert size={17} style={{ flex: "none", marginTop: 1, color: "var(--amber-500)" }} />
      <div>
        <strong>Il manque à tes mentions légales : {gaps.join(", ")}.</strong> Stancer vérifie la page Mentions légales de ta vitrine
        avant d&apos;ouvrir ton compte de paiement, et refuse le dossier si elles sont incomplètes.
        {action && <div style={{ marginTop: 8 }}>{action}</div>}
      </div>
    </div>
  );
}
