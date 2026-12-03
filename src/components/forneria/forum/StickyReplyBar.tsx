"use client";
/**
 * Forneria — sur mobile, la barre « Répondre » collée en bas de l'écran
 * (cachée ≥ 760px par le CSS). Elle s'efface dès que le composeur est à
 * l'écran : inutile de proposer d'y aller quand on y est.
 */
import * as React from "react";
import { COMPOSER_ANCHOR } from "./TopicInteractions";

export function StickyReplyBar({ label = "Répondre" }: { label?: string }) {
  const [hidden, setHidden] = React.useState(false);

  React.useEffect(() => {
    const target = document.getElementById(COMPOSER_ANCHOR);
    if (!target || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([entry]) => setHidden(entry.isIntersecting), { threshold: 0.2 });
    io.observe(target);
    return () => io.disconnect();
  }, []);

  if (hidden) return null;
  return (
    <div className="forum-sticky">
      <a href={`#${COMPOSER_ANCHOR}`} className="forum-btn forum-btn--primary forum-btn--lg forum-btn--block">
        {label}
      </a>
    </div>
  );
}
