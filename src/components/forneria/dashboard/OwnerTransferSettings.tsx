"use client";
/**
 * Réglages > Abonnement : « Transmettre mon site » — le pizzaiolo qui vend son
 * fonds de commerce transfère son site au repreneur. Trois verrous contre le
 * transfert accidentel : double saisie de l'email (un lien envoyé à la
 * mauvaise adresse est le vrai risque), écran récapitulatif dédié, recopie du
 * nom exact de l'établissement. Tant que le repreneur n'a pas réclamé le
 * site, le vendeur garde l'accès et peut annuler.
 */
import * as React from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { Card, Button, Input, Badge } from "../ui";
import { Modal } from "../Modal";
import {
  initiateOwnerTransfer,
  cancelOwnerTransfer,
  resendOwnerTransferEmail,
} from "@/lib/forneria/actions/owner-transfer";
import type { PendingOwnerTransfer } from "@/lib/forneria/owner-transfer";
import type { PizzeriaConfig } from "@/lib/forneria/types";

const EMAIL_RE = /^\S+@\S+\.\S+$/;

const textStyle: React.CSSProperties = { fontFamily: "var(--font-text)", fontSize: 13.5, color: "var(--text-muted)" };

export function OwnerTransferSettings({
  config,
  pendingTransfer,
}: {
  config: PizzeriaConfig;
  pendingTransfer?: PendingOwnerTransfer | null;
}) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [step, setStep] = React.useState<1 | 2>(1);
  const [email, setEmail] = React.useState("");
  const [emailConfirm, setEmailConfirm] = React.useState("");
  const [nameCopy, setNameCopy] = React.useState("");
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [cancelConfirming, setCancelConfirming] = React.useState(false);
  const [busy, setBusy] = React.useState<"cancel" | "resend" | null>(null);

  const cleanedEmail = email.trim().toLowerCase();
  const emailsMatch = EMAIL_RE.test(cleanedEmail) && cleanedEmail === emailConfirm.trim().toLowerCase();
  const nameMatches = nameCopy.trim() === config.name.trim();

  const reset = () => {
    setOpen(false);
    setStep(1);
    setEmail("");
    setEmailConfirm("");
    setNameCopy("");
    setError(null);
  };

  const submit = async () => {
    setPending(true);
    setError(null);
    const res = await initiateOwnerTransfer(config.id, cleanedEmail);
    setPending(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    reset();
    toast.success("Invitation envoyée au repreneur.");
    router.refresh();
  };

  const cancel = async () => {
    setBusy("cancel");
    const res = await cancelOwnerTransfer(config.id);
    setBusy(null);
    setCancelConfirming(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success("Transfert annulé — ton site reste à toi.");
    router.refresh();
  };

  const resend = async () => {
    setBusy("resend");
    const res = await resendOwnerTransferEmail(config.id);
    setBusy(null);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success("Email renvoyé au repreneur.");
  };

  if (pendingTransfer) {
    const expires = new Date(pendingTransfer.expiresAt).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });
    return (
      <Card padding="lg" style={{ marginBottom: 18, border: "1px solid var(--tomato-600)" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 4 }}>
          <h3 style={{ margin: 0, fontFamily: "var(--font-display)", textTransform: "uppercase", fontSize: 18, color: "var(--ink-900)" }}>Transmettre mon site</h3>
          <Badge tone="tomato">Transfert en attente</Badge>
        </div>
        <p style={{ ...textStyle, margin: "0 0 18px" }}>
          Invitation envoyée à <strong style={{ color: "var(--ink-900)" }}>{pendingTransfer.toEmail}</strong>, valable jusqu&apos;au {expires}. Tu gardes l&apos;accès à ton site tant que le repreneur ne l&apos;a pas réclamé.
        </p>
        {!cancelConfirming ? (
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <Button variant="outline" size="sm" onClick={resend} disabled={busy !== null} loading={busy === "resend"}>
              Renvoyer l&apos;email
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setCancelConfirming(true)} disabled={busy !== null}>
              Annuler le transfert
            </Button>
          </div>
        ) : (
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <span style={{ fontFamily: "var(--font-text)", fontSize: 13.5, fontWeight: 600, color: "var(--ink-900)" }}>
              Annuler le transfert vers {pendingTransfer.toEmail} ?
            </span>
            <Button variant="primary" size="sm" onClick={cancel} loading={busy === "cancel"}>
              Oui, annuler
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setCancelConfirming(false)} disabled={busy !== null}>
              Garder
            </Button>
          </div>
        )}
      </Card>
    );
  }

  return (
    <>
      <Card padding="lg" style={{ marginBottom: 18, border: "1px solid var(--tomato-600)" }}>
        <h3 style={{ margin: "0 0 4px", fontFamily: "var(--font-display)", textTransform: "uppercase", fontSize: 18, color: "var(--tomato-600)" }}>Transmettre mon site</h3>
        <p style={{ ...textStyle, margin: "0 0 18px" }}>
          Tu vends ton fonds de commerce ? Transfère ton site au repreneur : il récupérera tout — carte, commandes, réservations, réglages.
        </p>
        <Button variant="outline" onClick={() => setOpen(true)}>
          Transférer à un repreneur
        </Button>
      </Card>

      {open && (
        <Modal
          title={step === 1 ? `Transmettre ${config.name}` : "Dernière vérification"}
          onClose={() => (pending ? null : reset())}
          width={520}
          align="center"
          fullscreenMobile={false}
          footer={
            step === 1 ? (
              <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
                <Button variant="ghost" onClick={reset}>
                  Annuler
                </Button>
                <Button variant="primary" onClick={() => setStep(2)} disabled={!emailsMatch}>
                  Continuer
                </Button>
              </div>
            ) : (
              <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
                <Button variant="ghost" onClick={() => setStep(1)} disabled={pending}>
                  Retour
                </Button>
                <Button variant="primary" onClick={submit} disabled={!nameMatches} loading={pending}>
                  Envoyer l&apos;invitation au repreneur
                </Button>
              </div>
            )
          }
        >
          <div style={{ padding: 22 }}>
            {step === 1 ? (
              <>
                <ol style={{ ...textStyle, margin: "0 0 18px", paddingLeft: 20, display: "flex", flexDirection: "column", gap: 8, lineHeight: 1.5 }}>
                  <li>Tu saisis l&apos;email du repreneur.</li>
                  <li>Il reçoit un lien pour récupérer le site, valable 30 jours.</li>
                  <li>
                    <strong style={{ color: "var(--ink-900)" }}>Tu gardes l&apos;accès</strong> et tu peux annuler tant qu&apos;il n&apos;a pas réclamé le site.
                  </li>
                  <li>
                    Dès qu&apos;il le réclame, <strong style={{ color: "var(--ink-900)" }}>tu perds définitivement l&apos;accès</strong>. Ton abonnement est géré séparément : on te recontacte.
                  </li>
                </ol>
                <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                  <Input label="Email du repreneur" type="email" value={email} placeholder="repreneur@exemple.com" onChange={(e) => setEmail(e.target.value)} />
                  <Input label="Confirme l'email du repreneur" type="email" value={emailConfirm} placeholder="repreneur@exemple.com" onChange={(e) => setEmailConfirm(e.target.value)} />
                  {emailConfirm.trim() !== "" && !emailsMatch && (
                    <span style={{ fontFamily: "var(--font-text)", fontSize: 13, color: "var(--tomato-600)" }}>
                      {EMAIL_RE.test(cleanedEmail) ? "Les deux emails ne correspondent pas." : "Email invalide."}
                    </span>
                  )}
                </div>
              </>
            ) : (
              <>
                <p style={{ ...textStyle, margin: "0 0 14px", fontSize: 14.5 }}>
                  Le site <strong style={{ color: "var(--ink-900)" }}>{config.name}</strong> sera transféré à <strong style={{ color: "var(--ink-900)" }}>{cleanedEmail}</strong>.
                </p>
                <div style={{ border: "1px solid var(--tomato-600)", borderRadius: "var(--radius-sm)", background: "var(--cream-50)", padding: "12px 14px", marginBottom: 18 }}>
                  <p style={{ ...textStyle, margin: 0, color: "var(--tomato-600)", fontWeight: 600 }}>
                    Quand le repreneur aura réclamé le site, tu perdras définitivement l&apos;accès à {config.name} : carte, commandes, réservations, statistiques et réglages. Il n&apos;y aura pas de retour en arrière.
                  </p>
                </div>
                <Input label={`Tape « ${config.name} » pour confirmer`} value={nameCopy} placeholder={config.name} onChange={(e) => setNameCopy(e.target.value)} />
                {error && <p style={{ fontFamily: "var(--font-text)", fontSize: 13.5, color: "var(--tomato-600)", margin: "12px 0 0" }}>{error}</p>}
              </>
            )}
          </div>
        </Modal>
      )}
    </>
  );
}
