"use client";
/**
 * Popup « ce site est le tien » (prospection) : même offre que ProspectBanner,
 * mais en modale qui s'ouvre après un délai — le temps que le prospect se soit
 * baladé sur son site. Garde-fous anti-agressivité : une seule ouverture par
 * session de navigation (sessionStorage), et plus jamais après une demande
 * envoyée (localStorage partagé avec le bandeau).
 */
import * as React from "react";
import { Gift, X } from "lucide-react";
import { claimProspectInvite } from "@/lib/forneria/actions/prospect";

/** Délai avant ouverture — 30 s : assez pour explorer, avant que ça décroche. */
const POPUP_DELAY_MS = 30_000;
const SEEN_KEY = "forneria-invite-popup-seen";
/** Posé dès qu'une demande part (popup OU bandeau) : la popup ne revient plus. */
export const INVITE_CLAIMED_KEY = "forneria-invite-claimed";

export function markInviteClaimed() {
  try {
    localStorage.setItem(INVITE_CLAIMED_KEY, "1");
  } catch {
    // Stockage indisponible (navigation privée…) : tant pis, pas bloquant.
  }
}

/** `offer` : l'offre gratuite du lien, accordée (« 14 jours gratuits », « 1 an gratuit »…). */
export function ProspectPopup({ token, pizzeriaName, offer }: { token: string; pizzeriaName: string; offer: string }) {
  const [open, setOpen] = React.useState(false);
  const [email, setEmail] = React.useState("");
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [done, setDone] = React.useState<"transferred" | "signup" | null>(null);

  React.useEffect(() => {
    try {
      if (sessionStorage.getItem(SEEN_KEY) || localStorage.getItem(INVITE_CLAIMED_KEY)) return;
    } catch {
      return;
    }
    const t = setTimeout(() => {
      try {
        sessionStorage.setItem(SEEN_KEY, "1");
      } catch {}
      setOpen(true);
    }, POPUP_DELAY_MS);
    return () => clearTimeout(t);
  }, []);

  React.useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  if (!open) return null;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pending) return;
    setPending(true);
    setError(null);
    const res = await claimProspectInvite(token, email);
    setPending(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    markInviteClaimed();
    setDone(res.mode);
  };

  const text: React.CSSProperties = { fontFamily: "var(--font-text)", fontSize: 14.5, lineHeight: 1.6 };

  return (
    <div
      onClick={() => setOpen(false)}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 1000,
        background: "rgba(43, 32, 24, 0.6)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 20,
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Récupérer le site de ${pizzeriaName}`}
        onClick={(e) => e.stopPropagation()}
        style={{
          position: "relative",
          maxWidth: 440,
          width: "100%",
          background: "var(--ink-900)",
          color: "var(--cream-100)",
          borderRadius: 18,
          padding: "34px 30px 30px",
          textAlign: "center",
          boxShadow: "0 24px 60px rgba(0, 0, 0, 0.35)",
        }}
      >
        <button
          type="button"
          aria-label="Fermer"
          onClick={() => setOpen(false)}
          style={{
            position: "absolute",
            top: 12,
            right: 12,
            background: "none",
            border: "none",
            color: "var(--cream-100)",
            opacity: 0.7,
            cursor: "pointer",
            padding: 6,
          }}
        >
          <X size={18} />
        </button>

        <div
          style={{
            width: 52,
            height: 52,
            borderRadius: 14,
            background: "var(--amber-400)",
            color: "var(--ink-900)",
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            marginBottom: 14,
          }}
        >
          <Gift size={26} />
        </div>

        {done ? (
          <>
            <h2 style={{ margin: "0 0 10px", fontFamily: "var(--font-display)", textTransform: "uppercase", fontSize: 22 }}>
              {done === "transferred" ? "C'est fait !" : "Regarde tes emails"}
            </h2>
            <p style={{ ...text, margin: 0, color: "var(--cream-100)" }}>
              {done === "transferred"
                ? `Ce site est à toi. Un email de connexion t'attend — ${offer} à partir d'aujourd'hui. 🍕`
                : `Crée ton compte avec cette adresse email et le site est à toi — ${offer}.`}
            </p>
          </>
        ) : (
          <>
            <h2 style={{ margin: "0 0 10px", fontFamily: "var(--font-display)", textTransform: "uppercase", fontSize: 22 }}>
              {pizzeriaName}, ce site est le tien
            </h2>
            <p style={{ ...text, margin: "0 0 18px", color: "var(--cream-100)", opacity: 0.9 }}>
              Tout ce que tu viens de voir — ta carte, tes photos, la commande en ligne — est prêt à
              t&apos;être remis. Entre ton email et récupère les clés : <strong style={{ color: "var(--amber-400)" }}>{offer}</strong>, sans engagement.
            </p>
            <form onSubmit={submit} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <input
                type="email"
                required
                value={email}
                placeholder="ton@email.com"
                onChange={(e) => {
                  setEmail(e.target.value);
                  setError(null);
                }}
                style={{
                  ...text,
                  fontWeight: 600,
                  padding: "11px 14px",
                  borderRadius: 10,
                  border: "none",
                  background: "var(--cream-100)",
                  color: "var(--ink-900)",
                }}
              />
              {error && <span style={{ ...text, fontSize: 13.5, color: "var(--amber-400)" }}>{error}</span>}
              <button
                type="submit"
                disabled={pending || !email.trim()}
                style={{
                  ...text,
                  fontWeight: 700,
                  padding: "11px 16px",
                  borderRadius: 10,
                  border: "none",
                  background: "var(--amber-400)",
                  color: "var(--ink-900)",
                  cursor: pending ? "wait" : "pointer",
                  opacity: pending || !email.trim() ? 0.7 : 1,
                }}
              >
                {pending ? "Un instant…" : "Récupérer mon site"}
              </button>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
