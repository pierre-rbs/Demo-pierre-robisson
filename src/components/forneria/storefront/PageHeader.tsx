import * as React from "react";
import { heroColors } from "@/lib/forneria/theme";
import type { PizzeriaConfig } from "@/lib/forneria/types";

export function PageHeader({
  config,
  eyebrow,
  title,
  intro,
  cover,
}: {
  config: Pick<PizzeriaConfig, "heroFrom" | "heroMid" | "heroTo" | "cuisine">;
  eyebrow?: string;
  title?: string;
  intro?: string;
  cover?: string | null;
}) {
  const hero = heroColors(config);
  return (
    <section
      style={
        {
          position: "relative",
          "--hero-from": hero.from,
          "--hero-mid": hero.mid,
          "--hero-to": hero.to,
          background: "var(--pageheader-shape)",
          overflow: "hidden",
        } as React.CSSProperties
      }
    >
      {cover && <div style={{ position: "absolute", inset: 0, background: `center/cover no-repeat url(${cover})` }} />}
      <div
        style={{
          position: "absolute",
          inset: 0,
          // Sur photo, un voile plus soutenu sur toute la hauteur est nécessaire pour garder le texte lisible.
          background: cover ? "var(--pageheader-veil-photo)" : "var(--pageheader-veil-flat)",
        }}
      />
      <div style={{ position: "relative", maxWidth: "var(--page-max)", margin: "0 auto", padding: "var(--pageheader-pad)" }}>
        {eyebrow && (
          <div style={{ fontFamily: "var(--font-display)", textTransform: "uppercase", letterSpacing: "var(--eyebrow-tracking)", fontSize: "var(--eyebrow-size)", color: "var(--hero-eyebrow-color)", fontWeight: 500 }}>
            {eyebrow}
          </div>
        )}
        <h1
          style={{
            margin: "8px 0 0",
            fontFamily: "var(--font-display)",
            fontWeight: "var(--hero-title-weight)" as React.CSSProperties["fontWeight"],
            textTransform: "var(--hero-title-case)" as React.CSSProperties["textTransform"],
            fontSize: "var(--pageheader-title-size)",
            lineHeight: 0.97,
            color: "var(--hero-title-color)",
            letterSpacing: "-0.01em",
            maxWidth: 760,
          }}
        >
          {title}
        </h1>
        {intro && (
          <p style={{ margin: "16px 0 0", fontFamily: "var(--font-text)", fontSize: "clamp(16px,2vw,19px)", color: "var(--hero-text-color)", maxWidth: 560, lineHeight: 1.55 }}>
            {intro}
          </p>
        )}
      </div>
    </section>
  );
}
