"use client";
/**
 * Forneria — le canevas du plan de salle.
 *
 * Un seul composant sert le SERVICE et l'ÉDITION : c'est la même salle, et
 * fabriquer deux rendus reviendrait à les laisser diverger. Le mode change ce
 * qu'un geste déclenche, pas ce qui s'affiche.
 *
 * Tout est en pointer events : le même code répond au doigt sur iPad et à la
 * souris sur un poste fixe, sans dupliquer une gestion tactile à côté.
 * `touchAction: none` est indispensable — sans lui, le navigateur intercepte le
 * glissé pour faire défiler la page et la table ne suit pas le doigt.
 *
 * Le plan se dessine en DÉCIMÈTRES et se met à l'échelle : `px` est le nombre
 * de pixels que vaut une unité. Les positions ne sont jamais recalculées.
 *
 * Chaque objet est une boîte tapable de w × h, tournée de `rot` autour de son
 * centre, dans laquelle un dessin SVG (shapes.tsx) déborde librement — les
 * chaises d'une table, le débattement d'une porte. La boîte reste la vérité
 * pour le doigt ; le dessin, lui, montre la salle telle qu'elle est meublée.
 */
import * as React from "react";
import { Maximize2, Minus, Move, Plus, RotateCw } from "lucide-react";
import { FixtureGlyph, TableGlyph } from "./shapes";
import {
  FIXTURES,
  TABLE_STATES,
  clampToZone,
  groupBounds,
  hitTable,
  isOutsideGroup,
  groupName,
  groupSeats,
  normalizeRot,
  rotatedBounds,
  seatsOfTable,
  tableStateOf,
  ticketOfTable,
} from "@/lib/forneria/salle/plan";
import { ticketTotalCents } from "@/lib/forneria/salle/ticket";
import { fmtCents } from "@/lib/forneria/salle/ticket";
import { comboLetters } from "@/lib/forneria/salle/reservation-view";
import type { RoomFixture, RoomGroup, RoomPlan, RoomTable, RoomTicket, RoomZone } from "@/lib/forneria/types";

type DragState = { id: string; sx: number; sy: number; ox: number; oy: number; dx: number; dy: number; moved: boolean; over: string | null };

/**
 * Un geste de poignée : déplacer le décor, redimensionner, orienter. La
 * rotation a besoin du CENTRE À L'ÉCRAN de l'objet et de l'angle de départ du
 * pointeur — sans eux, l'objet sauterait d'un quart de tour au premier pixel.
 */
type HandleDrag = {
  id: string;
  target: "table" | "fixture";
  kind: "move" | "resize" | "rotate";
  sx: number;
  sy: number;
  ox: number;
  oy: number;
  ow: number;
  oh: number;
  orot: number;
  cx: number;
  cy: number;
  a0: number;
  dx: number;
  dy: number;
  rot: number;
};

type Box = { id: string; x: number; y: number; w: number; h: number; rot: number };

