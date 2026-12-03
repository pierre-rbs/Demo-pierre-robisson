"use client";
import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Button, Input } from "../ui";
import ForneriaLogo from "../ForneriaLogo";
import { TurnstileField, turnstileConfigured } from "../forum/TurnstileField";
import { createClient } from "@/lib/supabase/client";
import { isCuisine, vocab } from "@/lib/forneria/cuisines";
import { safeRelativePath } from "@/lib/forneria/forum-username";
import posthog from "posthog-js";

type Mode = "login" | "signup" | "forgot";
type Variant = "forneria" | "forum";

/**
 * Forneria — le formulaire d'authentification, en deux habits.
 *
 * « forneria » (défaut) : l'essai gratuit du back-office — inscription →
 * onboarding, connexion → dashboard. « forum » : le compte gratuit du forum
 * public — mêmes appels Supabase, mais l'inscrit est marqué `origin: "forum"`
 * dans ses user_metadata pour que /auth/callback l'envoie choisir son pseudo
 * (/forum/bienvenue) plutôt qu'à l'onboarding ; `next` (la page visée avant
 * la connexion) voyage dans ces mêmes métadonnées, parce que l'allow-list des
 * redirections Supabase interdit de le threader dans l'URL de confirmation.
 *
 * Dans les deux habits et les trois modes : Turnstile si
 * NEXT_PUBLIC_TURNSTILE_SITE_KEY est posé (sans clé, rien ne change), et un
 * champ pot-de-miel « website » que seuls les robots remplissent — à ceux-là
 * on joue l'écran « vérifie ta boîte mail » sans rien envoyer à Supabase.
 */
