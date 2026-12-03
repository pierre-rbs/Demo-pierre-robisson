"use client";
/**
 * Forneria — la feuille remontante du poste de salle.
 *
 * Sur un téléphone, un panneau qui monte du bas doit se refermer comme sur un
 * téléphone : en le repoussant du pouce.
 *
 * CE QUI REND LA CHOSE DÉLICATE. Un `touchmove` posé par React est PASSIF : on
 * ne peut pas y appeler preventDefault(). Le navigateur part donc en défilement
 * avant nous, la feuille reste sur place, et le geste finit dans la page —
 * jusqu'au « tirer pour recharger » de Safari, qui recharge la page en plein
 * service. D'où le listener natif non passif ci-dessous : dès qu'on tranche
 * pour la feuille, on prend la main sur le geste et le navigateur ne l'a plus.
 *
 * Le glissement ne prend d'ailleurs la main QUE si le contenu est déjà en haut
 * de son défilement — sinon on lit le ticket, on ne le referme pas. Et pendant
 * l'ouverture, la page dessous est verrouillée : rien ne bouge derrière.
 *
 * La position suit le doigt par écriture directe sur le style, pas par un état
 * React : un rendu par pixel de déplacement se voit, et c'est justement ce
 * décalage entre le doigt et la feuille qu'on cherche à supprimer.
 */
import * as React from "react";

/** Distance (px) au-delà de laquelle on lâche la feuille, sans regarder la vitesse. */
const DISMISS_PX = 110;
/** Vitesse (px/ms) qui suffit à fermer même sur un geste court et sec. */
const DISMISS_VELOCITY = 0.5;
/** Durée de l'ouverture et de la fermeture — la même des deux côtés. */
const ANIM_MS = 240;
/** Il faut ce déplacement pour trancher entre glisser la feuille et défiler dedans. */
const AXIS_SLOP = 6;
/** Le voile s'efface à mesure que la feuille descend. */
const FADE_PX = 420;

type Mode = "undecided" | "sheet" | "content";
type Gesture = { id: number; startY: number; lastY: number; lastAt: number; mode: Mode };

/** Remonte du point touché jusqu'à la feuille : un défilement déjà entamé garde la main. */
function contentAtTop(from: EventTarget | null, panel: HTMLElement): boolean {
  let node = from instanceof HTMLElement ? from : null;
  while (node && node !== panel) {
    if (node.scrollHeight > node.clientHeight + 1 && node.scrollTop > 0) return false;
    node = node.parentElement;
  }
  return true;
}

