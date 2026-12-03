"use client";
import * as React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Store, ExternalLink } from "lucide-react";
import { Badge, Button, Card } from "../ui";
import { disconnectSumup } from "@/lib/forneria/actions/sumup";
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

export function SumupSettings({ config, sumupConfigured }: { config: PizzeriaConfig; sumupConfigured: boolean }) {
  const router = useRouter();
  const params = useSearchParams();
  const connected = config.sumupConnected;
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const flash = params.get("sumup");

  const onConnect = () => {
    window.location.href = "/api/pos/sumup/connect";
  };

  const onDisconnect = async () => {
    if (!confirm("Délier la caisse SumUp ? Les commandes en ligne cesseront d'y être envoyées.")) return;
    setBusy(true);
    setError(null);
    const res = await disconnectSumup();
    setBusy(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    router.refresh();
  };

  return (
    <Block
      title="Caisse SumUp (POS Pro)"
      desc="Relie ta caisse SumUp POS Pro : chaque commande en ligne est injectée automatiquement dans ta caisse, comme une vente normale — encaissement et compta inclus, sans double saisie."
    >
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 16 }}>
        <Store size={18} color="var(--text-muted)" />
        {connected ? <Badge tone="basil" solid>Caisse reliée</Badge> : <Badge tone="neutral">Non reliée</Badge>}
      </div>

      {!sumupConfigured && (
        <p style={{ margin: "0 0 14px", fontFamily: "var(--font-text)", fontSize: 13, color: "var(--amber-600)" }}>
          L&apos;intégration SumUp n&apos;est pas encore activée sur la plateforme. Reviens bientôt.
        </p>
      )}

      {flash === "connected" && !error && (
        <p style={{ margin: "0 0 14px", fontFamily: "var(--font-text)", fontSize: 13.5, color: "var(--basil-600)" }}>Caisse SumUp reliée 🎉 Les prochaines commandes y seront envoyées.</p>
      )}
      {flash === "error" && (
        <p style={{ margin: "0 0 14px", fontFamily: "var(--font-text)", fontSize: 13.5, color: "var(--tomato-600)" }}>La connexion SumUp a échoué. Réessaie.</p>
      )}

      {!connected ? (
        <Button variant="primary" onClick={onConnect} disabled={!sumupConfigured} iconRight={<ExternalLink size={15} />}>
          Connecter ma caisse SumUp
        </Button>
      ) : (
        <Button variant="ghost" size="sm" onClick={onDisconnect} disabled={busy}>
          Délier la caisse
        </Button>
      )}

      {error && <p style={{ margin: "14px 0 0", fontFamily: "var(--font-text)", fontSize: 13.5, color: "var(--tomato-600)" }}>{error}</p>}
    </Block>
  );
}
