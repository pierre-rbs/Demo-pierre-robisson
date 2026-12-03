"use client";
/**
 * Forneria — les tables groupables d'une zone.
 *
 * Une grande tablée se sert en collant des tables voisines. Le pizzaiolo
 * liste ici, dans l'ordre où elles se touchent, celles qu'on peut coller : la
 * réservation en ligne y prend des suites contiguës (2+3, 3+4, 2+3+4 — jamais
 * 2+4 sans la 3), et la première liste est essayée d'abord.
 *
 * Même posture que le reste de l'éditeur : le plan local bouge tout de suite,
 * l'action confirme derrière, et une erreur se dit en toast.
 */
import * as React from "react";
import toast from "react-hot-toast";
import { ChevronDown, ChevronUp, Plus, X } from "lucide-react";
import { addCombo, removeCombo, reorderCombos, setComboTables, updateCombo } from "@/lib/forneria/actions/salle";
import { comboLetter, comboTables, combosOfZone } from "@/lib/forneria/salle/reservation-view";
import type { RoomPlan } from "@/lib/forneria/types";

type Res = { ok: true } | { ok: false; error: string };
const shout = (res: Res) => {
  if (!res.ok) toast.error(res.error);
  return res.ok;
};

const byName = (a: { name: string }, b: { name: string }) => {
  const na = parseInt(a.name, 10);
  const nb = parseInt(b.name, 10);
  if (!Number.isNaN(na) && !Number.isNaN(nb) && na !== nb) return na - nb;
  return a.name.localeCompare(b.name);
};

/** Le plan local une fois les tables d'une liste réécrites — ce que le serveur fera. */
export function withComboTables(plan: RoomPlan, comboId: string, ids: string[]): RoomPlan {
  return {
    ...plan,
    tables: plan.tables.map((t) => {
      const pos = ids.indexOf(t.id);
      if (pos >= 0) return { ...t, comboId, comboPos: pos };
      if (t.comboId === comboId) return { ...t, comboId: null, comboPos: 0 };
      return t;
    }),
  };
}

