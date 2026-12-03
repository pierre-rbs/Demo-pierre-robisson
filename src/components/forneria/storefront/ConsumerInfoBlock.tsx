/**
 * « Bon à savoir » — le pied de la carte : la mention des prix, l'origine des
 * viandes et la mention traces / allergies, avec le lien vers la page
 * complète. C'est l'affichage « au lieu de vente » que la loi demande, posé
 * une fois sous toutes les sections. Sans hook : rendu par HomeClient
 * (client) et réutilisable par un server component.
 */
import * as React from "react";
import Link from "next/link";
import { allergenNoticeText, meatOriginLines, priceNotice } from "@/lib/forneria/allergens";
import type { PizzeriaConfig } from "@/lib/forneria/types";

export function ConsumerInfoBlock({
  config,
  href,
}: {
  config: Pick<PizzeriaConfig, "modes" | "meatOrigins" | "allergenNotice">;
  /** Lien vers la page « Allergènes & informations » de la vitrine. */
  href: string;
}) {
  const meats = meatOriginLines(config.meatOrigins);
  return (
    <aside
      aria-labelledby="forn-bon-a-savoir"
      style={{
        marginTop: "var(--page-block-gap)",
        background: "var(--surface-card)",
        border: "1px solid var(--border-hair)",
        borderRadius: "var(--radius-md)",
        padding: "18px 22px",
        fontFamily: "var(--font-text)",
        fontSize: 13.5,
        lineHeight: 1.55,
        color: "var(--text-muted)",
      }}
    >
      <h3
        id="forn-bon-a-savoir"
        style={{ margin: "0 0 8px", fontFamily: "var(--font-display)", textTransform: "uppercase", letterSpacing: "0.06em", fontSize: 13, fontWeight: 600, color: "var(--text-subtle)" }}
      >
        Bon à savoir
      </h3>
      <p style={{ margin: 0 }}>{priceNotice(config)}.</p>
      {meats.length > 0 && (
        <p style={{ margin: "6px 0 0" }}>
          <strong style={{ fontWeight: 600, color: "var(--ink-800)" }}>Origine des viandes</strong> — {meats.map((m) => `${m.label} : ${m.origin}`).join(" · ")}.
        </p>
      )}
      <p style={{ margin: "6px 0 0" }}>{allergenNoticeText(config)}</p>
      <Link href={href} style={{ display: "inline-block", marginTop: 10, color: "var(--tomato-600)", fontWeight: 600, textDecoration: "none" }}>
        Allergènes &amp; informations →
      </Link>
    </aside>
  );
}
