"use client";
/**
 * Lancement de la récupération des photos Google : montre le lien de la fiche
 * Maps utilisé et permet de le corriger au passage — sans réimporter la carte
 * (`startGooglePhotosFetch(mapsUrl)` mémorise le lien et invalide le cache
 * data_id si l'URL change). Une nouvelle récupération remplace le stock de
 * photos à trier, d'où l'avertissement quand il en reste.
 */
import * as React from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { MapPin } from "lucide-react";
import { Button } from "../ui";
import { Modal } from "../Modal";
import { startGooglePhotosFetch } from "@/lib/forneria/actions/google-photos";

export function GooglePhotosFetchModal({
  googleMapsUrl,
  pendingCount,
  onClose,
}: {
  googleMapsUrl: string | null;
  pendingCount: number;
  onClose: () => void;
}) {
  const router = useRouter();
  const [mapsUrl, setMapsUrl] = React.useState(googleMapsUrl ?? "");
  const [busy, setBusy] = React.useState(false);
  const mapsId = React.useId();

  const submit = async () => {
    if (!mapsUrl.trim()) return;
    setBusy(true);
    const res = await startGooglePhotosFetch(mapsUrl);
    setBusy(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success("Récupération des photos de ta fiche Google lancée.");
    router.refresh();
    onClose();
  };

  return (
    <Modal
      title="Photos Google"
      onClose={busy ? () => {} : onClose}
      width={520}
      admin
      align="center"
      fullscreenMobile={false}
      footer={
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
          <Button variant="outline" onClick={onClose} disabled={busy}>
            Annuler
          </Button>
          <Button variant="primary" onClick={submit} disabled={busy || !mapsUrl.trim()}>
            {busy ? "Lancement…" : "Récupérer les photos"}
          </Button>
        </div>
      }
    >
      <div style={{ padding: "18px 22px", display: "flex", flexDirection: "column", gap: 12, fontFamily: "var(--font-text)" }}>
        <p style={{ margin: 0, fontSize: 14, lineHeight: 1.5, color: "var(--ink-800)" }}>
          On récupère les photos de plats publiées sur ta fiche Google Maps, puis tu les attribues à tes
          articles photo par photo.
        </p>
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <label htmlFor={mapsId} style={{ fontSize: 13.5, fontWeight: 600, color: "var(--ink-800)" }}>
            Lien de ta fiche Google Maps
          </label>
          <div style={{ display: "flex", alignItems: "center", gap: 8, border: "1px solid var(--border-strong)", borderRadius: "var(--radius-sm)", background: "var(--surface-card)", padding: "10px 12px" }}>
            <MapPin size={15} style={{ flex: "none", color: "var(--tomato-500)" }} />
            <input
              id={mapsId}
              type="url"
              value={mapsUrl}
              onChange={(e) => setMapsUrl(e.target.value)}
              placeholder="https://maps.app.goo.gl/…"
              disabled={busy}
              style={{ flex: 1, minWidth: 0, border: "none", outline: "none", background: "transparent", fontFamily: "var(--font-text)", fontSize: 14, color: "var(--ink-900)" }}
            />
          </div>
          <span style={{ fontSize: 12, lineHeight: 1.5, color: "var(--text-muted)" }}>
            Si les photos récupérées ne correspondent pas à ton établissement, corrige le lien ici — ta carte
            n&apos;est pas touchée.
          </span>
        </div>
        {pendingCount > 0 && (
          <span style={{ fontSize: 13, lineHeight: 1.5, color: "var(--tomato-600)" }}>
            ⚠️ Les {pendingCount} photos en attente de tri seront remplacées par la nouvelle récupération.
          </span>
        )}
      </div>
    </Modal>
  );
}
