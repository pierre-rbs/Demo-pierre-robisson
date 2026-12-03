"use client";
/**
 * Forneria — onglet Tâches de la page Prospection : toutes les tâches de
 * relance, tous prospects confondus, de la plus urgente à la moins urgente
 * (échéance croissante, le serveur trie déjà), filtrables — en retard /
 * aujourd'hui / à venir / fait. La coche valide une tâche (elle file dans
 * « Fait ») ; cliquer la ligne ouvre la fiche du prospect concerné.
 */
import * as React from "react";
import { useRouter } from "next/navigation";
import { CalendarClock, CalendarPlus, Check, ChevronRight } from "lucide-react";
import { Badge, Card } from "../ui";
import { setProspectEntryDone } from "@/lib/forneria/actions/crm";
import { PROSPECT_STAGES, type ProspectRow, type ReminderTaskRow } from "@/lib/forneria/crm-stages";
import { ProspectCardPanel } from "./ProspectCardPanel";
import { TaskLogModal } from "./TaskLogModal";
import { NextStepModal } from "./NextStepModal";

type Urgency = "late" | "today" | "upcoming";
type Filter = "all" | Urgency | "done";

const fmtDate = (iso: string) =>
  `${new Date(iso).toLocaleDateString("fr-FR", { weekday: "short", day: "numeric", month: "short" })} · ${new Date(iso).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}`;

/** Classement calendaire local : en retard = avant aujourd'hui. */
function classify(iso: string): Urgency {
  const d = new Date(iso);
  const now = new Date();
  const day = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  return day < today ? "late" : day === today ? "today" : "upcoming";
}

const URGENCY_UI: Record<Urgency | "done", { label: string; tone: "tomato" | "amber" | "neutral" | "basil" }> = {
  late: { label: "En retard", tone: "tomato" },
  today: { label: "Aujourd'hui", tone: "amber" },
  upcoming: { label: "À venir", tone: "neutral" },
  done: { label: "Fait", tone: "basil" },
};

const FILTERS: { value: Filter; label: string }[] = [
  { value: "all", label: "À faire" },
  { value: "late", label: "En retard" },
  { value: "today", label: "Aujourd'hui" },
  { value: "upcoming", label: "À venir" },
  { value: "done", label: "Fait" },
];

