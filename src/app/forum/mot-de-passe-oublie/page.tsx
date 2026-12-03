import { Suspense } from "react";
import { AuthForm } from "@/components/forneria/auth/AuthForm";

export const metadata = { title: "Mot de passe oublié", robots: { index: false, follow: false } };

export default function ForumForgotPasswordPage() {
  return (
    <Suspense>
      <AuthForm mode="forgot" variant="forum" />
    </Suspense>
  );
}
