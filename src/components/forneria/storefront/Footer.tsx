import * as React from "react";
import Link from "next/link";
import { MapPin, Phone, Clock } from "lucide-react";
import { navFor, getPage, mapsUrl } from "@/lib/forneria/format";
import { currentAddress, todayHours } from "@/lib/forneria/availability";
import type { PizzeriaConfig } from "@/lib/forneria/types";
import { vocab } from "@/lib/forneria/cuisines";
import { sectionVariant } from "@/lib/forneria/site-theme";

export function Footer({ config, slug }: { config: PizzeriaConfig; slug: string }) {
  const base = `/${slug}`;
  const footerText = String((getPage(config, "global") as { footerText?: string }).footerText ?? "").trim();
  const addr = currentAddress(config);
  // Ne diffère de l'adresse principale que via adresse du jour ou annonce ponctuelle.
  const addrIsToday = addr !== config.address;
  // « minimal » : une seule colonne centrée au lieu des trois — le pied de page
  // d'une vitrine sur-mesure qui ne veut pas d'annuaire en bas de site.
  const minimal = sectionVariant(config.siteTheme, "footer") === "minimal";
  if (minimal) {
    return (
      <footer style={{ background: "var(--footer-bg)", color: "var(--footer-color)", padding: "var(--footer-pad)" }}>
        <div style={{ maxWidth: "var(--page-max)", margin: "0 auto", textAlign: "center" }}>
          <div style={{ fontFamily: "var(--font-display)", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.06em", fontSize: 22 }}>
            {config.name}
          </div>
          <p style={{ margin: "10px auto 0", maxWidth: 460, color: "var(--footer-text-color)", fontSize: 14.5, lineHeight: 1.6 }}>
            {config.tagline}
            {footerText ? `. ${footerText}` : ""}
          </p>
          <nav style={{ display: "flex", justifyContent: "center", flexWrap: "wrap", gap: 22, margin: "22px 0 0" }}>
            {navFor(config, base).map((l) => (
              <Link key={l.label} href={l.href} style={{ color: "var(--footer-text-color)", textDecoration: "none", fontSize: 14.5 }}>
                {l.label}
              </Link>
            ))}
          </nav>
          <p style={{ margin: "18px 0 0", color: "var(--footer-text-color)", fontSize: 14.5, lineHeight: 1.7 }}>
            <a href={mapsUrl(addr)} target="_blank" rel="noopener" style={{ color: "inherit", textDecoration: "none" }}>
              {addr}
              {addrIsToday ? " (aujourd'hui)" : ""}
            </a>
            {" · "}
            {config.phone}
            {" · "}
            Aujourd&apos;hui {todayHours(config)}
          </p>
          <div
            style={{
              margin: "26px auto 0",
              paddingTop: 20,
              borderTop: "var(--footer-rule)",
              display: "flex",
              justifyContent: "center",
              flexWrap: "wrap",
              gap: 16,
              color: "var(--stone-400)",
              fontSize: 13,
            }}
          >
            <span>© {new Date().getFullYear()} {config.name}</span>
            <Link href={`${base}/allergenes`} style={{ color: "var(--stone-400)", textDecoration: "none" }}>
              Allergènes &amp; informations
            </Link>
            <Link href={`${base}/mentions-legales`} style={{ color: "var(--stone-400)", textDecoration: "none" }}>
              Mentions légales
            </Link>
            <Link href="/dashboard" style={{ color: "var(--stone-400)", textDecoration: "none" }}>
              {vocab(config.cuisine).proSpace} →
            </Link>
            {/* Backlink absolu : la vitrine peut vivre sur un domaine perso. */}
            <a href="https://forneria.fr" style={{ color: "var(--stone-400)", textDecoration: "none" }}>
              Site propulsé par <strong style={{ color: "var(--footer-title-color)" }}>Forneria</strong>
            </a>
          </div>
        </div>
      </footer>
    );
  }
  return (
    <footer style={{ background: "var(--footer-bg)", color: "var(--footer-color)", padding: "var(--footer-pad)" }}>
      <div
        style={{
          maxWidth: "var(--page-max)",
          margin: "0 auto",
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit,minmax(220px,1fr))",
          gap: 32,
        }}
      >
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 14 }}>
            <span style={{ fontFamily: "var(--font-display)", fontWeight: 700, textTransform: "uppercase", fontSize: 22 }}>
              {config.name}
            </span>
          </div>
          <p style={{ margin: 0, color: "var(--footer-text-color)", fontSize: 14.5, lineHeight: 1.6, maxWidth: 280 }}>
            {config.tagline}
            {footerText ? `. ${footerText}` : ""}
          </p>
        </div>
        <div>
          <h4
            style={{
              margin: "0 0 12px",
              fontFamily: "var(--font-display)",
              textTransform: "uppercase",
              letterSpacing: "0.08em",
              fontSize: 13,
              color: "var(--footer-title-color)",
            }}
          >
            Nous trouver
          </h4>
          <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 9, color: "var(--footer-text-color)", fontSize: 14.5 }}>
            <li style={{ display: "flex", gap: 9, alignItems: "flex-start" }}>
              <MapPin size={16} style={{ marginTop: 2, flex: "none" }} />
              <a href={mapsUrl(addr)} target="_blank" rel="noopener" style={{ color: "inherit", textDecoration: "none" }}>
                {addr}
                {addrIsToday ? " (aujourd'hui)" : ""}
              </a>
            </li>
            <li style={{ display: "flex", gap: 9, alignItems: "center" }}>
              <Phone size={16} style={{ flex: "none" }} />
              {config.phone}
            </li>
            <li style={{ display: "flex", gap: 9, alignItems: "center" }}>
              <Clock size={16} style={{ flex: "none" }} />
              Aujourd&apos;hui · {todayHours(config)}
            </li>
          </ul>
        </div>
        <div>
          <h4
            style={{
              margin: "0 0 12px",
              fontFamily: "var(--font-display)",
              textTransform: "uppercase",
              letterSpacing: "0.08em",
              fontSize: 13,
              color: "var(--footer-title-color)",
            }}
          >
            Le site
          </h4>
          <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 9 }}>
            {navFor(config, base).map((l) => (
              <li key={l.label}>
                <Link href={l.href} style={{ color: "var(--footer-text-color)", textDecoration: "none", fontSize: 14.5 }}>
                  {l.label}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </div>
      <div
        style={{
          maxWidth: "var(--page-max)",
          margin: "28px auto 0",
          paddingTop: 22,
          borderTop: "var(--footer-rule)",
          display: "flex",
          justifyContent: "space-between",
          flexWrap: "wrap",
          gap: 12,
          color: "var(--stone-400)",
          fontSize: 13,
        }}
      >
        <span>© {new Date().getFullYear()} {config.name}</span>
        <span style={{ display: "inline-flex", flexWrap: "wrap", gap: 16, alignItems: "center" }}>
          {/* Exigées de tout site marchand (LCEN) — et contrôlées par Stancer. */}
          <Link href={`${base}/allergenes`} style={{ color: "var(--stone-400)", textDecoration: "none" }}>
            Allergènes &amp; informations
          </Link>
          <Link href={`${base}/mentions-legales`} style={{ color: "var(--stone-400)", textDecoration: "none" }}>
            Mentions légales
          </Link>
          <Link href="/dashboard" style={{ color: "var(--stone-400)", textDecoration: "none" }}>
            {vocab(config.cuisine).proSpace} →
          </Link>
          {/* Lien absolu : la vitrine peut vivre sur un domaine perso, et ce
              backlink vers la plateforme compte pour le référencement. */}
          <a href="https://forneria.fr" style={{ color: "var(--stone-400)", textDecoration: "none" }}>
            Site propulsé par <strong style={{ color: "var(--footer-title-color)" }}>Forneria</strong>
          </a>
        </span>
      </div>
    </footer>
  );
}
