"use client";
/**
 * Forneria — popup « Et ensuite ? » après la clôture de la dernière tâche en
 * cours d'un deal : chaque carte active doit garder une tâche en cours, donc
 * le formulaire combine le choix d'étape (rester ou déplacer — suivante,
 * gagné, perdu…) ET la planification de la prochaine tâche, validés ensemble.
 * Un deal envoyé en gagné/perdu n'exige pas de tâche : la section se masque.
 * Fermer = plus tard (le warning de la carte kanban prend le relais).
 * Overlay inline z 91 : peut s'ouvrir par-dessus « Consigner l'action »
 * (z 90) et le drawer.
 */
import * as React from "react";
import { CalendarClock, X } from "lucide-react";
import { Button, Input, Textarea } from "../ui";
import { logProspectEntry, moveProspect } from "@/lib/forneria/actions/crm";
import { PROSPECT_STAGES, type ProspectStage } from "@/lib/forneria/crm-stages";

/** Valeur locale pour <input type="datetime-local"> (pas d'ISO : il est en UTC). */
const toLocalDateTimeInput = (d: Date) => {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

/** Demain à 10h : défaut raisonnable pour la prochaine action. */
const tomorrowMorning = () => {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  d.setHours(10, 0, 0, 0);
  return d;
};

const sectionTitle: React.CSSProperties = {
  margin: 0,
  fontFamily: "var(--font-text)",
  fontWeight: 700,
  fontSize: 14,
  color: "var(--ink-900)",
};

export function NextStepModal({
  prospectId,
  prospectName,
  currentStage,
  onClose,
  onDone,
}: {
  prospectId: string;
  prospectName: string;
  currentStage: ProspectStage;
  onClose: () => void;
  /** Appelé après validation (déplacement et/ou tâche planifiée). */
  onDone: () => void | Promise<void>;
}) {
  const [stage, setStage] = React.useState<ProspectStage>(currentStage);
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const closing = stage === "gagne" || stage === "perdu";
  const moving = stage !== currentStage;

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const atRaw = String(fd.get("at") || "");
    setPending(true);
    setError(null);
    // Déplacement d'abord : en cas d'échec de la tâche, re-valider ne refait
    // qu'un déplacement sans effet au lieu de dupliquer la tâche.
    if (moving) {
      const res = await moveProspect(prospectId, stage, [prospectId]);
      if (!res.ok) {
        setPending(false);
        setError(res.error);
        return;
      }
    }
    if (!closing) {
      const res = await logProspectEntry(prospectId, {
        kind: "reminder",
        note: String(fd.get("note") || ""),
        at: atRaw ? new Date(atRaw).toISOString() : undefined,
      });
      if (!res.ok) {
        setPending(false);
        setError(res.error);
        return;
      }
    }
    setPending(false);
    await onDone();
    onClose();
  };

  return (
    <div onClick={onClose} style={{ position: "fixed", inset: 0, zIndex: 91, background: "rgba(20,18,16,0.5)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
      <form
        onClick={(e) => e.stopPropagation()}
        onSubmit={submit}
        style={{ width: "min(520px, 100%)", background: "var(--surface-card)", borderRadius: "var(--radius-lg)", boxShadow: "var(--shadow-lg)", padding: 24, display: "flex", flexDirection: "column", gap: 16, maxHeight: "90dvh", overflowY: "auto" }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <h3 style={{ margin: 0, fontFamily: "var(--font-display)", textTransform: "uppercase", fontSize: 18, color: "var(--ink-900)" }}>Tâche terminée — et ensuite ?</h3>
          <button type="button" onClick={onClose} aria-label="Plus tard" title="Plus tard" style={{ border: "none", background: "transparent", color: "var(--text-muted)", cursor: "pointer", padding: 4, display: "inline-flex" }}>
            <X size={18} />
          </button>
        </div>

        <p style={{ margin: 0, fontFamily: "var(--font-text)", fontSize: 13.5, color: "var(--text-muted)" }}>
          « {prospectName} » n&apos;a plus de tâche en cours. Choisis l&apos;étape du deal et planifie la prochaine action.
        </p>

        <div>
          <p style={{ ...sectionTitle, marginBottom: 8 }}>Étape du deal</p>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {PROSPECT_STAGES.map((s) => {
              const active = s.value === stage;
              const tone = s.value === "gagne" ? "var(--basil-500)" : s.value === "perdu" ? "var(--stone-400)" : "var(--tomato-500)";
              return (
                <button
                  key={s.value}
                  type="button"
                  onClick={() => setStage(s.value)}
                  style={{
                    padding: "7px 12px",
                    borderRadius: 999,
                    border: `1px solid ${active ? tone : "var(--border-strong)"}`,
                    background: active ? tone : "var(--surface-card)",
                    color: active ? "#fff" : "var(--ink-900)",
                    fontFamily: "var(--font-text)",
                    fontWeight: 600,
                    fontSize: 13,
                    cursor: "pointer",
                  }}
                >
                  {s.label}
                  {s.value === currentStage ? " (actuel)" : ""}
                </button>
              );
            })}
          </div>
        </div>

        {closing ? (
          <p style={{ margin: 0, fontFamily: "var(--font-text)", fontSize: 13, color: "var(--text-muted)" }}>
            Un deal {stage === "gagne" ? "gagné" : "perdu"} n&apos;a pas besoin de tâche en cours.
          </p>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 10, background: "var(--cream-100)", border: "1px solid var(--border-hair)", borderRadius: "var(--radius-md)", padding: 14 }}>
            <p style={{ ...sectionTitle, display: "flex", alignItems: "center", gap: 6 }}>
              <CalendarClock size={14} /> Prochaine tâche
            </p>
            <Input name="at" label="Date et heure" type="datetime-local" required defaultValue={toLocalDateTimeInput(tomorrowMorning())} />
            <Textarea name="note" label="Note" rows={2} placeholder="Rappeler après le service du midi…" />
          </div>
        )}

        {error && <span style={{ fontFamily: "var(--font-text)", fontSize: 13, color: "var(--tomato-600)" }}>{error}</span>}
        <Button type="submit" loading={pending} fullWidth>
          {closing ? "Déplacer le deal" : moving ? "Déplacer et planifier la tâche" : "Planifier la tâche"}
        </Button>
      </form>
    </div>
  );
}
