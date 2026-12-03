"use client";
import * as React from "react";

export const BP = { mobile: 768, wide: 960 } as const;

/**
 * Largeur du viewport ; `null` au premier rendu (SSR + hydratation).
 * Réservé au comportement (fermer un drawer, retirer un iframe du DOM…) :
 * le layout initial doit rester piloté par CSS pour éviter tout flash.
 */
export function useViewport() {
  const [width, setWidth] = React.useState<number | null>(null);
  React.useEffect(() => {
    const on = () => setWidth(window.innerWidth);
    on();
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);
  return { width, isMobile: width !== null && width <= BP.mobile };
}