export function AuthForm({ mode, variant = "forneria" }: { mode: Mode; variant?: Variant }) {
  const router = useRouter();
  const search = useSearchParams();
  const forum = variant === "forum";
  // Cuisine pré-choisie par une landing verticale (/signup?cuisine=burger).
  const rawCuisine = search.get("cuisine");
  const cuisine = rawCuisine && isCuisine(rawCuisine) ? rawCuisine : null;
  const redirectTo = search.get("redirectTo");
  // Forum : la page de retour après connexion, bornée au site.
  const next = safeRelativePath(redirectTo) ?? "/forum";
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  // Pot-de-miel : invisible, hors tabulation ; un humain ne le remplit jamais.
  const [website, setWebsite] = React.useState("");
  const [captcha, setCaptcha] = React.useState<string | null>(null);
  const [err, setErr] = React.useState<string | null>(null);
  const [pending, setPending] = React.useState(false);
  const [confirmSent, setConfirmSent] = React.useState(false);
  const awaitingCaptcha = turnstileConfigured() && !captcha;

  const withRedirect = (path: string) => (redirectTo ? `${path}?redirectTo=${encodeURIComponent(redirectTo)}` : path);
  const loginHref = forum ? withRedirect("/forum/connexion") : "/login";
  const signupHref = forum ? withRedirect("/forum/inscription") : "/signup";
  const forgotHref = forum ? "/forum/mot-de-passe-oublie" : "/auth/forgot-password";
  const welcomeHref = `/forum/bienvenue?next=${encodeURIComponent(next)}`;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPending(true);
    setErr(null);
    // Pot-de-miel rempli : un robot. Écran de confirmation, et Supabase
    // n'entend jamais parler de lui.
    if (mode === "signup" && website.trim()) {
      setConfirmSent(true);
      setPending(false);
      return;
    }
    const supabase = createClient();
    // Le jeton Turnstile ne part que s'il existe : sans widget (clé absente),
    // l'appel est strictement celui d'avant.
    const captchaOpt = captcha ? { captchaToken: captcha } : {};
    if (mode === "forgot") {
      // URL sans query string : l'allow-list Supabase (additional_redirect_urls)
      // n'accepte que des URLs exactes ; le ?code= est échangé côté client
      // (detectSessionInUrl) sur la page reset-password.
      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: `${window.location.origin}/auth/reset-password`,
        ...captchaOpt,
      });
      if (error) {
        setErr(
          error.code === "over_email_send_rate_limit"
            ? "Trop de demandes. Patiente quelques minutes avant de réessayer."
            : "Une erreur est survenue. Réessaie."
        );
        setPending(false);
        return;
      }
      setConfirmSent(true);
      setPending(false);
      return;
    }
    if (mode === "signup") {
      // user_metadata : survit à la confirmation email (l'allow-list des
      // redirect Supabase interdit de threader un query param jusqu'à
      // l'onboarding) — l'onboarding pré-coche cette cuisine ; le callback
      // reconnaît un inscrit du forum et sa page de retour.
      const meta = {
        ...(cuisine ? { cuisine } : {}),
        ...(forum ? { origin: "forum", next } : {}),
      };
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          emailRedirectTo: `${window.location.origin}/auth/callback`,
          ...(Object.keys(meta).length ? { data: meta } : {}),
          ...captchaOpt,
        },
      });
      if (error) {
        setErr(
          error.code === "over_email_send_rate_limit"
            ? "Trop de demandes. Patiente quelques minutes avant de réessayer."
            : error.message
        );
        setPending(false);
        return;
      }
      // Si la confirmation d'email est requise, signUp ne crée pas de session :
      // on affiche un écran « vérifie ta boîte mail » au lieu d'aller plus loin.
      if (!data.session) {
        setConfirmSent(true);
        setPending(false);
        return;
      }
      posthog.identify(data.session.user.id, { email: data.session.user.email });
      const props = { ...(cuisine ? { cuisine } : {}), ...(forum ? { origin: "forum" } : {}) };
      posthog.capture("user_signed_up", Object.keys(props).length ? props : undefined);
      router.push(forum ? welcomeHref : cuisine ? `/onboarding?cuisine=${cuisine}` : "/onboarding");
    } else {
      const { data: signInData, error } = await supabase.auth.signInWithPassword({
        email,
        password,
        ...(captcha ? { options: { captchaToken: captcha } } : {}),
      });
      if (error) {
        setErr("Email ou mot de passe incorrect.");
        setPending(false);
        return;
      }
      if (signInData.user) {
        posthog.identify(signInData.user.id, { email: signInData.user.email });
        posthog.capture("user_logged_in");
      }
      // Forum : /forum/bienvenue renvoie droit sur `next` si le pseudo existe déjà.
      router.push(forum ? welcomeHref : redirectTo || "/dashboard");
    }
    router.refresh();
  };

  const title = forum
    ? mode === "signup" ? "Rejoins le forum" : mode === "forgot" ? "Mot de passe oublié" : "Connexion au forum"
    : mode === "signup" ? "Démarre ton essai gratuit" : mode === "forgot" ? "Mot de passe oublié" : "Connexion";
  const subtitle =
    mode === "signup"
      ? forum
        ? "Un mail, un mot de passe, et tu poses ta première question. Gratuit, sans pub, tenu par Forneria."
        : `Découvre les outils pour développer les ventes de ${vocab(cuisine ?? "pizzeria").yourPlace}. 14 jours gratuits, sans carte bancaire.`
      : mode === "forgot"
        ? "Entre ton email, on t'envoie un lien de réinitialisation."
        : "Ravi de te revoir.";
  const cta = pending
    ? "Un instant…"
    : awaitingCaptcha
      ? "Vérification…"
      : mode === "signup"
        ? forum ? "Créer mon compte" : "Créer mon compte gratuit"
        : mode === "forgot"
          ? "Envoyer le lien"
          : "Se connecter";

  // Le forum a déjà son shell (en-tête, fond crème, <main>) : on ne rend qu'un
  // bloc centré ; le back-office, lui, est une page nue plein écran.
  const Wrapper = (forum ? "div" : "main") as React.ElementType;
  const wrapperStyle: React.CSSProperties = forum
    ? { display: "flex", justifyContent: "center", padding: "48px 20px" }
    : { minHeight: "100vh", background: "var(--cream-100)", display: "flex", alignItems: "center", justifyContent: "center", padding: 24 };

  return (
    <Wrapper style={wrapperStyle}>
      <div style={{ width: "min(420px,100%)" }}>
        <Link href="/" aria-label="Forneria — accueil" style={{ textDecoration: "none", display: "flex", justifyContent: "center", marginBottom: 24, color: "var(--ink-900)" }}>
          <ForneriaLogo height={26} />
        </Link>
        <div style={{ background: "var(--surface-card)", border: "1px solid var(--border-hair)", borderRadius: "var(--radius-md)", boxShadow: "var(--shadow-sm)", padding: "clamp(24px,4vw,32px)" }}>
          {confirmSent ? (
            <>
              <h1 style={{ margin: "0 0 6px", fontFamily: "var(--font-display)", textTransform: "uppercase", fontSize: 26, color: "var(--ink-900)" }}>
                Vérifie ta boîte mail
              </h1>
              <p style={{ margin: "0 0 4px", fontFamily: "var(--font-text)", fontSize: 14.5, color: "var(--text-muted)" }}>
                {mode === "forgot" ? (
                  <>Si un compte existe pour <strong style={{ color: "var(--ink-900)" }}>{email}</strong>, tu recevras un lien de réinitialisation.</>
                ) : forum ? (
                  <>On a envoyé un lien de confirmation à <strong style={{ color: "var(--ink-900)" }}>{email}</strong>. Clique dessus : tu arrives directement sur le forum pour choisir ton pseudo.</>
                ) : (
                  <>On a envoyé un lien de confirmation à <strong style={{ color: "var(--ink-900)" }}>{email}</strong>. Clique dessus pour activer ton compte, puis reviens te connecter.</>
                )}
              </p>
            </>
          ) : (
          <>
          <h1 style={{ margin: "0 0 6px", fontFamily: "var(--font-display)", textTransform: "uppercase", fontSize: 26, color: "var(--ink-900)" }}>
            {title}
          </h1>
          <p style={{ margin: "0 0 22px", fontFamily: "var(--font-text)", fontSize: 14.5, color: "var(--text-muted)" }}>
            {subtitle}
          </p>
          <form onSubmit={submit} style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <Input label="Email" type="email" placeholder="ciao@mapizzeria.fr" value={email} onChange={(e) => setEmail(e.target.value)} required />
            {mode !== "forgot" && (
              <Input label="Mot de passe" type="password" placeholder="••••••••" value={password} onChange={(e) => setPassword(e.target.value)} required />
            )}
            {mode === "login" && (
              <Link href={forgotHref} style={{ alignSelf: "flex-end", marginTop: -8, fontFamily: "var(--font-text)", fontSize: 13, color: "var(--text-muted)" }}>
                Mot de passe oublié ?
              </Link>
            )}
            <input
              name="website"
              value={website}
              onChange={(e) => setWebsite(e.target.value)}
              tabIndex={-1}
              autoComplete="off"
              aria-hidden="true"
              style={{ position: "absolute", left: -9999, width: 1, height: 1, opacity: 0 }}
            />
            <TurnstileField onToken={setCaptcha} />
            {err && <p style={{ margin: 0, color: "var(--tomato-600)", fontFamily: "var(--font-text)", fontSize: 14 }}>{err}</p>}
            <Button type="submit" variant="primary" size="lg" fullWidth disabled={pending || awaitingCaptcha}>
              {cta}
            </Button>
          </form>
          {mode === "signup" && !forum && <p style={{ margin: "16px 0 0", fontFamily: "var(--font-text)", fontSize: 14, lineHeight: 1.6, color: "var(--text-muted)", textAlign: "center" }}>Puis 79 € HT/mois, sans engagement. Après l’inscription, configure ton établissement avec ta carte ou le menu d’exemple.</p>}
          </>
          )}
        </div>
        <p style={{ marginTop: 18, textAlign: "center", fontFamily: "var(--font-text)", fontSize: 14, color: "var(--text-muted)" }}>
          {mode === "signup" ? (
            <>
              Déjà un compte ?{" "}
              <Link href={loginHref} style={{ color: "var(--tomato-600)", fontWeight: 600 }}>
                Connexion
              </Link>
            </>
          ) : mode === "forgot" ? (
            <Link href={loginHref} style={{ color: "var(--tomato-600)", fontWeight: 600 }}>
              ← Retour à la connexion
            </Link>
          ) : forum ? (
            <>
              Pas encore de compte ?{" "}
              <Link href={signupHref} style={{ color: "var(--tomato-600)", fontWeight: 600 }}>
                Créer mon compte
              </Link>
            </>
          ) : (
            <>
              Pas encore de site ?{" "}
              <Link href="/signup" style={{ color: "var(--tomato-600)", fontWeight: 600 }}>
                Créer mon site
              </Link>
            </>
          )}
        </p>
        {forum && (
          <p style={{ margin: "10px 0 0", textAlign: "center", fontFamily: "var(--font-text)", fontSize: 13 }}>
            <Link href="/forum" style={{ color: "var(--text-muted)" }}>
              ← Retour au forum
            </Link>
          </p>
        )}
      </div>
    </Wrapper>
  );
}
