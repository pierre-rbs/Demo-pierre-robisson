import { Suspense } from "react";
import { ResetPasswordForm } from "@/components/forneria/auth/ResetPasswordForm";

export const metadata = { title: "Nouveau mot de passe" };

export default function ResetPasswordPage() {
  return (
    <Suspense>
      <ResetPasswordForm />
    </Suspense>
  );
}
