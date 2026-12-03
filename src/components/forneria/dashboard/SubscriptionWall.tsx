"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { Check, CreditCard, Lock, ShieldCheck } from "lucide-react";
import { Badge, Button, Card } from "../ui";
import { paySubscriptionNow, startSubscriptionCheckout } from "@/lib/forneria/actions/subscription";
import { cardLabel, type LockReason, type SubscriptionCard } from "@/lib/forneria/subscription";

/**
 * Le mur : ce que voit le patron quand le back-office est fermé — essai
 * terminé sans carte, prélèvements refusés, résiliation échue. Une seule
 * sortie : régler le mois en cours (avec la carte enregistrée s'il y en a une,
 * sinon sur la page de paiement Stancer). La vitrine, elle, reste en ligne.
 */

const INCLUDED = [
  "Ton site et ta commande en ligne, 0 % de commission",
  "Click & collect, livraison, créneaux, écran cuisine",
  "Réservations, fichier clients, statistiques",
  "Salle & caisse, tickets, imprimante",
];

export type SubscriptionWallProps = {
  pizzeriaName: string;
  reason: LockReason;
  /** La durée de l'essai qui vient de finir (« 14 jours », « 1 mois », « 1 an »). */
  trialLabel: string;
  card: SubscriptionCard | null;
  billingConfigured: boolean;
  mode: "test" | "live" | null;
  /** Issue du dernier passage chez Stancer (?sub=…). */
  outcome: string | null;
  pricing: { htLabel: string; totalLabel: string; vatMention: string; vatRate: number };
  attemptsExhausted: boolean;
  contactEmail: string;
};

