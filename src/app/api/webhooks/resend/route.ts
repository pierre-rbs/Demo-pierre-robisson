/**
 * Forneria — webhook Resend (réponses des prospects, statut de livraison).
 *
 * POST public signé Svix (RESEND_WEBHOOK_SECRET). Deux familles traitées :
 *
 * email.delivered / email.bounced / email.complained — le verdict des
 * serveurs mail sur nos envois, rattaché par resend_id (capturé au deliver) ;
 * un événement qui ne matche aucune ligne d'outbox (autres projets du compte
 * Resend, vieux envois) est ignoré en 200. Un bounce/une plainte n'est
 * JAMAIS écrasé par un delivered tardif (les événements arrivent dans le
 * désordre). Pas d'open/click : le tracking est désactivé sur le domaine
 * (pixel peu fiable, liens réécrits — contraire au « mail perso de Pierre »).
 *
 * email.received — le webhook ne porte que des métadonnées : le corps et les pièces
 * jointes sont récupérés via l'API AVANT toute écriture : un échec renvoie
 * 500 et Resend rejoue sans rien avoir persisté. L'idempotence des replays
 * est portée par l'index unique prospect_email.resend_email_id (23505 → 200).
 *
 * Après persistance, tout est best-effort (on répond 200, le mail est en
 * base) : matching prospect par adresse expéditeur, entrée au journal
 * (kind=event : c'est le prospect qui nous écrit, pas un contact sortant),
 * copie de courtoisie vers CRM_EMAIL_FORWARD_TO (la boîte OVH de Pierre,
 * reply-to = le prospect pour pouvoir répondre hors CRM).
 */
import { revalidatePath } from "next/cache";
import { createServiceClient } from "@/lib/supabase/service";
import { concernsDomain, extractAddress, verifySvixSignature } from "@/lib/forneria/integrations/resend-webhook";
import { downloadReceivedAttachment, fetchReceivedEmail } from "@/lib/forneria/integrations/resend-inbound";
import { sendEmail } from "@/lib/forneria/integrations/email";
import { refreshProspectDenorm } from "@/lib/forneria/crm";
import { PRIVATE_BUCKET } from "@/lib/forneria/integrations/ai-image-generate";
import { emailHtmlToText } from "@/lib/forneria/crm-email-format";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const ok = (body: Record<string, unknown> = { received: true }) => Response.json(body);

const DELIVERY_EVENTS: Record<string, "delivered" | "bounced" | "complained" | undefined> = {
  "email.delivered": "delivered",
  "email.bounced": "bounced",
  "email.complained": "complained",
};

