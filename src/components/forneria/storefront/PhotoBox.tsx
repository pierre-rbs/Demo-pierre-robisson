import * as React from "react";
import { ImageIcon } from "lucide-react";
import type { PizzeriaConfig } from "@/lib/forneria/types";

/** Boîte photo pilotée par la config (photo réelle ou placeholder dégradé chaud). */
export function PhotoBox({
  config,
  k,
  radius = 16,
  style = {},
  initial,
}: {
  config: Pick<PizzeriaConfig, "photos">;
  k: string;
  radius?: number;
  style?: React.CSSProperties;
  initial?: string;
}) {
  const url = (config.photos || {})[k];
  return (
    <div
      style={{
        width: "100%",
        borderRadius: radius,
        overflow: "hidden",
        position: "relative",
        background: url
          ? `center/cover no-repeat url(${url})`
          : "radial-gradient(circle at 40% 35%, var(--amber-400) 0%, var(--tomato-500) 55%, var(--tomato-700) 100%)",
        ...style,
      }}
    >
      {!url &&
        (initial ? (
          <span
            style={{
              position: "absolute",
              inset: 0,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontFamily: "var(--font-display)",
              fontWeight: 700,
              fontSize: "clamp(34px,7vw,60px)",
              color: "rgba(255,255,255,0.42)",
              textTransform: "uppercase",
            }}
          >
            {initial}
          </span>
        ) : (
          <span style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", color: "rgba(255,255,255,0.65)" }}>
            <ImageIcon size={28} />
          </span>
        ))}
    </div>
  );
}
