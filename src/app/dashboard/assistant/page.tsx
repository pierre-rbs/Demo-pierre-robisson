import Link from "next/link";
import { redirect } from "next/navigation";
import { Card } from "@/components/forneria/ui";
import { AssistantText } from "@/components/forneria/dashboard/assistant/AssistantText";
import { isPlatformAdmin } from "@/lib/forneria/platform-admin";
import { assistantOverview, assistantTranscript } from "@/lib/forneria/assistant/admin";
import { monthlyCapEur } from "@/lib/forneria/assistant/quota";
import type { AssistantCard } from "@/lib/forneria/assistant/types";

/**
 * Suivi de l'assistant des pizzaiolos — admin plateforme uniquement (le lien
 * NAV est masqué pour les tenants ; ce garde serveur fait foi). Ce que les
 * pizzaiolos demandent, ce qu'ils valident, ce que ça coûte, les 👎.
 */
export const dynamic = "force-dynamic";

const euros = (n: number, digits = 2) => `${n.toLocaleString("fr-FR", { minimumFractionDigits: digits, maximumFractionDigits: digits })} €`;
const when = (iso: string) => new Date(iso).toLocaleString("fr-FR", { timeZone: "Europe/Paris", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const STATUS: Record<AssistantCard["status"], string> = {
  pending: "en attente",
  executing: "en cours",
  done: "validée",
  failed: "échec",
  cancelled: "annulée",
  expired: "expirée",
  superseded: "remplacée",
};

const muted = { fontFamily: "var(--font-text)", fontSize: 13, color: "var(--text-muted)" } as const;
const h2 = { margin: "0 0 12px", fontFamily: "var(--font-display)", textTransform: "uppercase" as const, fontSize: 18, color: "var(--ink-900)" };
const cell = { padding: "8px 10px", borderBottom: "1px solid var(--border-hair)", fontFamily: "var(--font-text)", fontSize: 13.5, verticalAlign: "top" as const };

export default async function AssistantAdminPage({ searchParams }: { searchParams: Promise<{ c?: string }> }) {
  if (!(await isPlatformAdmin())) redirect("/dashboard");
  const { c } = await searchParams;

  if (c) {
    const t = await assistantTranscript(c);
    if (!t) redirect("/dashboard/assistant");
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 16, maxWidth: 820 }}>
        <Link href="/dashboard/assistant" style={{ ...muted, color: "var(--ink-900)", fontWeight: 600 }}>
          ← Toutes les conversations
        </Link>
        <h2 style={h2}>
          {t.pizzeriaName} — {when(t.createdAt)}
        </h2>
        {t.turns.map((turn) => (
          <Card key={turn.id} padding="md">
            <div style={{ ...muted, marginBottom: 6 }}>
              {when(turn.createdAt)} · {turn.costEur == null ? "coût inconnu" : euros(turn.costEur, 3)} · {turn.status}
              {turn.feedback === -1 ? " · 👎" : turn.feedback === 1 ? " · 👍" : ""}
            </div>
            <div style={{ fontFamily: "var(--font-text)", fontSize: 14.5, fontWeight: 600, color: "var(--ink-900)", marginBottom: 8, whiteSpace: "pre-wrap" }}>
              {turn.userText}
              {turn.photos.length ? ` (${turn.photos.map((p) => `Photo ${p.n}`).join(", ")})` : ""}
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {turn.display.map((block, i) => {
                if (block.type === "text") return <AssistantText key={i} text={block.text} />;
                if (block.type === "nav") return <div key={i} style={muted}>→ bouton « Y aller » : {block.label}</div>;
                const card = t.cards[block.actionId];
                if (!card) return null;
                return (
                  <div key={i} style={{ border: "1px solid var(--border-strong)", borderRadius: "var(--radius-sm)", padding: "8px 10px" }}>
                    <div style={{ fontFamily: "var(--font-text)", fontSize: 13.5, fontWeight: 700 }}>
                      Carte « {card.title} » — {STATUS[card.status]}
                    </div>
                    {card.lines.map((l, j) => (
                      <div key={j} style={muted}>
                        {l.label} : {l.before ? `${l.before} → ` : ""}
                        {l.after}
                      </div>
                    ))}
                    {card.resultMessage && <div style={muted}>{card.resultMessage}</div>}
                  </div>
                );
              })}
              {turn.error && <div style={{ ...muted, color: "var(--tomato-600)" }}>{turn.error}</div>}
            </div>
          </Card>
        ))}
      </div>
    );
  }

  const o = await assistantOverview();
  const cap = monthlyCapEur();
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      <Card padding="lg">
        <h2 style={h2}>Ce mois-ci</h2>
        <div style={{ display: "flex", gap: 28, flexWrap: "wrap", fontFamily: "var(--font-text)" }}>
          {[
            [euros(o.month.costEur), "dépensés"],
            [String(o.month.turns), "messages"],
            [String(o.month.cardsDone), "cartes validées"],
            [String(o.month.negative), "réponses 👎"],
          ].map(([v, l]) => (
            <div key={l}>
              <div style={{ fontFamily: "var(--font-display)", fontSize: 26, color: "var(--ink-900)" }}>{v}</div>
              <div style={muted}>{l}</div>
            </div>
          ))}
        </div>
        <p style={{ ...muted, margin: "12px 0 0" }}>Plafond par établissement : {euros(cap)} par mois (ASSISTANT_MONTHLY_CAP_EUR). Les tours d&apos;admin sont comptés ici mais hors plafond.</p>
      </Card>

      {o.byPizzeria.length > 0 && (
        <Card padding="lg">
          <h2 style={h2}>Par établissement (ce mois)</h2>
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <tbody>
              {o.byPizzeria.map((p) => (
                <tr key={p.pizzeriaId}>
                  <td style={cell}>{p.name}</td>
                  <td style={cell}>{p.turns} messages</td>
                  <td style={cell}>
                    {euros(p.costEur)} {p.costEur >= cap ? "· plafond atteint" : ""}
                  </td>
                  <td style={cell}>{p.negative ? `${p.negative} 👎` : ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      <Card padding="lg">
        <h2 style={h2}>Conversations des 30 derniers jours</h2>
        {!o.conversations.length ? (
          <p style={muted}>Aucune conversation pour l&apos;instant.</p>
        ) : (
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <tbody>
              {o.conversations.map((conv) => (
                <tr key={conv.id}>
                  <td style={{ ...cell, whiteSpace: "nowrap" }}>{when(conv.lastAt)}</td>
                  <td style={cell}>{conv.pizzeriaName}</td>
                  <td style={cell}>
                    <Link href={`/dashboard/assistant?c=${conv.id}`} style={{ color: "var(--ink-900)", fontWeight: 600 }}>
                      « {conv.firstMessage.length > 90 ? `${conv.firstMessage.slice(0, 89)}…` : conv.firstMessage} »
                    </Link>
                    <div style={muted}>
                      {conv.turns} message{conv.turns > 1 ? "s" : ""} · cartes : {conv.cardsDone} validée{conv.cardsDone > 1 ? "s" : ""}, {conv.cardsCancelled} annulée{conv.cardsCancelled > 1 ? "s" : ""}
                      {conv.cardsFailed ? `, ${conv.cardsFailed} en échec` : ""}
                      {conv.negative ? ` · ${conv.negative} 👎` : ""}
                    </div>
                  </td>
                  <td style={{ ...cell, whiteSpace: "nowrap" }}>{euros(conv.costEur, 3)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </div>
  );
}
