"use client";
import * as React from "react";
import Link from "next/link";
import { ShoppingBag, Menu as MenuIcon, X } from "lucide-react";
import { Badge, IconButton } from "../ui";
import { useCart } from "../cart";
import { navFor } from "@/lib/forneria/format";
import { sectionVariant } from "@/lib/forneria/site-theme";
import { isOpenNow } from "@/lib/forneria/availability";
import type { PizzeriaConfig } from "@/lib/forneria/types";

function useViewport() {
  const [w, setW] = React.useState(1200);
  React.useEffect(() => {
    const on = () => setW(window.innerWidth);
    on();
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);
  return w;
}

export function TopBar({
  config,
  slug,
  active,
  onCart,
}: {
  config: PizzeriaConfig;
  slug: string;
  active?: string | null;
  onCart?: () => void;
}) {
  const cart = useCart();
  const w = useViewport();
  const mobile = w < 880;
  const [menu, setMenu] = React.useState(false);
  const base = `/${slug}`;
  const open = isOpenNow(config);
  const links = navFor(config, base);
  // « centree » : nom au centre, navigation sur une seconde ligne. Sur mobile
  // la barre reste celle de tout le monde (nom à gauche, burger à droite).
  const centree = sectionVariant(config.siteTheme, "topbar") === "centree" && !mobile;

  const cartInner = (
    <>
      <ShoppingBag size={17} /> {!mobile && "Panier"}
      {cart.count > 0 && (
        <span
          style={{
            background: "var(--tomato-500)",
            color: "#fff",
            borderRadius: "var(--radius-pill)",
            minWidth: 20,
            height: 20,
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            fontSize: 12,
            padding: "0 5px",
          }}
        >
          {cart.count}
        </span>
      )}
    </>
  );
  const cartStyle: React.CSSProperties = {
    position: "relative",
    display: "inline-flex",
    alignItems: "center",
    gap: 9,
    background: "var(--ink-900)",
    color: "var(--cream-50)",
    border: "none",
    borderRadius: "var(--radius-pill)",
    padding: "10px 16px",
    cursor: "pointer",
    textDecoration: "none",
    fontFamily: "var(--font-display)",
    fontWeight: 600,
    textTransform: "uppercase",
    letterSpacing: "0.04em",
    fontSize: 13,
  };

  return (
    <header
      style={{
        position: "sticky",
        top: 0,
        zIndex: 30,
        background: "var(--topbar-bg)",
        backdropFilter: "var(--topbar-blur)",
        WebkitBackdropFilter: "var(--topbar-blur)",
        borderBottom: "var(--topbar-border)",
      }}
    >
      <div
        style={{
          maxWidth: "var(--page-max)",
          margin: "0 auto",
          padding: "var(--topbar-pad)",
          display: "flex",
          alignItems: "center",
          gap: 14,
          ...(centree ? { justifyContent: "center", position: "relative" } : null),
        }}
      >
        <Link href={base} style={{ display: "flex", alignItems: "center", gap: 10, textDecoration: "none" }}>
          {config.showLogo && config.logo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={config.logo} alt={config.name} style={{ height: 34, maxWidth: 150, objectFit: "contain" }} />
          ) : (
            <span
              style={{
                fontFamily: "var(--font-display)",
                fontWeight: 700,
                textTransform: "var(--topbar-name-case)" as React.CSSProperties["textTransform"],
                fontSize: "var(--topbar-name-size)",
                letterSpacing: "0.01em",
                color: "var(--ink-900)",
              }}
            >
              {config.name}
            </span>
          )}
          {!mobile && (
            <Badge tone={open ? "basil" : "neutral"} dot style={{ marginLeft: 4 }}>
              {open ? "Ouvert" : "Fermé"}
            </Badge>
          )}
        </Link>

        {!mobile && !centree && (
          <nav style={{ marginLeft: "auto", display: "flex", gap: 24, alignItems: "center" }}>
            {links.map((l) => (
              <Link
                key={l.label}
                href={l.href}
                style={{
                  fontFamily: "var(--font-text)",
                  fontWeight: 600,
                  fontSize: 14.5,
                  color: active === l.label ? "var(--tomato-600)" : "var(--ink-700)",
                  textDecoration: "none",
                }}
              >
                {l.label}
              </Link>
            ))}
          </nav>
        )}

        <div
          style={{
            marginLeft: mobile ? "auto" : 0,
            display: "flex",
            alignItems: "center",
            gap: 10,
            ...(centree ? { position: "absolute", right: "var(--page-pad-x)", top: "50%", transform: "translateY(-50%)", marginLeft: 0 } : null),
          }}
        >
          {onCart ? (
            <button onClick={onCart} style={cartStyle}>
              {cartInner}
            </button>
          ) : (
            <Link href={`${base}/commande`} style={cartStyle}>
              {cartInner}
            </Link>
          )}
          {mobile && (
            <IconButton variant="soft" label="Menu" onClick={() => setMenu((v) => !v)}>
              {menu ? <X size={18} /> : <MenuIcon size={18} />}
            </IconButton>
          )}
        </div>
      </div>

      {centree && (
        <nav
          style={{
            borderTop: "var(--topbar-border)",
            display: "flex",
            justifyContent: "center",
            gap: 28,
            padding: "9px var(--page-pad-x)",
          }}
        >
          {links.map((l) => (
            <Link
              key={l.label}
              href={l.href}
              style={{
                fontFamily: "var(--font-display)",
                textTransform: "uppercase",
                letterSpacing: "0.08em",
                fontWeight: 600,
                fontSize: 13,
                color: active === l.label ? "var(--tomato-600)" : "var(--ink-700)",
                textDecoration: "none",
              }}
            >
              {l.label}
            </Link>
          ))}
        </nav>
      )}

      {mobile && menu && (
        <nav
          style={{
            borderTop: "1px solid var(--border-hair)",
            background: "var(--cream-50)",
            padding: "8px 20px 14px",
            display: "flex",
            flexDirection: "column",
          }}
        >
          {links.map((l) => (
            <Link
              key={l.label}
              href={l.href}
              style={{
                fontFamily: "var(--font-display)",
                textTransform: "uppercase",
                letterSpacing: "0.03em",
                fontWeight: 600,
                fontSize: 16,
                color: active === l.label ? "var(--tomato-600)" : "var(--ink-800)",
                textDecoration: "none",
                padding: "12px 0",
                borderBottom: "1px solid var(--border-hair)",
              }}
            >
              {l.label}
            </Link>
          ))}
        </nav>
      )}
    </header>
  );
}
