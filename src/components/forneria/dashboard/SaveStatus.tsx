"use client";
import * as React from "react";
import { AlertCircle, Check, Loader2 } from "lucide-react";
import type { SaveState } from "@/hooks/useAutoSave";

export function SaveStatus({ state, onRetry }: { state: SaveState; onRetry: () => void }) {
  const meta: Record<SaveState, { label: string; color: string; bg: string; icon: React.ReactNode }> = {
    saved: { label: "Enregistré", color: "var(--basil-700, #2F5D3A)", bg: "var(--basil-50, #eef3ea)", icon: <Check size={15} /> },
    dirty: { label: "Enregistrement auto…", color: "var(--text-muted)", bg: "var(--cream-200)", icon: <Loader2 size={15} className="forn-spin" /> },
    saving: { label: "Enregistrement…", color: "var(--text-muted)", bg: "var(--cream-200)", icon: <Loader2 size={15} className="forn-spin" /> },
    error: { label: "Échec — réessayer", color: "var(--tomato-600, #C63D26)", bg: "var(--tomato-50, #fbeae7)", icon: <AlertCircle size={15} /> },
  };
  const m = meta[state];
  const clickable = state === "error" || state === "dirty";
  return (
    <button
      type="button"
      onClick={clickable ? onRetry : undefined}
      title={clickable ? "Enregistrer maintenant" : undefined}
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 7,
        border: "1px solid var(--border-hair)",
        background: m.bg,
        color: m.color,
        borderRadius: "var(--radius-pill)",
        padding: "8px 14px",
        fontFamily: "var(--font-text)",
        fontSize: 13,
        fontWeight: 600,
        cursor: clickable ? "pointer" : "default",
      }}
    >
      {m.icon}
      {m.label}
      <style>{`@keyframes forn-spin{to{transform:rotate(360deg)}} .forn-spin{animation:forn-spin 0.8s linear infinite}`}</style>
    </button>
  );
}
