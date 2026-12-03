"use client";
/**
 * Réglages > Transfert (admin plateforme uniquement) : donner une pizzeria de
 * démo au compte du client une fois la vente conclue. Client pas encore
 * inscrit : il reçoit l'email d'inscription et le site lui revient à sa
 * première connexion (même invitation que le bandeau de la vitrine). La
 * sécurité est dans la server action (gate PLATFORM_ADMIN_EMAILS), pas ici.
 */
import * as React from "react";
import { useRouter } from "next/navigation";
import { Card, Button, Input, Badge } from "../ui";
import { transferPizzeria } from "@/lib/forneria/actions/platform";
import type { PizzeriaConfig } from "@/lib/forneria/types";

export function TransferSettings({
  config,
  pendingInvite = null,
}: {
  config: PizzeriaConfig;
  /** Le client attendu, pas encore inscrit : le site lui ira à sa première connexion. */
  pendingInvite?: { email: string; submittedAt: string | null } | null;
}) {
  const router = useRouter();
  const [email, setEmail] = React.useState("");
  const [confirming, setConfirming] = React.useState(false);
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const submit = async () => {
    setPending(true);
    setError(null);
    const res = await transferPizzeria(config.id, email);
    setPending(false);
    if (!res.ok) {
      setConfirming(false);
      setError(res.error);
      return;
    }
    if (res.mode === "invited") {
      // Pas encore de compte : le site reste ici jusqu'à son inscription.
      // Le refresh relit l'invitation, qui s'affiche en « en attente ».
      setConfirming(false);
      setEmail("");
      router.refresh();
      return;
    }
    // La pizzeria ne nous appartient plus : retour au dashboard, qui retombe
    // sur la première pizzeria restante (ou /onboarding s'il n'y en a plus).
    router.push("/dashboard");
    router.refresh();
  };

  return (
    <Card padding="lg" style={{ marginBottom: 18 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 4 }}>
        <h3 style={{ margin: 0, fontFamily: "var(--font-display)", textTransform: "uppercase", fontSize: 18, color: "var(--ink-900)" }}>Transférer à un client</h3>
        {pendingInvite && <Badge tone="tomato">En attente d&apos;inscription</Badge>}
      </div>
      <p style={{ margin: "0 0 18px", fontFamily: "var(--font-text)", fontSize: 13.5, color: "var(--text-muted)" }}>
        Donne « {config.name} » au compte du client. Il devient propriétaire de tout : carte, commandes, réglages. Toi, tu n&apos;y auras plus accès. Pas encore inscrit ? Il reçoit un email pour créer son compte avec cette adresse, et le site lui revient à sa première connexion.
      </p>
      {pendingInvite && (
        <p style={{ margin: "0 0 18px", fontFamily: "var(--font-text)", fontSize: 13.5, color: "var(--text-muted)" }}>
          Invitation envoyée à <strong style={{ color: "var(--ink-900)" }}>{pendingInvite.email}</strong>
          {pendingInvite.submittedAt && <> le {new Date(pendingInvite.submittedAt).toLocaleDateString("fr-FR", { day: "numeric", month: "long" })}</>} : le site lui sera transféré dès qu&apos;il créera son compte avec cet email. Ressaisis la même adresse pour lui renvoyer l&apos;email.
        </p>
      )}
      <div style={{ display: "flex", flexDirection: "column", gap: 14, maxWidth: 420 }}>
        <Input
          label="Email du compte client"
          type="email"
          value={email}
          placeholder="client@exemple.com"
          onChange={(e) => {
            setEmail(e.target.value);
            setConfirming(false);
          }}
        />
        {error && <span style={{ fontFamily: "var(--font-text)", fontSize: 13.5, color: "var(--tomato-600)" }}>{error}</span>}
        {!confirming ? (
          <Button variant="primary" onClick={() => setConfirming(true)} disabled={!email.trim()}>
            Transférer
          </Button>
        ) : (
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <span style={{ fontFamily: "var(--font-text)", fontSize: 13.5, fontWeight: 600, color: "var(--ink-900)" }}>
              Transférer « {config.name} » à {email.trim()} ?
            </span>
            <Button variant="primary" onClick={submit} disabled={pending}>
              {pending ? "Transfert…" : "Oui, transférer"}
            </Button>
            <Button variant="ghost" onClick={() => setConfirming(false)} disabled={pending}>
              Annuler
            </Button>
          </div>
        )}
      </div>
    </Card>
  );
}
