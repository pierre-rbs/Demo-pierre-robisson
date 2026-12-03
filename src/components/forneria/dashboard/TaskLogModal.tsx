"use client";
/**
 * Forneria — popup « Consigner » depuis une tâche du CRM : l'issue d'une
 * action devient un contact (par défaut : téléphonique — il met à jour le
 * dernier contact de la carte) ou un événement du journal, lié à la tâche
 * (parent_id) et taggé avec une issue prédéfinie (EVENT_TAGS, ex. NRP). La
 * case « Marquer la tâche comme faite » (cochée par défaut) clôt la tâche
 * dans la foulée. Utilisé par le journal du drawer et l'onglet Tâches —
 * overlay inline z 90 (au-dessus du drawer, le Modal partagé est en z 61 et
 * passerait dessous).
 */
import * as React from "react";
import { X } from "lucide-react";
import { Button, Checkbox, Input, Select, Textarea } from "../ui";
import { logProspectEntry, setProspectEntryDone } from "@/lib/forneria/actions/crm";
import { CONTACT_METHODS, EVENT_TAGS, type ContactMethod } from "@/lib/forneria/crm-stages";

/** Valeur locale pour <input type="datetime-local"> (pas d'ISO : il est en UTC). */
const toLocalDateTimeInput = (d: Date) => {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

export function TaskLogModal({
  prospectId,
  taskId,
  taskNote,
  onClose,
  onCreated,
}: {
  prospectId: string;
  taskId: string;
  taskNote: string | null;
  onClose: () => void;
  /** `taskClosed` = la case « Marquer la tâche comme faite » était cochée. */
  onCreated: (taskClosed: boolean) => void | Promise<void>;
}) {
  const [kind, setKind] = React.useState<"contact" | "event">("contact");
  const [tag, setTag] = React.useState<string | null>(null);
  const [markDone, setMarkDone] = React.useState(true);
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const atRaw = String(fd.get("at") || "");
    setPending(true);
    setError(null);
    const res = await logProspectEntry(prospectId, {
      kind,
      method: kind === "contact" ? (String(fd.get("method")) as ContactMethod) : undefined,
      note: String(fd.get("note") || ""),
      at: atRaw ? new Date(atRaw).toISOString() : undefined,
      tag: tag ?? undefined,
      parentId: taskId,
    });
    if (res.ok && markDone) await setProspectEntryDone(taskId, true);
    setPending(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    await onCreated(markDone);
    onClose();
  };

  const pill = (active: boolean): React.CSSProperties => ({
    padding: "7px 12px",
    borderRadius: 999,
    border: `1px solid ${active ? "var(--tomato-500)" : "var(--border-strong)"}`,
    background: active ? "var(--tomato-500)" : "var(--surface-card)",
    color: active ? "#fff" : "var(--ink-900)",
    fontFamily: "var(--font-text)",
    fontWeight: 600,
    fontSize: 13,
    cursor: "pointer",
  });

  return (
    <div onClick={onClose} style={{ position: "fixed", inset: 0, zIndex: 90, background: "rgba(20,18,16,0.5)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
      <form
        onClick={(e) => e.stopPropagation()}
        onSubmit={submit}
        style={{ width: "min(520px, 100%)", background: "var(--surface-card)", borderRadius: "var(--radius-lg)", boxShadow: "var(--shadow-lg)", padding: 24, display: "flex", flexDirection: "column", gap: 14, maxHeight: "90dvh", overflowY: "auto" }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <h3 style={{ margin: 0, fontFamily: "var(--font-display)", textTransform: "uppercase", fontSize: 18, color: "var(--ink-900)" }}>Consigner l&apos;action</h3>
          <button type="button" onClick={onClose} aria-label="Fermer" style={{ border: "none", background: "transparent", color: "var(--text-muted)", cursor: "pointer", padding: 4, display: "inline-flex" }}>
            <X size={18} />
          </button>
        </div>

        {taskNote && (
          <p style={{ margin: 0, fontFamily: "var(--font-text)", fontSize: 13, color: "var(--text-muted)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
            Tâche : {taskNote}
          </p>
        )}

        <div style={{ display: "flex", gap: 6 }}>
          <button type="button" onClick={() => setKind("contact")} style={pill(kind === "contact")}>
            Contact
          </button>
          <button type="button" onClick={() => setKind("event")} style={pill(kind === "event")}>
            Événement
          </button>
        </div>

        {/* minmax(0,1fr) : 1fr seul ne rétrécit pas sous la largeur du contenu. */}
        <div style={{ display: "grid", gridTemplateColumns: kind === "contact" ? "minmax(0,1fr) minmax(0,1fr)" : "minmax(0,1fr)", gap: 10 }}>
          {kind === "contact" && (
            <Select name="method" label="Méthode" defaultValue="tel">
              {CONTACT_METHODS.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </Select>
          )}
          <Input name="at" label="Date et heure" type="datetime-local" required defaultValue={toLocalDateTimeInput(new Date())} />
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <span style={{ fontFamily: "var(--font-text)", fontWeight: 600, fontSize: 13.5, color: "var(--ink-800)" }}>Issue</span>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {EVENT_TAGS.map((t) => (
              <button key={t} type="button" onClick={() => setTag(t === tag ? null : t)} style={pill(t === tag)}>
                {t}
              </button>
            ))}
          </div>
        </div>

        <Textarea name="note" label="Notes" rows={3} placeholder="Occupé, rappeler plutôt le matin…" />

        <Checkbox checked={markDone} onChange={(e) => setMarkDone(e.target.checked)} label="Marquer la tâche comme faite" />

        {error && <span style={{ fontFamily: "var(--font-text)", fontSize: 13, color: "var(--tomato-600)" }}>{error}</span>}
        <Button type="submit" loading={pending} fullWidth>
          {kind === "contact" ? "Enregistrer le contact" : "Enregistrer l'événement"}
        </Button>
      </form>
    </div>
  );
}
