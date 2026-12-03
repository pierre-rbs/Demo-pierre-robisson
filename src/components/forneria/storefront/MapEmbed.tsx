import * as React from "react";
import { mapsEmbedUrl } from "@/lib/forneria/format";

/** Carte Google Maps interactive centrée sur une adresse texte (iframe sans clé). */
export function MapEmbed({ address, radius = 16, style = {} }: { address: string; radius?: number; style?: React.CSSProperties }) {
  return (
    <div
      style={{
        width: "100%",
        borderRadius: radius,
        overflow: "hidden",
        border: "1px solid var(--border-hair)",
        boxShadow: "var(--shadow-sm)",
        background: "var(--surface-card)",
        ...style,
      }}
    >
      <iframe
        src={mapsEmbedUrl(address)}
        title={`Carte — ${address}`}
        loading="lazy"
        referrerPolicy="no-referrer-when-downgrade"
        style={{ border: 0, width: "100%", height: "100%", display: "block" }}
      />
    </div>
  );
}