export function ProspectTasks({ tasks, prospects }: { tasks: ReminderTaskRow[]; prospects: ProspectRow[] }) {
  const router = useRouter();
  const [filter, setFilter] = React.useState<Filter>("all");
  const [openId, setOpenId] = React.useState<string | null>(null);
  const [togglingId, setTogglingId] = React.useState<string | null>(null);
  // Tâche dont on consigne l'issue (popup « Consigner l'action »).
  const [eventTask, setEventTask] = React.useState<ReminderTaskRow | null>(null);
  // Popup « Et ensuite ? » quand un prospect n'a plus de tâche en cours.
  const [nextStepProspect, setNextStepProspect] = React.useState<ProspectRow | null>(null);

  // La tâche `closedId` vient d'être validée : s'il ne reste aucune autre
  // tâche en cours pour ce prospect, propose la suite (les props sont figées
  // jusqu'au refresh, d'où l'exclusion manuelle de la tâche fermée).
  const maybeProposeNextStep = (prospectId: string, closedId: string) => {
    const remaining = tasks.some((t) => t.prospectId === prospectId && !t.doneAt && t.id !== closedId);
    if (remaining) return;
    const p = prospects.find((x) => x.id === prospectId);
    if (p && p.stage !== "gagne" && p.stage !== "perdu") setNextStepProspect(p);
  };

  const classified = React.useMemo(
    () => tasks.map((r) => ({ ...r, status: (r.doneAt ? "done" : classify(r.at)) as Urgency | "done" })),
    [tasks],
  );
  const counts = React.useMemo(() => {
    const c: Record<Filter, number> = { all: 0, late: 0, today: 0, upcoming: 0, done: 0 };
    for (const r of classified) {
      c[r.status] += 1;
      if (r.status !== "done") c.all += 1;
    }
    return c;
  }, [classified]);
  const visible = React.useMemo(() => {
    if (filter === "all") return classified.filter((r) => r.status !== "done");
    if (filter === "done") {
      // Les derniers validés d'abord.
      return classified.filter((r) => r.status === "done").sort((a, b) => (b.doneAt ?? "").localeCompare(a.doneAt ?? ""));
    }
    return classified.filter((r) => r.status === filter);
  }, [classified, filter]);

  const toggleDone = async (r: ReminderTaskRow) => {
    setTogglingId(r.id);
    const res = await setProspectEntryDone(r.id, !r.doneAt);
    setTogglingId(null);
    router.refresh();
    if (res.ok && !r.doneAt) maybeProposeNextStep(r.prospectId, r.id);
  };

  const openProspect = openId ? prospects.find((p) => p.id === openId) : null;

  return (
    <div style={{ maxWidth: 860 }}>
      {/* Filtres */}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 18 }}>
        {FILTERS.map((f) => {
          const active = f.value === filter;
          return (
            <button
              key={f.value}
              type="button"
              onClick={() => setFilter(f.value)}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 7,
                padding: "8px 14px",
                borderRadius: "var(--radius-pill)",
                border: `1.5px solid ${active ? "var(--ink-900)" : "var(--border-strong)"}`,
                background: active ? "var(--ink-900)" : "var(--surface-card)",
                color: active ? "var(--cream-50)" : "var(--ink-800)",
                fontFamily: "var(--font-text)",
                fontWeight: 600,
                fontSize: 13.5,
                cursor: "pointer",
              }}
            >
              {f.label}
              <span
                style={{
                  fontVariantNumeric: "tabular-nums",
                  fontSize: 12,
                  padding: "1px 7px",
                  borderRadius: "var(--radius-pill)",
                  background: active ? "rgba(255,255,255,0.18)" : "var(--cream-200)",
                  color: f.value === "late" && counts.late > 0 && !active ? "var(--tomato-600)" : undefined,
                }}
              >
                {counts[f.value]}
              </span>
            </button>
          );
        })}
      </div>

      {!visible.length && (
        <Card padding="lg">
          <p style={{ margin: 0, fontFamily: "var(--font-text)", fontSize: 14, color: "var(--text-muted)", display: "flex", alignItems: "center", gap: 8 }}>
            <CalendarClock size={16} />
            {filter === "late"
              ? "Aucune tâche en retard — tout est à jour."
              : filter === "today"
                ? "Rien de prévu aujourd'hui."
                : filter === "upcoming"
                  ? "Aucune tâche à venir."
                  : filter === "done"
                    ? "Aucune tâche validée pour le moment."
                    : "Aucune tâche à faire — planifie-les depuis la fiche d'un prospect (onglet Tâches du journal)."}
          </p>
        </Card>
      )}

      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        {visible.map((r) => {
          const done = r.status === "done";
          const ui = URGENCY_UI[r.status];
          const stageLabel = PROSPECT_STAGES.find((s) => s.value === r.prospectStage)?.label ?? r.prospectStage;
          return (
            <div
              key={r.id}
              onClick={() => setOpenId(r.prospectId)}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 14,
                textAlign: "left",
                width: "100%",
                background: "var(--surface-card)",
                border: "1px solid var(--border-hair)",
                borderLeft: `3px solid ${done ? "var(--basil-500)" : r.status === "late" ? "var(--tomato-500)" : r.status === "today" ? "var(--amber-400)" : "var(--border-strong)"}`,
                borderRadius: "var(--radius-sm)",
                boxShadow: "var(--shadow-xs)",
                padding: "13px 16px",
                cursor: "pointer",
              }}
            >
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  toggleDone(r);
                }}
                aria-label={done ? "Remettre à faire" : "Marquer comme faite"}
                title={done ? "Remettre à faire" : "Marquer comme faite"}
                style={{
                  flex: "none",
                  width: 22,
                  height: 22,
                  padding: 0,
                  borderRadius: 999,
                  border: `1.5px solid ${done ? "var(--basil-500)" : "var(--border-strong)"}`,
                  background: done ? "var(--basil-500)" : "var(--surface-card)",
                  color: "#fff",
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  cursor: "pointer",
                }}
              >
                {togglingId === r.id ? null : done ? <Check size={13} strokeWidth={3} /> : null}
              </button>
              {!done && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setEventTask(r);
                  }}
                  aria-label="Consigner l'action"
                  title="Consigner l'action (appel passé, NRP…)"
                  style={{
                    flex: "none",
                    width: 22,
                    height: 22,
                    padding: 0,
                    borderRadius: "var(--radius-xs)",
                    border: "1px solid var(--border-strong)",
                    background: "var(--surface-card)",
                    color: "var(--ink-700)",
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    cursor: "pointer",
                  }}
                >
                  <CalendarPlus size={13} />
                </button>
              )}
              <div style={{ flex: "none", display: "flex", flexDirection: "column", gap: 4, minWidth: 108, opacity: done ? 0.65 : 1 }}>
                <Badge tone={ui.tone} dot={!done && r.status !== "upcoming"}>
                  {ui.label}
                </Badge>
                <span style={{ fontFamily: "var(--font-text)", fontSize: 12.5, color: "var(--text-muted)", fontVariantNumeric: "tabular-nums" }}>{fmtDate(r.at)}</span>
              </div>
              <div style={{ flex: 1, minWidth: 0, opacity: done ? 0.65 : 1 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <span style={{ fontFamily: "var(--font-text)", fontWeight: 700, fontSize: 14.5, color: "var(--ink-900)" }}>{r.prospectName}</span>
                  <span style={{ fontFamily: "var(--font-text)", fontSize: 12, color: "var(--text-muted)" }}>{stageLabel}</span>
                </div>
                {r.note && (
                  <p style={{ margin: "4px 0 0", fontFamily: "var(--font-text)", fontSize: 13.5, color: "var(--ink-800)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {r.note}
                  </p>
                )}
              </div>
              <ChevronRight size={17} style={{ flex: "none", color: "var(--text-muted)" }} />
            </div>
          );
        })}
      </div>

      {eventTask && (
        <TaskLogModal
          prospectId={eventTask.prospectId}
          taskId={eventTask.id}
          taskNote={eventTask.note}
          onClose={() => setEventTask(null)}
          onCreated={(taskClosed) => {
            router.refresh();
            if (taskClosed) maybeProposeNextStep(eventTask.prospectId, eventTask.id);
          }}
        />
      )}
      {nextStepProspect && (
        <NextStepModal
          prospectId={nextStepProspect.id}
          prospectName={nextStepProspect.name}
          currentStage={nextStepProspect.stage}
          onClose={() => setNextStepProspect(null)}
          onDone={() => router.refresh()}
        />
      )}

      {openProspect && <ProspectCardPanel prospect={openProspect} onClose={() => setOpenId(null)} />}
    </div>
  );
}
