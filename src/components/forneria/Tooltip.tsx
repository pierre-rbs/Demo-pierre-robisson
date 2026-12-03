"use client";
/**
 * Forneria — bulle ancrée sur un élément de l'écran. Deux usages, un seul
 * mécanisme de placement :
 *  - l'infobulle au survol (`tone="dark"`, non interactive) — instantanée,
 *    sans le délai d'une seconde du `title` natif, et sans sa mise en forme
 *    imposée par le système ;
 *  - le petit panneau au clic (`tone="card"`, `interactive`) — il prend le
 *    pointeur, se ferme sur Échap, au clic dehors et au défilement.
 *
 * Le placement est en `position: fixed` à partir d'un DOMRect : la bulle
 * n'est donc jamais clippée par la grille qui la déclenche, et n'a pas besoin
 * d'un ancêtre positionné. Elle sort au-dessus de l'ancre, bascule en dessous
 * quand le haut manque, et se recadre pour ne jamais sortir de la fenêtre.
 */
import * as React from "react";

export type TooltipAnchor = { top: number; left: number; width: number; height: number };

/** getBoundingClientRect() réduit à ce dont la bulle a besoin. */
export function anchorOf(el: Element): TooltipAnchor {
  const r = el.getBoundingClientRect();
  return { top: r.top, left: r.left, width: r.width, height: r.height };
}

/** L'écart entre l'ancre et la bulle, flèche comprise. */
const GAP = 9;
const EDGE = 8;
const ARROW = 8;

export function Tooltip({
  anchor,
  tone = "dark",
  interactive = false,
  onDismiss,
  children,
}: {
  anchor: TooltipAnchor;
  tone?: "dark" | "card";
  /** La bulle prend le pointeur et se ferme d'elle-même (panneau au clic). */
  interactive?: boolean;
  onDismiss?: () => void;
  children: React.ReactNode;
}) {
  const ref = React.useRef<HTMLDivElement>(null);
  const [pos, setPos] = React.useState<{ top: number; left: number; arrow: number; below: boolean } | null>(null);

  const place = React.useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const { width, height } = el.getBoundingClientRect();
    const below = anchor.top - height - GAP < EDGE;
    const top = below ? anchor.top + anchor.height + GAP : anchor.top - height - GAP;
    const centre = anchor.left + anchor.width / 2;
    const left = Math.min(Math.max(EDGE, centre - width / 2), Math.max(EDGE, window.innerWidth - width - EDGE));
    const next = { top, left, arrow: Math.min(Math.max(12, centre - left), width - 12), below };
    // Le garde-fou de la boucle : replacer la bulle la fait re-mesurer.
    setPos((prev) =>
      prev && prev.top === next.top && prev.left === next.left && prev.arrow === next.arrow && prev.below === next.below
        ? prev
        : next,
    );
  }, [anchor.top, anchor.left, anchor.width, anchor.height]);

  // Placée avant la première peinture, puis re-placée si son contenu change de
  // taille : un message d'erreur qui apparaît dans le panneau le fait grandir,
  // et une bulle ancrée par son haut viendrait recouvrir la case.
  React.useLayoutEffect(() => {
    place();
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(place);
    ro.observe(el);
    return () => ro.disconnect();
  }, [place]);

  const dismissRef = React.useRef(onDismiss);
  dismissRef.current = onDismiss;

  React.useEffect(() => {
    if (!interactive) return;
    const close = () => dismissRef.current?.();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) close();
    };
    document.addEventListener("keydown", onKey);
    // `capture` : le panneau se ferme même si le clic est stoppé en chemin, et
    // le défilement le ferme plutôt que de le laisser flotter loin de l'ancre.
    document.addEventListener("pointerdown", onDown, true);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [interactive]);

  const dark = tone === "dark";
  const surface = dark ? "var(--ink-900)" : "var(--surface-card)";
  const edge = dark ? "var(--ink-900)" : "var(--border-hair)";

  return (
    <div
      ref={ref}
      role={interactive ? "dialog" : "tooltip"}
      style={{
        position: "fixed",
        top: pos?.top ?? 0,
        left: pos?.left ?? 0,
        zIndex: 60,
        // Tant que la bulle n'est pas mesurée elle ne doit pas clignoter en
        // haut à gauche : l'effet de layout la replace avant le premier rendu.
        visibility: pos ? "visible" : "hidden",
        pointerEvents: interactive ? "auto" : "none",
        maxWidth: 280,
        background: surface,
        color: dark ? "var(--cream-100)" : "var(--ink-800)",
        border: `1px solid ${edge}`,
        borderRadius: "var(--radius-sm)",
        boxShadow: "var(--shadow-md)",
        padding: dark ? "8px 11px" : 12,
        fontFamily: "var(--font-text)",
        fontSize: 12.5,
        lineHeight: 1.45,
      }}
    >
      {children}
      <span
        aria-hidden
        style={{
          position: "absolute",
          left: (pos?.arrow ?? 0) - ARROW / 2,
          [pos?.below ? "top" : "bottom"]: -ARROW / 2 - 1,
          width: ARROW,
          height: ARROW,
          background: surface,
          borderRight: `1px solid ${edge}`,
          borderBottom: `1px solid ${edge}`,
          transform: pos?.below ? "rotate(225deg)" : "rotate(45deg)",
        }}
      />
    </div>
  );
}
