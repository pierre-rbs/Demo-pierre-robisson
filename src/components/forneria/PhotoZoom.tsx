"use client";
/**
 * PhotoZoom — agrandissement plein écran de la photo d'un article, ses
 * ingrédients en légendes reliées à l'image par de petites flèches (à gauche
 * et à droite ; au-dessus et en dessous sur écran étroit). Fermeture au clic
 * sur le voile, sur la croix ou à Échap. Partagé par la carte produit et
 * l'ardoise de la pizza du moment.
 */
import * as React from "react";
import { X } from "lucide-react";

export function PhotoZoom({
  image,
  name,
  ingredients = "",
  onClose,
}: {
  image: string;
  name: string;
  /** Liste séparée par des virgules — vide : pas de légendes. */
  ingredients?: string;
  onClose: () => void;
}) {
  // Écran étroit : les callouts d'ingrédients passent au-dessus/en dessous de l'image.
  const [narrow, setNarrow] = React.useState(false);
  const onCloseRef = React.useRef(onClose);
  onCloseRef.current = onClose;

  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onCloseRef.current();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  React.useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia("(max-width: 760px)");
    const update = () => setNarrow(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  const ingredientList = React.useMemo(
    () => ingredients.split(",").map((s) => s.trim()).filter(Boolean),
    [ingredients]
  );
  // Large : alternance gauche/droite. Étroit : première moitié en haut, seconde en bas.
  const sideA = narrow
    ? ingredientList.slice(0, Math.ceil(ingredientList.length / 2))
    : ingredientList.filter((_, i) => i % 2 === 0);
  const sideB = narrow
    ? ingredientList.slice(Math.ceil(ingredientList.length / 2))
    : ingredientList.filter((_, i) => i % 2 === 1);
  const hasCallouts = ingredientList.length > 0;

  return (
    <div
      onClick={onClose}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 200,
        background: "rgba(20,18,16,0.82)",
        backdropFilter: "blur(4px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: narrow ? "56px 12px 20px" : 24,
        cursor: "zoom-out",
        overflow: "auto",
      }}
    >
      <style>{`@keyframes forneriaCalloutIn { from { opacity: 0; } }`}</style>
      <button
        type="button"
        onClick={onClose}
        aria-label="Fermer"
        style={{
          position: "absolute",
          top: 20,
          right: 20,
          width: 44,
          height: 44,
          borderRadius: "50%",
          border: "none",
          background: "rgba(255,255,255,0.14)",
          color: "var(--cream-50)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          cursor: "pointer",
        }}
      >
        <X size={22} />
      </button>
      <div
        style={{
          display: "flex",
          flexDirection: narrow ? "column" : "row",
          alignItems: "center",
          justifyContent: "center",
          gap: narrow ? 10 : 20,
          maxWidth: "100%",
        }}
      >
        {hasCallouts && (
          <IngredientCallouts items={sideA} side={narrow ? "top" : "left"} startIndex={0} />
        )}
        <figure style={{ margin: 0, display: "flex", flexDirection: "column", alignItems: "center", gap: 14, minWidth: 0 }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={image}
            alt={name}
            onClick={(e) => e.stopPropagation()}
            style={{
              maxWidth: narrow ? "88vw" : hasCallouts ? "min(56vw, 640px)" : "min(90vw, 720px)",
              maxHeight: narrow ? (hasCallouts ? "46vh" : "74vh") : "78vh",
              objectFit: "contain",
              borderRadius: "var(--radius-md)",
              boxShadow: "var(--shadow-lg)",
              cursor: "default",
            }}
          />
          <figcaption
            style={{
              fontFamily: "var(--font-display)",
              fontWeight: 600,
              textTransform: "uppercase",
              letterSpacing: "0.04em",
              fontSize: 16,
              color: "var(--cream-50)",
            }}
          >
            {name}
          </figcaption>
        </figure>
        {hasCallouts && (
          <IngredientCallouts items={sideB} side={narrow ? "bottom" : "right"} startIndex={sideA.length} />
        )}
      </div>
    </div>
    
  );
}

/**
 * Petite flèche fine orientée vers l'image. `tilt` (degrés) incline la flèche
 * pour la faire converger vers le centre de l'image.
 */
