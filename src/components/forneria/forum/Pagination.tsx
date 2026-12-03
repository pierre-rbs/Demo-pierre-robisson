/**
 * Forneria — la pagination des listes du forum : précédent / suivant, la
 * page 1, la dernière, et une fenêtre autour de la page courante. Les liens
 * portent rel="prev" / rel="next" pour les robots.
 */
import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";

function window(current: number, total: number): (number | "…")[] {
  const pages = new Set<number>([1, total, current - 1, current, current + 1]);
  const sorted = [...pages].filter((p) => p >= 1 && p <= total).sort((a, b) => a - b);
  const out: (number | "…")[] = [];
  let prev = 0;
  for (const p of sorted) {
    if (prev && p - prev > 1) out.push("…");
    out.push(p);
    prev = p;
  }
  return out;
}

const cell: React.CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  minWidth: 36,
  height: 36,
  padding: "0 10px",
  borderRadius: "var(--radius-sm)",
  border: "1px solid var(--stone-300)",
  fontFamily: "var(--font-text)",
  fontSize: 14,
  fontWeight: 600,
  color: "var(--ink-800)",
  textDecoration: "none",
  background: "var(--surface-card)",
  fontVariantNumeric: "tabular-nums",
};

export function Pagination({
  current,
  total,
  hrefFor,
}: {
  current: number;
  total: number;
  hrefFor: (page: number) => string;
}) {
  if (total <= 1) return null;
  return (
    <nav aria-label="Pagination" className="forum-pagination" style={{ display: "flex", justifyContent: "center", gap: 6, flexWrap: "wrap", marginTop: 20 }}>
      {current > 1 ? (
        <Link href={hrefFor(current - 1)} rel="prev" aria-label="Page précédente" style={cell}>
          <ChevronLeft size={16} aria-hidden />
        </Link>
      ) : (
        <span style={{ ...cell, opacity: 0.4 }} aria-hidden>
          <ChevronLeft size={16} />
        </span>
      )}
      {window(current, total).map((p, i) =>
        p === "…" ? (
          <span key={`gap-${i}`} style={{ ...cell, border: "none", background: "transparent", color: "var(--stone-500)" }} aria-hidden>
            …
          </span>
        ) : (
          <Link
            key={p}
            href={hrefFor(p)}
            aria-current={p === current ? "page" : undefined}
            aria-label={`Page ${p}`}
            style={cell}
          >
            {p}
          </Link>
        ),
      )}
      {current < total ? (
        <Link href={hrefFor(current + 1)} rel="next" aria-label="Page suivante" style={cell}>
          <ChevronRight size={16} aria-hidden />
        </Link>
      ) : (
        <span style={{ ...cell, opacity: 0.4 }} aria-hidden>
          <ChevronRight size={16} />
        </span>
      )}
    </nav>
  );
}
