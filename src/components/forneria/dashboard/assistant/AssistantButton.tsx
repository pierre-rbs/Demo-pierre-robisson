"use client";
/**
 * Le bouton « Assistant » de l'en-tête du tableau de bord, et sa bulle de
 * découverte — montrée une seule fois, jusqu'au premier clic ou « OK ».
 */
import * as React from "react";
import { Sparkles } from "lucide-react";

const HINT_KEY = "forneria-assistant-hint-seen";

export function AssistantButton({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  const [hint, setHint] = React.useState(false);
  React.useEffect(() => {
    try {
      if (!localStorage.getItem(HINT_KEY)) setHint(true);
    } catch {
      /* stockage indisponible : pas de bulle */
    }
  }, []);
  const dismiss = () => {
    setHint(false);
    try {
      localStorage.setItem(HINT_KEY, "1");
    } catch {
      /* rien à retenir */
    }
  };

  return (
    <span style={{ position: "relative", display: "inline-flex" }}>
      <button
        type="button"
        className={`assistant-launch${open ? " is-open" : ""}`}
        aria-pressed={open}
        aria-label={open ? "Fermer l'assistant" : "Ouvrir l'assistant"}
        onClick={() => {
          dismiss();
          onToggle();
        }}
      >
        <Sparkles size={16} aria-hidden />
        <span>Assistant</span>
      </button>
      {hint && !open && (
        <div className="assistant-hint" role="status">
          <span>Nouveau : dis-moi ce que tu veux changer, je m&apos;en occupe.</span>
          <button type="button" onClick={dismiss}>
            OK
          </button>
        </div>
      )}
    </span>
  );
}
