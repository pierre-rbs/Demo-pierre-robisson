"use client";
/**
 * Forneria — l'éditeur de plan de salle.
 *
 * Objectif tenu du cahier des charges : un restaurateur dessine sa salle en dix
 * minutes, sans notice. D'où la palette d'objets tout prêts (« Ronde 4 », « Bar »)
 * plutôt qu'un formulaire de dimensions, et l'enregistrement continu — il n'y a
 * pas de bouton « Sauvegarder », ce qui est posé est posé.
 *
 * Le même composant sert dans les Réglages (là où la salle se configure) et en
 * place depuis la caisse. Il tient un plan LOCAL, appliqué tout de suite pour
 * que le doigt ne traîne pas derrière le réseau, et rebâti sur ce que le
 * serveur renvoie.
 */
import * as React from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { Plus, RotateCcw, RotateCw } from "lucide-react";
import { PlanCanvas } from "./PlanCanvas";
import { ComboPane, withComboTables } from "./ComboPane";
import { FixturePreview, TablePreview } from "./shapes";
import { Switch } from "../../ui";
import { FIXTURES, FIXTURE_TYPES, ROT_STEP, SEAT_PRESETS, SHAPE_LABELS, nextTableName, normalizeRot } from "@/lib/forneria/salle/plan";
import { comboLetter, comboOfTable, comboTables, combosOfZone } from "@/lib/forneria/salle/reservation-view";
import {
  addFixture,
  addTable,
  addZone,
  detachTable,
  duplicateTable,
  mergeTables,
  removeFixture,
  removeTable,
  removeZone,
  setComboTables,
  updateFixture,
  updateTable,
  updateZone,
} from "@/lib/forneria/actions/salle";
import type { RoomPlan, RoomShape, RoomTicket } from "@/lib/forneria/types";

type Res = { ok: true } | { ok: false; error: string };
const shout = (res: Res) => {
  if (!res.ok) toast.error(res.error);
  return res.ok;
};

