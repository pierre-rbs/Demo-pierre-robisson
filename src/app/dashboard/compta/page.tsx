import { requireSection } from "@/lib/forneria/section-gate";
import { createServiceClient } from "@/lib/supabase/service";
import { ComptaClient } from "@/components/forneria/dashboard/ComptaClient";
import { listClosures, monthLabelFr, monthsWithSales } from "@/lib/forneria/caisse/accounting-server";
import { dateKeyInTz, parseDateKey } from "@/lib/forneria/time";

export const metadata = { title: "Compta" };

/** Le mois courant et les douze précédents, du plus récent au plus ancien (« 2026-09 »). */
function recentMonths(todayKey: string): string[] {
  const p = parseDateKey(todayKey);
  if (!p) return [];
  const out: string[] = [];
  for (let i = 0; i <= 12; i++) {
    const idx = p.y * 12 + (p.m - 1) - i;
    out.push(`${Math.floor(idx / 12)}-${String((idx % 12) + 1).padStart(2, "0")}`);
  }
  return out;
}

export default async function DashComptaPage() {
  const { config } = await requireSection("compta");
  const svc = createServiceClient();
  const [{ data: pz }, closures] = await Promise.all([
    svc.from("pizzeria").select("accountant_email, accountant_auto, accountant_last_sent, timezone").eq("id", config.id).maybeSingle(),
    listClosures(config.id, 150),
  ]);
  const today = dateKeyInTz(new Date(), pz?.timezone || "Europe/Paris");
  const labels = recentMonths(today);
  const withSales = await monthsWithSales(config.id, labels);
  const closedMonths = new Set(closures.filter((c) => c.kind === "mois").map((c) => c.label));
  const months = labels.map((label, i) => ({ label, name: monthLabelFr(label), current: i === 0, closed: closedMonths.has(label), hasSales: withSales.has(label) }));

  return (
    <ComptaClient
      accountantEmail={pz?.accountant_email ?? ""}
      accountantAuto={pz?.accountant_auto === true}
      lastSent={pz?.accountant_last_sent ? monthLabelFr(pz.accountant_last_sent) : null}
      months={months}
      closures={closures.map((c) => ({
        id: c.id,
        kind: c.kind,
        label: c.label,
        ticketCount: c.ticket_count,
        totalCents: c.total_cents,
        createdAt: c.created_at,
      }))}
      timezone={pz?.timezone || "Europe/Paris"}
    />
  );
}
