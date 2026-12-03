"use client";
import * as React from "react";
import { X } from "lucide-react";
import { IconButton } from "./ui";
import { AdminBadge } from "./AdminMark";
import { lockBodyScroll, unlockBodyScroll } from "./scrollLock";

/**
 * Modale du dashboard : panneau centré sur desktop, plein écran sous 768px
 * (sauf `fullscreenMobile={false}` pour les petites confirmations).
 * Le scroll vit sur le wrap (desktop) ou sur la page du panneau (mobile) ;
 * header et footer restent sticky. Le padding du contenu est laissé aux
 * enfants (les écrans existants gèrent déjà le leur).
 * `fitViewport` bascule le desktop sur le modèle mobile — panneau plafonné à
 * la fenêtre, scroll dans le corps — pour les contenus longs : un panneau plus
 * haut que l'écran dans un wrap centré a son haut inatteignable au scroll.
 */
export function Modal({
  title,
  onClose,
  children,
  width = 560,
  footer,
  headerExtra,
  align = "top",
  fullscreenMobile = true,
  fitViewport = false,
  admin = false,
}: {
  title: React.ReactNode;
  onClose: () => void;
  children: React.ReactNode;
  width?: number;
  footer?: React.ReactNode;
  headerExtra?: React.ReactNode;
  align?: "top" | "center";
  fullscreenMobile?: boolean;
  /** Plafonne le panneau à la hauteur du viewport (desktop) : le corps scrolle. */
  fitViewport?: boolean;
  /** Écran réservé à l'admin plateforme : badge + liseré violet sur le header. */
  admin?: boolean;
}) {
  const panelRef = React.useRef<HTMLDivElement>(null);
  const onCloseRef = React.useRef(onClose);
  onCloseRef.current = onClose;

  React.useEffect(() => {
    lockBodyScroll();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCloseRef.current();
    };
    document.addEventListener("keydown", onKey);
    panelRef.current?.focus();
    return () => {
      unlockBodyScroll();
      document.removeEventListener("keydown", onKey);
    };
  }, []);

  return (
    <>
      <div className="forn-modal-overlay" onClick={onClose} />
      <div className="forn-modal-wrap" data-align={align} data-fs={fullscreenMobile ? "true" : "false"} data-fit={fitViewport ? "true" : "false"}>
        <div
          ref={panelRef}
          tabIndex={-1}
          role="dialog"
          aria-modal="true"
          className="forn-modal-panel"
          style={{ maxWidth: width, outline: "none" }}
        >
          <div className="forn-modal-head" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, padding: "16px 22px", borderBottom: "1px solid var(--border-hair)", background: "var(--cream-50)", ...(admin ? { borderTop: "3px solid var(--admin-500)" } : null) }}>
            <h3 style={{ margin: 0, fontFamily: "var(--font-display)", textTransform: "uppercase", fontSize: 21, color: "var(--ink-900)", minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{title}</h3>
            <div style={{ display: "flex", alignItems: "center", gap: 10, flex: "none" }}>
              {admin && <AdminBadge compact />}
              {headerExtra}
              <IconButton variant="soft" label="Fermer" onClick={onClose}>
                <X size={18} />
              </IconButton>
            </div>
          </div>
          <div className="forn-modal-body" style={{ flex: 1, minHeight: 0 }}>{children}</div>
          {footer && (
            <div className="forn-modal-foot" style={{ padding: "16px 22px", borderTop: "1px solid var(--border-hair)", background: "var(--cream-50)" }}>
              {footer}
            </div>
          )}
        </div>
      </div>
    </>
  );
}
