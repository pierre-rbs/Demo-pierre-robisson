"use client";
/**
 * Forneria — panneau d'analyse SEO live de l'éditeur d'articles : les 7
 * critères de blogSeoAnalysis, cochés au fil de la frappe, avec un score
 * global. Purement indicatif — rien ne bloque la publication.
 */
import * as React from "react";
import { Check, X } from "lucide-react";
import { Card } from "../../ui";
import { blogSeoAnalysis, type BlogSeoInput } from "@/lib/forneria/blog-content";

export function BlogSeoPanel({ input }: { input: BlogSeoInput }) {
  const { criteria, score } = blogSeoAnalysis(input);
  const color = score >= 80 ? "var(--basil-500)" : score >= 50 ? "var(--amber-400)" : "var(--tomato-500)";
  const label = score >= 80 ? "Excellent" : score >= 50 ? "Correct" : "À améliorer";

  return (
    <Card padding="sm">
      <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 10 }}>
        <span style={{ fontFamily: "var(--font-display)", textTransform: "uppercase", fontSize: 13.5, fontWeight: 700, color: "var(--ink-900)" }}>
          Analyse SEO
        </span>
        <span style={{ fontFamily: "var(--font-text)", fontSize: 13, fontWeight: 700, color }}>
          {score} % · {label}
        </span>
      </div>
      <div style={{ height: 6, borderRadius: 999, background: "var(--cream-200)", margin: "10px 0 14px", overflow: "hidden" }}>
        <div style={{ height: "100%", width: `${score}%`, background: color, borderRadius: 999, transition: "width var(--dur-base) var(--ease-out), background var(--dur-base) var(--ease-out)" }} />
      </div>
      <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 8 }}>
        {criteria.map((c) => (
          <li key={c.id} style={{ display: "flex", alignItems: "flex-start", gap: 8 }}>
            <span
              style={{
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                width: 16,
                height: 16,
                borderRadius: "50%",
                flexShrink: 0,
                marginTop: 1,
                background: c.ok ? "var(--basil-50)" : "var(--cream-200)",
                color: c.ok ? "var(--basil-600)" : "var(--text-muted)",
              }}
            >
              {c.ok ? <Check size={11} /> : <X size={11} />}
            </span>
            <span style={{ fontFamily: "var(--font-text)", fontSize: 12.5, color: c.ok ? "var(--ink-800)" : "var(--text-muted)", lineHeight: 1.4 }}>
              {c.label}
              <span style={{ color: "var(--text-muted)" }}> — {c.detail}</span>
            </span>
          </li>
        ))}
      </ul>
    </Card>
  );
}
