"use client";
import * as React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Instagram, ExternalLink, RefreshCw } from "lucide-react";
import { Badge, Button, Card } from "../ui";
import { disconnectInstagram, syncInstagramNow } from "@/lib/forneria/actions/news";
import type { PizzeriaConfig } from "@/lib/forneria/types";

function Block({ title, desc, children }: { title: string; desc?: string; children: React.ReactNode }) {
  return (
    <Card padding="lg" style={{ marginBottom: 18 }}>
      <h3 style={{ margin: "0 0 4px", fontFamily: "var(--font-display)", textTransform: "uppercase", fontSize: 18, color: "var(--ink-900)" }}>{title}</h3>
      {desc && <p style={{ margin: "0 0 18px", fontFamily: "var(--font-text)", fontSize: 13.5, color: "var(--text-muted)" }}>{desc}</p>}
      {children}
    </Card>
  );
}

const FLASH: Record<string, { text: string; tone: "ok" | "err" }> = {
  connected: { text: "Compte Instagram relié 🎉 Tes posts apparaissent sur la page Actualités de ton site.", tone: "ok" },
  denied: { text: "Instagram a refusé l'autorisation. Vérifie que ton compte est un compte professionnel (Business ou Créateur) — c'est gratuit et réversible, dans Instagram : Réglages → Type de compte.", tone: "err" },
  error: { text: "La connexion Instagram a échoué. Réessaie.", tone: "err" },
  unconfigured: { text: "L'intégration Instagram n'est pas encore activée sur la plateforme. Reviens bientôt.", tone: "err" },
};

export function InstagramSettings({ config, instagramConfigured }: { config: PizzeriaConfig; instagramConfigured: boolean }) {
  const router = useRouter();
  const params = useSearchParams();
  const connected = config.instagramConnected;
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [syncedFlash, setSyncedFlash] = React.useState(false);

  const flash = params.get("instagram") ? FLASH[params.get("instagram") as string] : null;

  const lastSync = config.instagramLastSyncAt
    ? new Date(config.instagramLastSyncAt).toLocaleString("fr-FR", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })
    : null;

  const onConnect = () => {
    window.location.href = "/api/instagram/connect";
  };

  const onSync = async () => {
    setBusy(true);
    setError(null);
    setSyncedFlash(false);
    const res = await syncInstagramNow();
    setBusy(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setSyncedFlash(true);
    router.refresh();
  };

  const onDisconnect = async () => {
    if (!confirm("Délier le compte Instagram ? Les posts déjà affichés resteront sur ton site, mais les nouveaux ne seront plus synchronisés.")) return;
    setBusy(true);
    setError(null);
    const res = await disconnectInstagram();
    setBusy(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    router.refresh();
  };

  return (
    <Block
      title="Instagram"
      desc="Relie ton compte Instagram professionnel : tes publications sont reprises automatiquement sur la page « Actualités » de ton site — nouvelle pizza, événement, coulisses, tout y est sans double saisie."
    >
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 16, flexWrap: "wrap" }}>
        <Instagram size={18} color="var(--text-muted)" />
        {connected ? (
          <>
            <Badge tone="basil" solid>Compte relié</Badge>
            {config.instagramUsername && (
              <a
                href={`https://instagram.com/${config.instagramUsername}`}
                target="_blank"
                rel="noopener noreferrer"
                style={{ fontFamily: "var(--font-text)", fontSize: 13.5, color: "var(--ink-900)", fontWeight: 600 }}
              >
                @{config.instagramUsername}
              </a>
            )}
          </>
        ) : (
          <Badge tone="neutral">Non relié</Badge>
        )}
      </div>

      {!instagramConfigured && !connected && (
        <p style={{ margin: "0 0 14px", fontFamily: "var(--font-text)", fontSize: 13, color: "var(--amber-600)" }}>
          L&apos;intégration Instagram n&apos;est pas encore activée sur la plateforme. Reviens bientôt.
        </p>
      )}

      {flash && !error && (
        <p style={{ margin: "0 0 14px", fontFamily: "var(--font-text)", fontSize: 13.5, color: flash.tone === "ok" ? "var(--basil-600)" : "var(--tomato-600)" }}>
          {flash.text}
        </p>
      )}
      {syncedFlash && !error && (
        <p style={{ margin: "0 0 14px", fontFamily: "var(--font-text)", fontSize: 13.5, color: "var(--basil-600)" }}>Posts synchronisés ✓</p>
      )}

      {!connected ? (
        <>
          <p style={{ margin: "0 0 14px", fontFamily: "var(--font-text)", fontSize: 13, color: "var(--text-muted)" }}>
            Nécessite un compte Instagram professionnel (Business ou Créateur) — gratuit, activable dans les réglages Instagram.
          </p>
          <Button variant="primary" onClick={onConnect} disabled={!instagramConfigured} iconRight={<ExternalLink size={15} />}>
            Connecter mon Instagram
          </Button>
        </>
      ) : (
        <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <Button variant="secondary" size="sm" onClick={onSync} disabled={busy} iconRight={<RefreshCw size={14} />}>
            Synchroniser maintenant
          </Button>
          <Button variant="ghost" size="sm" onClick={onDisconnect} disabled={busy}>
            Délier le compte
          </Button>
          {lastSync && (
            <span style={{ fontFamily: "var(--font-text)", fontSize: 12.5, color: "var(--text-muted)" }}>Dernière synchro : {lastSync}</span>
          )}
        </div>
      )}

      {error && <p style={{ margin: "14px 0 0", fontFamily: "var(--font-text)", fontSize: 13.5, color: "var(--tomato-600)" }}>{error}</p>}
    </Block>
  );
}
