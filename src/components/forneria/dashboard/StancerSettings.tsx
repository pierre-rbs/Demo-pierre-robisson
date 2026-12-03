"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { CreditCard, ExternalLink, RefreshCw } from "lucide-react";
import { Badge, Button, Card, Input, Select, Switch } from "../ui";
import {
  connectStancer,
  disconnectStancer,
  refreshStancerOnboarding,
  setOnlinePayment,
  startStancerOnboarding,
} from "@/lib/forneria/actions/stancer";
import type { PizzeriaConfig, StancerMode } from "@/lib/forneria/types";
import { STANCER_FEE_SENTENCE } from "@/lib/forneria/stancer-fees";
import { storefrontLegalGaps } from "@/lib/forneria/legal";
import { LegalGapsNotice } from "./LegalGapsNotice";

/** Dossier d'onboarding Stancer en cours (créé via l'API Partenaire). */
export type StancerOnboardingInfo = { status: string; subscriptionLink: string | null };

function Block({ title, desc, children }: { title: string; desc?: string; children: React.ReactNode }) {
  return (
    <Card padding="lg" style={{ marginBottom: 18 }}>
      <h3 style={{ margin: "0 0 4px", fontFamily: "var(--font-display)", textTransform: "uppercase", fontSize: 18, color: "var(--ink-900)" }}>{title}</h3>
      {desc && <p style={{ margin: "0 0 18px", fontFamily: "var(--font-text)", fontSize: 13.5, color: "var(--text-muted)" }}>{desc}</p>}
      {children}
    </Card>
  );
}

/** Étapes du dossier, dans l'ordre. `deactivate`/`failed` sont gérés à part. */
const STEPS: { key: string; label: string; sub: string }[] = [
  { key: "notComplete", label: "Dossier créé", sub: "Signe le contrat et dépose tes pièces chez Stancer (pièce d'identité, KBIS, RIB)." },
  { key: "pendingActivation", label: "Vérification en cours", sub: "Stancer contrôle ton dossier (KYC). Généralement sous quelques jours ouvrés." },
  { key: "validated", label: "Dossier validé", sub: "Activation de ton compte et de tes clés de paiement en cours." },
  { key: "available", label: "Compte actif", sub: "Tes clés sont récupérées automatiquement — rien à faire." },
];

function stepIndex(status: string): number {
  const i = STEPS.findIndex((s) => s.key === status);
  return i === -1 ? 0 : i;
}

/**
 * Champs de clés : ni le gestionnaire de mots de passe du navigateur ni les
 * extensions (1Password, LastPass, Bitwarden, Dashlane) n'y proposent l'email
 * et le mot de passe Forneria enregistrés. D'où, aussi, pas de type="password".
 */
const NO_AUTOFILL = {
  autoComplete: "off",
  autoCorrect: "off",
  autoCapitalize: "off",
  spellCheck: false,
  "data-1p-ignore": "true",
  "data-lpignore": "true",
  "data-bwignore": "true",
  "data-form-type": "other",
} as const;

/** Inscription marchand, telle que la pointent les boutons « Ouvrir un compte » de stancer.com. */
const STANCER_SIGNUP_URL = "https://signup.stancer.com/fr/inscription";

/** Sans API Partenaire, le gérant ouvre son compte lui-même : ce qui l'attend, dans l'ordre. */
const MANUAL_STEPS: { label: string; sub: string }[] = [
  { label: "Ouvre ton compte chez Stancer", sub: "Au nom de ta société. C'est ton compte à toi : les paiements de tes clients y arrivent directement." },
  { label: "Dépose tes pièces", sub: "Pièce d'identité du gérant, KBIS et RIB. Stancer vérifie aussi les mentions légales de ta vitrine." },
  { label: "Attends leur validation", sub: "Généralement quelques jours ouvrés. En attendant, tes clients commandent et paient sur place." },
  { label: "Colle tes clés ici", sub: "Dans ton espace client Stancer : la clé publique (pprod_…) et la clé secrète (sprod_…)." },
];

