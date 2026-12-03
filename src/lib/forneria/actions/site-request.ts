"use server";
/**
 * Forneria — demande de site sur-mesure (499 € HT), envoyée par le pizzaiolo
 * depuis « Mes pages ».
 *
 * L'action ne fait qu'enregistrer la demande et prévenir : aucune facturation
 * ici (devis/facture à la main, comme l'abonnement). L'insert passe par le
 * client user — la RLS fait foi (policy site_request_insert / owns_pizzeria) —
 * et les deux emails sont best-effort : une file Resend indisponible ne doit
 * pas faire perdre sa demande au pizzaiolo.
 */
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { getOwnerContext } from "../owner";
import { logProspectEventForPizzeria } from "../crm-won";
import { publicBaseUrl } from "../public-url";
import { platformInbox } from "../platform-admin";
import { CUSTOM_SITE_PRICE_HT, isOpenRequest, isSiteRequestStatus } from "../custom-site";
import { customSiteRequestAckEmail, customSiteRequestEmail, sendEmail } from "../integrations/email";

export type SiteRequestResult = { ok: true } | { ok: false; error: string };

/** Le brief doit dire quelque chose — sans ça, le rappel part de zéro. */
const MIN_BRIEF = 20;
const MAX_BRIEF = 4000;
const MAX_SHORT = 300;

export async function requestCustomSite(input: {
  brief: string;
  refs: string;
  phone: string;
}): Promise<SiteRequestResult> {
  const ctx = await getOwnerContext("owner");
  if (!ctx) return { ok: false, error: "Non autorisé." };

  const brief = (input.brief || "").trim().slice(0, MAX_BRIEF);
  const refs = (input.refs || "").trim().slice(0, MAX_SHORT);
  const phone = (input.phone || "").trim().slice(0, MAX_SHORT);
  if (brief.length < MIN_BRIEF) {
    return { ok: false, error: "Dis-nous en quelques mots ce que tu as en tête — deux phrases suffisent." };
  }

  const supabase = await createClient();

  // Une seule demande ouverte à la fois : la seconde n'apporterait rien et
  // brouillerait le suivi.
  const { data: last } = await supabase
    .from("site_request")
    .select("status")
    .eq("pizzeria_id", ctx.pizzeriaId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (last && isSiteRequestStatus(last.status) && isOpenRequest(last.status)) {
    return { ok: false, error: "Ta demande est déjà en cours — on te rappelle très vite." };
  }

  const { error } = await supabase.from("site_request").insert({
    pizzeria_id: ctx.pizzeriaId,
    brief,
    refs,
    phone,
    price_ht: CUSTOM_SITE_PRICE_HT,
  });
  if (error) return { ok: false, error: "L'envoi a échoué, réessaie." };

  await notify(ctx.pizzeriaId, { brief, refs, phone });

  revalidatePath("/dashboard/pages");
  revalidatePath("/dashboard/sites");
  return { ok: true };
}

/**
 * Prévient Forneria et accuse réception au pizzaiolo. Best-effort intégral :
 * la demande est déjà en base, rien ici ne doit la faire échouer.
 */
async function notify(pizzeriaId: string, req: { brief: string; refs: string; phone: string }): Promise<void> {
  try {
    const service = createServiceClient();
    const { data: pz } = await service
      .from("pizzeria")
      .select("name, slug, email, logo_url, cuisine, custom_domain, domain_status")
      .eq("id", pizzeriaId)
      .maybeSingle();
    if (!pz) return;

    const siteUrl = publicBaseUrl(pz);
    const inbox = platformInbox();
    if (inbox) {
      await sendEmail({
        to: inbox,
        // Répondre à l'alerte écrit directement au pizzaiolo.
        replyTo: pz.email || undefined,
        ...customSiteRequestEmail({
          pizzeriaName: pz.name,
          logoUrl: pz.logo_url,
          slug: pz.slug,
          ownerEmail: pz.email || "",
          phone: req.phone,
          brief: req.brief,
          refs: req.refs,
          siteUrl,
        }),
      });
    }
    if (pz.email) {
      await sendEmail({
        to: pz.email,
        ...customSiteRequestAckEmail({
          pizzeriaName: pz.name,
          logoUrl: pz.logo_url,
          cuisine: pz.cuisine,
          priceHt: CUSTOM_SITE_PRICE_HT,
        }),
      });
    }
    await logProspectEventForPizzeria(service, pizzeriaId, `Demande de site sur-mesure (${CUSTOM_SITE_PRICE_HT} € HT) — à rappeler.`);
  } catch (e) {
    console.warn("[site-request] notification échouée", e);
  }
}
