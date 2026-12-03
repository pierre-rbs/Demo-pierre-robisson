import { Suspense } from "react";
import { AuthForm } from "@/components/forneria/auth/AuthForm";

export const metadata = { title: "Mot de passe oublié" };

export default function ForgotPasswordPage() {
  return (
    <Suspense>
      <AuthForm mode="forgot" />
    </Suspense>
  );
}
