"use client";
/**
 * PizzaCard — carte d'article de la vitrine (port TSX du design system).
 * Photo (ou placeholder chaud), nom, ingrédients, badges, note, prix, bouton ajouter.
 * Avec `view3d`, la photo ouvre le plat dessiné en couches (Pizza3DViewer) —
 * pizza, burger ou salade — au lieu de l'agrandissement (PhotoZoom), et la
 * pastille « 3D » remplace la loupe ; la photo reste accessible depuis la
 * visionneuse. Sans photo, le plat dessiné, entier, en tient lieu
 * (Pizza3DStill), sur l'encre de la visionneuse ; sans WebGL, retour au
 * placeholder.
 */
import * as React from "react";
import dynamic from "next/dynamic";
import { Layers, ZoomIn } from "lucide-react";
import { Badge, Rating, PriceTag } from "./ui";
import { PhotoZoom } from "./PhotoZoom";
import { Pizza3DStill } from "./Pizza3DStill";
import type { View3dReady } from "@/lib/forneria/view-3d";

// La visionneuse (et three, chargé par elle) ne pèse sur la page qu'au premier clic.
const Pizza3DViewer = dynamic(() => import("./Pizza3DViewer").then((m) => m.Pizza3DViewer), { ssr: false });

// Cadre du plat dessiné : l'encre de la visionneuse, un halo chaud dessous.
const DRAWN_BACKGROUND = "radial-gradient(circle at 50% 56%, rgba(224,162,58,0.26) 0%, rgba(198,61,38,0.14) 36%, rgba(20,18,16,0) 70%), var(--ink-900)";

export type PizzaBadge = { label: string; tone?: "neutral" | "tomato" | "basil" | "amber" };
export type PizzaSize = { label: string; price: number };

