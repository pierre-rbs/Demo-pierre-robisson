import { NextRequest, NextResponse } from "next/server";
import { counterQrDataUrl, counterQrPng, counterQrSvg, getCounterKitSource } from "@/lib/forneria/counter-kit";
import { counterCardHtml } from "@/lib/forneria/integrations/counter-card-template";

/**
 * Mes pages > QR code — le QR de la vitrine et l'aperçu du chevalet, sans
 * Chromium (les PDF passent par /api/export-pdf, seule lambda qui l'embarque) :
 * - format=png (défaut) : le QR seul, 2000 px ; `download=1` le télécharge ;
 * - format=svg : le QR vectoriel, pour l'imprimeur ;
 * - format=chevalet : une face du chevalet en HTML, affichée en iframe.
 */
export async function GET(req: NextRequest) {
  const params = req.nextUrl.searchParams;
  const kit = await getCounterKitSource(params.get("pizzeriaId") || "");
  if (!kit) return NextResponse.json({ error: "Pizzeria introuvable." }, { status: 404 });
  const format = params.get("format");

  if (format === "chevalet") {
    const html = counterCardHtml({
      pizzeriaName: kit.name,
      siteUrl: kit.siteUrl,
      qrDataUrl: await counterQrDataUrl(kit.siteUrl),
      logoSrc: kit.logoUrl,
      cuisine: kit.cuisine,
      mode: "face",
    });
    return new NextResponse(html, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
  }

  const download = params.get("download") === "1";
  const headers = (type: string, ext: string): Record<string, string> => ({
    "Content-Type": type,
    "Cache-Control": "no-store",
    ...(download ? { "Content-Disposition": `attachment; filename="qr-${kit.slug}.${ext}"` } : {}),
  });
  if (format === "svg") {
    return new NextResponse(await counterQrSvg(kit.siteUrl), {
      headers: headers("image/svg+xml", "svg"),
    });
  }
  return new NextResponse(new Uint8Array(await counterQrPng(kit.siteUrl)), {
    headers: headers("image/png", "png"),
  });
}