export function ComboPane({
  plan,
  zoneId,
  setLocal,
  refresh,
  onHighlight,
}: {
  plan: RoomPlan;
  zoneId: string;
  setLocal: React.Dispatch<React.SetStateAction<RoomPlan>>;
  refresh: () => void;
  onHighlight: (ids: string[]) => void;
}) {
  const combos = combosOfZone(plan, zoneId);
  const zoneTables = plan.tables.filter((t) => t.zoneId === zoneId);
  const free = zoneTables.filter((t) => !t.comboId).sort(byName);

  const setTables = (comboId: string, ids: string[]) => {
    setLocal((p) => withComboTables(p, comboId, ids));
    void setComboTables(comboId, ids).then((r) => shout(r) && refresh());
  };
  const add = async () => {
    const res = await addCombo(zoneId);
    if (shout(res) && "id" in res) {
      const id = res.id as string;
      setLocal((p) => ({ ...p, combos: [...p.combos, { id, zoneId, name: "", position: p.combos.length }] }));
    }
    refresh();
  };
  const rename = (id: string, name: string) => {
    setLocal((p) => ({ ...p, combos: p.combos.map((c) => (c.id === id ? { ...c, name } : c)) }));
    void updateCombo(id, { name }).then((r) => shout(r) && refresh());
  };
  const move = (index: number, dir: -1 | 1) => {
    const order = combos.map((c) => c.id);
    const j = index + dir;
    if (j < 0 || j >= order.length) return;
    [order[index], order[j]] = [order[j], order[index]];
    setLocal((p) => ({ ...p, combos: p.combos.map((c) => (order.includes(c.id) ? { ...c, position: order.indexOf(c.id) } : c)) }));
    void reorderCombos(order).then((r) => shout(r) && refresh());
  };
  const remove = async (id: string, letter: string) => {
    if (!confirm(`Supprimer le groupe ${letter} ? Les tables restent au plan.`)) return;
    setLocal((p) => ({ ...p, combos: p.combos.filter((c) => c.id !== id), tables: p.tables.map((t) => (t.comboId === id ? { ...t, comboId: null, comboPos: 0 } : t)) }));
    onHighlight([]);
    if (shout(await removeCombo(id))) refresh();
  };

  return (
    <div>
      <div style={label}>Tables groupables</div>
      <p style={help}>
        Une grande tablée se sert en collant des tables voisines. Liste-les dans l&apos;ordre où elles se touchent : le système joint des voisines
        consécutives — 2+3 ou 3+4, jamais 2+4 sans la 3. Le premier groupe est essayé en premier.
      </p>

      {zoneTables.length < 2 && <p style={{ ...help, color: "var(--ink-800)" }}>Pose au moins deux tables dans cette zone pour créer un groupe.</p>}

      <div style={{ display: "grid", gap: 10 }}>
        {combos.map((c, i) => {
          const letter = comboLetter(i);
          const members = comboTables(plan, c.id);
          const ids = members.map((t) => t.id);
          const seats = members.reduce((n, t) => n + t.seats, 0);
          return (
            <div key={c.id} style={card} onPointerEnter={() => onHighlight(ids)} onPointerLeave={() => onHighlight([])}>
              <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 6 }}>
                <button type="button" onClick={() => onHighlight(ids)} title="Voir ces tables sur le plan" style={dot}>
                  {letter}
                </button>
                <input
                  value={c.name}
                  placeholder="Banquette, fond de salle…"
                  onChange={(e) => setLocal((p) => ({ ...p, combos: p.combos.map((x) => (x.id === c.id ? { ...x, name: e.target.value } : x)) }))}
                  onBlur={(e) => rename(c.id, e.target.value)}
                  style={{ ...input, flex: 1, minWidth: 0 }}
                />
                <button type="button" title="Essayer avant" disabled={i === 0} onClick={() => move(i, -1)} style={{ ...mini, opacity: i === 0 ? 0.35 : 1 }}>
                  <ChevronUp size={15} />
                </button>
                <button type="button" title="Essayer après" disabled={i === combos.length - 1} onClick={() => move(i, 1)} style={{ ...mini, opacity: i === combos.length - 1 ? 0.35 : 1 }}>
                  <ChevronDown size={15} />
                </button>
                <button type="button" title="Supprimer le groupe" onClick={() => void remove(c.id, letter)} style={{ ...mini, color: "var(--tomato-600)" }}>
                  <X size={15} />
                </button>
              </div>

              <div style={{ display: "grid", gap: 4 }}>
                {members.map((t, k) => (
                  <div key={t.id} style={row}>
                    <span style={{ fontFamily: "var(--font-display)", fontSize: 14, letterSpacing: ".02em", minWidth: 0, flex: 1 }}>
                      {t.name} <span style={{ fontFamily: "var(--font-text)", fontSize: 11.5, color: "var(--text-muted)" }}>· {t.seats} cv</span>
                    </span>
                    <button type="button" title="Monter" disabled={k === 0} onClick={() => setTables(c.id, swap(ids, k, k - 1))} style={{ ...mini, opacity: k === 0 ? 0.35 : 1 }}>
                      <ChevronUp size={14} />
                    </button>
                    <button type="button" title="Descendre" disabled={k === ids.length - 1} onClick={() => setTables(c.id, swap(ids, k, k + 1))} style={{ ...mini, opacity: k === ids.length - 1 ? 0.35 : 1 }}>
                      <ChevronDown size={14} />
                    </button>
                    <button type="button" title="Retirer du groupe" onClick={() => setTables(c.id, ids.filter((x) => x !== t.id))} style={mini}>
                      <X size={14} />
                    </button>
                  </div>
                ))}
              </div>

              {free.length > 0 && (
                <select
                  value=""
                  onChange={(e) => {
                    if (e.target.value) setTables(c.id, [...ids, e.target.value]);
                  }}
                  style={{ ...input, marginTop: 6 }}
                >
                  <option value="">+ Ajouter une table…</option>
                  {free.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} · {t.seats} cv
                    </option>
                  ))}
                </select>
              )}

              <p style={{ ...help, margin: "6px 0 0" }}>
                {members.length < 2 ? "Ajoute au moins deux tables." : `${members.length} tables · jusqu'à ${seats} couverts d'un tenant`}
              </p>
            </div>
          );
        })}
      </div>

      {zoneTables.length >= 2 && (
        <button type="button" onClick={() => void add()} style={{ ...ghost, width: "100%", marginTop: 10, display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 6 }}>
          <Plus size={15} /> Nouveau groupe
        </button>
      )}
    </div>
  );
}

const swap = (ids: string[], a: number, b: number) => {
  const out = [...ids];
  [out[a], out[b]] = [out[b], out[a]];
  return out;
};

const label: React.CSSProperties = { fontFamily: "var(--font-display)", textTransform: "uppercase", letterSpacing: ".09em", fontSize: 11, color: "var(--stone-500)", margin: "0 0 8px" };
const help: React.CSSProperties = { fontFamily: "var(--font-text)", fontSize: 12, color: "var(--text-muted)", lineHeight: 1.5, margin: "0 0 10px" };
const card: React.CSSProperties = { background: "#fff", border: "1px solid var(--border-hair)", borderRadius: 10, padding: 10 };
const row: React.CSSProperties = { display: "flex", alignItems: "center", gap: 4, minHeight: 44, padding: "0 4px 0 8px", borderRadius: 8, background: "var(--cream-100)" };
const dot: React.CSSProperties = {
  width: 28,
  height: 28,
  flex: "none",
  borderRadius: 999,
  border: "none",
  background: "var(--ink-900)",
  color: "var(--cream-50)",
  fontFamily: "var(--font-display)",
  fontSize: 13,
  cursor: "pointer",
};
const input: React.CSSProperties = { width: "100%", boxSizing: "border-box", minHeight: 40, padding: "8px 10px", borderRadius: 8, border: "1px solid var(--border-strong)", font: "inherit", fontSize: 13.5, background: "#fff" };
const mini: React.CSSProperties = { width: 36, minHeight: 36, flex: "none", borderRadius: 8, border: "1px solid var(--border-hair)", background: "#fff", cursor: "pointer", display: "grid", placeItems: "center", color: "var(--ink-800)" };
const ghost: React.CSSProperties = { minHeight: 44, padding: 10, borderRadius: 8, border: "1px solid var(--border-hair)", background: "#fff", cursor: "pointer", fontFamily: "var(--font-text)", fontSize: 13 };
