"use client";
import * as React from "react";

/**
 * Bulle du tuto « Bien démarrer » : posée dans le flux JSX à côté de sa cible
 * (pas de portal ni de mesure du DOM — robuste à la modale, au Realtime et au
 * resize). La flèche pointe vers la cible : `up` (cible au-dessus), `down`
 * (cible en dessous), `up-right` (cible au-dessus à droite).
 */
export function TourHint({
  children,
  arrow = "up",
  style,
}: {
  children: React.ReactNode;
  arrow?: "up" | "down" | "up-right";
  style?: React.CSSProperties;
}) {
  const arrowStyle: React.CSSProperties = {
    position: "absolute",
    width: 12,
    height: 12,
    background: "var(--ink-900)",
    transform: "rotate(45deg)",
    ...(arrow === "down"
      ? { bottom: -5, left: 24 }
      : arrow === "up-right"
        ? { top: -5, right: 24 }
        : { top: -5, left: 24 }),
  };
  return (
    <div
      style={{
        position: "relative",
        background: "var(--ink-900)",
        color: "var(--cream-100)",
        borderRadius: "var(--radius-sm)",
        padding: "10px 14px",
        fontFamily: "var(--font-text)",
        fontSize: 13,
        fontWeight: 600,
        lineHeight: 1.45,
        boxShadow: "var(--shadow-lg)",
        maxWidth: 340,
        animation: "forn-hint-in 240ms ease-out",
        ...style,
      }}
    >
      <style>{`@keyframes forn-hint-in{from{opacity:0;transform:translateY(4px)}to{opacity:1;transform:none}}`}</style>
      <span style={arrowStyle} aria-hidden />
      {children}
    </div>
  );
}