export function StancerSettings({
  config,
  partnerConfigured = false,
  testKeysAllowed = false,
  onboarding = null,
  onEditLegal,
}: {
  config: PizzeriaConfig;
  partnerConfigured?: boolean;
  /** Clés de test acceptées (développement seulement) : sinon, pas de choix du mode. */
  testKeysAllowed?: boolean;
  onboarding?: StancerOnboardingInfo | null;
  /** Ouvre l'onglet où se saisissent les mentions légales. */
  onEditLegal?: () => void;
}) {
  const router = useRouter();
  const connected = config.stancerConnected;
  const [mode, setMode] = React.useState<StancerMode>(testKeysAllowed ? config.stancerMode || "live" : "live");
  const [publicKey, setPublicKey] = React.useState("");
  const [secretKey, setSecretKey] = React.useState("");
  const [online, setOnline] = React.useState(config.onlinePayment);
  const [busy, setBusy] = React.useState<"" | "connect" | "disconnect" | "toggle" | "start" | "refresh">("");
  const [error, setError] = React.useState<string | null>(null);
  const [info, setInfo] = React.useState<string | null>(null);

  // Parcours guidé : identité du gérant (le reste est déjà dans le profil).
  const [firstName, setFirstName] = React.useState("");
  const [lastName, setLastName] = React.useState("");
  const [legalName, setLegalName] = React.useState(config.legalName || config.name);
  const [email, setEmail] = React.useState(config.email);
  const [phone, setPhone] = React.useState(config.phone);
  const [manualOpen, setManualOpen] = React.useState(false);

  const onboardingStuck = onboarding && (onboarding.status === "deactivate" || onboarding.status === "pendingDeactivation" || onboarding.status === "failed");
  const onboardingActive = !connected && onboarding && !onboardingStuck;

  // La pizzeria revient de chez Stancer → statut à jour sans clic.
  const refreshedOnce = React.useRef(false);
  React.useEffect(() => {
    if (!onboardingActive || refreshedOnce.current) return;
    refreshedOnce.current = true;
    refreshStancerOnboarding().then((res) => {
      if (res.ok && (res.connected || res.status !== onboarding.status)) router.refresh();
    });
  }, [onboardingActive, onboarding, router]);

  const onStart = async () => {
    setBusy("start");
    setError(null);
    setInfo(null);
    const res = await startStancerOnboarding({ firstName, lastName, legalName, email, phone });
    setBusy("");
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setInfo("Compte de paiement créé 🎉 Il ne reste qu'à finaliser ton dossier chez Stancer.");
    router.refresh();
  };

  const onRefresh = async () => {
    setBusy("refresh");
    setError(null);
    setInfo(null);
    const res = await refreshStancerOnboarding();
    setBusy("");
    if (!res.ok) {
      setError(res.error);
      return;
    }
    if (res.connected) setInfo("Compte Stancer connecté 🎉 Active le paiement en ligne ci-dessous.");
    router.refresh();
  };

  const onConnect = async () => {
    setBusy("connect");
    setError(null);
    setInfo(null);
    const res = await connectStancer({ publicKey, secretKey, mode });
    setBusy("");
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setPublicKey("");
    setSecretKey("");
    setInfo("Compte Stancer connecté 🎉 Active le paiement en ligne ci-dessous.");
    router.refresh();
  };

  const onDisconnect = async () => {
    if (!confirm("Déconnecter ton compte Stancer ? Le paiement en ligne sera désactivé.")) return;
    setBusy("disconnect");
    setError(null);
    setInfo(null);
    const res = await disconnectStancer();
    setBusy("");
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setOnline(false);
    router.refresh();
  };

  const onToggleOnline = async (v: boolean) => {
    setOnline(v);
    setBusy("toggle");
    setError(null);
    const res = await setOnlinePayment(v);
    setBusy("");
    if (!res.ok) {
      setOnline(!v);
      setError(res.error);
      return;
    }
    router.refresh();
  };

  const manualForm = (
    <>
      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        {testKeysAllowed && (
          <Select label="Mode" value={mode} onChange={(e) => setMode(e.target.value as StancerMode)}>
            <option value="live">Production (clés pprod_… / sprod_…)</option>
            <option value="test">Test (clés ptest_… / stest_…)</option>
          </Select>
        )}
        <Input
          {...NO_AUTOFILL}
          label="Clé publique"
          name="stancer-public-key"
          placeholder={mode === "live" ? "pprod_…" : "ptest_…"}
          value={publicKey}
          onChange={(e) => {
            const v = e.target.value;
            setPublicKey(v);
            if (!testKeysAllowed) return;
            // Le préfixe dit le mode : pas de refus « clés ≠ mode » pour un menu oublié.
            if (v.trim().startsWith("pprod_")) setMode("live");
            else if (v.trim().startsWith("ptest_")) setMode("test");
          }}
        />
        <Input
          {...NO_AUTOFILL}
          label="Clé secrète"
          name="stancer-secret-key"
          className="forn-masked-input"
          placeholder={mode === "live" ? "sprod_…" : "stest_…"}
          hint="Stockée chiffrée. Jamais réaffichée."
          value={secretKey}
          onChange={(e) => setSecretKey(e.target.value)}
        />
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 14, marginTop: 16, flexWrap: "wrap" }}>
        <Button variant="primary" onClick={onConnect} disabled={busy === "connect" || !publicKey.trim() || !secretKey.trim()}>
          {busy === "connect" ? "Vérification…" : "Connecter mon compte"}
        </Button>
        <a
          href="https://manage.stancer.com/"
          target="_blank"
          rel="noopener noreferrer"
          style={{ display: "inline-flex", alignItems: "center", gap: 6, fontFamily: "var(--font-text)", fontSize: 13.5, color: "var(--tomato-600)", textDecoration: "none" }}
        >
          Où trouver mes clés ? <ExternalLink size={14} />
        </a>
      </div>
    </>
  );

  return (
    <Block
      title="Paiement en ligne (Stancer)"
      desc={`Encaisse les commandes en ligne directement sur ton propre compte Stancer — Forneria ne prend aucune commission et ne touche jamais à tes fonds. ${STANCER_FEE_SENTENCE}`}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 16 }}>
        <CreditCard size={18} color="var(--text-muted)" />
        {connected ? (
          <Badge tone="basil" solid>
            Connecté · {config.stancerMode === "live" ? "production" : "test"}
          </Badge>
        ) : onboardingActive ? (
          <Badge tone="amber">Dossier en cours</Badge>
        ) : (
          <Badge tone="neutral">Non connecté</Badge>
        )}
      </div>

      {/* Stancer contrôle la vitrine à l'ouverture du compte : une fois connecté, l'étape est passée. */}
      {!connected && (
        <LegalGapsNotice
          gaps={storefrontLegalGaps(config)}
          action={
            onEditLegal && (
              <Button variant="outline" size="sm" onClick={onEditLegal}>
                Compléter mes mentions légales
              </Button>
            )
          }
        />
      )}

      {/* Parcours guidé : Forneria crée le compte, le gérant signe chez Stancer. */}
      {!connected && partnerConfigured && !onboarding && (
        <>
          <p style={{ margin: "0 0 14px", fontFamily: "var(--font-text)", fontSize: 13.5, color: "var(--text-muted)" }}>
            On crée ton compte de paiement pour toi. Tu n&apos;auras plus qu&apos;à signer le contrat chez Stancer et
            déposer trois pièces : pièce d&apos;identité du gérant, KBIS et RIB.
          </p>
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
              <Input label="Prénom du gérant" value={firstName} onChange={(e) => setFirstName(e.target.value)} />
              <Input label="Nom du gérant" value={lastName} onChange={(e) => setLastName(e.target.value)} />
            </div>
            <Input label="Raison sociale" value={legalName} onChange={(e) => setLegalName(e.target.value)} />
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
              <Input label="Email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
              <Input label="Téléphone" value={phone} onChange={(e) => setPhone(e.target.value)} />
            </div>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 14, marginTop: 16, flexWrap: "wrap" }}>
            <Button variant="primary" onClick={onStart} disabled={busy === "start" || !firstName.trim() || !lastName.trim()}>
              {busy === "start" ? "Création…" : "Activer le paiement en ligne"}
            </Button>
            <button
              onClick={() => setManualOpen((v) => !v)}
              style={{ background: "none", border: "none", cursor: "pointer", padding: 0, fontFamily: "var(--font-text)", fontSize: 13.5, color: "var(--tomato-600)" }}
            >
              J&apos;ai déjà un compte Stancer
            </button>
          </div>
          {manualOpen && <div style={{ marginTop: 18, paddingTop: 16, borderTop: "1px solid var(--border-hair)" }}>{manualForm}</div>}
        </>
      )}

      {/* Suivi du dossier en cours. */}
      {onboardingActive && (
        <>
          <div style={{ display: "flex", flexDirection: "column", gap: 0 }}>
            {STEPS.map((s, i) => {
              const current = stepIndex(onboarding.status);
              const done = i < current;
              const active = i === current;
              return (
                <div key={s.key} style={{ display: "flex", gap: 12, alignItems: "flex-start", padding: "8px 0" }}>
                  <span
                    style={{
                      width: 10,
                      height: 10,
                      marginTop: 5,
                      borderRadius: "50%",
                      flexShrink: 0,
                      background: done || active ? "var(--basil-600)" : "var(--border-strong)",
                      opacity: active ? 1 : done ? 0.6 : 1,
                    }}
                  />
                  <div>
                    <div style={{ fontFamily: "var(--font-text)", fontSize: 14.5, fontWeight: active ? 700 : 600, color: active ? "var(--ink-900)" : "var(--text-muted)" }}>
                      {s.label}
                    </div>
                    {active && <div style={{ fontFamily: "var(--font-text)", fontSize: 13, color: "var(--text-muted)" }}>{s.sub}</div>}
                  </div>
                </div>
              );
            })}
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 14, marginTop: 14, flexWrap: "wrap" }}>
            {onboarding.subscriptionLink && onboarding.status === "notComplete" && (
              <Button variant="primary" onClick={() => window.open(onboarding.subscriptionLink!, "_blank", "noopener,noreferrer")}>
                Finaliser mon dossier chez Stancer
              </Button>
            )}
            <Button variant="ghost" size="sm" onClick={onRefresh} disabled={busy === "refresh"}>
              <RefreshCw size={14} style={{ marginRight: 6 }} />
              {busy === "refresh" ? "Vérification…" : "Actualiser"}
            </Button>
          </div>
        </>
      )}

      {/* Dossier bloqué (désactivé/échoué) : repli manuel + contact. */}
      {!connected && onboardingStuck && (
        <>
          <p style={{ margin: "0 0 14px", fontFamily: "var(--font-text)", fontSize: 13.5, color: "var(--tomato-600)" }}>
            Ton dossier Stancer n&apos;a pas abouti. Contacte-nous, ou connecte un compte Stancer existant ci-dessous.
          </p>
          {manualForm}
        </>
      )}

      {/* Pas d'API partenaire configurée : parcours manuel historique. */}
      {!connected && !partnerConfigured && !onboarding && (
        <>
          <ol style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 12 }}>
            {MANUAL_STEPS.map((s, i) => (
              <li key={s.label} style={{ display: "flex", gap: 12, alignItems: "flex-start" }}>
                <span
                  style={{
                    width: 24,
                    height: 24,
                    flexShrink: 0,
                    borderRadius: "50%",
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    background: "var(--tomato-600)",
                    color: "#fff",
                    fontFamily: "var(--font-text)",
                    fontSize: 12.5,
                    fontWeight: 700,
                  }}
                >
                  {i + 1}
                </span>
                <div>
                  <div style={{ fontFamily: "var(--font-text)", fontSize: 14.5, fontWeight: 700, color: "var(--ink-900)" }}>{s.label}</div>
                  <div style={{ fontFamily: "var(--font-text)", fontSize: 13, color: "var(--text-muted)" }}>{s.sub}</div>
                </div>
              </li>
            ))}
          </ol>
          <div style={{ margin: "16px 0 20px 36px" }}>
            <Button variant="primary" onClick={() => window.open(STANCER_SIGNUP_URL, "_blank", "noopener,noreferrer")}>
              Ouvrir mon compte Stancer <ExternalLink size={14} style={{ marginLeft: 6 }} />
            </Button>
          </div>
          <div style={{ paddingTop: 16, borderTop: "1px solid var(--border-hair)" }}>
            <div style={{ margin: "0 0 12px", fontFamily: "var(--font-text)", fontSize: 14.5, fontWeight: 700, color: "var(--ink-900)" }}>
              Ton compte est validé ? Colle tes clés
            </div>
            {manualForm}
          </div>
        </>
      )}

      {connected && (
        <>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16, padding: "14px 0", borderTop: "1px solid var(--border-hair)" }}>
            <div>
              <div style={{ fontFamily: "var(--font-text)", fontSize: 15, fontWeight: 600, color: "var(--ink-900)" }}>Paiement en ligne sur ma vitrine</div>
              <div style={{ fontFamily: "var(--font-text)", fontSize: 13, color: "var(--text-muted)" }}>Le client peut payer par carte au moment de la commande.</div>
            </div>
            <Switch checked={online} onChange={onToggleOnline} />
          </div>
          <div style={{ marginTop: 14 }}>
            <Button variant="ghost" size="sm" onClick={onDisconnect} disabled={busy === "disconnect"}>
              Déconnecter ce compte
            </Button>
          </div>
        </>
      )}

      {error && <p style={{ margin: "14px 0 0", fontFamily: "var(--font-text)", fontSize: 13.5, color: "var(--tomato-600)" }}>{error}</p>}
      {info && !error && <p style={{ margin: "14px 0 0", fontFamily: "var(--font-text)", fontSize: 13.5, color: "var(--basil-600)" }}>{info}</p>}
    </Block>
  );
}
