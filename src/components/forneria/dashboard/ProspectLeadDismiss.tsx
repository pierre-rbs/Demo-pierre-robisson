"use client";
/**
 * Forneria — écarter un lead du vivier, motifs à l'appui.
 *
 * Avant, c'était un window.prompt : le motif partait en texte libre, n'était
 * affiché nulle part, et annuler la boîte écartait quand même la fiche. La vue
 * « Écartés » se remplissait de maisons dont personne ne savait plus pourquoi
 * elles étaient là.
 *
 * Ici : des puces qu'on coche (plusieurs — fermée ET doublon, ça arrive), un
 * champ pour en inventer un quand le cas est nouveau, et rien ne part sans au
 * moins un motif. Le motif inventé rejoint le catalogue : il sera là au lead
 * suivant.
 */
import * as React from "react";
import { Ban, Plus } from "lucide-react";
import { Button, Input, Tag } from "../ui";
import { Modal } from "../Modal";
import { DISMISS_LABEL_MAX, normalizeDismissReasonLabel } from "@/lib/forneria/crm-leads";
import type { DismissReason } from "@/lib/forneria/crm-leads";
import { createDismissReason, dismissProspectLeads } from "@/lib/forneria/actions/crm-leads";

export function LeadDismissModal({
  leadIds,
  leadName,
  reasons,
  onReasons,
  onClose,
  onDone,
}: {
  leadIds: string[];
  /** Le nom quand il n'y en a qu'un — sinon on compte. */
  leadName?: string;
  reasons: DismissReason[];
  /** Le catalogue a bougé : l'écran parent le garde à jour pour les fois suivantes. */
  onReasons: (reasons: DismissReason[]) => void;
  onClose: () => void;
  onDone: () => void;
}) {
  const [picked, setPicked] = React.useState<Set<string>>(new Set());
  const [draft, setDraft] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [adding, setAdding] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const many = leadIds.length > 1;
  const title = many ? `Écarter ${leadIds.length} leads` : `Écarter — ${leadName ?? "ce lead"}`;

  const toggle = (label: string) => {
    setPicked((current) => {
      const next = new Set(current);
      if (next.has(label)) next.delete(label);
      else next.add(label);
      return next;
    });
  };

  const addReason = async () => {
    const clean = normalizeDismissReasonLabel(draft);
    if (!clean) {
      setError(`Un motif tient en ${DISMISS_LABEL_MAX} caractères, sans virgule ni accolade.`);
      return;
    }
    setAdding(true);
    const res = await createDismissReason(clean);
    setAdding(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setError(null);
    setDraft("");
    onReasons(res.reasons);
    // Créé pour s'en servir tout de suite : on le coche.
    setPicked((current) => new Set([...current, res.reason.label]));
  };

  const submit = async () => {
    setBusy(true);
    const res = await dismissProspectLeads(leadIds, [...picked]);
    setBusy(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    onDone();
  };

  return (
    <Modal
      title={title}
      onClose={onClose}
      width={520}
      admin
      fullscreenMobile={false}
      footer={
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Annuler
          </Button>
          <Button variant="primary" iconLeft={<Ban size={15} />} disabled={busy || !picked.size} onClick={() => void submit()}>
            {busy ? "Mise à l'écart…" : "Écarter"}
          </Button>
        </div>
      }
    >
      <div style={{ padding: "18px 22px 22px", display: "flex", flexDirection: "column", gap: 16 }}>
        <p style={{ margin: 0, fontFamily: "var(--font-text)", fontSize: 13.5, color: "var(--text-muted)" }}>
          {many ? "Ces fiches sortent" : "La fiche sort"} des listes de travail et ne {many ? "reviendront" : "reviendra"} pas au prochain
          import. Tu peux {many ? "les" : "la"} ré-inclure quand tu veux, depuis l&apos;onglet Écartés.
        </p>

        <div style={{ display: "flex", flexDirection: "column", gap: 9 }}>
          <span style={{ fontFamily: "var(--font-display)", textTransform: "uppercase", letterSpacing: "0.04em", fontSize: 11.5, color: "var(--text-muted)" }}>
            Pourquoi ? (un ou plusieurs)
          </span>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {reasons.map((reason) => (
              <Tag key={reason.id} selected={picked.has(reason.label)} onClick={() => toggle(reason.label)} style={{ fontSize: 13.5, padding: "7px 13px" }}>
                {reason.label}
              </Tag>
            ))}
            {!reasons.length && (
              <span style={{ fontFamily: "var(--font-text)", fontSize: 13, color: "var(--text-muted)" }}>
                Aucun motif en base — ajoute le premier ci-dessous.
              </span>
            )}
          </div>
        </div>

        <div style={{ display: "flex", gap: 8, alignItems: "flex-end" }}>
          <Input
            label="Un autre motif ?"
            hint="Il rejoint la liste, pour ce lead et pour les suivants."
            value={draft}
            maxLength={DISMISS_LABEL_MAX}
            placeholder="Trop loin pour un rendez-vous"
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== "Enter") return;
              // Sinon la touche Entrée déclencherait l'écartement.
              e.preventDefault();
              void addReason();
            }}
            containerStyle={{ flex: 1 }}
          />
          <Button variant="outline" size="sm" iconLeft={<Plus size={15} />} disabled={adding || !draft.trim()} onClick={() => void addReason()} style={{ marginBottom: 2 }}>
            {adding ? "Ajout…" : "Ajouter"}
          </Button>
        </div>

        {error && (
          <div style={{ padding: "10px 14px", borderRadius: "var(--radius-sm)", background: "#fdeeea", color: "var(--tomato-600)", fontFamily: "var(--font-text)", fontSize: 13.5 }}>
            {error}
          </div>
        )}
      </div>
    </Modal>
  );
}
