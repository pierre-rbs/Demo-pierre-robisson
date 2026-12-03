"use client";
/**
 * Forneria — kanban de prospection du super admin (@dnd-kit). Colonnes fixes
 * (PROSPECT_STAGES), drag-and-drop avec mise à jour optimiste : onDragOver
 * déplace visuellement la carte, onDragEnd persiste via moveProspect et
 * restaure le snapshot pris à onDragStart si l'action échoue.
 */
import * as React from "react";
import { useRouter } from "next/navigation";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  closestCorners,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
  type UniqueIdentifier,
} from "@dnd-kit/core";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { CalendarClock, MapPin, Phone, Plus, TriangleAlert, X } from "lucide-react";
import { Badge, Button, Input, Select, Switch } from "../ui";
import { createProspect, moveProspect } from "@/lib/forneria/actions/crm";
import { PROSPECT_STAGES, type ProspectRow, type ProspectStage } from "@/lib/forneria/crm-stages";
import { ProspectCardPanel } from "./ProspectCardPanel";
import { CUISINES, CUISINE_META } from "@/lib/forneria/cuisines";

type Board = Record<ProspectStage, ProspectRow[]>;
type LinkablePizzeria = { id: string; name: string; slug: string };

const COLUMN_PREFIX = "col:";

function groupByStage(prospects: ProspectRow[]): Board {
  const board = Object.fromEntries(PROSPECT_STAGES.map((s) => [s.value, []])) as unknown as Board;
  for (const p of prospects) board[p.stage]?.push(p);
  return board;
}

const fmtDay = (iso: string) => new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "short" });

/* ------------------------------------------------------------------ Carte */

function CardBody({ prospect, overdue }: { prospect: ProspectRow; overdue: boolean }) {
  // nextFollowupAt = prochaine tâche en cours (même en retard), calculée par
  // listProspects. Une carte active sans aucune tâche en cours = warning.
  const needsTask = !prospect.nextFollowupAt && prospect.stage !== "gagne" && prospect.stage !== "perdu";
  return (
    <>
      <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 8 }}>
        <span style={{ fontFamily: "var(--font-text)", fontWeight: 700, fontSize: 14.5, color: "var(--ink-900)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          {prospect.name}
        </span>
        {prospect.pizzeriaSlug && (
          <span
            title={prospect.pizzeriaPublished === false ? "Site fermé" : "Site démo créé"}
            style={{ width: 8, height: 8, borderRadius: "50%", background: prospect.pizzeriaPublished === false ? "var(--stone-400)" : "var(--basil-500)", flex: "none" }}
          />
        )}
      </div>
      {(prospect.city || prospect.phone) && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: "4px 12px", marginTop: 6, fontFamily: "var(--font-text)", fontSize: 12.5, color: "var(--text-muted)" }}>
          {prospect.city && (
            <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
              <MapPin size={12} /> {prospect.city}
            </span>
          )}
          {prospect.phone && (
            <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
              <Phone size={12} /> {prospect.phone}
            </span>
          )}
        </div>
      )}
      {(prospect.nextFollowupAt || prospect.lastContactAt || needsTask) && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 8 }}>
          {prospect.nextFollowupAt && (
            <Badge tone={overdue ? "tomato" : "amber"}>
              <CalendarClock size={11} style={{ marginRight: 3 }} />
              {overdue ? "Tâche en retard" : `Tâche ${fmtDay(prospect.nextFollowupAt)}`}
            </Badge>
          )}
          {/* Règle métier : toute carte active doit porter au moins une tâche en cours. */}
          {needsTask && (
            <Badge tone="amber">
              <TriangleAlert size={11} style={{ marginRight: 3 }} />
              Aucune tâche prévue
            </Badge>
          )}
          {!prospect.nextFollowupAt && prospect.lastContactAt && <Badge tone="neutral">Contact {fmtDay(prospect.lastContactAt)}</Badge>}
        </div>
      )}
    </>
  );
}

const cardStyle: React.CSSProperties = {
  background: "var(--surface-card)",
  borderRadius: "var(--radius-sm)",
  border: "1px solid var(--border-hair)",
  boxShadow: "var(--shadow-xs)",
  padding: "12px 14px",
  cursor: "grab",
};