export function PlanCanvas({
  zone,
  plan,
  tickets,
  mode,
  compact,
  selected,
  maxH,
  onSelect,
  onOpen,
  onMove,
  onMerge,
  onDetach,
  onMoveFixture,
  onResizeFixture,
  onResizeTable,
  onRotateFixture,
  onRotateTable,
  highlightIds,
  tableTags,
}: {
  zone: RoomZone;
  plan: RoomPlan;
  tickets: RoomTicket[];
  mode: "service" | "edit";
  compact?: boolean;
  selected?: string | null;
  maxH?: number;
  /** Tables à faire ressortir — la liste groupable qu'on touche dans l'éditeur. */
  highlightIds?: string[];
  /** En service : « 19:30 · 4 » sous le nom des tables réservées. */
  tableTags?: Record<string, string>;
  onSelect?: (id: string | null) => void;
  onOpen?: (tableId: string) => void;
  onMove?: (id: string, x: number, y: number) => void;
  onMerge?: (dragId: string, dropId: string) => void;
  onDetach?: (tableId: string) => void;
  onMoveFixture?: (id: string, x: number, y: number) => void;
  onResizeFixture?: (id: string, w: number, h: number) => void;
  onResizeTable?: (id: string, w: number, h: number) => void;
  onRotateFixture?: (id: string, rot: number) => void;
  onRotateTable?: (id: string, rot: number) => void;
}) {
  const wrapRef = React.useRef<HTMLDivElement>(null);
  const stageRef = React.useRef<HTMLDivElement>(null);
  const [vw, setVw] = React.useState(0);
  const [zoom, setZoom] = React.useState(1);
  const [pan, setPan] = React.useState({ x: 0, y: 0 });
  const [drag, setDrag] = React.useState<DragState | null>(null);
  const [hdrag, setHdrag] = React.useState<HandleDrag | null>(null);
  const panRef = React.useRef<{ sx: number; sy: number; px: number; py: number } | null>(null);
  const pinch = React.useRef<{ d: number; z: number } | null>(null);
  const pointers = React.useRef(new Map<number, { x: number; y: number }>());
  const vh = maxH || 480;

  React.useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const measure = () => setVw(el.clientWidth);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const fitPx = Math.max(1, Math.min((vw || 360) / zone.width, vh / zone.height));
  const fillPx = Math.max(1, Math.max((vw || 360) / zone.width, vh / zone.height));
  // Sur mobile on part en « remplir la vue » : les tables sont grandes, on
  // navigue au doigt. Ajuster la salle entière à 360 px la rendrait intapable.
  const startZoom = compact ? Math.min(3.2, fillPx / fitPx) : 1;
  React.useEffect(() => {
    if (!vw) return;
    setZoom(startZoom);
    setPan({ x: 0, y: 0 });
    // startZoom dérive de la largeur mesurée : on ne veut re-cadrer qu'au
    // changement de zone ou de format, pas à chaque pixel de redimensionnement.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [compact, zone.id, vw > 0]);

  const px = fitPx * zoom;
  const W = zone.width * px;
  const H = zone.height * px;
  const boxH = Math.max(200, Math.min(vh, Math.ceil(H)));
  const ox = W <= vw ? (vw - W) / 2 : Math.max(vw - W, Math.min(0, pan.x));
  const oy = H <= boxH ? (boxH - H) / 2 : Math.max(boxH - H, Math.min(0, pan.y));

  const zTables = plan.tables.filter((t) => t.zoneId === zone.id);
  const zFixtures = plan.fixtures.filter((f) => f.zoneId === zone.id);
  const groupOf = (id: string): RoomGroup | undefined => plan.groups.find((g) => g.tableIds.includes(id));
  const edit = mode === "edit";
  // La lettre de la liste groupable, en édition seulement : au service, la
  // table dit son état et sa réservation, rien d'autre.
  const letters: Record<string, string> = edit ? comboLetters(plan, zone.id) : {};

  const boxes = plan.groups
    .map((g) => {
      const ts = zTables.filter((t) => g.tableIds.includes(t.id));
      const b = groupBounds(ts);
      return b ? { g, ...b } : null;
    })
    .filter((b): b is { g: RoomGroup; x: number; y: number; w: number; h: number } => !!b);

  const setZoomAt = (z: number) => setZoom(Math.max(0.5, Math.min(4, z)));

  /* --- le fond : glisser pour naviguer, pincer pour zoomer --- */
  function bgDown(e: React.PointerEvent) {
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      pinch.current = { d: Math.hypot(a.x - b.x, a.y - b.y), z: zoom };
      panRef.current = null;
      return;
    }
    panRef.current = { sx: e.clientX, sy: e.clientY, px: ox, py: oy };
    e.currentTarget.setPointerCapture?.(e.pointerId);
  }
  function bgMove(e: React.PointerEvent) {
    if (pointers.current.has(e.pointerId)) pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch.current && pointers.current.size >= 2) {
      const [a, b] = [...pointers.current.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinch.current.d > 8) setZoomAt(pinch.current.z * (d / pinch.current.d));
      return;
    }
    if (!panRef.current) return;
    setPan({ x: panRef.current.px + (e.clientX - panRef.current.sx), y: panRef.current.py + (e.clientY - panRef.current.sy) });
  }
  function bgUp(e: React.PointerEvent) {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) pinch.current = null;
    panRef.current = null;
  }

  /* --- les poignées : déplacer le décor, redimensionner, orienter --- */
  function handleDown(e: React.PointerEvent, o: Box, target: "table" | "fixture", kind: HandleDrag["kind"]) {
    e.stopPropagation();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    onSelect?.(o.id);
    const r = stageRef.current?.getBoundingClientRect();
    const cx = (r?.left ?? 0) + (o.x + o.w / 2) * px;
    const cy = (r?.top ?? 0) + (o.y + o.h / 2) * px;
    setHdrag({
      id: o.id,
      target,
      kind,
      sx: e.clientX,
      sy: e.clientY,
      ox: o.x,
      oy: o.y,
      ow: o.w,
      oh: o.h,
      orot: o.rot,
      cx,
      cy,
      a0: (Math.atan2(e.clientY - cy, e.clientX - cx) * 180) / Math.PI,
      dx: 0,
      dy: 0,
      rot: o.rot,
    });
  }
  function handleMove(e: React.PointerEvent) {
    if (!hdrag) return;
    e.stopPropagation();
    if (hdrag.kind === "rotate") {
      const a = (Math.atan2(e.clientY - hdrag.cy, e.clientX - hdrag.cx) * 180) / Math.PI;
      setHdrag({ ...hdrag, rot: normalizeRot(hdrag.orot + a - hdrag.a0) });
      return;
    }
    const dx = (e.clientX - hdrag.sx) / px;
    const dy = (e.clientY - hdrag.sy) / px;
    if (hdrag.kind === "resize") {
      // Sur un objet de biais, le doigt tire dans le repère de l'ÉCRAN alors
      // que la largeur se mesure dans celui de l'objet : on ramène le geste
      // dans le repère local, sinon élargir une table à 45° la rétrécirait.
      const r = (hdrag.orot * Math.PI) / 180;
      setHdrag({ ...hdrag, dx: dx * Math.cos(r) + dy * Math.sin(r), dy: -dx * Math.sin(r) + dy * Math.cos(r) });
      return;
    }
    setHdrag({ ...hdrag, dx, dy });
  }
  function handleUp(e: React.PointerEvent) {
    if (!hdrag) return;
    e.stopPropagation();
    const d = hdrag;
    setHdrag(null);
    if (d.kind === "rotate") {
      if (d.rot !== d.orot) (d.target === "table" ? onRotateTable : onRotateFixture)?.(d.id, d.rot);
      return;
    }
    if (d.kind === "resize") {
      const w = Math.max(2, Math.min(zone.width, Math.round(d.ow + d.dx)));
      const h = Math.max(2, Math.min(zone.height, Math.round(d.oh + d.dy)));
      (d.target === "table" ? onResizeTable : onResizeFixture)?.(d.id, w, h);
      return;
    }
    const p = clampToZone({ x: d.ox + d.dx, y: d.oy + d.dy, w: d.ow, h: d.oh }, d.orot, zone);
    onMoveFixture?.(d.id, p.x, p.y);
  }

  /* --- les tables --- */
  function tableDown(e: React.PointerEvent, t: RoomTable) {
    e.stopPropagation();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    setDrag({ id: t.id, sx: e.clientX, sy: e.clientY, ox: t.x, oy: t.y, dx: 0, dy: 0, moved: false, over: null });
  }
  function tableMove(e: React.PointerEvent) {
    if (!drag) return;
    e.stopPropagation();
    const dx = (e.clientX - drag.sx) / px;
    const dy = (e.clientY - drag.sy) / px;
    // 5 px de seuil : un doigt qui tape n'est jamais parfaitement immobile, et
    // un tap involontairement transformé en déplacement ferait perdre la table.
    const moved = drag.moved || Math.abs(e.clientX - drag.sx) > 5 || Math.abs(e.clientY - drag.sy) > 5;
    const me = zTables.find((t) => t.id === drag.id);
    if (!me) return;
    const cx = drag.ox + dx + me.w / 2;
    const cy = drag.oy + dy + me.h / 2;
    let over: string | null = null;
    if (moved) {
      for (const t of zTables) {
        if (t.id === drag.id) continue;
        const ga = groupOf(t.id);
        const gb = groupOf(drag.id);
        if (ga && gb && ga.id === gb.id) continue;
        if (hitTable(cx, cy, t)) over = t.id;
      }
    }
    setDrag({ ...drag, dx, dy, moved, over });
  }
  function tableUp(e: React.PointerEvent) {
    if (!drag) return;
    e.stopPropagation();
    const d = drag;
    setDrag(null);
    if (!d.moved) {
      onSelect?.(d.id);
      onOpen?.(d.id);
      return;
    }
    if (d.over) {
      onMerge?.(d.id, d.over);
      return;
    }
    const me = zTables.find((t) => t.id === d.id);
    if (!me) return;
    const { x: nx, y: ny } = clampToZone({ x: d.ox + d.dx, y: d.oy + d.dy, w: me.w, h: me.h }, me.rot, zone);
    const g = groupOf(d.id);
    if (g && g.tableIds.length > 1) {
      const others = plan.tables.filter((t) => g.tableIds.includes(t.id) && t.id !== d.id);
      if (isOutsideGroup(rotatedBounds({ x: nx, y: ny, w: me.w, h: me.h }, me.rot), others)) onDetach?.(d.id);
    }
    if (edit) onMove?.(d.id, nx, ny);
  }

  // Le libellé qui annonce le résultat AVANT de lâcher : sans lui, grouper est
  // un pari. « Grouper 4 + 5 · 8 couverts » se lit en un dixième de seconde.
  // Une rotation en cours affiche son angle au même endroit, pour la même
  // raison : on veut savoir où l'on va pendant qu'on y va.
  const hint = (() => {
    if (hdrag?.kind === "rotate") return `${hdrag.rot}°`;
    if (!drag?.over) return null;
    const a = zTables.find((t) => t.id === drag.id);
    const b = zTables.find((t) => t.id === drag.over);
    if (!a || !b) return null;
    const ga = groupOf(a.id);
    const gb = groupOf(b.id);
    const ids = [...new Set([...(ga ? ga.tableIds : [a.id]), ...(gb ? gb.tableIds : [b.id])])];
    const members = ids.map((i) => plan.tables.find((t) => t.id === i)).filter((t): t is RoomTable => !!t);
    return `Grouper ${members.map((t) => t.name).join(" + ")} · ${members.reduce((n, t) => n + t.seats, 0)} couverts`;
  })();

  const zoomBtn: React.CSSProperties = {
    width: 40,
    height: 40,
    borderRadius: 10,
    border: "1px solid var(--border-hair)",
    background: "rgba(253,250,243,.94)",
    color: "var(--ink-900)",
    cursor: "pointer",
    display: "grid",
    placeItems: "center",
  };

  /** Les poignées d'un objet sélectionné : orienter en haut, redimensionner en bas. */
  const handles = (o: Box, target: "table" | "fixture") => (
    <>
      <span
        onPointerDown={(e) => handleDown(e, o, target, "rotate")}
        onPointerMove={handleMove}
        onPointerUp={handleUp}
        onPointerCancel={handleUp}
        title="Orienter"
        style={{ ...handleDot, top: -34, left: "50%", marginLeft: -13, cursor: "grab" }}
      >
        <RotateCw size={13} />
      </span>
      <span style={{ position: "absolute", top: -12, left: "50%", width: 2, height: 12, marginLeft: -1, background: "var(--tomato-500)", pointerEvents: "none" }} />
      <span
        onPointerDown={(e) => handleDown(e, o, target, "resize")}
        onPointerMove={handleMove}
        onPointerUp={handleUp}
        onPointerCancel={handleUp}
        title="Redimensionner"
        style={{ ...handleDot, right: -13, bottom: -13, cursor: "nwse-resize" }}
      >
        <Maximize2 size={12} />
      </span>
    </>
  );

  return (
    <div ref={wrapRef} style={{ position: "relative", width: "100%" }}>
      <div
        onPointerDown={bgDown}
        onPointerMove={bgMove}
        onPointerUp={bgUp}
        onPointerCancel={bgUp}
        style={{
          position: "relative",
          width: "100%",
          height: boxH,
          background: "var(--cream-50)",
          borderRadius: 14,
          border: "1px solid var(--border-hair)",
          overflow: "hidden",
          touchAction: "none",
          cursor: W > vw || H > boxH ? "grab" : "default",
        }}
      >
        <div
          ref={stageRef}
          style={{
            position: "absolute",
            left: ox,
            top: oy,
            width: W,
            height: H,
            backgroundImage:
              "linear-gradient(to right, rgba(28,22,19,.055) 1px, transparent 1px), linear-gradient(to bottom, rgba(28,22,19,.055) 1px, transparent 1px)",
            backgroundSize: `${px * 10}px ${px * 10}px`,
          }}
        >
          {zFixtures.map((f) => {
            const spec = FIXTURES[f.type];
            const busy = hdrag?.id === f.id;
            const fx = busy && hdrag.kind === "move" ? f.x + hdrag.dx : f.x;
            const fy = busy && hdrag.kind === "move" ? f.y + hdrag.dy : f.y;
            const fw = Math.max(2, busy && hdrag.kind === "resize" ? f.w + hdrag.dx : f.w);
            const fh = Math.max(2, busy && hdrag.kind === "resize" ? f.h + hdrag.dy : f.h);
            const frot = busy && hdrag.kind === "rotate" ? hdrag.rot : f.rot;
            const big = fw * px > 46 && fh * px > 26;
            const on = selected === f.id;
            const box: Box = { id: f.id, x: fx, y: fy, w: fw, h: fh, rot: frot };
            return (
              <div
                key={f.id}
                onPointerDown={edit ? (e) => handleDown(e, box, "fixture", "move") : undefined}
                onPointerMove={edit ? handleMove : undefined}
                onPointerUp={edit ? handleUp : undefined}
                onPointerCancel={edit ? handleUp : undefined}
                style={{
                  position: "absolute",
                  left: fx * px,
                  top: fy * px,
                  width: fw * px,
                  height: fh * px,
                  transform: `rotate(${frot}deg)`,
                  transformOrigin: "50% 50%",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  color: "var(--stone-500)",
                  fontFamily: "var(--font-display)",
                  fontSize: 11,
                  letterSpacing: ".08em",
                  textTransform: "uppercase",
                  cursor: edit ? "grab" : "default",
                  touchAction: "none",
                  filter: busy ? "drop-shadow(0 10px 20px rgba(60,30,15,.26))" : "none",
                  zIndex: busy ? 8 : 1,
                }}
              >
                <FixtureGlyph type={f.type} w={fw} h={fh} selected={edit && on} />
                {big && spec.showLabel && (
                  <span style={{ position: "relative", transform: `rotate(${-frot}deg)`, pointerEvents: "none" }}>{spec.label}</span>
                )}
                {edit && on && handles(box, "fixture")}
              </div>
            );
          })}

          {boxes.map((b) => (
            <div
              key={b.g.id}
              style={{
                position: "absolute",
                left: b.x * px,
                top: b.y * px,
                width: b.w * px,
                height: b.h * px,
                border: "2px dashed var(--tomato-500)",
                borderRadius: 12,
                background: "color-mix(in srgb, var(--tomato-500) 6%, transparent)",
                pointerEvents: "none",
              }}
            >
              <span
                style={{
                  position: "absolute",
                  top: -11,
                  left: 8,
                  background: "var(--tomato-500)",
                  color: "#fff",
                  fontFamily: "var(--font-display)",
                  fontSize: 10.5,
                  letterSpacing: ".06em",
                  padding: "2px 7px",
                  borderRadius: 999,
                  whiteSpace: "nowrap",
                }}
              >
                {groupName(b.g, plan.tables)} · {groupSeats(b.g, plan.tables)} cv
              </span>
            </div>
          ))}

          {zTables.map((t) => {
            const dragging = drag?.id === t.id;
            const busy = hdrag?.id === t.id;
            const tk = ticketOfTable(t.id, tickets, plan.groups);
            const st = TABLE_STATES[tableStateOf(t, tk)];
            const x = (dragging ? t.x + drag.dx : t.x) * px;
            const y = (dragging ? t.y + drag.dy : t.y) * px;
            const tw = Math.max(2, busy && hdrag.kind === "resize" ? t.w + hdrag.dx : t.w);
            const th = Math.max(2, busy && hdrag.kind === "resize" ? t.h + hdrag.dy : t.h);
            const trot = busy && hdrag.kind === "rotate" ? hdrag.rot : t.rot;
            const isOver = drag?.over === t.id;
            const small = tw * px < 62 || th * px < 56;
            const unsent = tk ? tk.lines.filter((l) => l.status === "saisie").reduce((n, l) => n + l.qty, 0) : 0;
            const box: Box = { id: t.id, x: t.x, y: t.y, w: tw, h: th, rot: trot };
            return (
              <div
                key={t.id}
                onPointerDown={(e) => tableDown(e, t)}
                onPointerMove={tableMove}
                onPointerUp={tableUp}
                onPointerCancel={tableUp}
                style={{
                  position: "absolute",
                  left: x,
                  top: y,
                  width: tw * px,
                  height: th * px,
                  transform: `rotate(${trot}deg)${dragging ? " scale(1.06)" : ""}`,
                  transformOrigin: "50% 50%",
                  color: st.fg,
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 1,
                  cursor: "grab",
                  touchAction: "none",
                  userSelect: "none",
                  filter: dragging || busy ? "drop-shadow(0 12px 22px rgba(60,30,15,.3))" : "none",
                  zIndex: dragging || busy ? 9 : 2,
                }}
              >
                <TableGlyph
                  shape={t.shape}
                  seats={seatsOfTable(t, plan)}
                  w={tw}
                  h={th}
                  bg={st.bg}
                  fg={st.fg}
                  ring={st.ring}
                  accent={isOver || selected === t.id || !!highlightIds?.includes(t.id)}
                />
                {/* Le contenu se dé-tourne : une table de biais, oui ; un
                    numéro de table à lire la tête penchée, non. */}
                <div
                  style={{
                    position: "relative",
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    gap: 1,
                    transform: `rotate(${-trot}deg)`,
                    pointerEvents: "none",
                  }}
                >
                  <span
                    style={{
                      fontFamily: "var(--font-display)",
                      fontWeight: 600,
                      fontSize: tw * px < 34 ? 11 : small ? 13 : 16,
                      letterSpacing: ".02em",
                      lineHeight: 1,
                      whiteSpace: "nowrap",
                      maxWidth: tw * px,
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                    }}
                  >
                    {t.name}
                  </span>
                  {!small && !tk && <span style={{ fontSize: 12, opacity: 0.75, fontFamily: "var(--font-text)", whiteSpace: "nowrap" }}>{seatsOfTable(t, plan)} cv</span>}
                  {!small && tk && (
                    <span style={{ fontFamily: "var(--font-display)", fontSize: 14, letterSpacing: ".02em", whiteSpace: "nowrap" }}>{fmtCents(ticketTotalCents(tk))}</span>
                  )}
                </div>
                {edit && letters[t.id] && (
                  <span title={`Groupe ${letters[t.id]}`} style={{ ...cornerBadge, left: -4, pointerEvents: "none" }}>
                    {letters[t.id]}
                  </span>
                )}
                {edit && !t.bookable && !small && (
                  <span title="Hors réservation en ligne" style={{ ...footTag, background: "var(--stone-200)", color: "var(--stone-600)", border: "none", fontSize: 9.5, letterSpacing: ".06em", textTransform: "uppercase" }}>
                    hors résa
                  </span>
                )}
                {!edit && tableTags?.[t.id] && (
                  <span title={`Réservée ${tableTags[t.id]}`} style={{ ...footTag, transform: `translateX(-50%) rotate(${-trot}deg)` }}>
                    {small ? tableTags[t.id].split(" · ")[0] : tableTags[t.id]}
                  </span>
                )}
                {unsent > 0 && (
                  <span
                    title={`${unsent} article(s) non envoyé(s)`}
                    style={{
                      position: "absolute",
                      top: -6,
                      right: -4,
                      width: 17,
                      height: 17,
                      borderRadius: "50%",
                      background: "var(--ink-900)",
                      color: "var(--cream-50)",
                      fontSize: 11,
                      fontWeight: 700,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      border: "2px solid var(--cream-50)",
                    }}
                  >
                    !
                  </span>
                )}
                {edit && selected === t.id && handles(box, "table")}
              </div>
            );
          })}
        </div>

        <div style={{ position: "absolute", right: 10, bottom: 10, display: "grid", gap: 6 }}>
          <button type="button" onClick={() => setZoomAt(zoom * 1.3)} title="Zoomer" style={zoomBtn}>
            <Plus size={17} />
          </button>
          <button type="button" onClick={() => setZoomAt(zoom / 1.3)} title="Dézoomer" style={zoomBtn}>
            <Minus size={17} />
          </button>
          <button
            type="button"
            onClick={() => {
              setZoom(1);
              setPan({ x: 0, y: 0 });
            }}
            title="Ajuster à l'écran"
            style={zoomBtn}
          >
            <Maximize2 size={16} />
          </button>
        </div>

        {(W > vw + 2 || H > boxH + 2) && (
          <div
            style={{
              position: "absolute",
              left: 10,
              top: 10,
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              background: "rgba(253,250,243,.9)",
              border: "1px solid var(--border-hair)",
              borderRadius: 999,
              padding: "5px 11px",
              fontFamily: "var(--font-text)",
              fontSize: 12,
              color: "var(--text-muted)",
              pointerEvents: "none",
            }}
          >
            <Move size={14} /> Glisse le fond pour naviguer
          </div>
        )}

        {hint && (
          <div style={{ position: "absolute", left: 0, right: 0, bottom: 12, textAlign: "center", pointerEvents: "none" }}>
            <span
              style={{
                background: "var(--ink-900)",
                color: "var(--cream-50)",
                padding: "8px 16px",
                borderRadius: 999,
                fontFamily: "var(--font-display)",
                fontSize: 13,
                letterSpacing: ".04em",
                textTransform: "uppercase",
              }}
            >
              {hint}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}

/** La pastille d'angle — la lettre d'une liste groupable, sur le même patron que le « ! » du non-envoyé. */
const cornerBadge: React.CSSProperties = {
  position: "absolute",
  top: -6,
  minWidth: 17,
  height: 17,
  padding: "0 4px",
  borderRadius: 999,
  background: "var(--ink-900)",
  color: "var(--cream-50)",
  fontSize: 10.5,
  fontWeight: 700,
  fontFamily: "var(--font-display)",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  border: "2px solid var(--cream-50)",
  boxSizing: "border-box",
};

/** L'étiquette sous une table : « 19:30 · 4 » au service, « hors résa » en édition. */
const footTag: React.CSSProperties = {
  position: "absolute",
  bottom: -9,
  left: "50%",
  transform: "translateX(-50%)",
  padding: "1px 7px",
  borderRadius: 999,
  background: "var(--ink-900)",
  color: "var(--cream-50)",
  fontSize: 11,
  fontFamily: "var(--font-display)",
  letterSpacing: ".04em",
  whiteSpace: "nowrap",
  border: "2px solid var(--cream-50)",
  pointerEvents: "none",
};

const handleDot: React.CSSProperties = {
  position: "absolute",
  width: 26,
  height: 26,
  borderRadius: "50%",
  background: "var(--tomato-500)",
  border: "2px solid var(--cream-50)",
  boxShadow: "var(--shadow-sm)",
  touchAction: "none",
  display: "grid",
  placeItems: "center",
  color: "#fff",
  zIndex: 3,
};

/** La légende des états — elle vit sous le plan, jamais loin de lui. */
export function PlanLegend({ compact }: { compact?: boolean }) {
  return (
    <div style={{ display: "flex", flexWrap: compact ? "nowrap" : "wrap", gap: compact ? 10 : 12, marginTop: 10, overflowX: compact ? "auto" : "visible", paddingBottom: compact ? 2 : 0 }}>
      {(Object.keys(TABLE_STATES) as (keyof typeof TABLE_STATES)[]).map((k) => {
        const s = TABLE_STATES[k];
        return (
          <span key={k} style={{ flex: "none", display: "inline-flex", alignItems: "center", gap: 7, fontSize: 12.5, color: "var(--text-muted)", fontFamily: "var(--font-text)", whiteSpace: "nowrap" }}>
            <span style={{ width: 14, height: 14, borderRadius: 4, background: s.bg, border: `2px solid ${s.ring}`, flex: "none" }} />
            {s.label}
          </span>
        );
      })}
    </div>
  );
}
