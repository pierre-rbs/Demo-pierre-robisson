"use client";
import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Button, Input } from "../ui";
import ForneriaLogo from "../ForneriaLogo";
import { createClient } from "@/lib/supabase/client";

export function ResetPasswordForm() {
  const router = useRouter();
  const search = useSearchParams();
  const [password, setPassword] = React.useState("");
  const [confirm, setConfirm] = React.useState("");
  const [err, setErr] = React.useState<string | null>(null);
  const [pending, setPending] = React.useState(false);
  // Le lien du mail arrive ici avec ?code= ; le client browser (detectSessionInUrl,
  // PKCE) échange le code à sa création et getUser() attend cette initialisation.
  // Sans session (lien expiré, consommé, autre navigateur) on propose de redemander.
  const [sessionState, setSessionState] = React.useState<"checking" | "ok" | "none">(
    search.get("error_code") ? "none" : "checking"
  );

  React.useEffect(() => {
    if (sessionState !== "checking") return;
    const supabase = createClient();
    supabase.auth.getUser().then(({ data }) => {
      setSessionState(data.user ? "ok" : "none");
    });
  }, [sessionState]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (confirm !== password) {
      setErr("Les deux mots de passe ne correspondent pas.");
      return;
    }
    setPending(true);
    setErr(null);
    const supabase = createClient();
    const { error } = await supabase.auth.updateUser({ password });
    if (error) {
      setErr(
        error.code === "same_password"
          ? "Le nouveau mot de passe doit être différent de l'ancien."
          : "Une erreur est survenue. Réessaie."
      );
      setPending(false);
      return;
    }
    router.push("/dashboard");
    router.refresh();
  };

  return (
    <main style={{ minHeight: "100vh", background: "var(--cream-100)", display: "flex", alignItems: "center", justifyContent: "center", padding: 24 }}>
      <div style={{ width: "min(420px,100%)" }}>
        <Link href="/" aria-label="Forneria — accueil" style={{ textDecoration: "none", display: "flex", justifyContent: "center", marginBottom: 24, color: "var(--ink-900)" }}>
          <ForneriaLogo height={26} />
        </Link>
        <div style={{ background: "var(--surface-card)", border: "1px solid var(--border-hair)", borderRadius: "var(--radius-md)", boxShadow: "var(--shadow-sm)", padding: "clamp(24px,4vw,32px)" }}>
          {sessionState === "checking" ? (
            <p style={{ margin: 0, fontFamily: "var(--font-text)", fontSize: 14.5, color: "var(--text-muted)" }}>Un instant…</p>
          ) : sessionState === "none" ? (
            <>
              <h1 style={{ margin: "0 0 6px", fontFamily: "var(--font-display)", textTransform: "uppercase", fontSize: 26, color: "var(--ink-900)" }}>
                Lien invalide ou expiré
              </h1>
              <p style={{ margin: 0, fontFamily: "var(--font-text)", fontSize: 14.5, color: "var(--text-muted)" }}>
                Ce lien de réinitialisation n&apos;est plus valable.{" "}
                <Link href="/auth/forgot-password" style={{ color: "var(--tomato-600)", fontWeight: 600 }}>
                  Demander un nouveau lien
                </Link>
              </p>
            </>
          ) : (
            <>
              <h1 style={{ margin: "0 0 6px", fontFamily: "var(--font-display)", textTransform: "uppercase", fontSize: 26, color: "var(--ink-900)" }}>
                Nouveau mot de passe
              </h1>
              <p style={{ margin: "0 0 22px", fontFamily: "var(--font-text)", fontSize: 14.5, color: "var(--text-muted)" }}>
                Choisis un nouveau mot de passe pour ton compte.
              </p>
              <form onSubmit={submit} style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                <Input label="Nouveau mot de passe" type="password" placeholder="••••••••" value={password} onChange={(e) => setPassword(e.target.value)} minLength={6} required />
                <Input label="Confirme le mot de passe" type="password" placeholder="••••••••" value={confirm} onChange={(e) => setConfirm(e.target.value)} minLength={6} required />
                {err && <p style={{ margin: 0, color: "var(--tomato-600)", fontFamily: "var(--font-text)", fontSize: 14 }}>{err}</p>}
                <Button type="submit" variant="primary" size="lg" fullWidth disabled={pending}>
                  {pending ? "Un instant…" : "Changer le mot de passe"}
                </Button>
              </form>
            </>
          )}
        </div>
        <p style={{ marginTop: 18, textAlign: "center", fontFamily: "var(--font-text)", fontSize: 14, color: "var(--text-muted)" }}>
          <Link href="/login" style={{ color: "var(--tomato-600)", fontWeight: 600 }}>
            ← Retour à la connexion
          </Link>
        </p>
      </div>
    </main>
  );
}
