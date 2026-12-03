import Link from "next/link";
import { requireSection } from "@/lib/forneria/section-gate";
import { ArrowRight, Euro, Receipt, ShoppingBag, Star } from "lucide-react";
import { Avatar, Badge, Card } from "@/components/forneria/ui";
import { StatsTrend } from "@/components/forneria/dashboard/StatsTrend";
import { GrowthChecklistCard, UpsellStatsCard } from "@/components/forneria/dashboard/UpsellBoard";
import { getOrdersForInsights } from "@/lib/forneria/queries";
import { aggregateCustomers, monthlyRevenue, revenueByWeekday, weeklyRevenue } from "@/lib/forneria/customers";
import { upsellStats } from "@/lib/forneria/upsell";
import { fmtPrice } from "@/lib/forneria/format";

const DOW_LABEL = ["Dim", "Lun", "Mar", "Mer", "Jeu", "Ven", "Sam"];

function Stat({ icon, label, value, delta, tone }: { icon: React.ReactNode; label: string; value: string; delta?: string; tone?: "basil" | "amber" }) {
  return (
    <Card padding="md">
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <span style={{ width: 38, height: 38, borderRadius: "var(--radius-sm)", display: "inline-flex", alignItems: "center", justifyContent: "center", background: "var(--cream-200)", color: "var(--ink-800)" }}>{icon}</span>
        {delta && (
          <Badge tone={tone} dot>
            {delta}
          </Badge>
        )}
      </div>
      <div style={{ fontFamily: "var(--font-display)", fontWeight: 700, fontSize: 32, color: "var(--ink-900)", marginTop: 14, lineHeight: 1 }}>{value}</div>
      <div style={{ fontFamily: "var(--font-text)", fontSize: 13.5, color: "var(--text-muted)", marginTop: 4 }}>{label}</div>
    </Card>
  );
}

