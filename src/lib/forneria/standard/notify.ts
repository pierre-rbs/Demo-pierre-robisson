import "server-only";
/**
 * Forneria — ce que le standard fait savoir par email : au pizzaiolo, un
 * message ou une demande de rappel laissés pendant un appel ; à la
 * plateforme, une demande d'activation. Commandes et réservations n'ont pas
 * d'email : elles tombent dans les listes du dashboard, qui sonnent déjà.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/supabase";
import { platformNoteEmail, sendEmail, standardMessageEmail } from "../integrations/email";
import { adminOpenPath } from "../admin-open";
import { platformInbox } from "../platform-admin";
import { platformBaseUrl } from "../public-url";
import type { PhoneCallRow } from "./calls";

type Svc = SupabaseClient<Database>;

const pretty = (raw: string | null | undefined) => {
  if (!raw) return "numéro masqué";
  const fr = raw.replace(/^\+33/, "0").replace(/\D/g, "");
  return /^0\d{9}$/.test(fr) ? fr.replace(/(\d{2})(?=\d)/g, "$1 ") : raw;
};

export async function notifyOwnerOfMessage(svc: Svc, call: PhoneCallRow): Promise<"sent" | "skipped" | "failed"> {
  const { data: pz } = await svc.from("pizzeria").select("name, email, logo_url").eq("id", call.pizzeria_id).maybeSingle();
  if (!pz?.email) return "skipped";
  const who = call.customer_name?.trim() || pretty(call.customer_phone || call.caller_number);
  const phone = pretty(call.customer_phone || call.caller_number);
  const res = await sendEmail({
    to: pz.email,
    ...standardMessageEmail({
      pizzeriaName: pz.name,
      logoUrl: pz.logo_url,
      who,
      phone,
      callback: call.callback_requested,
      note: call.callback_note || "",
      summary: call.summary,
      callsUrl: `${process.env.NEXT_PUBLIC_SITE_URL || ""}/dashboard/standard`,
    }),
  });
  return res.ok ? "sent" : "failed";
}

// Le lien « Activer » bascule d'abord le dashboard sur la pizzeria qui demande
// (admin-open.ts) : un site récupéré par son patron n'est plus dans les démos
// de l'admin, et /dashboard/standard tout court s'ouvrirait sur un autre site.
export async function notifyPlatformActivationRequest(pz: { id: string; name: string; slug: string; phone: string; email: string; ownerEmail?: string | null }): Promise<void> {
  await sendEmail({
    to: platformInbox(),
    replyTo: pz.ownerEmail || pz.email || undefined,
    ...platformNoteEmail({
      subject: `Demande d'activation du standard — ${pz.name}`,
      lines: [`${pz.name} (${pz.slug}) demande l'activation du standard téléphonique.`, `Téléphone : ${pz.phone || "—"}`, `Email : ${pz.email || "—"}`, `Compte : ${pz.ownerEmail || "—"}`, `Activer : ${platformBaseUrl()}${adminOpenPath(pz.id, "/dashboard/standard")}`],
    }),
  });
}
