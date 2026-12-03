"use server";
/**
 * Forneria — la demande de forneria.fr/mon-site, la page du QR code du
 * dépliant : « Ton site prêt en 48 h, et gratuit ».
 *
 * Page publique, aucun compte : c'est l'action qui fait office de rempart,
 * comme la candidature sans compte de forum-jobs (honeypot, Turnstile si
 * configuré, validation bornée) avant d'écrire en service role. La carte naît
 * dans le CRM par le noyau prospection-store — PAS par l'action createProspect
 * de actions/crm.ts, gardée par requireAdmin().
 *
 * Une deuxième demande du même e-mail sous 24 h affiche la même confirmation
 * sans recréer de carte ni renvoyer d'alerte : le double tap, ou le retour sur
 * la page le lendemain matin, n'encombre pas le kanban.
 *
 * L'alerte à Pierre et l'événement PostHog sont best-effort : la carte est en
 * base, rien après elle ne doit faire échouer la demande.
 */
import { after } from "next/server";
import { headers } from "next/headers";
import { createServiceClient } from "@/lib/supabase/service";
import { getPostHogClient } from "@/lib/posthog-server";
import * as store from "../prospection-store";
import { verifyTurnstile } from "../turnstile";
import { freeSiteRequestEmail, sendEmail } from "../integrations/email";
import { platformBaseUrl } from "../public-url";
import {
  NOTES_PREFIX,
  deliveryDeadline,
  duplicateSince,
  monSiteNotes,
  parisDateTime,
  parseMonSiteRequest,
  type MonSiteFieldErrors,
} from "../mon-site";

export type MonSiteResult =
  | { ok: true; email: string }
  | { ok: false; error?: string; fieldErrors?: MonSiteFieldErrors };

/** Qui reçoit l'alerte « Nouvelle demande de site ». */
const NOTIFY_TO = "pierre@forneria.fr";

const str = (form: FormData, key: string, max: number) => {
  const v = form.get(key);
  return typeof v === "string" ? v.slice(0, max) : "";
};

/** Une demande du dépliant déjà faite par cet e-mail dans la fenêtre anti-doublon. */
async function hasRecentRequest(email: string, now: Date): Promise<boolean> {
  const { data } = await createServiceClient()
    .from("prospect")
    .select("id")
    .eq("email", email)
    .like("notes", `${NOTES_PREFIX}%`)
    .gte("created_at", duplicateSince(now))
    .limit(1)
    .maybeSingle();
  return !!data;
}

export async function requestMonSite(form: FormData): Promise<MonSiteResult> {
  // Honeypot : un robot remplit tout. On lui montre la confirmation, sans rien écrire.
  if (str(form, "website", 200).trim()) return { ok: true, email: str(form, "email", 254).trim() };

  const parsed = parseMonSiteRequest({
    name: str(form, "name", 1000),
    email: str(form, "email", 1000),
    source: str(form, "utm_source", 200),
  });
  if (!parsed.ok) return { ok: false, fieldErrors: parsed.errors };
  const { name, email, source } = parsed.value;

  const h = await headers();
  const ip = (h.get("x-forwarded-for") ?? "").split(",")[0].trim() || null;
  const captcha = str(form, "cf-turnstile-response", 4000) || null;
  if (!(await verifyTurnstile(captcha, ip))) {
    return { ok: false, error: "La vérification anti-spam a échoué. Recharge la page et réessaie." };
  }

  const now = new Date();
  if (await hasRecentRequest(email, now)) return { ok: true, email };

  const created = await store.createProspect({ name, email, notes: monSiteNotes(source, now) });
  if (!created.ok) return { ok: false, error: "L'envoi n'est pas passé. Réessaie dans un instant." };

  try {
    const sent = await sendEmail({
      to: NOTIFY_TO,
      // Répondre à l'alerte écrit directement à la pizzeria.
      replyTo: email,
      ...freeSiteRequestEmail({
        pizzeriaName: name,
        email,
        source,
        requestedLabel: parisDateTime(now),
        deadlineLabel: parisDateTime(deliveryDeadline(now)),
        crmUrl: `${platformBaseUrl()}/dashboard/prospection`,
      }),
    });
    if (!sent.ok) console.warn("[mon-site] alerte non mise en file", sent.error);
  } catch (e) {
    console.warn("[mon-site] alerte non mise en file", e);
  }

  // Le visiteur du QR est anonyme : son distinct_id de navigateur relie
  // l'événement à sa visite (et à ses UTM) ; à défaut, la carte.
  const distinctId = str(form, "ph_distinct_id", 200) || `mon-site-${created.id}`;
  after(async () => {
    try {
      const posthog = getPostHogClient();
      posthog.capture({
        distinctId,
        event: "free_site_requested",
        properties: { utm_source: source, prospect_id: created.id, landing: "mon-site" },
      });
      await posthog.flush();
    } catch (e) {
      console.warn("[mon-site] PostHog free_site_requested", e);
    }
  });

  return { ok: true, email };
}
