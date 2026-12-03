"use client";
import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CreditCard, FileText, RefreshCw, ShieldCheck } from "lucide-react";
import { Badge, Button, Card } from "../ui";
import { cancelSubscription, paySubscriptionNow, resumeSubscription, startSubscriptionCheckout } from "@/lib/forneria/actions/subscription";
import { cardLabel, euros, fmtDay, type Subscription, type SubscriptionAccess } from "@/lib/forneria/subscription";
import type { SubscriptionPayment } from "@/lib/forneria/subscription-store";

/**
 * Réglages → Abonnement : où en est l'établissement (essai, actif, impayé,
 * résilié), la carte enregistrée, le prochain prélèvement, la résiliation et
 * les factures. Les gestes passent tous par les server actions
 * (getOwnerContext("owner")) ; ici, rien que de l'affichage et des clics.
 */

function Block({ title, desc, children }: { title: string; desc?: string; children: React.ReactNode }) {
  return (
    <Card padding="lg" style={{ marginBottom: 18 }}>
      <h3 style={{ margin: "0 0 4px", fontFamily: "var(--font-display)", textTransform: "uppercase", fontSize: 18, color: "var(--ink-900)" }}>{title}</h3>
      {desc && <p style={{ margin: "0 0 18px", fontFamily: "var(--font-text)", fontSize: 13.5, color: "var(--text-muted)" }}>{desc}</p>}
      {children}
    </Card>
  );
}

const text: React.CSSProperties = { fontFamily: "var(--font-text)", fontSize: 14.5, color: "var(--ink-800)" };
const muted: React.CSSProperties = { fontFamily: "var(--font-text)", fontSize: 13, color: "var(--text-muted)" };

export type SubscriptionSettingsProps = {
  subscription: Subscription | null;
  access: SubscriptionAccess;
  payments: SubscriptionPayment[];
  billingConfigured: boolean;
  mode: "test" | "live" | null;
  pricing: { htLabel: string; totalLabel: string; vatMention: string; vatRate: number };
  /** Issue du dernier passage chez Stancer (?sub=…). */
  outcome: string | null;
};

function statusBadge(access: SubscriptionAccess): { tone: "amber" | "basil" | "tomato" | "neutral"; label: string } {
  switch (access.phase) {
    case "exempt":
      return { tone: "neutral", label: "Sans facturation" };
    case "trial":
      return { tone: "amber", label: access.daysLeft === null ? "Essai gratuit" : `Essai gratuit · J-${Math.max(access.daysLeft, 0)}` };
    case "trial_ended":
      return { tone: "amber", label: "Essai terminé · prélèvement en cours" };
    case "active":
      return { tone: "basil", label: "Actif" };
    case "past_due":
      return { tone: "tomato", label: "Prélèvement refusé" };
    case "ending":
      return { tone: "neutral", label: "Résilié" };
    default:
      return { tone: "tomato", label: "Fermé" };
  }
}

