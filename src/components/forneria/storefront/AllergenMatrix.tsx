/**
 * Le tableau des 14 allergènes, plat par plat — le format que les clients
 * connaissent des affichages en salle : une ligne par plat, une colonne par
 * allergène numérotée comme l'annexe II du règlement INCO, un point là où il
 * est présent. Un plat jamais relu par le pizzaiolo ne montre rien de
 * deviné : « sur demande ».
 *
 * Sans hook : rendu côté serveur par la page « Allergènes & informations ».
 * Sur mobile, le conteneur défile horizontalement (.forn-scroll-x) et la
 * colonne des plats reste collée à gauche.
 */
import * as React from "react";
import { ALLERGENS, itemAllergensForDisplay } from "@/lib/forneria/allergens";
import type { MenuItem } from "@/lib/forneria/types";

export type AllergenMatrixGroup = { label: string; items: MenuItem[] };

const srOnly: React.CSSProperties = { position: "absolute", width: 1, height: 1, overflow: "hidden", clip: "rect(0 0 0 0)", whiteSpace: "nowrap" };
const cell: React.CSSProperties = { textAlign: "center", padding: "10px 4px", borderTop: "1px solid var(--border-hair)", fontFamily: "var(--font-text)", fontSize: 14 };
const headCell: React.CSSProperties = { padding: "12px 4px 10px", verticalAlign: "bottom", fontWeight: 400 };
const stickyCol: React.CSSProperties = {
  position: "sticky",
  left: 0,
  zIndex: 1,
  background: "var(--surface-card)",
  boxShadow: "2px 0 0 var(--border-hair)",
  textAlign: "left",
  minWidth: 180,
  padding: "10px 14px",
};

export function AllergenMatrix({ groups }: { groups: AllergenMatrixGroup[] }) {
  return (
    <div>
      <div className="forn-scroll-x" style={{ border: "1px solid var(--border-hair)", borderRadius: "var(--radius-md)", background: "var(--surface-card)" }}>
        <table style={{ borderCollapse: "separate", borderSpacing: 0, width: "100%", minWidth: 760 }}>
          <caption style={srOnly}>Allergènes présents dans chaque plat, selon les 14 catégories du règlement européen</caption>
          <thead>
            <tr>
              <th scope="col" style={{ ...stickyCol, ...headCell, padding: "12px 14px 10px", fontFamily: "var(--font-text)", fontSize: 12, color: "var(--text-subtle)", textTransform: "uppercase", letterSpacing: "0.06em" }}>
                Plat
              </th>
              {ALLERGENS.map((a) => (
                <th key={a.key} scope="col" title={a.label} aria-label={a.label} style={{ ...headCell, minWidth: 42 }}>
                  <span style={{ display: "block", fontFamily: "var(--font-display)", fontSize: 13, color: "var(--ink-900)" }}>{a.no}</span>
                  <span style={{ display: "block", fontFamily: "var(--font-text)", fontSize: 11, color: "var(--text-subtle)" }}>{a.abbr}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {groups.map((g) => (
              <React.Fragment key={g.label}>
                <tr>
                  <th
                    scope="rowgroup"
                    colSpan={ALLERGENS.length + 1}
                    style={{ textAlign: "left", padding: "12px 14px 6px", background: "var(--cream-100)", borderTop: "1px solid var(--border-hair)", fontFamily: "var(--font-display)", textTransform: "uppercase", letterSpacing: "0.06em", fontSize: 12, fontWeight: 600, color: "var(--text-subtle)" }}
                  >
                    {g.label}
                  </th>
                </tr>
                {g.items.map((m) => {
                  const keys = itemAllergensForDisplay(m);
                  return (
                    <tr key={m.id}>
                      <th scope="row" style={{ ...stickyCol, ...cell, textAlign: "left", padding: "10px 14px", fontFamily: "var(--font-display)", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.01em", color: "var(--ink-900)" }}>
                        {m.name}
                      </th>
                      {keys === null ? (
                        <td colSpan={ALLERGENS.length} style={{ ...cell, textAlign: "left", padding: "10px 14px", fontStyle: "italic", fontSize: 13, color: "var(--text-subtle)" }}>
                          Allergènes sur demande — liste en cours de vérification
                        </td>
                      ) : (
                        ALLERGENS.map((a) => (
                          <td key={a.key} style={cell}>
                            {keys.includes(a.key) ? (
                              <span role="img" aria-label={a.label} style={{ color: "var(--tomato-600)" }}>
                                ●
                              </span>
                            ) : null}
                          </td>
                        ))
                      )}
                    </tr>
                  );
                })}
              </React.Fragment>
            ))}
          </tbody>
        </table>
      </div>
      <p style={{ margin: "12px 0 0", fontFamily: "var(--font-text)", fontSize: 12.5, lineHeight: 1.6, color: "var(--text-subtle)" }}>
        {ALLERGENS.map((a, i) => (
          <span key={a.key}>
            {i > 0 && " · "}
            <strong style={{ fontWeight: 600, color: "var(--ink-800)" }}>{a.no}</strong> {a.label}
          </span>
        ))}
      </p>
    </div>
  );
}
