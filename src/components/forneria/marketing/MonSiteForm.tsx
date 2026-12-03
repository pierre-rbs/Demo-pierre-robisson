"use client";
/**
 * Forneria — le formulaire de forneria.fr/mon-site (QR code du dépliant).
 * Deux champs, un bouton. La validation tourne d'abord ici pour un retour
 * immédiat sous le champ fautif, puis dans requestMonSite qui seule fait foi.
 * Le pot de miel « website », utm_source en champ caché et le distinct_id
 * PostHog partent avec le FormData. Après l'envoi, la carte du formulaire
 * devient la confirmation, sur la même page, et l'étape 2 du dépliant se coche.
 */
import * as React from "react";
import posthog from "posthog-js";
import { Check, CheckCircle2 } from "lucide-react";
import { Button, Input } from "@/components/forneria/ui";
import { TurnstileField, turnstileConfigured } from "@/components/forneria/forum/TurnstileField";
import { requestMonSite } from "@/lib/forneria/actions/mon-site";
import { EMAIL_MAX, NAME_MAX, parseMonSiteRequest, type MonSiteField, type MonSiteFieldErrors } from "@/lib/forneria/mon-site";

const FIELD_IDS: Record<MonSiteField, string> = { name: "mon-site-name", email: "mon-site-email" };
const CARD_PAD_X = 18;

/** Les trois étapes imprimées au dos du dépliant. */
const STEPS = ["Scanne le code", "Laisse le nom de ta pizzeria et ton e-mail", "Ton site arrive sous 48 h"];

/** Sans clé PostHog, posthog-js n'est jamais initialisé : pas de distinct_id. */
function browserDistinctId(): string {
  try {
    return posthog.__loaded ? posthog.get_distinct_id() || "" : "";
  } catch {
    return "";
  }
}

