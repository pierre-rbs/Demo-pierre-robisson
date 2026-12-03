"use client";
/**
 * Réglages > Transfert (admin plateforme uniquement) : suppression définitive
 * de la pizzeria — démo abandonnée ou compte à nettoyer. Garde-fou : il faut
 * recopier le nom exact. La sécurité est dans la server action (gate
 * PLATFORM_ADMIN_EMAILS + ownership), pas ici.
 */
import * as React from "react";
import { useRouter } from "next/navigation";
import { Card, Button, Input } from "../ui";
import { deletePizzeria } from "@/lib/forneria/actions/platform";
import type { PizzeriaConfig } from "@/lib/forneria/types";

export function DeletePizzeriaSettings({ config }: { config: PizzeriaConfig }) {
  const router = useRouter();
  const [name, setName] = React.useState("");
  const [confirming, setConfirming] = React.useState(false);
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const nameMatches = name.trim() === config.name.trim();

  const submit = async () => {
    setPending(true);
    setError(null);
    const res = await deletePizzeria(config.id);
    setPending(false);
    if (!res.ok) {
      setConfirming(false);
      setError(res.error);
      return;
    }
    // La pizzeria n'existe plus : retour au dashboard, qui retombe sur la
    // première pizzeria restante (ou /onboarding s'il n'y en a plus).
    router.push("/dashboard");
    router.refresh();
  };

  return (
    <Card padding="lg" style={{ marginBottom: 18, border: "1px solid var(--tomato-600)" }}>
      <h3 style={{ margin: "0 0 4px", fontFamily: "var(--font-display)", textTransform: "uppercase", fontSize: 18, color: "var(--tomato-600)" }}>Supprimer la pizzeria</h3>
      <p style={{ margin: "0 0 18px", fontFamily: "var(--font-text)", fontSize: 13.5, color: "var(--text-muted)" }}>
        Efface définitivement « {config.name} » : carte, commandes, réservations, avis, photos et réglages. Aucun retour en arrière possible.
      </p>
      <div style={{ display: "flex", flexDirection: "column", gap: 14, maxWidth: 420 }}>
        <Input
          label={`Tape « ${config.name} » pour confirmer`}
          value={name}
          placeholder={config.name}
          onChange={(e) => {
            setName(e.target.value);
            setConfirming(false);
          }}
        />
        {error && <span style={{ fontFamily: "var(--font-text)", fontSize: 13.5, color: "var(--tomato-600)" }}>{error}</span>}
        {!confirming ? (
          <Button variant="primary" onClick={() => setConfirming(true)} disabled={!nameMatches}>
            Supprimer
          </Button>
        ) : (
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <span style={{ fontFamily: "var(--font-text)", fontSize: 13.5, fontWeight: 600, color: "var(--ink-900)" }}>
              Supprimer définitivement « {config.name} » ?
            </span>
            <Button variant="primary" onClick={submit} disabled={pending}>
              {pending ? "Suppression…" : "Oui, supprimer"}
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