export async function POST(request: Request) {
  const secret = process.env.RESEND_WEBHOOK_SECRET;
  if (!secret) return new Response("Webhook non configuré", { status: 503 });

  // Corps BRUT avant tout parse : la signature porte sur les octets exacts.
  const payload = await request.text();
  const valid = verifySvixSignature({
    secret,
    id: request.headers.get("svix-id") ?? "",
    timestamp: request.headers.get("svix-timestamp") ?? "",
    signature: request.headers.get("svix-signature") ?? "",
    payload,
  });
  if (!valid) return new Response("Signature invalide", { status: 401 });

  let event: {
    type?: string;
    data?: {
      email_id?: string;
      to?: string[];
      cc?: string[];
      bcc?: string[];
      received_for?: string[];
      bounce?: { message?: string };
    };
  };
  try {
    event = JSON.parse(payload);
  } catch {
    return new Response("JSON invalide", { status: 400 });
  }

  const deliveryStatus = DELIVERY_EVENTS[event.type ?? ""];
  if (deliveryStatus && event.data?.email_id) {
    const service = createServiceClient();
    let update = service
      .from("email_outbox")
      .update({
        delivery_status: deliveryStatus,
        delivery_at: new Date().toISOString(),
        delivery_detail: (deliveryStatus === "bounced" && event.data.bounce?.message) || null,
      })
      .eq("resend_id", event.data.email_id);
    // Un delivered tardif ne dégrade jamais un bounce/une plainte déjà posés.
    if (deliveryStatus === "delivered") update = update.is("delivery_status", null);
    const { data: touched } = await update.select("id");
    if (touched?.length) revalidatePath("/dashboard/prospection");
    return ok({ [deliveryStatus]: touched?.length ?? 0 });
  }

  if (event.type !== "email.received") return ok({ ignored: true });
  const resendEmailId = event.data?.email_id;
  if (!resendEmailId) return ok({ ignored: true });

  // Le compte Resend héberge d'autres projets (qworo.*) et un webhook reçoit
  // les événements de TOUT le compte : on ne traite que le courrier adressé à
  // notre domaine (received_for = destinataire inbound réel quand la boîte
  // OVH redirige une copie). 200, pas 500 : Resend ne doit pas rejouer.
  const rootDomain = process.env.NEXT_PUBLIC_ROOT_DOMAIN || "";
  const recipients = [
    ...(event.data?.to ?? []),
    ...(event.data?.cc ?? []),
    ...(event.data?.bcc ?? []),
    ...(event.data?.received_for ?? []),
  ];
  if (recipients.length && !concernsDomain(recipients, rootDomain)) return ok({ ignored: true });

  const service = createServiceClient();

  // Replay d'un email déjà persisté → 200 sans retravailler.
  const { data: existing } = await service
    .from("prospect_email")
    .select("id")
    .eq("resend_email_id", resendEmailId)
    .maybeSingle();
  if (existing) return ok({ duplicate: true });

  // Contenu + pièces jointes AVANT tout insert : échec → 500, Resend rejouera.
  const email = await fetchReceivedEmail(resendEmailId);
  if (!email) return new Response("Contenu indisponible", { status: 500 });
  const binaries: { filename: string; contentType: string; size: number; content: Buffer }[] = [];
  for (const att of email.attachments) {
    const content = await downloadReceivedAttachment(resendEmailId, att.id);
    if (!content) return new Response("Pièce jointe indisponible", { status: 500 });
    binaries.push({ filename: att.filename, contentType: att.contentType, size: content.length, content });
  }

  // Matching : l'adresse expéditrice vs prospect.email (insensible à la
  // casse) ; plusieurs cartes sur le même email → la plus récente.
  const fromAddress = extractAddress(email.from);
  let prospectId: string | null = null;
  if (fromAddress) {
    const { data: prospect } = await service
      .from("prospect")
      .select("id")
      .ilike("email", fromAddress)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    prospectId = prospect?.id ?? null;
  }

  const toEmail = email.to[0] ?? "";
  const { data: emailRow, error: insertError } = await service
    .from("prospect_email")
    .insert({
      direction: "received",
      prospect_id: prospectId,
      resend_email_id: resendEmailId,
      from_email: email.from,
      to_email: toEmail,
      subject: email.subject,
      html: email.html,
      text_body: email.text ?? (email.html ? emailHtmlToText(email.html) : null),
    })
    .select("id")
    .single();
  if (insertError) {
    // 23505 : un replay concurrent a gagné la course — tout est déjà en base.
    if (insertError.code === "23505") return ok({ duplicate: true });
    return new Response("Écriture impossible", { status: 500 });
  }

  // ------------------------------------------------------------------
  // À partir d'ici l'email est persisté : tout échec est avalé, on répond 200
  // (un 500 ferait rejouer Resend et 23505-courtcircuiter ces effets).
  // ------------------------------------------------------------------
  try {
    if (binaries.length) {
      const storage = service.storage.from(PRIVATE_BUCKET);
      const rows: { email_id: string; storage_path: string; file_name: string; mime_type: string; file_size: number }[] = [];
      for (const bin of binaries) {
        const path = `prospect-emails/${emailRow.id}/${Math.random().toString(36).slice(2, 10)}-${bin.filename}`;
        const { error } = await storage.upload(path, bin.content, { contentType: bin.contentType, upsert: false });
        if (!error) {
          rows.push({
            email_id: emailRow.id,
            storage_path: path,
            file_name: bin.filename,
            mime_type: bin.contentType,
            file_size: bin.size,
          });
        }
      }
      if (rows.length) await service.from("prospect_email_attachment").insert(rows);
    }

    if (prospectId) {
      const { data: contact } = await service
        .from("prospect_contact")
        .insert({
          prospect_id: prospectId,
          kind: "event",
          note: `Réponse email : ${email.subject || "(sans objet)"}`,
          contacted_at: new Date().toISOString(),
        })
        .select("id")
        .single();
      if (contact) await service.from("prospect_email").update({ contact_id: contact.id }).eq("id", emailRow.id);
      await refreshProspectDenorm(service, prospectId);
    }

    // Copie de courtoisie vers la boîte OVH — utile SEULEMENT quand le
    // Reply-To des envois est le sous-domaine inbound (sinon l'original
    // arrive déjà dans la boîte). Anti-boucle : si la boîte OVH redirige une
    // copie de son courrier vers l'inbound (config « redirection OVH »), nos
    // propres envois nous reviennent ici — ne jamais les re-transférer, la
    // copie repartirait vers la boîte puis vers l'inbound, à l'infini.
    const selfAddresses = new Set(
      [process.env.CRM_EMAIL_FROM, process.env.EMAIL_FROM, process.env.SMTP_FROM]
        .filter((v): v is string => !!v)
        .map((v) => extractAddress(v))
        .filter((v): v is string => !!v)
    );
    const forwardTo = process.env.CRM_EMAIL_FORWARD_TO;
    if (forwardTo && !(fromAddress && selfAddresses.has(fromAddress))) {
      const attachmentNote = binaries.length
        ? `\n\n[${binaries.length} pièce(s) jointe(s) — à consulter dans le CRM]`
        : "";
      const text = `${email.text ?? (email.html ? emailHtmlToText(email.html) : "")}${attachmentNote}`;
      await sendEmail({
        to: forwardTo,
        replyTo: fromAddress ?? undefined,
        subject: `[CRM] ${email.from} — ${email.subject || "(sans objet)"}`,
        html: `<pre style="font-family:inherit;white-space:pre-wrap;margin:0;">${text
          .replaceAll("&", "&amp;")
          .replaceAll("<", "&lt;")
          .replaceAll(">", "&gt;")}</pre>`,
        text,
      });
    }

    revalidatePath("/dashboard/prospection");
  } catch {
    // Best-effort : l'email est en base, la carte l'affichera.
  }

  return ok();
}
