/**
 * Forneria — les départements qui ont au moins une offre ouverte, en pastilles
 * « Rhône (69) · 3 ». Sur la page d'un département, la pastille active est
 * marquée et une première pastille ramène à toute la France.
 */
import Link from "next/link";
import { departmentByCode, departmentPath, jobsPath } from "@/lib/forneria/forum-jobs-content";

const pill = (active: boolean): React.CSSProperties => ({
  display: "inline-flex",
  alignItems: "center",
  gap: 6,
  padding: "7px 13px",
  borderRadius: "var(--radius-pill)",
  border: `1px solid ${active ? "var(--ink-900)" : "var(--border-hair)"}`,
  background: active ? "var(--ink-900)" : "var(--surface-card)",
  color: active ? "var(--cream-50)" : "var(--ink-800)",
  fontFamily: "var(--font-text)",
  fontSize: 13.5,
  fontWeight: 600,
  whiteSpace: "nowrap",
  textDecoration: "none",
  flex: "none",
});

export function DepartmentNav({ departments, active }: { departments: { code: string; count: number }[]; active?: string | null }) {
  if (!departments.length) return null;
  return (
    <nav aria-label="Offres par département" className="jobs-deps">
      {active ? (
        <Link href={jobsPath()} style={pill(false)}>
          Toute la France
        </Link>
      ) : null}
      {departments.map(({ code, count }) => {
        const dep = departmentByCode(code);
        if (!dep) return null;
        const isActive = active === code;
        return (
          <Link key={code} href={departmentPath(dep.slug)} style={pill(isActive)} aria-current={isActive ? "page" : undefined}>
            {dep.name} ({dep.code})
            <span style={{ opacity: 0.6, fontWeight: 500, fontVariantNumeric: "tabular-nums" }}>· {count}</span>
          </Link>
        );
      })}
    </nav>
  );
}
