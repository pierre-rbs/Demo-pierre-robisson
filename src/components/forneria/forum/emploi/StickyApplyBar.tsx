"use client";
/**
 * Forneria — la barre « Postuler » collée en bas de l'écran sur mobile.
 * Elle mène à la section #postuler et s'efface dès que cette section est à
 * l'écran : pas de bouton qui recouvre le formulaire qu'il ouvre.
 */
import * as React from "react";
import { Button } from "@/components/forneria/ui";

export function StickyApplyBar({ label = "Postuler" }: { label?: string }) {
  const [hidden, setHidden] = React.useState(false);

  React.useEffect(() => {
    const target = document.getElementById("postuler");
    if (!target || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([entry]) => setHidden(entry.isIntersecting), { threshold: 0.15 });
    io.observe(target);
    return () => io.disconnect();
  }, []);

  return (
    <>
      <div className="jobs-sticky-spacer" aria-hidden />
      <div className="jobs-sticky" style={{ transform: hidden ? "translateY(110%)" : "none", transition: "transform var(--dur-base) var(--ease-out)" }}>
        <Button
          type="button"
          size="lg"
          fullWidth
          onClick={() => document.getElementById("postuler")?.scrollIntoView({ behavior: "smooth", block: "start" })}
        >
          {label}
        </Button>
      </div>
    </>
  );
}
