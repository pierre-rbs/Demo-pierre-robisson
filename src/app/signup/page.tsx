import { Suspense } from "react";
import { AuthForm } from "@/components/forneria/auth/AuthForm";

export const metadata = { title: "Démarrer mon essai gratuit", robots: { index: false, follow: false } };

export default function SignupPage() {
  return (
    <Suspense>
      <AuthForm mode="signup" />
    </Suspense>
  );
}