export function SubscriptionSettings({ subscription, access, payments, billingConfigured, mode, pricing, outcome }: SubscriptionSettingsProps) {
  const router = useRouter();
  const [busy, setBusy] = React.useState<"" | "card" | "pay" | "cancel" | "resume">("");
  const [error, setError] = React.useState<string | null>(null);
  const [info, setInfo] = React.useState<string | null>(
    outcome === "paid"
      ? "Paiement reçu — ton abonnement est actif. Merci !"
      : outcome === "card_saved"
        ? "Ta carte est enregistrée. Rien n'a été débité : l'empreinte est annulée aussitôt."
        : outcome === "pending"
          ? "Stancer n'a pas encore confirmé. Si tu as validé le paiement, recharge la page dans une minute."
          : outcome === "failed"
            ? "Le paiement n'a pas abouti — rien n'a été débité."
            : null,
  );

  const badge = statusBadge(access);
  const card = subscription?.card ?? null;
  const cancelPlanned = !!subscription?.cancelRequestedAt || (subscription?.status === "canceled" && access.phase === "ending");

  const nextChargeLine = (() => {
    if (!subscription || access.phase === "exempt") return null;
    if (cancelPlanned) return access.until ? `Ton accès reste ouvert jusqu'au ${fmtDay(access.until)}, puis s'arrête. Aucun prélèvement à venir.` : "Aucun prélèvement à venir.";
    switch (access.phase) {
      case "trial":
        return subscription.trialEnd
          ? card
            ? `Essai gratuit jusqu'au ${fmtDay(subscription.trialEnd)} — premier prélèvement de ${pricing.totalLabel} ce jour-là.`
            : `Essai gratuit jusqu'au ${fmtDay(subscription.trialEnd)}. Sans carte enregistrée, l'accès se fermera ensuite.`
          : null;
      case "trial_ended":
        return "Ton essai est terminé — le premier prélèvement part sur ta carte dans la journée.";
      case "active":
        return subscription.currentPeriodEnd ? `Prochain prélèvement de ${pricing.totalLabel} le ${fmtDay(subscription.currentPeriodEnd)}.` : "Abonnement actif, sans prélèvement automatique.";
      case "past_due":
        return subscription.nextChargeAt ? `Nouvelle tentative de prélèvement le ${fmtDay(subscription.nextChargeAt)}.` : "Le prélèvement sera retenté dès que ta carte sera à jour.";
      default:
        return null;
    }
  })();

  const run = async (kind: typeof busy, fn: () => Promise<{ ok: true } | { ok: false; error: string }>, done?: string) => {
    setBusy(kind);
    setError(null);
    setInfo(null);
    const res = await fn();
    setBusy("");
    if (!res.ok) {
      setError(res.error);
      return;
    }
    if (done) setInfo(done);
    router.refresh();
  };

  const openStancer = async () => {
    setBusy("card");
    setError(null);
    setInfo(null);
    const res = await startSubscriptionCheckout();
    if (!res.ok) {
      setBusy("");
      setError(res.error);
      return;
    }
    window.location.assign(res.url);
  };

  const cancel = () => {
    const msg = access.phase === "trial" && !card ? `Ne pas continuer après l'essai ? Ton accès se fermera à la fin de l'essai${subscription?.trialEnd ? `, le ${fmtDay(subscription.trialEnd)}` : ""}.` : "Résilier ? Ton accès reste ouvert jusqu'à la fin de la période payée, puis se ferme. Tu pourras reprendre quand tu veux.";
    if (!window.confirm(msg)) return;
    void run("cancel", cancelSubscription, "Résiliation enregistrée.");
  };

  return (
    <>
      <Card padding="lg" style={{ marginBottom: 18, background: "var(--ink-900)", color: "var(--cream-100)" }}>
        <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 16, flexWrap: "wrap" }}>
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 8, flexWrap: "wrap" }}>
              <span style={{ fontFamily: "var(--font-display)", textTransform: "uppercase", fontSize: 20, fontWeight: 700 }}>Forneria</span>
              <Badge tone={badge.tone} solid>
                {badge.label}
              </Badge>
              {mode === "test" && <Badge tone="amber">Mode test Stancer</Badge>}
            </div>
            <p style={{ margin: 0, fontFamily: "var(--font-text)", fontSize: 14, color: "var(--stone-300)", maxWidth: 420 }}>
              {nextChargeLine ?? "Site, commande en ligne, réservations, caisse, statistiques — une seule formule, sans engagement."}
            </p>
          </div>
          <div style={{ textAlign: "right" }}>
            <div style={{ fontFamily: "var(--font-display)", fontWeight: 700, fontSize: 32, lineHeight: 1 }}>
              {pricing.htLabel}
              <span style={{ fontSize: 14, color: "var(--stone-400)", marginLeft: 4 }}>HT / mois</span>
            </div>
            <div style={{ fontFamily: "var(--font-text)", fontSize: 12.5, color: "var(--stone-400)", marginTop: 4 }}>
              {pricing.vatRate > 0 ? `soit ${pricing.totalLabel} TTC` : pricing.vatMention}
            </div>
          </div>
        </div>
      </Card>

      {info && (
        <div role="status" style={{ marginBottom: 18, padding: "12px 14px", borderRadius: "var(--radius-sm)", background: "var(--basil-50)", color: "var(--basil-700)", fontFamily: "var(--font-text)", fontSize: 14 }}>
          {info}
        </div>
      )}
      {error && (
        <div role="alert" style={{ marginBottom: 18, padding: "12px 14px", borderRadius: "var(--radius-sm)", background: "var(--tomato-50)", color: "var(--tomato-700)", fontFamily: "var(--font-text)", fontSize: 14 }}>
          {error}
        </div>
      )}

      {access.phase !== "exempt" && (
        <Block title="Moyen de paiement" desc="Ta carte est enregistrée chez Stancer, notre prestataire de paiement. Forneria ne voit jamais son numéro.">
          <div style={{ display: "flex", alignItems: "center", gap: 12, justifyContent: "space-between", flexWrap: "wrap" }}>
            <span style={{ ...text, display: "inline-flex", alignItems: "center", gap: 10 }}>
              <CreditCard size={18} />
              {card ? (
                <span>
                  {cardLabel(card)}
                  {card.expMonth && card.expYear ? <span style={muted}> · expire {String(card.expMonth).padStart(2, "0")}/{card.expYear}</span> : null}
                </span>
              ) : (
                <span>Aucune carte enregistrée</span>
              )}
            </span>
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
              {access.phase === "past_due" && card && (
                <Button size="sm" loading={busy === "pay"} disabled={busy !== "" || !billingConfigured} iconLeft={<RefreshCw size={14} />} onClick={() => run("pay", paySubscriptionNow, "Paiement reçu — ton abonnement est de nouveau actif.")}>
                  Réessayer le prélèvement
                </Button>
              )}
              <Button variant={card ? "outline" : "primary"} size="sm" loading={busy === "card"} disabled={busy !== "" || !billingConfigured} onClick={openStancer}>
                {card ? "Changer de carte" : "Ajouter ma carte"}
              </Button>
            </div>
          </div>
          <p style={{ ...muted, margin: "14px 0 0", display: "flex", alignItems: "center", gap: 8 }}>
            <ShieldCheck size={14} />
            {!billingConfigured
              ? "Le paiement en ligne de l'abonnement n'est pas encore ouvert."
              : access.chargeDue
                ? `Le mois en cours (${pricing.totalLabel}) est réglé au moment où tu enregistres ta carte.`
                : "Empreinte de 1 € non débitée pour vérifier la carte, annulée aussitôt. Paiement sécurisé 3-D Secure."}
          </p>
          {access.phase === "past_due" && (
            <p style={{ ...muted, margin: "8px 0 0", color: "var(--tomato-600)" }}>
              Ta banque a refusé le dernier prélèvement{subscription?.chargeAttempts ? ` (${subscription.chargeAttempts} tentative${subscription.chargeAttempts > 1 ? "s" : ""})` : ""}. Vérifie le plafond ou change de carte.
            </p>
          )}
        </Block>
      )}

      {access.phase !== "exempt" && subscription && (
        <Block title="Résiliation" desc="Sans engagement : ton accès reste ouvert jusqu'à la fin de la période payée, puis se ferme. Ta vitrine reste en ligne.">
          {cancelPlanned ? (
            <div style={{ display: "flex", alignItems: "center", gap: 12, justifyContent: "space-between", flexWrap: "wrap" }}>
              <span style={text}>Résiliation prévue{access.until ? ` — accès jusqu'au ${fmtDay(access.until)}` : ""}.</span>
              <Button variant="outline" size="sm" loading={busy === "resume"} disabled={busy !== ""} onClick={() => run("resume", resumeSubscription, "Résiliation annulée — ton abonnement continue.")}>
                Annuler la résiliation
              </Button>
            </div>
          ) : access.locked ? (
            <span style={muted}>Accès fermé. Règle le mois en cours pour reprendre.</span>
          ) : (
            <div style={{ display: "flex", alignItems: "center", gap: 12, justifyContent: "space-between", flexWrap: "wrap" }}>
              <span style={text}>{access.phase === "trial" && !card ? "Tu ne veux pas continuer après l'essai ?" : "Tu veux arrêter ?"}</span>
              <Button variant="ghost" size="sm" loading={busy === "cancel"} disabled={busy !== ""} onClick={cancel}>
                {access.phase === "trial" && !card ? "Ne pas continuer" : "Résilier mon abonnement"}
              </Button>
            </div>
          )}
        </Block>
      )}

      <Block title="Factures" desc="Chaque prélèvement donne lieu à une facture, à imprimer ou enregistrer en PDF.">
        {payments.length === 0 ? (
          <span style={muted}>Aucun prélèvement pour l&apos;instant.</span>
        ) : (
          <div style={{ display: "flex", flexDirection: "column" }}>
            {payments.map((p) => (
              <div key={p.id} style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", padding: "10px 0", borderTop: "1px solid var(--border-hair)" }}>
                <span style={{ ...text, fontWeight: 600, minWidth: 120 }}>{fmtDay(p.paidAt ?? p.createdAt)}</span>
                <span style={{ ...muted, flex: "1 1 200px" }}>
                  {p.invoiceNo ? `${p.invoiceNo} · ` : ""}
                  {fmtDay(p.periodStart)} → {fmtDay(p.periodEnd)}
                </span>
                <span style={{ ...text, fontVariantNumeric: "tabular-nums" }}>{euros(p.totalCents)}</span>
                <Badge tone={p.status === "paid" ? "basil" : "tomato"} dot>
                  {p.status === "paid" ? "Payée" : "Refusée"}
                </Badge>
                {p.status === "paid" && (
                  <Link href={`/dashboard/abonnement/facture/${p.id}`} style={{ display: "inline-flex", alignItems: "center", gap: 6, fontFamily: "var(--font-text)", fontSize: 13, fontWeight: 600, color: "var(--tomato-600)" }}>
                    <FileText size={14} /> Voir
                  </Link>
                )}
              </div>
            ))}
          </div>
        )}
      </Block>
    </>
  );
}
