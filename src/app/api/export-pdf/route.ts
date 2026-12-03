import { NextRequest, NextResponse } from "next/server";
import QRCode from "qrcode";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { isPlatformAdminEmail } from "@/lib/forneria/platform-admin";
import { getOrCreateInvite, prospectInviteUrl } from "@/lib/forneria/prospect-invite";
import { platformBaseUrl, publicBaseUrl } from "@/lib/forneria/public-url";
import { generateCounterCardPdf, generateFlyerPdf, generateProspectPdf } from "@/lib/forneria/integrations/prospect-pdf";
import { counterQrDataUrl, getCounterKitSource, logoDataUrl } from "@/lib/forneria/counter-kit";
import { archiveProspectLetter } from "@/lib/forneria/prospect-letter-archive";

// Cold start Chromium (~4 s) + navigation vitrine + rendu PDF.
export const maxDuration = 60;

/**
 * PDF généré à la volée — trois variantes :
 * - courrier de prospection (défaut) : admin plateforme uniquement, depuis
 *   Réglages > Transfert ; chaque génération est archivée sur la carte CRM
 *   (prospect_letter + bucket privé) pour reconsultation et envoi postal ;
 * - "chevalet" : chevalet de comptoir à plier (logo + QR vers la vitrine) et
 * - "flyer" : affiche A4 « Commandez en ligne », les deux depuis Mes pages >
 *   QR code — pour le patron, ses salariés et l'admin, jamais archivés.
 */
export async function GET(req: NextRequest) {
  const raw = req.nextUrl.searchParams.get("variant");
  const pizzeriaId = req.nextUrl.searchParams.get("pizzeriaId") || "";

  if (raw === "flyer" || raw === "chevalet") {
    const kit = await getCounterKitSource(pizzeriaId);
    if (!kit) return NextResponse.json({ error: "Pizzeria introuvable." }, { status: 404 });
    const [qrDataUrl, logoSrc] = await Promise.all([counterQrDataUrl(kit.siteUrl), logoDataUrl(kit.logoUrl)]);
    const input = { pizzeriaName: kit.name, siteUrl: kit.siteUrl, qrDataUrl, logoSrc, cuisine: kit.cuisine };
    try {
      const pdf = raw === "chevalet" ? await generateCounterCardPdf(input) : await generateFlyerPdf(input);
      return new NextResponse(new Uint8Array(pdf), {
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": `attachment; filename="${raw === "chevalet" ? "chevalet" : "affiche"}-${kit.slug}.pdf"`,
          "Cache-Control": "no-store",
        },
      });
    } catch (e) {
      console.error(`[export-pdf] ${raw} échoué`, e);
      return NextResponse.json({ error: "La génération du PDF a échoué, réessaie." }, { status: 500 });
    }
  }

  // Tout autre valeur (ou absence) retombe sur le courrier de prospection,
  // réservé à l'admin plateforme sur les sites qu'il détient.
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user || !isPlatformAdminEmail(user.email)) {
    return NextResponse.json({ error: "Non autorisé." }, { status: 403 });
  }

  const { data: pizzeria } = await supabase
    .from("pizzeria")
    .select("id, slug, name, custom_domain, domain_status")
    .eq("id", pizzeriaId)
    .eq("owner_id", user.id)
    .maybeSingle();
  if (!pizzeria) return NextResponse.json({ error: "Pizzeria introuvable." }, { status: 404 });

  // La cuisine et les chiffres du calcul vivent sur la carte CRM liée
  // (service role : la table prospect n'a pas de policy RLS) — pas de carte,
  // vocabulaire pizzeria et moyennes du secteur.
  const service = createServiceClient();
  const { data: prospect } = await service
    .from("prospect")
    .select("id, cuisine, letter_orders_per_night, letter_nights_per_month, letter_online_ratio, letter_basket_uplift")
    .eq("pizzeria_id", pizzeria.id)
    .maybeSingle();

  const invite = await getOrCreateInvite(pizzeria.id);
  if (!invite) return NextResponse.json({ error: "Invitation impossible à créer." }, { status: 500 });

  const qrOptions = { width: 600, margin: 1, color: { dark: "#2b2018", light: "#ffffff" } } as const;
  const siteUrl = publicBaseUrl(pizzeria);
  const simulatorUrl = `${platformBaseUrl()}/simulateur`;
  // Trois QR : invitation (recto — trace le scan, ouvre le bandeau « ce site
  // est le tien »), vitrine publique (carte comptoir détachable), simulateur.
  const [inviteQrDataUrl, siteQrDataUrl, simulatorQrDataUrl] = await Promise.all([
    QRCode.toDataURL(prospectInviteUrl(pizzeria, invite.token), qrOptions),
    QRCode.toDataURL(siteUrl, qrOptions),
    QRCode.toDataURL(simulatorUrl, qrOptions),
  ]);

  try {
    const pdf = await generateProspectPdf({
      pizzeriaName: pizzeria.name,
      siteUrl,
      inviteQrDataUrl,
      siteQrDataUrl,
      simulatorQrDataUrl,
      dateLabel: new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", year: "numeric" }).format(new Date()),
      letter: {
        ordersPerNight: prospect?.letter_orders_per_night ?? null,
        nightsPerMonth: prospect?.letter_nights_per_month ?? null,
        onlineRatio: prospect?.letter_online_ratio ?? null,
        basketUplift: prospect?.letter_basket_uplift == null ? null : Number(prospect.letter_basket_uplift),
      },
      cuisine: prospect?.cuisine ?? null,
    });
    // Archive chaque génération sur la carte CRM (qui/quand + reconsultation
    // sans régénérer). Best-effort : un échec ne bloque pas le téléchargement.
    if (prospect?.id) {
      await archiveProspectLetter(service, {
        prospectId: prospect.id,
        pdf,
        generatedByEmail: user.email ?? "",
      });
    }
    return new NextResponse(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="forneria-${pizzeria.slug}.pdf"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (e) {
    console.error("[export-pdf] génération échouée", e);
    return NextResponse.json({ error: "La génération du PDF a échoué, réessaie." }, { status: 500 });
  }
}