function CalloutArrow({ dir, tilt = 0 }: { dir: "right" | "left" | "down" | "up"; tilt?: number }) {
  const isVertical = dir === "down" || dir === "up";
  if (isVertical) {
    // Base verticale pointant en bas ; « up » obtenu par miroir.
    const transform = dir === "up" ? "scale(1,-1) translate(0,-32)" : undefined;
    return (
      <svg width={20} height={24} viewBox="0 0 32 32" fill="none" aria-hidden style={{ flex: "none", display: "block", color: "var(--amber-400)" }}>
        <g transform={transform} stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
          <path d="M8 4 C 15 6.5, 20 13, 21 26" />
          <path d="M16.4 20.6 L21 26 L24.6 19.7" />
        </g>
      </svg>
    );
  }
  // Base horizontale pointant à droite ; « left » obtenu par miroir.
  // La queue est tracée pile au centre vertical (y=8/16) et la rotation pivote
  // autour de la queue (côté texte) : le texte reste aligné, seule la pointe
  // s'incline vers l'image.
  const transform = dir === "left" ? "scale(-1,1) translate(-46,0)" : undefined;
  return (
    <svg
      width={42}
      height={15}
      viewBox="0 0 46 16"
      fill="none"
      aria-hidden
      style={{
        flex: "none",
        display: "block",
        color: "var(--amber-400)",
        transform: tilt ? `rotate(${tilt}deg)` : undefined,
        transformOrigin: dir === "left" ? "right center" : "left center",
      }}
    >
      <g transform={transform} stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round">
        <path d="M2 8 C 16 10, 30 8.5, 43 7" />
        <path d="M36.7 4.7 L43 7 L37.4 10.7" />
      </g>
    </svg>
  );
}

/**
 * Liste d'ingrédients disposée sur un côté de l'image agrandie, chaque
 * ingrédient relié à l'image par une petite flèche.
 */
function IngredientCallouts({
  items,
  side,
  startIndex,
}: {
  items: string[];
  side: "left" | "right" | "top" | "bottom";
  startIndex: number;
}) {
  if (items.length === 0) return null;
  const vertical = side === "left" || side === "right";
  const arrowDir = side === "left" ? "right" : side === "right" ? "left" : side === "top" ? "down" : "up";
  return (
    <ul
      onClick={(e) => e.stopPropagation()}
      style={{
        listStyle: "none",
        margin: 0,
        padding: 0,
        display: "flex",
        flexDirection: vertical ? "column" : "row",
        flexWrap: vertical ? "nowrap" : "wrap",
        justifyContent: vertical ? "space-evenly" : "center",
        alignItems: vertical ? (side === "left" ? "flex-end" : "flex-start") : side === "top" ? "flex-end" : "flex-start",
        alignSelf: vertical ? "stretch" : "auto",
        gap: vertical ? 14 : "6px 18px",
        width: vertical ? "clamp(110px, 18vw, 200px)" : "auto",
        maxWidth: vertical ? undefined : "92vw",
        flex: "none",
        cursor: "default",
      }}
    >
      {items.map((ing, i) => {
        // Position relative au centre vertical (-1 en haut, +1 en bas) : les
        // flèches s'inclinent pour converger vers le centre de l'image.
        const centerOffset = items.length > 1 ? (i - (items.length - 1) / 2) / ((items.length - 1) / 2) : 0;
        const tilt = vertical ? Math.round(centerOffset * 14) * (side === "left" ? -1 : 1) : 0;
        return (
        <li
          key={`${ing}-${i}`}
          style={{
            display: "flex",
            flexDirection: vertical ? "row" : "column",
            alignItems: "center",
            gap: vertical ? 8 : 2,
            fontFamily: "var(--font-text)",
            fontStyle: "italic",
            fontSize: vertical ? 14 : 12.5,
            lineHeight: 1.25,
            color: "var(--cream-50)",
            textShadow: "0 1px 8px rgba(0,0,0,0.55)",
            textAlign: side === "left" ? "right" : side === "right" ? "left" : "center",
            // Léger décalage alterné pour un rendu organique, façon ardoise.
            transform: vertical ? `translateX(${(i % 2 === 0 ? 4 : -8) * (side === "left" ? 1 : -1)}px)` : undefined,
            animation: "forneriaCalloutIn 0.45s ease-out both",
            animationDelay: `${0.12 + (startIndex + i) * 0.06}s`,
          }}
        >
          {(side === "left" || side === "top") && <span>{ing}</span>}
          <CalloutArrow dir={arrowDir} tilt={tilt} />
          {(side === "right" || side === "bottom") && <span>{ing}</span>}
        </li>
        );
      })}
    </ul>
  );
}