export default async function DashStatsPage() {
  const { config } = await requireSection("stats");
  // Historique complet (getOrders s'arrête aux 200 dernières) : toutes les
  // cartes de la page portent sur la vie entière de la boutique.
  const allOrders = await getOrdersForInsights(config.id);
  const orders = allOrders.filter((o) => o.status !== "annulee");

  const now = Date.now();
  const week: { d: string; v: number }[] = [];
  for (let i = 6; i >= 0; i--) {
    const date = new Date(now - i * 86400000);
    const dayStart = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
    const dayEnd = dayStart + 86400000;
    const v = orders
      .filter((o) => {
        const t = new Date(o.created_at).getTime();
        return t >= dayStart && t < dayEnd;
      })
      .reduce((s, o) => s + o.total, 0);
    week.push({ d: DOW_LABEL[date.getDay()], v: Math.round(v) });
  }
  const max = Math.max(1, ...week.map((w) => w.v));

  const revenue = orders.reduce((s, o) => s + o.total, 0);
  const count = orders.length;
  const avg = count ? revenue / count : 0;

  // top items
  const tally = new Map<string, number>();
  orders.forEach((o) => (o.items || []).forEach((it) => tally.set(it.name, (tally.get(it.name) || 0) + it.qty)));
  const top = [...tally.entries()].map(([name, n]) => ({ name, n })).sort((a, b) => b.n - a.n).slice(0, 5);
  const topMax = Math.max(1, ...top.map((t) => t.n));
  const TOP_TONES = ["var(--tomato-500)", "var(--tomato-400)", "var(--amber-400)", "var(--basil-500)", "var(--stone-400)"];

  // mode split
  const modeCount: Record<string, number> = { emporter: 0, livraison: 0, salle: 0 };
  orders.forEach((o) => (modeCount[o.mode] = (modeCount[o.mode] || 0) + 1));
  const SPLIT = [
    { label: "À emporter", n: modeCount.emporter, color: "var(--tomato-500)" },
    { label: "Livraison", n: modeCount.livraison, color: "var(--amber-400)" },
    { label: "Sur place", n: modeCount.salle, color: "var(--basil-500)" },
  ];
  const splitTotal = Math.max(1, SPLIT.reduce((s, x) => s + x.n, 0));
  let acc = 0;
  const stops = SPLIT.map((s) => {
    const from = (acc / splitTotal) * 100;
    acc += s.n;
    const to = (acc / splitTotal) * 100;
    return `${s.color} ${from}% ${to}%`;
  }).join(", ");

  // Clientèle et saisonnalité (annulées déjà exclues par les helpers).
  const weekday = revenueByWeekday(orders, config.timezone || "Europe/Paris");
  const weekdayMax = Math.max(1, ...weekday.map((w) => w.avg));
  const weeks = weeklyRevenue(orders, 8);
  const months = monthlyRevenue(orders, 6);
  const topClients = aggregateCustomers(allOrders).slice(0, 5);
  const upsell = upsellStats(allOrders);

  return (
    <div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 16, marginBottom: 26 }}>
        <Stat icon={<Euro size={19} />} label="Chiffre total" value={fmtPrice(revenue)} delta="à jour" tone="basil" />
        <Stat icon={<Receipt size={19} />} label="Commandes" value={String(count)} tone="basil" />
        <Stat icon={<ShoppingBag size={19} />} label="Panier moyen" value={fmtPrice(avg)} />
        <Stat
          icon={<Star size={19} />}
          label="Note moyenne"
          value={config.rating != null ? config.rating.toLocaleString("fr-FR", { minimumFractionDigits: 1, maximumFractionDigits: 1 }) : "—"}
          delta={config.ratingCount ? `${config.ratingCount} avis` : undefined}
          tone="amber"
        />
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,320px),1fr))", gap: 20 }}>
        <Card padding="lg" style={{ gridColumn: "1 / -1" }}>
          <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", marginBottom: 22 }}>
            <h3 style={{ margin: 0, fontFamily: "var(--font-display)", textTransform: "uppercase", fontSize: 18, color: "var(--ink-900)" }}>Ventes des 7 derniers jours</h3>
            <span style={{ fontFamily: "var(--font-text)", fontSize: 13, color: "var(--text-muted)" }}>en €</span>
          </div>
          <div style={{ display: "flex", alignItems: "flex-end", gap: "clamp(8px,2vw,22px)", height: 200 }}>
            {week.map((w, i) => (
              <div key={i} style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", gap: 8, height: "100%", justifyContent: "flex-end" }}>
                <span style={{ fontFamily: "var(--font-display)", fontSize: 13, color: "var(--ink-800)", fontVariantNumeric: "tabular-nums" }}>{w.v ? w.v : "—"}</span>
                <div style={{ width: "100%", maxWidth: 54, height: `${(w.v / max) * 100}%`, minHeight: w.v ? 4 : 0, borderRadius: "8px 8px 0 0", background: w.v === max && w.v > 0 ? "var(--tomato-500)" : "var(--amber-400)" }} />
                <span style={{ fontFamily: "var(--font-text)", fontSize: 13, color: "var(--text-muted)" }}>{w.d}</span>
              </div>
            ))}
          </div>
        </Card>

        <Card padding="lg">
          <h3 style={{ margin: "0 0 20px", fontFamily: "var(--font-display)", textTransform: "uppercase", fontSize: 18, color: "var(--ink-900)" }}>Top articles</h3>
          {top.length === 0 && <p style={{ fontFamily: "var(--font-text)", fontSize: 14, color: "var(--text-muted)" }}>Pas encore de commandes.</p>}
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            {top.map((t, i) => (
              <div key={t.name}>
                <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6, fontFamily: "var(--font-text)", fontSize: 14 }}>
                  <span style={{ color: "var(--ink-800)", fontWeight: 600 }}>{t.name}</span>
                  <span style={{ color: "var(--text-muted)", fontVariantNumeric: "tabular-nums" }}>{t.n}</span>
                </div>
                <div style={{ height: 10, borderRadius: "var(--radius-pill)", background: "var(--cream-200)", overflow: "hidden" }}>
                  <div style={{ width: `${(t.n / topMax) * 100}%`, height: "100%", borderRadius: "var(--radius-pill)", background: TOP_TONES[i] }} />
                </div>
              </div>
            ))}
          </div>
        </Card>

        <Card padding="lg">
          <h3 style={{ margin: "0 0 20px", fontFamily: "var(--font-display)", textTransform: "uppercase", fontSize: 18, color: "var(--ink-900)" }}>Répartition des retraits</h3>
          <div style={{ display: "flex", alignItems: "center", gap: 26, flexWrap: "wrap" }}>
            <div style={{ width: 150, height: 150, borderRadius: "50%", flex: "none", background: `conic-gradient(${stops})`, position: "relative" }}>
              <div style={{ position: "absolute", inset: 28, borderRadius: "50%", background: "var(--surface-card)", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center" }}>
                <span style={{ fontFamily: "var(--font-display)", fontWeight: 700, fontSize: 26, color: "var(--ink-900)" }}>{count}</span>
                <span style={{ fontFamily: "var(--font-text)", fontSize: 11.5, color: "var(--text-muted)" }}>commandes</span>
              </div>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              {SPLIT.map((s) => (
                <div key={s.label} style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <span style={{ width: 12, height: 12, borderRadius: 3, background: s.color, flex: "none" }} />
                  <span style={{ fontFamily: "var(--font-text)", fontSize: 14, color: "var(--ink-800)" }}>{s.label}</span>
                  <span style={{ fontFamily: "var(--font-display)", fontSize: 14, color: "var(--text-muted)", fontVariantNumeric: "tabular-nums" }}>{Math.round((s.n / splitTotal) * 100)}%</span>
                </div>
              ))}
            </div>
          </div>
        </Card>

        <UpsellStatsCard stats={upsell} />
        <GrowthChecklistCard checklist={config.growthChecklist ?? {}} />

        <StatsTrend weeks={weeks} months={months} />

        <Card padding="lg">
          <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", marginBottom: 20 }}>
            <h3 style={{ margin: 0, fontFamily: "var(--font-display)", textTransform: "uppercase", fontSize: 18, color: "var(--ink-900)" }}>Meilleurs jours</h3>
            <span style={{ fontFamily: "var(--font-text)", fontSize: 13, color: "var(--text-muted)" }}>CA moyen par jour ouvré</span>
          </div>
          {weekday.every((w) => !w.days) && <p style={{ margin: 0, fontFamily: "var(--font-text)", fontSize: 14, color: "var(--text-muted)" }}>Pas encore de commandes.</p>}
          <div style={{ display: "flex", flexDirection: "column", gap: 13 }}>
            {weekday
              .filter((w) => w.days > 0)
              .map((w) => (
                <div key={w.label}>
                  <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6, fontFamily: "var(--font-text)", fontSize: 14 }}>
                    <span style={{ color: "var(--ink-800)", fontWeight: 600 }}>{w.label}</span>
                    <span style={{ color: "var(--text-muted)", fontVariantNumeric: "tabular-nums" }}>{fmtPrice(w.avg)}</span>
                  </div>
                  <div style={{ height: 10, borderRadius: "var(--radius-pill)", background: "var(--cream-200)", overflow: "hidden" }}>
                    <div style={{ width: `${(w.avg / weekdayMax) * 100}%`, height: "100%", borderRadius: "var(--radius-pill)", background: w.avg === weekdayMax ? "var(--tomato-500)" : "var(--amber-400)" }} />
                  </div>
                </div>
              ))}
          </div>
        </Card>

        <Card padding="lg">
          <h3 style={{ margin: "0 0 18px", fontFamily: "var(--font-display)", textTransform: "uppercase", fontSize: 18, color: "var(--ink-900)" }}>Top clients</h3>
          {topClients.length === 0 && <p style={{ margin: 0, fontFamily: "var(--font-text)", fontSize: 14, color: "var(--text-muted)" }}>Pas encore de commandes en ligne.</p>}
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {topClients.map((c, i) => (
              <div key={c.key} style={{ display: "flex", alignItems: "center", gap: 12 }}>
                <span style={{ width: 20, fontFamily: "var(--font-display)", fontSize: 14, color: i < 3 ? "var(--tomato-500)" : "var(--text-muted)", fontVariantNumeric: "tabular-nums" }}>{i + 1}</span>
                <Avatar name={`${c.firstName} ${c.lastName}`.trim() || "Client"} size="sm" />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontFamily: "var(--font-text)", fontWeight: 600, fontSize: 14.5, color: "var(--ink-900)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {`${c.firstName} ${c.lastName}`.trim() || "Client"}
                  </div>
                  <div style={{ fontFamily: "var(--font-text)", fontSize: 12.5, color: "var(--text-muted)" }}>
                    {c.orderCount} commande{c.orderCount > 1 ? "s" : ""}
                  </div>
                </div>
                <span style={{ fontFamily: "var(--font-display)", fontWeight: 700, fontSize: 15, color: "var(--ink-900)", fontVariantNumeric: "tabular-nums" }}>{fmtPrice(c.totalSpent)}</span>
              </div>
            ))}
          </div>
          <Link href="/dashboard/clients" style={{ display: "inline-flex", alignItems: "center", gap: 6, marginTop: 18, fontFamily: "var(--font-text)", fontSize: 14, fontWeight: 600, color: "var(--tomato-600)", textDecoration: "none" }}>
            Voir tous les clients <ArrowRight size={15} />
          </Link>
        </Card>
      </div>
    </div>
  );
}
