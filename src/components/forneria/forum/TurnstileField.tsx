"use client";
/**
 * Forneria — le widget Cloudflare Turnstile, rendu seulement si
 * NEXT_PUBLIC_TURNSTILE_SITE_KEY est défini (sans clé : rien, et les
 * formulaires marchent sans captcha). Dans un <form>, Turnstile pose lui-même
 * le champ caché « cf-turnstile-response » ; pour les appels JS (Supabase
 * signUp/signIn), onToken remonte le jeton.
 */
import * as React from "react";
import Script from "next/script";

type Turnstile = {
  render: (el: HTMLElement, opts: Record<string, unknown>) => string;
  remove: (id: string) => void;
  reset: (id?: string) => void;
};

declare global {
  interface Window {
    turnstile?: Turnstile;
  }
}

export const TURNSTILE_SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY || "";

export function turnstileConfigured(): boolean {
  return !!TURNSTILE_SITE_KEY;
}

export function TurnstileField({
  onToken,
  className,
}: {
  onToken?: (token: string | null) => void;
  className?: string;
}) {
  const box = React.useRef<HTMLDivElement>(null);
  const widget = React.useRef<string | null>(null);
  const callback = React.useRef(onToken);
  callback.current = onToken;
  const [ready, setReady] = React.useState(false);

  React.useEffect(() => {
    if (!TURNSTILE_SITE_KEY || !ready || !box.current || widget.current) return;
    const t = window.turnstile;
    if (!t) return;
    widget.current = t.render(box.current, {
      sitekey: TURNSTILE_SITE_KEY,
      theme: "light",
      language: "fr",
      callback: (token: string) => callback.current?.(token),
      "expired-callback": () => callback.current?.(null),
      "error-callback": () => callback.current?.(null),
    });
    return () => {
      if (widget.current) {
        try {
          t.remove(widget.current);
        } catch {
          // Widget déjà retiré du DOM.
        }
        widget.current = null;
      }
    };
  }, [ready]);

  if (!TURNSTILE_SITE_KEY) return null;
  return (
    <>
      <Script
        src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"
        strategy="afterInteractive"
        onLoad={() => setReady(true)}
        onReady={() => setReady(true)}
      />
      <div ref={box} className={className} style={{ minHeight: 65 }} />
    </>
  );
}
