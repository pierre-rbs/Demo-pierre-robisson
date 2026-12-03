"use client";
/**
 * Forneria — la vue service : l'écran d'accueil de la salle.
 *
 * Le plan tel qu'il a été dessiné, avec l'état de chaque table lisible d'un
 * coup d'œil depuis deux mètres. La bascule en liste n'est pas un gadget : sur
 * mobile, ou dans une salle très dense, une liste se lit mieux qu'un plan.
 */
import * as React from "react";
import { CalendarClock, LayoutGrid, List, PencilRuler, Sparkles } from "lucide-react";
import { PlanCanvas, PlanLegend } from "./PlanCanvas";
import { TABLE_STATES, groupName, groupOfTable, seatsOfTable, tableStateOf, ticketOfTable } from "@/lib/forneria/salle/plan";
import { fmtCents, ticketDueCents, ticketTotalCents, unsentCount } from "@/lib/forneria/salle/ticket";
import type { ReservedTag } from "@/lib/forneria/salle/reservation-view";
import type { RoomPlan, RoomTicket } from "@/lib/forneria/types";

export function ServiceView({
  plan,
  tickets,
  tags = {},
  operator,
  compact,
  canManage,
  onOpenTable,
  onMerge,
  onDetach,
  onEditPlan,
  onCleanZone,
}: {
  plan: RoomPlan;
  tickets: RoomTicket[];
  /** La prochaine réservation de chaque table réservée, par id de table. */
  tags?: Record<string, ReservedTag>;
  operator: string;
  compact: boolean;
  canManage: boolean;
  onOpenTable: (tableId: string) => void;
  onMerge: (dragId: string, dropId: string) => void;
  onDetach: (tableId: string) => void;
  onEditPlan: () => void;
  onCleanZone: (tableIds: string[]) => void;
}) {
  const [zoneId, setZoneId] = React.useState<string | null>(plan.zones[0]?.id ?? null);
  const [list, setList] = React.useState(!!compact);
  const bodyRef = React.useRef<HTMLDivElement>(null);
  const [bodyH, setBodyH] = React.useState(compact ? 430 : 620);

  React.useEffect(() => {
    if (!plan.zones.length) return;
    if (!plan.zones.some((z) => z.id === zoneId)) setZoneId(plan.zones[0].id);
  }, [plan.zones, zoneId]);

  React.useEffect(() => {
    const el = bodyRef.current;
    if (!el) return;
    const measure = () => setBodyH(el.clientHeight);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const zone = plan.zones.find((z) => z.id === zoneId) ?? plan.zones[0];
  const seated = tickets.reduce((n, tk) => n + tk.seats, 0);
  const toCash = tickets.reduce((n, tk) => n + ticketDueCents(tk), 0);
  // Encaisser laisse la table « à redresser » : sans ce geste, elle le
  // resterait jusqu'à ce que quelqu'un s'y rassoie.
  const dirty = plan.tables.filter((t) => t.zoneId === zone?.id && tableStateOf(t, ticketOfTable(t.id, tickets, plan.groups)) === "nettoyer");

  if (!zone) {
    return (
      <div style={{ height: "100%", display: "grid", placeItems: "center", padding: 24, background: "var(--cream-100)" }}>
        <div style={{ maxWidth: 460, textAlign: "center" }}>
          <h2 style={{ margin: "0 0 8px", fontFamily: "var(--font-display)", textTransform: "uppercase", fontSize: 22, color: "var(--ink-900)" }}>Ta salle n&apos;est pas encore dessinée</h2>
          <p style={{ margin: "0 0 18px", fontFamily: "var(--font-text)", fontSize: 14.5, lineHeight: 1.6, color: "var(--text-body)" }}>
            Dessine tes zones et tes tables une bonne fois — dix minutes — et ce plan devient ton poste de service : une table tapée, une commande prise, une
            addition encaissée.
          </p>
          <button type="button" onClick={onEditPlan} style={{ display: "inline-flex", alignItems: "center", gap: 8, minHeight: 48, padding: "0 20px", borderRadius: 999, border: "none", background: "var(--tomato-500)", color: "#fff", cursor: "pointer", fontFamily: "var(--font-display)", textTransform: "uppercase", letterSpacing: ".05em", fontSize: 13 }}>
            <PencilRuler size={16} /> Dessiner ma salle
          </button>
        </div>
      </div>
    );
  }

  const zoneTables = plan.tables.filter((t) => t.zoneId === zone.id);
  // En liste, une seule carte par groupe : la première table du groupe le représente.
  const listTables = zoneTables.filter((t) => {
    const g = groupOfTable(t.id, plan.groups);
    return !g || g.tableIds[0] === t.id;
  });
  const planH = Math.max(240, bodyH - (compact ? 124 : 134));
  const labels = Object.fromEntries(Object.entries(tags).map(([id, t]) => [id, t.label]));
  const reservedCount = new Set(Object.values(tags).map((t) => t.id)).size;

  return (
    <div style={{ height: "100%", display: "flex", flexDirection: "column", minHeight: 0, background: "var(--cream-100)" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, padding: compact ? "10px 12px" : "12px 18px", background: "var(--ink-900)", color: "var(--cream-50)", flexWrap: "wrap" }}>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 8, minHeight: 42, padding: "0 12px", borderRadius: 999, border: "1px solid rgba(255,255,255,.18)", background: "rgba(255,255,255,.07)", fontFamily: "var(--font-text)", fontWeight: 600, fontSize: 13.5 }}>
          <span style={{ width: 24, height: 24, borderRadius: "50%", background: "var(--tomato-500)", display: "grid", placeItems: "center", fontFamily: "var(--font-display)", fontSize: 12 }}>{(operator || "?")[0].toUpperCase()}</span>
          {operator || "Service"}
        </span>
        {!compact && (
          <div style={{ display: "flex", gap: 18, marginLeft: 8 }}>
            {[
              ["Tables ouvertes", String(tickets.length)],
              ["Couverts assis", String(seated)],
              ["À encaisser", fmtCents(toCash)],
              ...(reservedCount ? [["Réservées à venir", String(reservedCount)]] : []),
            ].map(([l, v]) => (
              <div key={l}>
                <div style={{ fontSize: 10.5, color: "var(--stone-400)", fontFamily: "var(--font-display)", letterSpacing: ".09em", textTransform: "uppercase" }}>{l}</div>
                <div style={{ fontFamily: "var(--font-display)", fontSize: 16 }}>{v}</div>
              </div>
            ))}
          </div>
        )}
        <div style={{ marginLeft: "auto", display: "flex", gap: 8 }}>
          {dirty.length > 0 && (
            <button
              type="button"
              onClick={() => onCleanZone(dirty.map((t) => t.id))}
              title="Toutes les tables sont redressées"
              style={{ ...barBtn, width: "auto", padding: "0 14px", gap: 7, display: "inline-flex", alignItems: "center", fontFamily: "var(--font-display)", textTransform: "uppercase", letterSpacing: ".05em", fontSize: 12.5 }}
            >
              <Sparkles size={16} /> Redresser ({dirty.length})
            </button>
          )}
          <button type="button" onClick={() => setList(!list)} title={list ? "Voir le plan" : "Voir la liste"} style={barBtn}>
            {list ? <LayoutGrid size={17} /> : <List size={17} />}
          </button>
          {canManage && (
            <button type="button" onClick={onEditPlan} title="Modifier le plan" style={barBtn}>
              <PencilRuler size={17} />
            </button>
          )}
        </div>
      </div>

      <div style={{ display: "flex", gap: 6, padding: compact ? "10px 12px" : "12px 18px 0", overflowX: "auto" }}>
        {plan.zones.map((z) => {
          const busy = plan.tables.filter((t) => t.zoneId === z.id && tableStateOf(t, ticketOfTable(t.id, tickets, plan.groups)) !== "libre").length;
          const on = z.id === zone.id;
          return (
            <button
              key={z.id}
              type="button"
              onClick={() => setZoneId(z.id)}
              style={{ flex: "none", minHeight: 42, padding: "0 15px", borderRadius: 999, border: `1px solid ${on ? "var(--ink-900)" : "var(--border-hair)"}`, background: on ? "var(--ink-900)" : "#fff", color: on ? "var(--cream-50)" : "var(--ink-800)", fontFamily: "var(--font-display)", textTransform: "uppercase", letterSpacing: ".05em", fontSize: 12.5, cursor: "pointer", whiteSpace: "nowrap" }}
            >
              {z.name}
              {busy ? ` · ${busy}` : ""}
            </button>
          );
        })}
      </div>

      <div ref={bodyRef} style={{ flex: 1, minHeight: 0, overflowY: "auto", padding: compact ? 12 : 18 }}>
        {list ? (
          <div style={{ display: "grid", gridTemplateColumns: `repeat(auto-fill,minmax(${compact ? 150 : 200}px,1fr))`, gap: 10 }}>
            {listTables.map((t) => {
              const tk = ticketOfTable(t.id, tickets, plan.groups);
              const st = TABLE_STATES[tableStateOf(t, tk)];
              const g = groupOfTable(t.id, plan.groups);
              const unsent = tk ? unsentCount(tk) : 0;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => onOpenTable(t.id)}
                  style={{ textAlign: "left", minHeight: 96, borderRadius: 12, border: `1px solid ${st.ring}`, background: st.bg, color: st.fg, padding: "11px 13px", cursor: "pointer", display: "grid", gap: 3, alignContent: "start" }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 8 }}>
                    <span style={{ fontFamily: "var(--font-display)", fontSize: 17, letterSpacing: ".02em" }}>{g ? groupName(g, plan.tables) : t.name}</span>
                    <span style={{ fontSize: 11, opacity: 0.7, fontFamily: "var(--font-text)", whiteSpace: "nowrap" }}>{seatsOfTable(t, plan)} cv</span>
                  </div>
                  <div style={{ fontSize: 11.5, opacity: 0.78, fontFamily: "var(--font-text)" }}>{st.label}</div>
                  {tags[t.id] && (
                    <div style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 11.5, opacity: 0.85, fontFamily: "var(--font-text)", fontWeight: 600 }}>
                      <CalendarClock size={12} /> Réservée {tags[t.id].label.split(" · ")[0]} · {tags[t.id].name} ×{tags[t.id].party}
                    </div>
                  )}
                  {tk && (
                    <div style={{ display: "flex", justifyContent: "space-between", fontFamily: "var(--font-display)", fontSize: 16 }}>
                      <span>{fmtCents(ticketTotalCents(tk))}</span>
                      <span style={{ fontSize: 11.5, opacity: 0.7, fontFamily: "var(--font-text)" }}>{Math.max(0, Math.round((Date.now() - new Date(tk.openedAt).getTime()) / 60000))} min</span>
                    </div>
                  )}
                  {unsent > 0 && <div style={{ fontSize: 11.5, color: "var(--amber-400)", fontFamily: "var(--font-text)" }}>{unsent} article(s) non envoyé(s)</div>}
                </button>
              );
            })}
          </div>
        ) : (
          <>
            <PlanCanvas zone={zone} plan={plan} tickets={tickets} mode="service" compact={compact} maxH={planH} onOpen={onOpenTable} onMerge={onMerge} onDetach={onDetach} tableTags={labels} />
            <PlanLegend compact={compact} />
            <p style={{ fontSize: 12.5, color: "var(--text-muted)", margin: "8px 0 0", fontFamily: "var(--font-text)" }}>
              Tape une table pour prendre la commande · glisse une table sur une autre pour grouper · sors-la du contour pour dégrouper.
            </p>
          </>
        )}
      </div>
    </div>
  );
}

const barBtn: React.CSSProperties = {
  width: 42,
  minHeight: 42,
  borderRadius: 999,
  border: "1px solid rgba(255,255,255,.18)",
  background: "rgba(255,255,255,.07)",
  color: "var(--cream-50)",
  cursor: "pointer",
  display: "grid",
  placeItems: "center",
};
