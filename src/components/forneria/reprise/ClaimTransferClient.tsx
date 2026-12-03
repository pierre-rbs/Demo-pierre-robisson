"use client";
/**
 * Page /reprise/{token} — le repreneur récupère le site que le vendeur lui
 * transmet. Connecté sans établissement : claim immédiat. Non connecté : on
 * mémorise le token en cookie (server action) avant de partir vers
 * signup/login — le claim différé du dashboard fait le reste.
 */
import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "../ui";
import ForneriaLogo from "../ForneriaLogo";
import { acceptOwnerTransfer, rememberOwnerTransferToken } from "@/lib/forneria/actions/owner-transfer";

export type ClaimState = "invalid" | "not_logged_in" | "is_seller" | "has_pizzeria" | "can_claim";

export function ClaimTransferClient({
  token,
  pizzeriaName,
  state,
}: {
  token: string;
  pizzeriaName: string | null;
  state: ClaimState;
}) {
  const router = useRouter();
  const [pending, setPending] = React.useState<"claim" | "signup" | "login" | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const claim = async () => {
    setPending("claim");
    setError(null);
    const res = await acceptOwnerTransfer(token);
    if (!res.ok) {
      setError(res.error);
      setPending(null);
      return;
    }
    router.push("/dashboard");
    router.refresh();
  };

  const goAuth = async (dest: "signup" | "login") => {
    setPending(dest);
    await rememberOwnerTransferToken(token);
    const redirect = encodeURIComponent(`/reprise/${token}`);
    router.push(dest === "signup" ? `/signup?redirectTo=${redirect}` : `/login?redirectTo=${redirect}`);
  };

  const title =
    state === "invalid" ? "Lien non valable" : `Reprendre ${pizzeriaName ?? "le site"}`;

  return (
    <main style={{ minHeight: "100vh", background: "var(--cream-100)", display: "flex", alignItems: "center", justifyContent: "center", padding: 24 }}>
      <div style={{ width: "min(460px,100%)" }}>
        <Link href="/" aria-label="Forneria — accueil" style={{ textDecoration: "none", display: "flex", justifyContent: "center", marginBottom: 24, color: "var(--ink-900)" }}>
          <ForneriaLogo height={26} />
        </Link>
        <div style={{ background: "var(--surface-card)", border: "1px solid var(--border-hair)", borderRadius: "var(--radius-md)", boxShadow: "var(--shadow-sm)", padding: "clamp(24px,4vw,32px)" }}>
          <h1 style={{ margin: "0 0 6px", fontFamily: "var(--font-display)", textTransform: "uppercase", fontSize: 24, color: "var(--ink-900)" }}>{title}</h1>

          {state === "invalid" && (
            <p style={{ margin: 0, fontFamily: "var(--font-text)", fontSize: 14.5, color: "var(--text-muted)" }}>
              Ce lien de reprise n&apos;est plus valable : le transfert a été annulé, a expiré ou a déjà été effectué. Rapproche-toi du vendeur pour qu&apos;il t&apos;envoie une nouvelle invitation.
            </p>
          )}

          {state === "is_seller" && (
            <p style={{ margin: 0, fontFamily: "var(--font-text)", fontSize: 14.5, color: "var(--text-muted)" }}>
              Tu es le vendeur de ce site — c&apos;est le repreneur qui doit ouvrir ce lien. Transmets-le-lui, ou annule le transfert depuis tes Réglages.
            </p>
          )}

          {state === "has_pizzeria" && (
            <p style={{ margin: 0, fontFamily: "var(--font-text)", fontSize: 14.5, color: "var(--text-muted)" }}>
              Ce compte possède déjà un établissement : il ne peut pas en récupérer un second. Connecte-toi avec un autre compte (ou crée-s-en un) pour reprendre {pizzeriaName}.
            </p>
          )}

          {state === "can_claim" && (
            <>
              <p style={{ margin: "0 0 20px", fontFamily: "var(--font-text)", fontSize: 14.5, color: "var(--text-muted)" }}>
                Le propriétaire actuel de <strong style={{ color: "var(--ink-900)" }}>{pizzeriaName}</strong> te transmet son site : carte, commandes en ligne, réservations et réglages. En cliquant ci-dessous, le site passe sur ton compte.
              </p>
              {error && <p style={{ margin: "0 0 12px", fontFamily: "var(--font-text)", fontSize: 13.5, color: "var(--tomato-600)" }}>{error}</p>}
              <Button variant="primary" onClick={claim} disabled={pending !== null} style={{ width: "100%" }}>
                {pending === "claim" ? "Transfert…" : `Récupérer ${pizzeriaName}`}
              </Button>
            </>
          )}

          {state === "not_logged_in" && (
            <>
              <p style={{ margin: "0 0 20px", fontFamily: "var(--font-text)", fontSize: 14.5, color: "var(--text-muted)" }}>
                Le site de <strong style={{ color: "var(--ink-900)" }}>{pizzeriaName}</strong> t&apos;attend : carte, commandes en ligne, réservations et réglages. Connecte-toi ou crée ton compte — le transfert se fait automatiquement.
              </p>
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                <Button variant="primary" onClick={() => goAuth("signup")} disabled={pending !== null}>
                  {pending === "signup" ? "Redirection…" : "Créer mon compte"}
                </Button>
                <Button variant="outline" onClick={() => goAuth("login")} disabled={pending !== null}>
                  {pending === "login" ? "Redirection…" : "J'ai déjà un compte"}
                </Button>
              </div>
            </>
          )}
        </div>
      </div>
    </main>
  );
}
