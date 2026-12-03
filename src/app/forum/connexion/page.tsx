import { Suspense } from "react";
import { AuthForm } from "@/components/forneria/auth/AuthForm";

export const metadata = { title: "Connexion au forum", robots: { index: false, follow: false } };

export default function ForumLoginPage() {
  return (
    <Suspense>
      <AuthForm mode="login" variant="forum" />
    </Suspense>
  );
}