function SortableCard({ prospect, onOpen }: { prospect: ProspectRow; onOpen: (id: string) => void }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: prospect.id });
  const overdue = !!prospect.nextFollowupAt && new Date(prospect.nextFollowupAt).getTime() < Date.now();
  return (
    <div
      ref={setNodeRef}
      {...attributes}
      {...listeners}
      onClick={() => onOpen(prospect.id)}
      style={{
        ...cardStyle,
        transform: CSS.Translate.toString(transform),
        transition,
        // La carte d'origine s'efface : le fantôme du DragOverlay la remplace.
        opacity: isDragging ? 0.35 : 1,
      }}
    >
      <CardBody prospect={prospect} overdue={overdue} />
    </div>
  );
}

/* ---------------------------------------------------------------- Colonne */

function Column({
  stage,
  label,
  cards,
  onOpen,
  onAdd,
}: {
  stage: ProspectStage;
  label: string;
  cards: ProspectRow[];
  onOpen: (id: string) => void;
  onAdd?: () => void;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: `${COLUMN_PREFIX}${stage}` });
  const tone = stage === "gagne" ? "var(--basil-500)" : stage === "perdu" ? "var(--stone-400)" : "var(--tomato-500)";
  return (
    // Colonnes fluides : elles se partagent la largeur disponible ; sous
    // 210px chacune, le board scrolle horizontalement.
    <div style={{ flex: "1 1 0", minWidth: 210, display: "flex", flexDirection: "column" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "2px 4px 10px" }}>
        <span style={{ width: 8, height: 8, borderRadius: "50%", background: tone, flex: "none" }} />
        <span style={{ fontFamily: "var(--font-display)", textTransform: "uppercase", fontWeight: 600, fontSize: 13.5, letterSpacing: "0.04em", color: "var(--ink-800)" }}>{label}</span>
        <span style={{ fontFamily: "var(--font-text)", fontSize: 12.5, color: "var(--text-muted)", fontVariantNumeric: "tabular-nums" }}>{cards.length}</span>
        {onAdd && (
          <button
            type="button"
            onClick={onAdd}
            aria-label="Ajouter un prospect"
            style={{ marginLeft: "auto", border: "none", background: "var(--cream-200)", color: "var(--ink-800)", width: 24, height: 24, borderRadius: "var(--radius-xs)", cursor: "pointer", display: "inline-flex", alignItems: "center", justifyContent: "center" }}
          >
            <Plus size={15} />
          </button>
        )}
      </div>
      <div
        ref={setNodeRef}
        style={{
          display: "flex",
          flexDirection: "column",
          gap: 10,
          padding: 10,
          borderRadius: "var(--radius-md)",
          background: isOver ? "var(--cream-200)" : "var(--cream-50)",
          border: "1px solid var(--border-hair)",
          flex: 1,
          minHeight: 120,
        }}
      >
        <SortableContext id={stage} items={cards.map((c) => c.id)} strategy={verticalListSortingStrategy}>
          {cards.map((p) => (
            <SortableCard key={p.id} prospect={p} onOpen={onOpen} />
          ))}
        </SortableContext>
        {!cards.length && (
          <div style={{ fontFamily: "var(--font-text)", fontSize: 12.5, color: "var(--text-muted)", textAlign: "center", padding: "18px 6px" }}>Aucune carte</div>
        )}
      </div>
    </div>
  );
}

/* -------------------------------------------------------- Formulaire ajout */