export function BottomSheet({
  open,
  onClose,
  label,
  children,
}: {
  open: boolean;
  onClose: () => void;
  /** Nom du panneau pour les lecteurs d'écran. */
  label: string;
  children: React.ReactNode;
}) {
  // La feuille reste montée le temps de redescendre : sinon elle disparaît d'un
  // coup et le geste n'a pas de fin visible.
  const [mounted, setMounted] = React.useState(open);
  const [shown, setShown] = React.useState(false);
  const panelRef = React.useRef<HTMLDivElement | null>(null);
  const backdropRef = React.useRef<HTMLDivElement | null>(null);
  const gestureRef = React.useRef<Gesture | null>(null);
  // Un glissement ne doit pas déclencher le clic « fermer » de la poignée.
  const movedRef = React.useRef(false);

  React.useEffect(() => {
    if (open) {
      setMounted(true);
      const id = requestAnimationFrame(() => setShown(true));
      return () => cancelAnimationFrame(id);
    }
    setShown(false);
    const t = setTimeout(() => setMounted(false), ANIM_MS);
    return () => clearTimeout(t);
  }, [open]);

  // Page verrouillée tant que la feuille est là : ce qui est dessous ne défile
  // pas, et « tirer pour recharger » ne peut plus se déclencher.
  React.useEffect(() => {
    if (!mounted) return;
    const root = document.documentElement;
    root.classList.add("forn-sheet-lock");
    return () => root.classList.remove("forn-sheet-lock");
  }, [mounted]);

  React.useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  /* --- Le geste ------------------------------------------------------------ */

  const paint = React.useCallback((y: number) => {
    const panel = panelRef.current;
    if (panel) {
      panel.style.transition = "none";
      panel.style.transform = `translateY(${y}px)`;
    }
    const backdrop = backdropRef.current;
    if (backdrop) {
      backdrop.style.transition = "none";
      backdrop.style.opacity = String(Math.max(0, 1 - y / FADE_PX));
    }
  }, []);

  /** Rend la position à la feuille de style : plus aucun reliquat en ligne. */
  const release = React.useCallback(() => {
    for (const el of [panelRef.current, backdropRef.current]) {
      if (!el) continue;
      el.style.transition = "";
      el.style.transform = "";
      el.style.opacity = "";
    }
  }, []);

  React.useEffect(() => {
    const panel = panelRef.current;
    if (!mounted || !panel) return;

    const start = (id: number, y: number) => {
      gestureRef.current = { id, startY: y, lastY: y, lastAt: performance.now(), mode: "undecided" };
      movedRef.current = false;
    };

    /** Renvoie true quand la feuille a pris le geste — l'appelant coupe alors le navigateur. */
    const move = (id: number, y: number, target: EventTarget | null): boolean => {
      const g = gestureRef.current;
      if (!g || g.id !== id) return false;
      const dy = y - g.startY;
      if (g.mode === "undecided") {
        if (Math.abs(dy) < AXIS_SLOP) return false;
        // Vers le haut, ou sur une liste déjà défilée : c'est le contenu qui bouge.
        g.mode = dy > 0 && contentAtTop(target, panel) ? "sheet" : "content";
      }
      if (g.mode !== "sheet") return false;
      movedRef.current = true;
      g.lastY = y;
      g.lastAt = performance.now();
      paint(Math.max(0, dy));
      return true;
    };

    const end = (id: number, y: number) => {
      const g = gestureRef.current;
      gestureRef.current = null;
      if (!g || g.id !== id || g.mode !== "sheet") return;
      const dy = Math.max(0, y - g.startY);
      const dt = Math.max(1, performance.now() - g.lastAt);
      const velocity = (y - g.lastY) / dt;
      // Fermer ou revenir : dans les deux cas la position repasse au style, donc
      // jamais de voile invisible qui resterait à bloquer les taps.
      release();
      if (dy >= DISMISS_PX || velocity >= DISMISS_VELOCITY) onClose();
    };

    const cancel = () => {
      gestureRef.current = null;
      release();
    };

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) return cancel();
      start(e.touches[0].identifier, e.touches[0].clientY);
    };
    const onTouchMove = (e: TouchEvent) => {
      const t = e.touches[0];
      if (!t) return;
      // preventDefault() ne vaut que sur un listener non passif : c'est tout
      // l'objet de ce câblage natif.
      if (move(t.identifier, t.clientY, e.target)) e.preventDefault();
    };
    const onTouchEnd = (e: TouchEvent) => {
      const t = e.changedTouches[0];
      if (t) end(t.identifier, t.clientY);
      else cancel();
    };

    // La souris (bureau, tests) passe par les mêmes règles.
    const MOUSE = -1;
    const onPointerDown = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      if (e.button !== 0) return;
      start(MOUSE, e.clientY);
    };
    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      move(MOUSE, e.clientY, e.target);
    };
    const onPointerUp = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      end(MOUSE, e.clientY);
    };

    panel.addEventListener("touchstart", onTouchStart, { passive: true });
    panel.addEventListener("touchmove", onTouchMove, { passive: false });
    panel.addEventListener("touchend", onTouchEnd);
    panel.addEventListener("touchcancel", cancel);
    panel.addEventListener("pointerdown", onPointerDown);
    // Sur la fenêtre : un doigt qui sort de la feuille finit quand même son
    // geste, et rien ne reste coincé à mi-course.
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", cancel);
    return () => {
      panel.removeEventListener("touchstart", onTouchStart);
      panel.removeEventListener("touchmove", onTouchMove);
      panel.removeEventListener("touchend", onTouchEnd);
      panel.removeEventListener("touchcancel", cancel);
      panel.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", cancel);
      cancel();
    };
  }, [mounted, onClose, paint, release]);

  if (!mounted) return null;

  return (
    <div
      ref={backdropRef}
      onClick={onClose}
      className={`forn-sheet-backdrop${shown ? " is-open" : ""}`}
      style={{ transitionDuration: `${ANIM_MS}ms` }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        onClick={(e) => e.stopPropagation()}
        className={`forn-sheet${shown ? " is-open" : ""}`}
        style={{ transitionDuration: `${ANIM_MS}ms` }}
      >
        {/* La poignée : zone de préhension généreuse, et le navigateur n'a rien
            à y faire — le geste y est à nous du premier pixel. */}
        <button
          type="button"
          onClick={() => {
            if (!movedRef.current) onClose();
          }}
          aria-label="Fermer le ticket"
          style={{ border: "none", background: "transparent", padding: "14px 0 10px", display: "grid", placeItems: "center", cursor: "pointer", touchAction: "none", flex: "none" }}
        >
          <span style={{ width: 44, height: 4, borderRadius: 4, background: "var(--stone-300)", display: "block" }} />
        </button>
        <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column" }}>{children}</div>
      </div>
    </div>
  );
}