export function RoomPlanEditor({ plan, tickets = [], onChanged }: { plan: RoomPlan; tickets?: RoomTicket[]; onChanged?: () => void }) {
  const router = useRouter();
  const [local, setLocal] = React.useState(plan);
  const [zoneId, setZoneId] = React.useState<string | null>(plan.zones[0]?.id ?? null);
  const [selected, setSelected] = React.useState<string | null>(null);
  const [tab, setTab] = React.useState<"tables" | "decor" | "groupes" | "zone">("tables");
  const [narrow, setNarrow] = React.useState(false);
  // Les tables de la liste groupable qu'on touche dans le volet ressortent sur le plan.
  const [highlight, setHighlight] = React.useState<string[]>([]);

  React.useEffect(() => setLocal(plan), [plan]);
  React.useEffect(() => {
    if (!local.zones.length) return;
    if (!local.zones.some((z) => z.id === zoneId)) setZoneId(local.zones[0].id);
  }, [local.zones, zoneId]);
  React.useEffect(() => {
    const measure = () => setNarrow(window.innerWidth < 900);
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);

  const refresh = () => {
    router.refresh();
    onChanged?.();
  };
  const zone = local.zones.find((z) => z.id === zoneId) ?? local.zones[0];
  const table = local.tables.find((t) => t.id === selected);
  const fixture = local.fixtures.find((f) => f.id === selected);

  if (!zone) {
    return (
      <div style={{ background: "var(--cream-50)", border: "1px solid var(--border-hair)", borderRadius: 14, padding: 28, textAlign: "center" }}>
        <p style={{ margin: "0 0 16px", fontFamily: "var(--font-text)", fontSize: 14.5, color: "var(--text-body)", lineHeight: 1.6 }}>
          Ta salle n&apos;est pas encore dessinée. Commence par une zone — « Salle », « Terrasse » — puis pose tes tables dessus.
        </p>
        <button
          type="button"
          onClick={async () => {
            const res = await addZone("Salle");
            if (shout(res) && "id" in res) setZoneId(res.id as string);
            refresh();
          }}
          style={btnPrimary}
        >
          <Plus size={16} /> Créer ma première zone
        </button>
      </div>
    );
  }

  /* --- gestes du canevas, appliqués localement puis confirmés --- */
  const moveTable = (id: string, x: number, y: number) => {
    setLocal((p) => ({ ...p, tables: p.tables.map((t) => (t.id === id ? { ...t, x, y } : t)) }));
    void updateTable(id, { x, y }).then((r) => shout(r) && refresh());
  };
  const moveFixture = (id: string, x: number, y: number) => {
    setLocal((p) => ({ ...p, fixtures: p.fixtures.map((f) => (f.id === id ? { ...f, x, y } : f)) }));
    void updateFixture(id, { x, y }).then((r) => shout(r) && refresh());
  };
  const resizeFixture = (id: string, w: number, h: number) => {
    setLocal((p) => ({ ...p, fixtures: p.fixtures.map((f) => (f.id === id ? { ...f, w, h } : f)) }));
    void updateFixture(id, { w, h }).then((r) => shout(r) && refresh());
  };
  const rotateFixture = (id: string, deg: number) => {
    const rot = normalizeRot(deg);
    setLocal((p) => ({ ...p, fixtures: p.fixtures.map((f) => (f.id === id ? { ...f, rot } : f)) }));
    void updateFixture(id, { rot }).then((r) => shout(r) && refresh());
  };

  const patchTable = (id: string, patch: Parameters<typeof updateTable>[1]) => {
    setLocal((p) => ({ ...p, tables: p.tables.map((t) => (t.id === id ? { ...t, ...patch } : t)) }));
    void updateTable(id, patch).then((r) => shout(r) && refresh());
  };
  const rotateTable = (id: string, deg: number) => patchTable(id, { rot: normalizeRot(deg) });
  const setTablesOfCombo = (comboId: string, ids: string[]) => {
    setLocal((p) => withComboTables(p, comboId, ids));
    void setComboTables(comboId, ids).then((r) => shout(r) && refresh());
  };

  return (
    <div style={{ display: "grid", gap: 14 }}>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        {local.zones.map((z) => (
          <button
            key={z.id}
            type="button"
            onClick={() => {
              setZoneId(z.id);
              setSelected(null);
            }}
            style={pill(z.id === zone.id)}
          >
            {z.name}
          </button>
        ))}
        <button
          type="button"
          title="Ajouter une zone"
          onClick={async () => {
            const res = await addZone();
            if (shout(res) && "id" in res) setZoneId(res.id as string);
            refresh();
          }}
          style={{ width: 40, height: 40, borderRadius: 999, border: "1px dashed var(--border-strong)", background: "transparent", cursor: "pointer", color: "var(--ink-700)" }}
        >
          +
        </button>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: narrow ? "minmax(0,1fr)" : "minmax(0,1fr) 268px", gap: 14, alignItems: "start" }}>
        <div>
          <PlanCanvas
            zone={zone}
            plan={local}
            tickets={tickets}
            mode="edit"
            selected={selected}
            maxH={520}
            onSelect={setSelected}
            onOpen={() => {}}
            onMove={moveTable}
            onMerge={(a, b) => void mergeTables(a, b).then((r) => shout(r) && refresh())}
            onDetach={(id) => void detachTable(id).then((r) => shout(r) && refresh())}
            onMoveFixture={moveFixture}
            onResizeFixture={resizeFixture}
            onResizeTable={(id, w, h) => patchTable(id, { w, h })}
            onRotateFixture={rotateFixture}
            onRotateTable={rotateTable}
            highlightIds={highlight}
          />
          <p style={{ fontSize: 12.5, color: "var(--text-muted)", margin: "10px 0 0", fontFamily: "var(--font-text)", lineHeight: 1.5 }}>
            Glisse une table pour la déplacer, pose-la sur une autre pour grouper, sors-la du contour pour dégrouper. Tape un objet pour faire apparaître ses
            poignées : celle du haut l&apos;oriente — de biais si ta salle l&apos;est —, celle du coin le redimensionne. Glisse le fond pour naviguer, pince pour
            zoomer. La grille est aimantée à 10 cm, l&apos;orientation à {ROT_STEP}°, et tout s&apos;enregistre au fur et à mesure.
          </p>
        </div>

        <div style={{ display: "grid", gap: 12 }}>
          <Pane>
            <div style={{ display: "flex", gap: 6, marginBottom: 12 }}>
              {([["tables", "Tables"], ["decor", "Décor"], ["groupes", "Groupables"], ["zone", "Zone"]] as const).map(([k, l]) => (
                <button key={k} type="button" onClick={() => setTab(k)} style={segment(tab === k)}>
                  {l}
                </button>
              ))}
            </div>

            {tab === "tables" && (
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(96px,1fr))", gap: 8 }}>
                {SEAT_PRESETS.map((p) => (
                  <button
                    key={p.label}
                    type="button"
                    onClick={async () => {
                      const res = await addTable(zone.id, p, Math.round(zone.width / 2 - p.w / 2), Math.round(zone.height / 2 - p.h / 2));
                      if (shout(res) && "id" in res) setSelected(res.id as string);
                      refresh();
                    }}
                    style={tile}
                  >
                    <span style={preview}>
                      <TablePreview shape={p.shape} seats={p.seats} w={p.w} h={p.h} />
                    </span>
                    <span style={{ fontFamily: "var(--font-text)", fontSize: 12, color: "var(--ink-800)" }}>{p.label}</span>
                  </button>
                ))}
                <p style={{ gridColumn: "1/-1", margin: "4px 0 0", fontFamily: "var(--font-text)", fontSize: 12, color: "var(--text-muted)" }}>
                  La prochaine table s&apos;appellera « {nextTableName(local.tables)} ». Tu peux la renommer une fois posée.
                </p>
              </div>
            )}

            {tab === "decor" && (
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(96px,1fr))", gap: 8 }}>
                {FIXTURE_TYPES.map((type) => {
                  const spec = FIXTURES[type];
                  return (
                    <button
                      key={type}
                      type="button"
                      onClick={async () => {
                        const res = await addFixture(zone.id, type, Math.round(zone.width / 2 - spec.w / 2), Math.round(zone.height / 2 - spec.h / 2), spec.w, spec.h);
                        if (shout(res) && "id" in res) setSelected(res.id as string);
                        refresh();
                      }}
                      style={{ ...tile, color: "var(--ink-800)" }}
                    >
                      <span style={preview}>
                        <FixturePreview type={type} />
                      </span>
                      <span style={{ fontFamily: "var(--font-text)", fontSize: 12 }}>{spec.label}</span>
                    </button>
                  );
                })}
              </div>
            )}

            {tab === "groupes" && <ComboPane plan={local} zoneId={zone.id} setLocal={setLocal} refresh={refresh} onHighlight={setHighlight} />}

            {tab === "zone" && (
              <div>
                <Label>Zone {zone.name}</Label>
                <input
                  value={zone.name}
                  onChange={(e) => {
                    const name = e.target.value;
                    setLocal((p) => ({ ...p, zones: p.zones.map((z) => (z.id === zone.id ? { ...z, name } : z)) }));
                  }}
                  onBlur={(e) => void updateZone(zone.id, { name: e.target.value }).then((r) => shout(r) && refresh())}
                  style={{ ...textInput, marginBottom: 6 }}
                />
                <NumRow label="Largeur (m)" value={zone.width / 10} onChange={(v) => void updateZone(zone.id, { width: Math.max(20, v * 10) }).then((r) => shout(r) && refresh())} />
                <NumRow label="Profondeur (m)" value={zone.height / 10} onChange={(v) => void updateZone(zone.id, { height: Math.max(20, v * 10) }).then((r) => shout(r) && refresh())} />
                <SwitchLine
                  label="Ouverte à la réservation"
                  hint="Fermée : aucune table de cet espace n'est proposée en ligne — la terrasse l'hiver."
                  checked={zone.bookable}
                  onChange={(v) => {
                    setLocal((p) => ({ ...p, zones: p.zones.map((z) => (z.id === zone.id ? { ...z, bookable: v } : z)) }));
                    void updateZone(zone.id, { bookable: v }).then((r) => shout(r) && refresh());
                  }}
                />
                {local.zones.length > 1 && (
                  <button
                    type="button"
                    onClick={async () => {
                      if (!confirm(`Supprimer la zone « ${zone.name} » et ses tables ?`)) return;
                      if (shout(await removeZone(zone.id))) {
                        setZoneId(local.zones.find((z) => z.id !== zone.id)?.id ?? null);
                        refresh();
                      }
                    }}
                    style={{ ...btnDanger, marginTop: 8, width: "100%" }}
                  >
                    Supprimer la zone
                  </button>
                )}
              </div>
            )}
          </Pane>

          {table && (
            <Pane>
              <Label>Table sélectionnée</Label>
              <input
                value={table.name}
                onChange={(e) => {
                  const name = e.target.value;
                  setLocal((p) => ({ ...p, tables: p.tables.map((t) => (t.id === table.id ? { ...t, name } : t)) }));
                }}
                onBlur={(e) => void updateTable(table.id, { name: e.target.value }).then((r) => shout(r) && refresh())}
                style={{ ...textInput, fontFamily: "var(--font-display)", fontSize: 16, textTransform: "uppercase" }}
              />
              <div style={{ display: "flex", gap: 6, margin: "10px 0" }}>
                {(Object.keys(SHAPE_LABELS) as RoomShape[]).map((k) => (
                  <button key={k} type="button" onClick={() => patchTable(table.id, { shape: k })} style={segment(table.shape === k, true)}>
                    {SHAPE_LABELS[k]}
                  </button>
                ))}
              </div>
              <NumRow label="Couverts" value={table.seats} onChange={(v) => patchTable(table.id, { seats: Math.max(1, v) })} />
              <NumRow label="Largeur (cm)" value={table.w * 10} onChange={(v) => patchTable(table.id, { w: Math.max(2, Math.round(v / 10)) })} />
              <NumRow label="Profondeur (cm)" value={table.h * 10} onChange={(v) => patchTable(table.id, { h: Math.max(2, Math.round(v / 10)) })} />
              <RotRow value={table.rot} onChange={(v) => rotateTable(table.id, v)} />
              <SwitchLine
                label="Réservable en ligne"
                hint="Décochée : elle reste au plan, mais n'est jamais proposée aux réservations."
                checked={table.bookable}
                onChange={(v) => patchTable(table.id, { bookable: v })}
              />
              {(() => {
                const c = comboOfTable(local, table.id);
                if (c) {
                  return (
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, fontSize: 13.5, fontFamily: "var(--font-text)", padding: "6px 0" }}>
                      <span>
                        Groupe {c.letter}
                        {c.combo.name ? ` · ${c.combo.name}` : ""} · {c.pos}/{c.size}
                      </span>
                      <button
                        type="button"
                        onClick={() => setTablesOfCombo(c.combo.id, comboTables(local, c.combo.id).map((t) => t.id).filter((id) => id !== table.id))}
                        style={{ ...btnGhost, minHeight: 36, padding: "6px 10px" }}
                      >
                        Retirer
                      </button>
                    </div>
                  );
                }
                const zoneCombos = combosOfZone(local, zone.id);
                if (!zoneCombos.length) return null;
                return (
                  <select
                    value=""
                    onChange={(e) => {
                      const id = e.target.value;
                      if (id) setTablesOfCombo(id, [...comboTables(local, id).map((t) => t.id), table.id]);
                    }}
                    style={{ ...textInput, marginTop: 6, fontSize: 13.5 }}
                  >
                    <option value="">Ajouter à un groupe…</option>
                    {zoneCombos.map((c, i) => (
                      <option key={c.id} value={c.id}>
                        Groupe {comboLetter(i)}
                        {c.name ? ` · ${c.name}` : ""}
                      </option>
                    ))}
                  </select>
                );
              })()}
              <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
                <button type="button" onClick={() => void duplicateTable(table.id).then((r) => shout(r) && refresh())} style={{ ...btnGhost, flex: 1 }}>
                  Dupliquer
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    if (shout(await removeTable(table.id))) {
                      setSelected(null);
                      refresh();
                    }
                  }}
                  style={{ ...btnDanger, flex: 1 }}
                >
                  Supprimer
                </button>
              </div>
              {table.groupId && (
                <button
                  type="button"
                  onClick={() => void detachTable(table.id).then((r) => shout(r) && refresh())}
                  style={{ marginTop: 8, width: "100%", padding: 10, borderRadius: 8, border: "1px dashed var(--tomato-500)", background: "transparent", color: "var(--tomato-600)", cursor: "pointer", fontFamily: "var(--font-text)", fontSize: 13 }}
                >
                  Détacher du groupe
                </button>
              )}
            </Pane>
          )}

          {fixture && (
            <Pane>
              <Label>{FIXTURES[fixture.type].label}</Label>
              <p style={{ fontSize: 12.5, color: "var(--text-muted)", fontFamily: "var(--font-text)", lineHeight: 1.5, margin: "0 0 8px" }}>
                Déplace-le au doigt sur le plan, oriente-le par la poignée du haut, redimensionne-le par celle du coin.
              </p>
              <NumRow label="Largeur (cm)" value={fixture.w * 10} onChange={(v) => resizeFixture(fixture.id, Math.max(2, Math.round(v / 10)), fixture.h)} />
              <NumRow label="Profondeur (cm)" value={fixture.h * 10} onChange={(v) => resizeFixture(fixture.id, fixture.w, Math.max(2, Math.round(v / 10)))} />
              <RotRow value={fixture.rot} onChange={(v) => rotateFixture(fixture.id, v)} />
              <button
                type="button"
                onClick={async () => {
                  if (shout(await removeFixture(fixture.id))) {
                    setSelected(null);
                    refresh();
                  }
                }}
                style={{ ...btnDanger, marginTop: 10, width: "100%" }}
              >
                Supprimer
              </button>
            </Pane>
          )}
        </div>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */

function Pane({ children }: { children: React.ReactNode }) {
  return <div style={{ background: "var(--cream-50)", border: "1px solid var(--border-hair)", borderRadius: 14, padding: 14 }}>{children}</div>;
}

function Label({ children }: { children: React.ReactNode }) {
  return <div style={{ fontFamily: "var(--font-display)", textTransform: "uppercase", letterSpacing: ".09em", fontSize: 11, color: "var(--stone-500)", margin: "0 0 8px" }}>{children}</div>;
}

/** Un interrupteur et sa phrase d'explication, dans la colonne de droite. */
function SwitchLine({ label, hint, checked, onChange }: { label: string; hint: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <div style={{ padding: "8px 0 2px" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, fontSize: 13.5, fontFamily: "var(--font-text)", minHeight: 32 }}>
        {label}
        <Switch checked={checked} onChange={onChange} />
      </div>
      <p style={{ fontSize: 12, color: "var(--text-muted)", fontFamily: "var(--font-text)", lineHeight: 1.5, margin: "2px 0 0" }}>{hint}</p>
    </div>
  );
}

function NumRow({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  const [draft, setDraft] = React.useState(String(value));
  React.useEffect(() => setDraft(String(value)), [value]);
  return (
    <label style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, fontSize: 13.5, fontFamily: "var(--font-text)", padding: "5px 0" }}>
      {label}
      <input
        type="number"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => {
          const n = Number(draft);
          if (Number.isFinite(n) && n !== value) onChange(n);
          else setDraft(String(value));
        }}
        style={{ width: 78, minHeight: 40, padding: "7px 9px", borderRadius: 8, border: "1px solid var(--border-strong)", font: "inherit", textAlign: "right" }}
      />
    </label>
  );
}