export function PizzaCard({
  name = "Pizza",
  ingredients = "",
  allergens = null,
  price,
  was = null,
  sizes = [],
  image = null,
  badges = [],
  rating = null,
  ratingCount = null,
  onAdd,
  onOpenOptions,
  layout = "vertical",
  focus = null,
  view3d = null,
  style = {},
  ...rest
}: {
  name?: string;
  ingredients?: string;
  /** Allergènes confirmés, déjà formatés (« gluten, lait ») — null tant que le pizzaiolo n'a pas relu. */
  allergens?: string | null;
  price: number;
  was?: number | null;
  /** Tailles/formats avec leur prix ; non vide = « dès X € » + sélecteur à l'ajout. */
  sizes?: PizzaSize[];
  image?: string | null;
  badges?: PizzaBadge[];
  rating?: number | null;
  ratingCount?: number | null;
  onAdd?: (size?: PizzaSize) => void;
  /** Si fourni, le bouton Ajouter ouvre la popup d'options (tailles + suppléments) au lieu du panneau inline. */
  onOpenOptions?: () => void;
  layout?: "vertical" | "horizontal";
  /** Point focal de l'image en % (50/50 = centre), gardé visible au recadrage. */
  focus?: { x: number; y: number } | null;
  /** Couches de la vue 3D éclatée (pizza, burger ou salade avec l'option activée) : la photo ouvre la 3D, pastille « 3D » à la place de la loupe ; sans photo, le plat dessiné entier en tient lieu. */
  view3d?: View3dReady | null;
  style?: React.CSSProperties;
} & React.HTMLAttributes<HTMLDivElement>) {
  const horizontal = layout === "horizontal";
  const hasSizes = sizes.length > 0;
  const minPrice = hasSizes ? Math.min(...sizes.map((s) => s.price)) : price;
  // Sélecteur de taille déplié (articles multi-formats).
  const [showSizes, setShowSizes] = React.useState(false);
  const [zoom, setZoom] = React.useState(false);
  const [show3d, setShow3d] = React.useState(false);
  // Vignette 3D impossible (pas de WebGL) : retour au placeholder, plus de 3D à ouvrir.
  const [stillFailed, setStillFailed] = React.useState(false);

  // Position du crop : le point focal choisi par le pizzaiolo (50/50 = centre).
  const focusPos = `${focus?.x ?? 50}% ${focus?.y ?? 50}%`;
  // Avec la vue 3D, la photo ouvre la 3D (la photo reste accessible depuis la
  // visionneuse) ; sinon elle s'agrandit. Sans photo, le plat dessiné la remplace.
  const opens3d = Boolean(view3d) && !stillFailed;
  const drawn = !image && opens3d;
  const clickable = opens3d || Boolean(image);
  const pillRef = React.useRef<HTMLDivElement>(null);
  const photo = (
    <div
      onClick={clickable ? (e) => { e.stopPropagation(); if (opens3d) setShow3d(true); else setZoom(true); } : undefined}
      role={clickable ? "button" : undefined}
      aria-label={opens3d ? `Voir ${name} en 3D, couche par couche` : image ? `Agrandir la photo de ${name}` : undefined}
      title={opens3d ? "Voir en 3D" : undefined}
      onMouseEnter={opens3d ? () => { if (pillRef.current) pillRef.current.style.background = "var(--tomato-500)"; } : undefined}
      onMouseLeave={opens3d ? () => { if (pillRef.current) pillRef.current.style.background = "rgba(20,18,16,0.55)"; } : undefined}
      style={{
        position: "relative",
        flex: "none",
        width: horizontal ? 116 : "100%",
        // Ratio fixe (pas de hauteur figée) : le cadrage est identique sur
        // tous les écrans, mobile compris.
        height: horizontal ? 116 : undefined,
        aspectRatio: horizontal ? undefined : "var(--card-image-ratio)",
        borderRadius: horizontal ? "var(--radius-sm)" : "0",
        background: image ? `url(${image}) ${focusPos}/cover no-repeat` : drawn ? DRAWN_BACKGROUND : "var(--card-image-fallback)",
        overflow: "hidden",
        cursor: opens3d ? "pointer" : image ? "zoom-in" : "default",
      }}
    >
      {drawn && view3d && <Pizza3DStill layers={view3d.layers} form={view3d.form} seed={name} onUnavailable={() => setStillFailed(true)} />}
      {!image && !drawn && (
        <span
          style={{
            position: "absolute",
            inset: 0,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontFamily: "var(--font-display)",
            fontWeight: 700,
            fontSize: horizontal ? 32 : 46,
            color: "rgba(255,255,255,0.45)",
            textTransform: "uppercase",
          }}
        >
          {name.charAt(0)}
        </span>
      )}
      {badges.length > 0 && !horizontal && (
        <div style={{ position: "absolute", top: 12, left: 12, display: "flex", gap: 6 }}>
          {badges.map((b, i) => (
            <Badge key={i} tone={b.tone || "tomato"} solid>
              {b.label}
            </Badge>
          ))}
        </div>
      )}
      {opens3d ? (
        // Pastille « 3D » à la place de la loupe : toute la photo est le bouton.
        <div
          ref={pillRef}
          aria-hidden
          style={{
            position: "absolute",
            bottom: horizontal ? 6 : 12,
            right: horizontal ? 6 : 12,
            display: "inline-flex",
            alignItems: "center",
            gap: 5,
            padding: horizontal ? "3px 7px" : "5px 10px",
            borderRadius: "var(--radius-pill)",
            border: "1px solid rgba(255,255,255,0.4)",
            background: "rgba(20,18,16,0.55)",
            backdropFilter: "blur(2px)",
            color: "var(--cream-50)",
            fontFamily: "var(--font-display)",
            fontWeight: 700,
            fontSize: horizontal ? 11 : 12.5,
            letterSpacing: "0.08em",
            lineHeight: 1,
            transition: "background var(--dur-base) var(--ease-out)",
          }}
        >
          <Layers size={horizontal ? 12 : 14} /> 3D
        </div>
      ) : image && (
        <div
          aria-hidden
          style={{
            position: "absolute",
            bottom: horizontal ? 6 : 12,
            right: horizontal ? 6 : 12,
            width: horizontal ? 24 : 30,
            height: horizontal ? 24 : 30,
            borderRadius: "50%",
            background: "rgba(20,18,16,0.45)",
            backdropFilter: "blur(2px)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            color: "var(--cream-50)",
          }}
        >
          <ZoomIn size={horizontal ? 13 : 16} />
        </div>
      )}
    </div>
  );
  return (
    <>
    <div
      style={{
        display: "flex",
        flexDirection: horizontal ? "row" : "column",
        gap: horizontal ? 16 : 0,
        background: "var(--card-bg)",
        border: "var(--card-border)",
        borderRadius: "var(--card-radius)",
        boxShadow: "var(--card-shadow)",
        overflow: "hidden",
        padding: horizontal ? 14 : 0,
        transition: "transform var(--dur-base) var(--ease-out), box-shadow var(--dur-base) var(--ease-out)",
        ...style,
      }}
      onMouseEnter={(e) => {
        e.currentTarget.style.transform = "translateY(var(--card-lift))";
        e.currentTarget.style.boxShadow = "var(--card-shadow-hover)";
      }}
      onMouseLeave={(e) => {
        e.currentTarget.style.transform = "none";
        e.currentTarget.style.boxShadow = "var(--card-shadow)";
      }}
      {...rest}
    >
      {photo}
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          flex: 1,
          padding: horizontal ? 0 : "18px 18px 20px",
          minWidth: 0,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 8, justifyContent: "space-between" }}>
          <h3
            style={{
              margin: 0,
              fontFamily: "var(--font-display)",
              fontWeight: 600,
              textTransform: "uppercase",
              letterSpacing: "0.01em",
              fontSize: 20,
              color: "var(--ink-900)",
              lineHeight: 1.1,
            }}
          >
            {name}
          </h3>
          {horizontal && badges[0] && <Badge tone={badges[0].tone || "tomato"}>{badges[0].label}</Badge>}
        </div>
        {ingredients && (
          <p style={{ margin: "7px 0 0", fontFamily: "var(--font-text)", fontSize: 14, lineHeight: 1.5, color: "var(--text-muted)" }}>
            {ingredients}
          </p>
        )}
        {allergens && (
          <p style={{ margin: "6px 0 0", fontFamily: "var(--font-text)", fontSize: 12, lineHeight: 1.45, color: "var(--text-subtle)" }}>
            <span style={{ fontWeight: 600 }}>Allergènes :</span> {allergens}
          </p>
        )}
        {rating != null && (
          <div style={{ marginTop: 10 }}>
            <Rating value={rating} count={ratingCount} size={14} />
          </div>
        )}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, marginTop: "auto", paddingTop: 16 }}>
          <span style={{ display: "inline-flex", alignItems: "baseline", gap: 6 }}>
            {hasSizes && (
              <span style={{ fontFamily: "var(--font-text)", fontSize: 13, color: "var(--text-muted)" }}>dès</span>
            )}
            <PriceTag amount={minPrice} was={hasSizes ? null : was} size="md" />
          </span>
          <button
            type="button"
            onClick={() => (onOpenOptions ? onOpenOptions() : hasSizes ? setShowSizes((v) => !v) : onAdd?.())}
            aria-label={`Ajouter ${name}`}
            aria-expanded={!onOpenOptions && hasSizes ? showSizes : undefined}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 8,
              fontFamily: "var(--font-display)",
              fontWeight: 600,
              textTransform: "uppercase",
              letterSpacing: "0.04em",
              fontSize: 13,
              color: "var(--cream-50)",
              background: "var(--tomato-500)",
              border: "none",
              padding: "10px 16px",
              borderRadius: "var(--radius-pill)",
              cursor: "pointer",
              transition: "background var(--dur-base) var(--ease-out), transform var(--dur-fast) var(--ease-out)",
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.background = "var(--tomato-600)";
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.background = "var(--tomato-500)";
              e.currentTarget.style.transform = "none";
            }}
            onMouseDown={(e) => {
              e.currentTarget.style.transform = "scale(0.95)";
            }}
            onMouseUp={(e) => {
              e.currentTarget.style.transform = "none";
            }}
          >
            <span style={{ fontSize: 18, lineHeight: 0 }}>+</span> Ajouter
          </button>
        </div>
        {!onOpenOptions && hasSizes && showSizes && (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 12 }}>
            {sizes.map((s) => (
              <button
                key={s.label}
                type="button"
                onClick={() => {
                  onAdd?.(s);
                  setShowSizes(false);
                }}
                aria-label={`Ajouter ${name} — ${s.label}`}
                style={{
                  fontFamily: "var(--font-text)",
                  fontWeight: 600,
                  fontSize: 13.5,
                  color: "var(--ink-900)",
                  background: "var(--surface-card)",
                  border: "1px solid var(--tomato-500)",
                  padding: "8px 14px",
                  borderRadius: "var(--radius-pill)",
                  cursor: "pointer",
                  transition: "background var(--dur-base) var(--ease-out), color var(--dur-base) var(--ease-out)",
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.background = "var(--tomato-500)";
                  e.currentTarget.style.color = "var(--cream-50)";
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.background = "var(--surface-card)";
                  e.currentTarget.style.color = "var(--ink-900)";
                }}
              >
                {s.label} ·{" "}
                {s.price.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €
              </button>
            ))}
          </div>
        )}
      </div>
    </div>

    {show3d && view3d && (
      <Pizza3DViewer name={name} layers={view3d.layers} form={view3d.form} photoUrl={image} onClose={() => setShow3d(false)} />
    )}

    {zoom && image && <PhotoZoom image={image} name={name} ingredients={ingredients} onClose={() => setZoom(false)} />}
    </>
  );
}
