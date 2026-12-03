import { MapPin, ArrowUpRight } from "lucide-react";
import { activeLocationOverride } from "@/lib/forneria/availability";
import { mapsUrl } from "@/lib/forneria/format";
import type { PizzeriaConfig } from "@/lib/forneria/types";

/**
 * Bandeau « localisation ponctuelle » (food trucks) : visible sur toutes les
 * pages de la vitrine le jour de l'annonce, avec itinéraire Google Maps.
 */
export function LocationBanner({ config }: { config: PizzeriaConfig }) {
  const o = activeLocationOverride(config);
  if (!o) return null;
  return (
    <div style={{ background: "var(--amber-400)", color: "var(--ink-900)", padding: "10px 20px" }}>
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
        <MapPin size={16} style={{ flex: "none" }} />
        <span>{o.note?.trim() || `Aujourd'hui, retrouvez-nous : ${o.address}`}</span>
        {o.address?.trim() && (
          <a
            href={mapsUrl(o.address)}
            target="_blank"
            rel="noopener"
            style={{ display: "inline-flex", alignItems: "center", gap: 4, color: "inherit", fontWeight: 700, textDecorationThickness: 1.5, textUnderlineOffset: 3 }}
          >
            Itinéraire <ArrowUpRight size={14} />
          </a>
        )}
      </div>
    </div>
  );
}
