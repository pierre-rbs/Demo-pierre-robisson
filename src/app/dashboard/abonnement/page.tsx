import { redirect } from "next/navigation";
import { Lock } from "lucide-react";
import { getActivePizzeriaRow } from "@/lib/forneria/active-pizzeria";
import { getSubscriptionAccessFor } from "@/lib/forneria/subscription-store";
import { billingConfigured, billingMode } from "@/lib/forneria/stancer-platform";
import { currentVatRate } from "@/lib/forneria/subscription-billing";
import { MAX_CHARGE_ATTEMPTS, pricingLabels, trialLengthLabel } from "@/lib/forneria/subscription";
import { CONTACT_EMAIL } from "@/lib/forneria/marketing";
import { SubscriptionWall } from "@/components/forneria/dashboard/SubscriptionWall";

export const metadata = { title: "Abonnement" };

/**
 * Le mur. Seule page du back-office qui ne passe pas par requireSection :
 * c'est là que la garde renvoie quand l'abonnement ferme l'accès. Ouvert →
 * on renvoie vers l'onglet Abonnement des réglages, il n'y a rien à voir ici.
 */
export default async function SubscriptionWallPage({ searchParams }: { searchParams: Promise<{ sub?: string }> }) {
  const active = await getActivePizzeriaRow();
  if (!active) redirect("/onboarding");
  const { subscription, access } = await getSubscriptionAccessFor(active.row.id, !!active.row.is_demo);
  const { sub: outcome } = await searchParams;
  // Ouvert : rien à voir ici — l'onglet Abonnement, avec l'issue du dernier
  // passage chez Stancer si on en revient.
  if (!access.locked || !access.reason) redirect(outcome ? `/dashboard/reglages?tab=abo&sub=${encodeURIComponent(outcome)}` : "/dashboard/reglages?tab=abo");

  // Un collaborateur ne règle pas l'abonnement de son patron : il attend.
  if (active.membership.role !== "owner") {
    return (
      <div style={{ maxWidth: 560, margin: "0 auto", padding: "clamp(24px,6vw,64px) 16px", textAlign: "center" }}>
        <span style={{ width: 56, height: 56, borderRadius: "var(--radius-pill)", background: "var(--cream-200)", color: "var(--ink-800)", display: "inline-flex", alignItems: "center", justifyContent: "center", marginBottom: 16 }}>
          <Lock size={24} />
        </span>
        <h1 style={{ margin: "0 0 10px", fontFamily: "var(--font-display)", textTransform: "uppercase", fontSize: 26, color: "var(--ink-900)" }}>Accès en pause</h1>
        <p style={{ margin: 0, fontFamily: "var(--font-text)", fontSize: 15, lineHeight: 1.6, color: "var(--text-body)" }}>
          L&apos;abonnement Forneria de {active.row.name} attend son règlement. Dès que le patron l&apos;a réglé, ton accès rouvre — rien à faire de ton côté.
        </p>
      </div>
    );
  }

  return (
    <SubscriptionWall
      pizzeriaName={active.row.name}
      reason={access.reason}
      trialLabel={trialLengthLabel(subscription?.trialStart ?? null, subscription?.trialEnd ?? null)}
      card={subscription?.card ?? null}
      billingConfigured={billingConfigured()}
      mode={billingMode()}
      outcome={outcome ?? null}
      pricing={pricingLabels(subscription, currentVatRate())}
      attemptsExhausted={(subscription?.chargeAttempts ?? 0) >= MAX_CHARGE_ATTEMPTS}
      contactEmail={CONTACT_EMAIL}
    />
  );
}