/**
 * L'orientation au clavier comme au doigt. Deux boutons d'un quart de pas
 * chacun, et le retour à zéro : redresser un objet qu'on a fait tourner par
 * erreur ne doit pas demander de compter les crans à l'envers.
 */
function RotRow({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  return (
    <div style={{ padding: "8px 0 2px" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: 13.5, fontFamily: "var(--font-text)", marginBottom: 6 }}>
        Orientation
        <span style={{ fontVariantNumeric: "tabular-nums", color: "var(--text-muted)" }}>{value}°</span>
      </div>
      <div style={{ display: "flex", gap: 6 }}>
        <button type="button" title={`Tourner de ${ROT_STEP}° à gauche`} onClick={() => onChange(value - ROT_STEP)} style={{ ...btnGhost, flex: 1, display: "grid", placeItems: "center" }}>
          <RotateCcw size={15} />
        </button>
        <button type="button" title={`Tourner de ${ROT_STEP}° à droite`} onClick={() => onChange(value + ROT_STEP)} style={{ ...btnGhost, flex: 1, display: "grid", placeItems: "center" }}>
          <RotateCw size={15} />
        </button>
        <button type="button" onClick={() => onChange(0)} disabled={value === 0} style={{ ...btnGhost, flex: 2, color: value === 0 ? "var(--stone-400)" : "var(--ink-800)", cursor: value === 0 ? "default" : "pointer" }}>
          Redresser
        </button>
      </div>
    </div>
  );
}

const preview: React.CSSProperties = {
  width: 44,
  height: 34,
  display: "grid",
  placeItems: "center",
  overflow: "hidden",
};

const pill = (on: boolean): React.CSSProperties => ({
  minHeight: 40,
  padding: "0 15px",
  borderRadius: 999,
  border: `1px solid ${on ? "var(--ink-900)" : "var(--border-hair)"}`,
  background: on ? "var(--ink-900)" : "transparent",
  color: on ? "var(--cream-50)" : "var(--ink-800)",
  fontFamily: "var(--font-display)",
  textTransform: "uppercase",
  letterSpacing: ".05em",
  fontSize: 12.5,
  cursor: "pointer",
});

const segment = (on: boolean, outlined = false): React.CSSProperties => ({
  flex: 1,
  minHeight: 44,
  padding: "10px 6px",
  borderRadius: 8,
  border: outlined ? `1px solid ${on ? "var(--ink-900)" : "var(--border-hair)"}` : "none",
  background: outlined ? (on ? "var(--ink-900)" : "#fff") : on ? "var(--cream-200)" : "transparent",
  color: outlined && on ? "var(--cream-50)" : "var(--ink-800)",
  fontFamily: outlined ? "var(--font-text)" : "var(--font-display)",
  textTransform: outlined ? "none" : "uppercase",
  letterSpacing: outlined ? 0 : ".05em",
  fontSize: outlined ? 12 : 11.5,
  cursor: "pointer",
});

const tile: React.CSSProperties = {
  minHeight: 68,
  padding: "12px 6px",
  borderRadius: 10,
  border: "1px solid var(--border-hair)",
  background: "#fff",
  cursor: "pointer",
  display: "grid",
  justifyItems: "center",
  alignContent: "center",
  gap: 6,
};

const textInput: React.CSSProperties = {
  width: "100%",
  boxSizing: "border-box",
  minHeight: 44,
  padding: "10px",
  borderRadius: 8,
  border: "1px solid var(--border-strong)",
  font: "inherit",
};

const btnGhost: React.CSSProperties = {
  minHeight: 44,
  padding: 10,
  borderRadius: 8,
  border: "1px solid var(--border-hair)",
  background: "#fff",
  cursor: "pointer",
  fontFamily: "var(--font-text)",
  fontSize: 13,
};

const btnDanger: React.CSSProperties = {
  minHeight: 44,
  padding: 10,
  borderRadius: 8,
  border: "1px solid var(--tomato-100)",
  background: "var(--tomato-50)",
  color: "var(--tomato-700)",
  cursor: "pointer",
  fontFamily: "var(--font-text)",
  fontSize: 13,
};

const btnPrimary: React.CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  gap: 8,
  minHeight: 48,
  padding: "0 20px",
  borderRadius: 999,
  border: "none",
  background: "var(--tomato-500)",
  color: "#fff",
  cursor: "pointer",
  fontFamily: "var(--font-display)",
  textTransform: "uppercase",
  letterSpacing: ".05em",
  fontSize: 13,
};