export function MonSiteForm({ source }: { source: string }) {
  const [sending, setSending] = React.useState(false);
  const [sentTo, setSentTo] = React.useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = React.useState<MonSiteFieldErrors>({});
  const [error, setError] = React.useState<string | null>(null);
  const confirmation = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    if (sentTo) confirmation.current?.focus();
  }, [sentTo]);

  const showFieldErrors = (errors: MonSiteFieldErrors) => {
    setFieldErrors(errors);
    const first = (["name", "email"] as const).find((f) => errors[f]);
    if (first) document.getElementById(FIELD_IDS[first])?.focus();
  };

  const clearFieldError = (field: MonSiteField) => {
    if (!fieldErrors[field]) return;
    setFieldErrors((prev) => {
      const next = { ...prev };
      delete next[field];
      return next;
    });
  };

  const onSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (sending) return;
    setError(null);
    const fd = new FormData(e.currentTarget);
    const local = parseMonSiteRequest({ name: fd.get("name"), email: fd.get("email") });
    if (!local.ok) {
      showFieldErrors(local.errors);
      return;
    }
    setFieldErrors({});
    fd.set("ph_distinct_id", browserDistinctId());
    setSending(true);
    try {
      const res = await requestMonSite(fd);
      if (res.ok) setSentTo(res.email);
      else if (res.fieldErrors) showFieldErrors(res.fieldErrors);
      else setError(res.error ?? "L'envoi n'est pas passé. Réessaie dans un instant.");
    } catch {
      setError("L'envoi n'est pas passé. Vérifie ta connexion et réessaie.");
    } finally {
      setSending(false);
    }
  };

  return (
    <>
      <div
        style={{
          background: "var(--surface-card)",
          border: "1px solid var(--border-hair)",
          borderRadius: "var(--radius-md)",
          boxShadow: "var(--shadow-md)",
          padding: `22px ${CARD_PAD_X}px`,
        }}
      >
        {sentTo ? (
          <div
            ref={confirmation}
            role="status"
            tabIndex={-1}
            style={{ display: "flex", gap: 12, alignItems: "flex-start", outline: "none", color: "var(--basil-700)" }}
          >
            <CheckCircle2 size={26} strokeWidth={2.25} style={{ flex: "none", color: "var(--basil-600)", marginTop: 1 }} />
            <p style={{ margin: 0, fontFamily: "var(--font-text)", fontSize: 17, lineHeight: 1.5, color: "var(--ink-800)" }}>
              <b style={{ display: "block", fontWeight: 700, fontSize: 19, color: "var(--basil-700)" }}>C&apos;est noté&nbsp;!</b>
              Ton site arrive sous 48&nbsp;h à <b style={{ overflowWrap: "anywhere" }}>{sentTo}</b>.
            </p>
          </div>
        ) : (
          <form onSubmit={onSubmit} noValidate style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <input type="hidden" name="utm_source" value={source} />
            {/* Pot de miel : invisible pour un humain, rempli par un robot. */}
            <div aria-hidden style={{ position: "absolute", left: -9999, width: 1, height: 1, overflow: "hidden" }}>
              <label>
                Site web
                <input type="text" name="website" tabIndex={-1} autoComplete="off" />
              </label>
            </div>

            <Input
              id={FIELD_IDS.name}
              label="Nom de ta pizzeria"
              name="name"
              type="text"
              autoComplete="organization"
              autoCapitalize="words"
              enterKeyHint="next"
              placeholder="Pizzeria Da Mario"
              required
              maxLength={NAME_MAX}
              error={fieldErrors.name}
              onChange={() => clearFieldError("name")}
              // 16 px : en dessous, iOS zoome sur le champ au toucher.
              style={{ fontSize: 16 }}
            />
            <Input
              id={FIELD_IDS.email}
              label="Ton e-mail"
              name="email"
              type="email"
              inputMode="email"
              autoComplete="email"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="send"
              placeholder="toi@exemple.fr"
              required
              maxLength={EMAIL_MAX}
              error={fieldErrors.email}
              onChange={() => clearFieldError("email")}
              style={{ fontSize: 16 }}
            />

            {turnstileConfigured() ? (
              // Le widget fait 300 px : à 360 px d'écran, la carte n'en laisse
              // que 282 entre ses marges. Il prend donc aussi le padding de la carte.
              <div style={{ margin: `0 -${CARD_PAD_X}px`, display: "flex", justifyContent: "center" }}>
                <TurnstileField />
              </div>
            ) : null}

            {error ? (
              <p role="alert" style={{ margin: 0, fontFamily: "var(--font-text)", fontSize: 14, color: "var(--tomato-600)" }}>
                {error}
              </p>
            ) : null}

            <Button type="submit" size="lg" fullWidth loading={sending}>
              Recevoir mon site
            </Button>
            <p style={{ margin: 0, textAlign: "center", fontFamily: "var(--font-text)", fontSize: 13, lineHeight: 1.45, color: "var(--text-muted)" }}>
              Ton e-mail ne sert qu&apos;à t&apos;envoyer ton site.
            </p>
          </form>
        )}
      </div>

      <ol style={{ listStyle: "none", margin: "28px 0 0", padding: 0, display: "flex", flexDirection: "column", gap: 12 }}>
        {STEPS.map((label, i) => {
          const done = i === 0 || (i === 1 && !!sentTo);
          return (
            <li key={label} style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <span
                aria-hidden
                style={{
                  flex: "none",
                  width: 30,
                  height: 30,
                  borderRadius: "var(--radius-pill)",
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  background: done ? "var(--basil-500)" : "var(--ink-900)",
                  color: "var(--cream-50)",
                  fontFamily: "var(--font-display)",
                  fontWeight: 600,
                  fontSize: 15,
                }}
              >
                {done ? <Check size={16} strokeWidth={3} /> : i + 1}
              </span>
              <span
                style={{
                  fontFamily: "var(--font-text)",
                  fontSize: 15.5,
                  lineHeight: 1.4,
                  color: done ? "var(--text-muted)" : "var(--ink-800)",
                  fontWeight: done ? 500 : 600,
                }}
              >
                {label}
                {done ? <span className="sr-only"> (fait)</span> : null}
              </span>
            </li>
          );
        })}
      </ol>
    </>
  );
}
