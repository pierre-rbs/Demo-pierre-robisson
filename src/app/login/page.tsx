import { Suspense } from "react";
import { headers } from "next/headers";
import { AuthForm } from "@/components/forneria/auth/AuthForm";
import { devAutoLoginRefusal } from "@/lib/forneria/dev-autologin-rules";

export const metadata = { title: "Connexion", robots: { index: false, follow: false } };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ redirectTo?: string }> }) {
  // Raccourci de développement : n'apparaît que si /api/dev/login répondrait
  // (mêmes verrous) — jamais en prod, jamais depuis le réseau.
  const devLogin = devAutoLoginRefusal(process.env, (await headers()).get("host")) === null;
  const { redirectTo } = await searchParams;
  return (
    <>
      <Suspense>
        <AuthForm mode="login" />
      </Suspense>
      {devLogin && (
        <a
          href={`/api/dev/login${redirectTo ? `?next=${encodeURIComponent(redirectTo)}` : ""}`}
          style={{ position: "fixed", bottom: 16, left: "50%", transform: "translateX(-50%)", padding: "8px 14px", borderRadius: 999, background: "var(--ink-900)", color: "var(--cream-50)", fontFamily: "var(--font-text)", fontSize: 13, fontWeight: 600, textDecoration: "none", boxShadow: "var(--shadow-md)", whiteSpace: "nowrap" }}
        >
          Dev local · se connecter en {process.env.DEV_AUTOLOGIN_EMAIL}
        </a>
      )}
    </>
  );
}
