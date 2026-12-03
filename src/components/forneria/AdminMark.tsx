"use client";
import * as React from "react";
import { ShieldCheck } from "lucide-react";

/**
 * Marquage visuel « Admin plateforme » : violet dédié (--admin-*), jamais
 * utilisé en métier. Purement cosmétique — ces composants ne sont rendus
 * que dans des branches déjà conditionnées par isPlatformAdmin/isAdmin,
 * le gating reste côté serveur.
 */

export function AdminBadge({
  label = "Admin",
  title = "Visible uniquement par l'administration plateforme",
  compact = false,
  style = {},
}: {
  label?: string;
  title?: string;
  compact?: boolean;
  style?: React.CSSProperties;
}) {
  return (
    <span
      title={title || undefined}
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 4,
        fontFamily: "var(--font-display)",
        fontWeight: 600,
        fontSize: compact ? 10 : 10.5,
        textTransform: "uppercase",
        letterSpacing: "0.08em",
        lineHeight: 1.2,
        padding: compact ? "2px 7px" : "3px 8px",
        borderRadius: "var(--radius-pill)",
        background: "var(--admin-500)",
        color: "var(--cream-50)",
        whiteSpace: "nowrap",
        flex: "none",
        ...style,
      }}
    >
      <ShieldCheck size={11} style={{ flex: "none" }} />
      {label}
    </span>
  );
}

export function AdminZone({
  children,
  label = "Admin",
  inline = false,
  padding = "md",
  style = {},
}: {
  children: React.ReactNode;
  label?: string;
  inline?: boolean;
  padding?: "sm" | "md";
  style?: React.CSSProperties;
}) {
  const base: React.CSSProperties = {
    position: "relative",
    border: "1.5px dashed var(--admin-300)",
    background: "var(--admin-50)",
  };
  const layout: React.CSSProperties = inline
    ? { display: "inline-flex", alignItems: "center", gap: 10, flexWrap: "wrap", borderRadius: "var(--radius-sm)", padding: "14px 12px 10px" }
    : padding === "sm"
      ? { borderRadius: "var(--radius-sm)", padding: "16px 10px 10px" }
      : { borderRadius: "var(--radius-md)", padding: "20px 16px 16px" };
  return (
    <div style={{ ...base, ...layout, ...style }}>
      <AdminBadge compact label={label} style={{ position: "absolute", top: -9, left: 12 }} />
      {children}
    </div>
  );
}

export function AdminBanner({
  children = "Réservé à l'administration plateforme — invisible pour les pizzerias.",
  style = {},
}: {
  children?: React.ReactNode;
  style?: React.CSSProperties;
}) {
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 10,
        background: "var(--admin-50)",
        borderLeft: "4px solid var(--admin-500)",
        borderRadius: "var(--radius-sm)",
        padding: "11px 14px",
        marginBottom: 18,
        fontFamily: "var(--font-text)",
        fontSize: 13.5,
        color: "var(--admin-700)",
        ...style,
      }}
    >
      <AdminBadge />
      <span style={{ minWidth: 0 }}>{children}</span>
    </div>
  );
}