function AddProspectModal({ linkablePizzerias, onClose }: { linkablePizzerias: LinkablePizzeria[]; onClose: () => void }) {
  const router = useRouter();
  const formRef = React.useRef<HTMLFormElement>(null);
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [foodTruck, setFoodTruck] = React.useState(false);

  // Lier une démo existante pré-remplit le nom s'il est encore vide.
  const onPickPizzeria = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const pz = linkablePizzerias.find((p) => p.id === e.target.value);
    const nameInput = formRef.current?.elements.namedItem("name") as HTMLInputElement | null;
    if (pz && nameInput && !nameInput.value.trim()) nameInput.value = pz.name;
  };

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    setPending(true);
    setError(null);
    const res = await createProspect({
      name: String(fd.get("name") || ""),
      city: String(fd.get("city") || ""),
      address: String(fd.get("address") || ""),
      phone: String(fd.get("phone") || ""),
      email: String(fd.get("email") || ""),
      notes: String(fd.get("notes") || ""),
      website: String(fd.get("website") || ""),
      isFoodTruck: foodTruck,
      cuisine: String(fd.get("cuisine") || "pizzeria"),
      pizzeriaId: String(fd.get("pizzeria_id") || "") || undefined,
    });
    setPending(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    router.refresh();
    onClose();
  };

  return (
    <div onClick={onClose} style={{ position: "fixed", inset: 0, zIndex: 80, background: "rgba(20,18,16,0.5)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
      <form
        ref={formRef}
        onClick={(e) => e.stopPropagation()}
        onSubmit={submit}
        style={{ width: "min(440px, 100%)", background: "var(--surface-card)", borderRadius: "var(--radius-lg)", boxShadow: "var(--shadow-lg)", padding: 24, display: "flex", flexDirection: "column", gap: 14, maxHeight: "90dvh", overflowY: "auto" }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <h3 style={{ margin: 0, fontFamily: "var(--font-display)", textTransform: "uppercase", fontSize: 18, color: "var(--ink-900)" }}>Nouveau prospect</h3>
          <button type="button" onClick={onClose} aria-label="Fermer" style={{ border: "none", background: "transparent", color: "var(--text-muted)", cursor: "pointer", padding: 4, display: "inline-flex" }}>
            <X size={18} />
          </button>
        </div>
        <Input name="name" label="Nom du resto" placeholder="Chez Gino" required autoFocus />
        <Select name="cuisine" label="Type de resto" defaultValue="pizzeria">
          {CUISINES.map((c) => (
            <option key={c} value={c}>
              {CUISINE_META[c].label}
            </option>
          ))}
        </Select>
        <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) minmax(0,1fr)", gap: 12 }}>
          <Input name="city" label="Ville" placeholder="Bordeaux" />
          <Input name="phone" label="Téléphone" placeholder="05 56 …" />
        </div>
        <Input name="address" label="Adresse" placeholder="12 rue …" />
        <Input name="email" label="Email" type="email" placeholder="contact@…" />
        <Input name="website" label="Site web actuel" placeholder="pizzeria-chez-tony.fr" />
        <Input name="notes" label="Notes" placeholder="Vu la devanture, four à bois…" />
        <Switch
          checked={foodTruck}
          onChange={setFoodTruck}
          label={
            <span>
              Food truck
              <span style={{ display: "block", fontSize: 12.5, color: "var(--text-muted)" }}>
                Les courriers PDF mettent en avant les emplacements multiples et leurs horaires.
              </span>
            </span>
          }
        />
        {linkablePizzerias.length > 0 && (
          <Select
            name="pizzeria_id"
            label="Lier à une pizzeria existante (optionnel)"
            defaultValue=""
            onChange={onPickPizzeria}
            hint="La carte montre alors le site, et son journal le consigne."
          >
            <option value="">— Aucune, prospect seul —</option>
            {linkablePizzerias.map((pz) => (
              <option key={pz.id} value={pz.id}>
                {pz.name} (/{pz.slug})
              </option>
            ))}
          </Select>
        )}
        {error && <span style={{ fontFamily: "var(--font-text)", fontSize: 13, color: "var(--tomato-600)" }}>{error}</span>}
        <Button type="submit" loading={pending} fullWidth>
          Ajouter au pipeline
        </Button>
      </form>
    </div>
  );
}

/* ----------------------------------------------------------------- Kanban */

export function ProspectKanban({ prospects, linkablePizzerias }: { prospects: ProspectRow[]; linkablePizzerias: LinkablePizzeria[] }) {
  const router = useRouter();
  const [board, setBoard] = React.useState<Board>(() => groupByStage(prospects));
  const [activeId, setActiveId] = React.useState<string | null>(null);
  const [openId, setOpenId] = React.useState<string | null>(null);
  const [adding, setAdding] = React.useState(false);
  const [moveError, setMoveError] = React.useState<string | null>(null);
  const snapshot = React.useRef<Board | null>(null);

  // Les données serveur font foi (après revalidatePath / router.refresh).
  React.useEffect(() => {
    setBoard(groupByStage(prospects));
  }, [prospects]);

  const sensors = useSensors(
    // distance 6px avant capture du drag : préserve le clic (ouverture panneau).
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const findStage = React.useCallback(
    (id: UniqueIdentifier): ProspectStage | null => {
      const raw = String(id);
      if (raw.startsWith(COLUMN_PREFIX)) return raw.slice(COLUMN_PREFIX.length) as ProspectStage;
      for (const s of PROSPECT_STAGES) if (board[s.value].some((p) => p.id === raw)) return s.value;
      return null;
    },
    [board],
  );

  const onDragStart = (e: DragStartEvent) => {
    snapshot.current = board;
    setActiveId(String(e.active.id));
    setMoveError(null);
  };

  const onDragOver = (e: DragOverEvent) => {
    const { active, over } = e;
    if (!over) return;
    const from = findStage(active.id);
    const to = findStage(over.id);
    if (!from || !to || from === to) return;
    // Déplacement visuel inter-colonnes : la carte suit le pointeur.
    setBoard((prev) => {
      const card = prev[from].find((p) => p.id === active.id);
      if (!card) return prev;
      const overIndex = prev[to].findIndex((p) => p.id === over.id);
      const insertAt = overIndex >= 0 ? overIndex : prev[to].length;
      return {
        ...prev,
        [from]: prev[from].filter((p) => p.id !== active.id),
        [to]: [...prev[to].slice(0, insertAt), card, ...prev[to].slice(insertAt)],
      };
    });
  };

  const onDragEnd = async (e: DragEndEvent) => {
    const { active, over } = e;
    setActiveId(null);
    const prev = snapshot.current;
    snapshot.current = null;

    const stage = findStage(active.id);
    if (!over || !stage) {
      if (prev) setBoard(prev);
      return;
    }

    // Réordonnancement final dans la colonne d'arrivée.
    let column = board[stage];
    const fromIndex = column.findIndex((p) => p.id === active.id);
    const overIndex = column.findIndex((p) => p.id === over.id);
    if (fromIndex >= 0 && overIndex >= 0 && fromIndex !== overIndex) {
      column = arrayMove(column, fromIndex, overIndex);
    }
    const moved = column.find((p) => p.id === active.id);
    if (!moved) return;
    const changed = moved.stage !== stage || column.some((p, i) => p.position !== i);
    setBoard((b) => ({ ...b, [stage]: column.map((p, i) => ({ ...p, stage, position: i })) }));
    if (!changed) return;

    const res = await moveProspect(String(active.id), stage, column.map((p) => p.id));
    if (!res.ok) {
      if (prev) setBoard(prev);
      setMoveError(res.error);
      return;
    }
    router.refresh();
  };

  const activeCard = activeId ? Object.values(board).flat().find((p) => p.id === activeId) : null;
  const openCard = openId ? Object.values(board).flat().find((p) => p.id === openId) : null;

  return (
    <div>
      {moveError && (
        <div style={{ marginBottom: 12, padding: "10px 14px", borderRadius: "var(--radius-sm)", background: "var(--tomato-50, #fdeeea)", color: "var(--tomato-600)", fontFamily: "var(--font-text)", fontSize: 13.5 }}>
          {moveError}
        </div>
      )}
      <DndContext sensors={sensors} collisionDetection={closestCorners} onDragStart={onDragStart} onDragOver={onDragOver} onDragEnd={onDragEnd}>
        <div className="forn-kanban-full forn-scroll-x" style={{ display: "flex", gap: 14, alignItems: "stretch", overflowX: "auto", minHeight: 420 }}>
          {PROSPECT_STAGES.map((s) => (
            <Column
              key={s.value}
              stage={s.value}
              label={s.label}
              cards={board[s.value]}
              onOpen={setOpenId}
              onAdd={s.value === "a_prospecter" ? () => setAdding(true) : undefined}
            />
          ))}
        </div>
        <DragOverlay>
          {activeCard && (
            <div style={{ ...cardStyle, width: 240, boxShadow: "var(--shadow-lg)", cursor: "grabbing" }}>
              <CardBody prospect={activeCard} overdue={!!activeCard.nextFollowupAt && new Date(activeCard.nextFollowupAt).getTime() < Date.now()} />
            </div>
          )}
        </DragOverlay>
      </DndContext>

      {adding && <AddProspectModal linkablePizzerias={linkablePizzerias} onClose={() => setAdding(false)} />}
      {openCard && <ProspectCardPanel prospect={openCard} onClose={() => setOpenId(null)} />}
    </div>
  );
}
