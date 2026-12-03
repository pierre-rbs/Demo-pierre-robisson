import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/supabase/server";
import { getMemberByUserId } from "@/lib/forneria/forum";
import { prefillFromPizzeria } from "@/lib/forneria/forum-jobs-store";
import { publishOfferPath } from "@/lib/forneria/forum-jobs-content";
import { OfferForm } from "@/components/forneria/forum/emploi/OfferForm";

/**
 * Forneria — déposer une offre. Page dynamique (session) : sans compte, la
 * connexion ; sans pseudo, la bienvenue ; puis le formulaire, pré-rempli
 * avec ce qu'on sait déjà de la pizzeria d'un client Forneria.
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Publier une offre d'emploi",
  robots: { index: false, follow: false },
};

export default async function PublishOfferPage() {
  const user = await getSessionUser();
  if (!user) redirect(`/forum/connexion?redirectTo=${encodeURIComponent(publishOfferPath())}`);
  const member = await getMemberByUserId(user.id);
  if (!member) redirect(`/forum/bienvenue?next=${encodeURIComponent(publishOfferPath())}`);
  const prefill = await prefillFromPizzeria(user.id);

  return (
    <div className="jobs-wrap" style={{ paddingTop: 32, paddingBottom: 56 }}>
      <p className="jobs-eyebrow jobs-eyebrow--accent">Recrutement</p>
      <h1 className="jobs-h1" style={{ fontSize: "clamp(28px, 4vw, 40px)" }}>
        Publier une offre d&apos;emploi
      </h1>
      <p style={{ margin: "0 0 28px", fontFamily: "var(--font-text)", fontSize: 16, lineHeight: 1.6, color: "var(--ink-700)", maxWidth: 640 }}>
        Gratuit. Ton offre est visible 30 jours, renouvelable en un clic, et balisée pour l&apos;encart emploi de Google.
      </p>
      <OfferForm mode="create" initial={prefill} />
    </div>
  );
}