export function SubscriptionWall({ pizzeriaName, reason, trialLabel, card, billingConfigured, mode, outcome, pricing, attemptsExhausted, contactEmail }: SubscriptionWallProps) {
  const router = useRouter();
  const [busy, setBusy] = React.useState<"" | "pay" | "card">("");
  const [error, setError] = React.useState<string | null>(null);

  const title =
    reason === "trial_ended" ? "Ton essai gratuit est terminé" : reason === "past_due" ? "Ton abonnement attend son règlement" : "Ton abonnement est résilié";
  const lead =
    reason === "trial_ended"
      ? `Tu as eu ${trialLabel} pour prendre ${pizzeriaName} en main. Pour continuer, il reste à régler le premier mois — sans engagement, tu arrêtes quand tu veux.`
      : reason === "past_due"
        ? attemptsExhausted
          ? "Trois prélèvements ont été refusés par ta banque. Règle le mois en cours avec une carte valide et tout se rouvre aussitôt."
          : "Le prélèvement a été refusé par ta banque. Règle le mois en cours et tout se rouvre aussitôt."
        : "Ta vitrine reste en ligne, mais le back-office est fermé. Reprends quand tu veux : un mois réglé, et tout se rouvre.";

  const notice =
    outcome === "failed"
      ? { tone: "tomato" as const, text: "Le paiement n'a pas abouti — rien n'a été débité. Tu peux réessayer." }
      : outcome === "pending"
        ? { tone: "amber" as const, text: "Stancer n'a pas encore confirmé le paiement. Si tu l'as validé, recharge cette page dans une minute." }
        : outcome === "card_saved"
          ? { tone: "tomato" as const, text: "Ta carte est bien enregistrée, mais le prélèvement a été refusé par ta banque. Essaie avec une autre carte." }
          : null;

  const payWithCard = async () => {
    setBusy("pay");
    setError(null);
    const res = await paySubscriptionNow();
    if (!res.ok) {
      setBusy("");
      setError(res.error);
      return;
    }
    router.push("/dashboard/reglages?tab=abo&sub=paid");
    router.refresh();
  };

  const payWithNewCard = async () => {
    setBusy("card");
    setError(null);
    const res = await startSubscriptionCheckout();
    if (!res.ok) {
      setBusy("");
      setError(res.error);
      return;
    }
    window.location.assign(res.url);
  };

  const primaryLabel = reason === "canceled" ? "Reprendre mon abonnement" : reason === "trial_ended" ? "Activer mon abonnement" : "Régler le mois en cours";

  return (
    <div style={{ maxWidth: 680, margin: "0 auto", padding: "clamp(16px,4vw,40px) 16px 60px" }}>
      <Card padding="lg" style={{ background: "var(--ink-900)", color: "var(--cream-100)", marginBottom: 18 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 12 }}>
          <span style={{ width: 38, height: 38, borderRadius: "var(--radius-pill)", background: "var(--tomato-500)", display: "inline-flex", alignItems: "center", justifyContent: "center" }}>
            <Lock size={18} />
          </span>
          {mode === "test" && (
            <Badge tone="amber" solid>
              Mode test Stancer
            </Badge>
          )}
        </div>
        <h1 style={{ margin: "0 0 10px", fontFamily: "var(--font-display)", textTransform: "uppercase", fontSize: "clamp(24px,4vw,34px)", lineHeight: 1.05 }}>{title}</h1>
        <p style={{ margin: 0, fontFamily: "var(--font-text)", fontSize: 15.5, lineHeight: 1.6, color: "var(--stone-300)" }}>{lead}</p>
      </Card>

      {notice && (
        <div
          role="status"
          style={{
            marginBottom: 18,
            padding: "12px 14px",
            borderRadius: "var(--radius-sm)",
            background: notice.tone === "tomato" ? "var(--tomato-50)" : "var(--amber-100)",
            color: notice.tone === "tomato" ? "var(--tomato-700)" : "var(--ink-900)",
            fontFamily: "var(--font-text)",
            fontSize: 14,
          }}
        >
          {notice.text}
        </div>
      )}

      <Card padding="lg" style={{ marginBottom: 18 }}>
        <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 16, flexWrap: "wrap" }}>
          <div>
            <div style={{ fontFamily: "var(--font-display)", textTransform: "uppercase", fontSize: 20, fontWeight: 700, color: "var(--ink-900)" }}>Forneria — formule unique</div>
            <p style={{ margin: "4px 0 0", fontFamily: "var(--font-text)", fontSize: 13.5, color: "var(--text-muted)" }}>Sans engagement · résiliable à tout moment</p>
          </div>
          <div style={{ textAlign: "right" }}>
            <div style={{ fontFamily: "var(--font-display)", fontWeight: 700, fontSize: 34, lineHeight: 1, color: "var(--ink-900)" }}>
              {pricing.htLabel}
              <span style={{ fontSize: 14, color: "var(--text-muted)", marginLeft: 4 }}>HT / mois</span>
            </div>
            <div style={{ fontFamily: "var(--font-text)", fontSize: 12.5, color: "var(--text-muted)", marginTop: 4 }}>
              {pricing.vatRate > 0 ? `soit ${pricing.totalLabel} TTC` : pricing.vatMention}
            </div>
          </div>
        </div>
        <ul style={{ margin: "18px 0 0", padding: 0, listStyle: "none", display: "grid", gap: 8 }}>
          {INCLUDED.map((t) => (
            <li key={t} style={{ display: "flex", alignItems: "center", gap: 10, fontFamily: "var(--font-text)", fontSize: 14.5, color: "var(--ink-800)" }}>
              <Check size={16} style={{ color: "var(--basil-500)", flex: "none" }} /> {t}
            </li>
          ))}
        </ul>

        <div style={{ marginTop: 24, display: "flex", flexDirection: "column", gap: 10 }}>
          {!billingConfigured ? (
            <p style={{ margin: 0, fontFamily: "var(--font-text)", fontSize: 14.5, color: "var(--ink-800)" }}>
              Le paiement en ligne de l&apos;abonnement n&apos;est pas encore ouvert. Écris-nous à <a href={`mailto:${contactEmail}`}>{contactEmail}</a>, on rouvre ton accès tout de suite.
            </p>
          ) : card ? (
            <>
              <Button size="lg" fullWidth loading={busy === "pay"} disabled={busy !== ""} iconLeft={<CreditCard size={18} />} onClick={payWithCard}>
                {primaryLabel} — {pricing.totalLabel} avec {cardLabel(card)}
              </Button>
              <Button variant="outline" fullWidth loading={busy === "card"} disabled={busy !== ""} onClick={payWithNewCard}>
                Payer avec une autre carte
              </Button>
            </>
          ) : (
            <Button size="lg" fullWidth loading={busy === "card"} disabled={busy !== ""} iconLeft={<CreditCard size={18} />} onClick={payWithNewCard}>
              {primaryLabel} — {pricing.totalLabel}
            </Button>
          )}
          {error && (
            <p role="alert" style={{ margin: 0, fontFamily: "var(--font-text)", fontSize: 13.5, color: "var(--tomato-600)" }}>
              {error}
            </p>
          )}
          <p style={{ margin: 0, display: "flex", alignItems: "center", gap: 8, fontFamily: "var(--font-text)", fontSize: 12.5, color: "var(--text-muted)" }}>
            <ShieldCheck size={14} /> Paiement sécurisé par Stancer (3-D Secure). Forneria ne voit jamais ton numéro de carte.
          </p>
        </div>
      </Card>

      <p style={{ margin: 0, textAlign: "center", fontFamily: "var(--font-text)", fontSize: 13, color: "var(--text-muted)" }}>
        Une question, un souci de paiement ? <a href={`mailto:${contactEmail}`}>{contactEmail}</a>
      </p>
    </div>
  );
}
