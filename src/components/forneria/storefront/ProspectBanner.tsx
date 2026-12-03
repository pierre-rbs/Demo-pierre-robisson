"use client";
/**
 * Bandeau « ce site est le tien » (prospection) : visible sur toutes les pages
 * de la vitrine quand le cookie d'invitation est valide (QR du courrier). Le
 * prospect saisit son email → claimProspectInvite transfère le site (compte
 * existant) ou envoie l'email d'inscription. Modèle visuel : LocationBanner.
 */
import * as React from "react";
import { Gift } from "lucide-react";
import { claimProspectInvite } from "@/lib/forneria/actions/prospect";
import { markInviteClaimed } from "./ProspectPopup";

/** `offer` : l'offre gratuite du lien, accordée (« 14 jours gratuits », « 1 an gratuit »…). */
export function ProspectBanner({ token, pizzeriaName, offer }: { token: string; pizzeriaName: string; offer: string }) {
  const [email, setEmail] = React.useState("");
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [done, setDone] = React.useState<"transferred" | "signup" | null>(null);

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
    // La popup ne doit plus s'ouvrir une fois la demande envoyée ici.
    markInviteClaimed();
    setDone(res.mode);
  };

  const text: React.CSSProperties = { fontFamily: "var(--font-text)", fontSize: 14, fontWeight: 600 };

  return (
    <div style={{ background: "var(--ink-900)", color: "var(--cream-100)", padding: "12px 20px" }}>
      <div
        style={{
          maxWidth: 1120,
          margin: "0 auto",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          gap: 12,
          flexWrap: "wrap",
          textAlign: "center",
          ...text,
        }}
      >
        <Gift size={16} style={{ flex: "none", color: "var(--amber-400)" }} />
        {done === "transferred" ? (
          <span>C&apos;est fait, ce site est à toi ! Regarde tes emails pour te connecter — {offer} à partir d&apos;aujourd&apos;hui. 🍕</span>
        ) : done === "signup" ? (
          <span>Parfait ! Regarde tes emails : crée ton compte avec cette adresse et le site est à toi — {offer}.</span>
        ) : (
          <>
            <span>
              <strong style={{ color: "var(--amber-400)" }}>{pizzeriaName}</strong>, ce site est le tien — <strong>{offer}</strong>. Entre ton email pour le récupérer :
            </span>
            <form onSubmit={submit} style={{ display: "inline-flex", alignItems: "center", gap: 8, flexWrap: "wrap", justifyContent: "center" }}>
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
                  padding: "7px 12px",
                  borderRadius: 8,
                  border: "1px solid var(--cream-100)",
                  background: "var(--cream-100)",
                  color: "var(--ink-900)",
                  minWidth: 210,
                }}
              />
              <button
                type="submit"
                disabled={pending || !email.trim()}
                style={{
                  ...text,
                  fontWeight: 700,
                  padding: "7px 16px",
                  borderRadius: 8,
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
            {error && <span style={{ ...text, color: "var(--amber-400)" }}>{error}</span>}
          </>
        )}
      </div>
    </div>
  );
}
