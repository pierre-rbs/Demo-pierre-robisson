"use client";
/**
 * Réglages > Transfert (admin plateforme uniquement) : kit de prospection —
 * télécharger le courrier PDF (capture du site + QR d'invitation, généré par
 * /api/export-pdf qui crée l'invitation au passage) et gérer le lien.
 */
import * as React from "react";
import { Card, Button } from "../ui";
import { regenerateProspectInvite } from "@/lib/forneria/actions/prospect";
import type { PizzeriaConfig } from "@/lib/forneria/types";

export function ProspectKitSettings({ config, initialInviteUrl }: { config: PizzeriaConfig; initialInviteUrl: string | null }) {
  const [url, setUrl] = React.useState(initialInviteUrl);
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [copied, setCopied] = React.useState(false);

  const regenerate = async () => {
    setPending(true);
    setError(null);
    const res = await regenerateProspectInvite(config.id);
    setPending(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setUrl(res.url);
  };

  const copy = async () => {
    if (!url) return;
    await navigator.clipboard.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const muted: React.CSSProperties = { fontFamily: "var(--font-text)", fontSize: 13.5, color: "var(--text-muted)" };

  return (
    <Card padding="lg" style={{ marginBottom: 18 }}>
      <h3 style={{ margin: "0 0 4px", fontFamily: "var(--font-display)", textTransform: "uppercase", fontSize: 18, color: "var(--ink-900)" }}>Kit de prospection</h3>
      <p style={{ margin: "0 0 18px", ...muted }}>
        Lettre A4 recto/verso pour « {config.name} » : la vente additionnelle en accroche, son site sur un
        téléphone, le calcul du manque à gagner et une carte comptoir détachable. Le QR du recto mène à la page
        où le prospect saisit son email pour récupérer le site ; le lien d&apos;invitation est créé au premier
        téléchargement. À imprimer en 170 g minimum, enveloppe manuscrite.
      </p>
      <div style={{ display: "flex", flexDirection: "column", gap: 14, maxWidth: 560 }}>
        {url && (
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <code style={{ fontFamily: "var(--font-mono, monospace)", fontSize: 12.5, background: "var(--cream-100)", borderRadius: 8, padding: "7px 10px", overflowWrap: "anywhere" }}>{url}</code>
            <Button variant="ghost" onClick={copy}>{copied ? "Copié !" : "Copier"}</Button>
          </div>
        )}
        {error && <span style={{ fontFamily: "var(--font-text)", fontSize: 13.5, color: "var(--tomato-600)" }}>{error}</span>}
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <Button variant="primary" onClick={() => { window.location.href = `/api/export-pdf?pizzeriaId=${config.id}`; }}>
            Télécharger le PDF
          </Button>
          <Button variant="ghost" onClick={regenerate} disabled={pending}>
            {pending ? "Régénération…" : url ? "Régénérer le lien" : "Créer le lien sans PDF"}
          </Button>
        </div>
        <span style={muted}>« Régénérer » rend inertes les anciens QR déjà imprimés.</span>
      </div>
    </Card>
  );
}
