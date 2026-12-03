import { Suspense } from "react";
import { AuthForm } from "@/components/forneria/auth/AuthForm";

export const metadata = { title: "Inscription au forum", robots: { index: false, follow: false } };

export default function ForumSignupPage() {
  return (
    <Suspense>
      <AuthForm mode="signup" variant="forum" />
    </Suspense>
  );
}
