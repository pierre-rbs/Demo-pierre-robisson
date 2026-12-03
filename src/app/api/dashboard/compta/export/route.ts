import { NextRequest, NextResponse } from "next/server";
import { getOwnerContext } from "@/lib/forneria/owner";
import { buildMonthExport } from "@/lib/forneria/caisse/accounting-server";

/**
 * Compta — l'export d'un mois en tableur, pour la pizzeria active :
 * ?month=2026-09&file=jour (ventes par jour) | tickets (journal des tickets).
 * Section « compta » exigée.
 */
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const ctx = await getOwnerContext("compta");
  if (!ctx) return NextResponse.json({ error: "Non autorisé." }, { status: 403 });
  const month = req.nextUrl.searchParams.get("month") || "";
  if (!/^\d{4}-\d{2}$/.test(month)) return NextResponse.json({ error: "Mois invalide." }, { status: 400 });
  const res = await buildMonthExport(ctx.pizzeriaId, month);
  if (!res.ok) return NextResponse.json({ error: res.error }, { status: 400 });
  const tickets = req.nextUrl.searchParams.get("file") === "tickets";
  const name = `${tickets ? "journal-tickets" : "ventes-par-jour"}-${ctx.slug}-${month}.csv`;
  return new NextResponse(tickets ? res.data.journalCsv : res.data.summaryCsv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${name}"`,
      "Cache-Control": "no-store",
    },
  });
}
