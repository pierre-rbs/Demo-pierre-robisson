import { CalendarX } from "lucide-react";
import { activeClosure, closureLabel, upcomingClosures } from "@/lib/forneria/closures";
import { addDaysToDateKey, dateKeyLabel } from "@/lib/forneria/time";
import type { PizzeriaConfig } from "@/lib/forneria/types";

/**
 * Bandeau « fermeture » de la vitrine : pendant des congés, la date de
 * réouverture ; dans les deux semaines qui précèdent, un avertissement pour
 * que les habitués commandent avant. Rien sinon.
 */
export function ClosureBanner({ config }: { config: PizzeriaConfig }) {
  const now = new Date();
  const current = activeClosure(config, now);
  const next = current ?? upcomingClosures(config, now, 14)[0] ?? null;
  if (!next) return null;
  const reopen = dateKeyLabel(addDaysToDateKey(next.until, 1));
  const text = current
    ? `Nous sommes fermés ${closureLabel(current)} — réouverture le ${reopen}.`
    : `Fermeture ${closureLabel(next)} — réouverture le ${reopen}.`;
  return (
    <div style={{ background: "var(--ink-900)", color: "var(--cream-50)", padding: "10px 20px" }}>
      <div
        style={{
          maxWidth: 1120,
          margin: "0 auto",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          gap: 10,
          flexWrap: "wrap",
          fontFamily: "var(--font-text)",
          fontSize: 14,
          fontWeight: 600,
          textAlign: "center",
        }}
      >
        <CalendarX size={16} style={{ flex: "none" }} aria-hidden />
        <span>
          {text}
          {next.note ? ` ${next.note}` : ""}
        </span>
      </div>
    </div>
  );
}
