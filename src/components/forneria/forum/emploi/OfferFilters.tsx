"use client";
/**
 * Forneria — les filtres de la liste d'offres : pastilles par contrat, select
 * de département, compteur « N offres », « Réinitialiser ». Aucune requête :
 * les cartes sont déjà là (data-contract, data-dep), on les masque.
 */
import * as React from "react";
import { JOB_CONTRACTS, departmentByCode } from "@/lib/forneria/forum-jobs-content";

export type OfferFilterItem = { contract: string; dep: string };

const pill = (active: boolean): React.CSSProperties => ({
  display: "inline-flex",
  alignItems: "center",
  padding: "7px 13px",
  borderRadius: "var(--radius-pill)",
  border: `1px solid ${active ? "var(--tomato-500)" : "var(--border-hair)"}`,
  background: active ? "var(--tomato-500)" : "var(--surface-card)",
  color: active ? "var(--cream-50)" : "var(--ink-800)",
  fontFamily: "var(--font-text)",
  fontSize: 13.5,
  fontWeight: 600,
  cursor: "pointer",
  whiteSpace: "nowrap",
  flex: "none",
  transition: "background var(--dur-fast) var(--ease-out), color var(--dur-fast) var(--ease-out)",
});

export function OfferFilters({
  items,
  departments,
}: {
  items: OfferFilterItem[];
  /** Les départements proposés dans le select ; vide → pas de select. */
  departments: { code: string; count: number }[];
}) {
  const [contract, setContract] = React.useState<string>("");
  const [dep, setDep] = React.useState<string>("");

  const contracts = React.useMemo(() => {
    const present = new Set(items.map((i) => i.contract));
    return JOB_CONTRACTS.filter((c) => present.has(c.value));
  }, [items]);

  const count = React.useMemo(
    () => items.filter((i) => (!contract || i.contract === contract) && (!dep || i.dep === dep)).length,
    [items, contract, dep],
  );

  React.useEffect(() => {
    const cards = document.querySelectorAll<HTMLElement>("[data-jobs-card]");
    cards.forEach((el) => {
      const okContract = !contract || el.dataset.contract === contract;
      const okDep = !dep || el.dataset.dep === dep;
      el.hidden = !(okContract && okDep);
    });
  }, [contract, dep]);

  const active = !!contract || !!dep;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div className="jobs-filters">
        <button type="button" style={pill(!contract)} aria-pressed={!contract} onClick={() => setContract("")}>
          Tous
        </button>
        {contracts.map((c) => (
          <button
            key={c.value}
            type="button"
            style={pill(contract === c.value)}
            aria-pressed={contract === c.value}
            onClick={() => setContract((cur) => (cur === c.value ? "" : c.value))}
          >
            {c.label}
          </button>
        ))}
        {departments.length > 1 ? (
          <label style={{ display: "inline-flex", alignItems: "center", gap: 8, marginLeft: "auto" }}>
            <span className="sr-only">Département</span>
            <select
              value={dep}
              onChange={(e) => setDep(e.target.value)}
              style={{
                appearance: "none",
                WebkitAppearance: "none",
                padding: "8px 34px 8px 13px",
                borderRadius: "var(--radius-pill)",
                border: "1px solid var(--border-hair)",
                background:
                  "var(--surface-card) url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%23756b59' stroke-width='2.5' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M6 9l6 6 6-6'/%3E%3C/svg%3E\") no-repeat right 12px center",
                fontFamily: "var(--font-text)",
                fontSize: 13.5,
                fontWeight: 600,
                color: "var(--ink-800)",
                cursor: "pointer",
                maxWidth: "100%",
              }}
            >
              <option value="">Tous les départements</option>
              {departments.map((d) => {
                const info = departmentByCode(d.code);
                return (
                  <option key={d.code} value={d.code}>
                    {info ? `${info.name} (${info.code})` : d.code} · {d.count}
                  </option>
                );
              })}
            </select>
          </label>
        ) : null}
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 14, fontFamily: "var(--font-text)", fontSize: 13.5, color: "var(--text-muted)" }}>
        <span aria-live="polite" style={{ fontVariantNumeric: "tabular-nums" }}>
          {count} offre{count > 1 ? "s" : ""}
        </span>
        {active ? (
          <button
            type="button"
            onClick={() => {
              setContract("");
              setDep("");
            }}
            style={{ background: "none", border: 0, padding: 0, color: "var(--tomato-600)", fontWeight: 600, cursor: "pointer", fontFamily: "inherit", fontSize: "inherit" }}
          >
            Réinitialiser
          </button>
        ) : null}
      </div>
      {active && count === 0 ? (
        <p style={{ margin: 0, padding: "18px 0 4px", fontFamily: "var(--font-text)", fontSize: 15, color: "var(--text-muted)" }}>
          Aucune offre ne correspond à ces filtres. Élargis la recherche ou reviens dans quelques jours.
        </p>
      ) : null}
    </div>
  );
}
