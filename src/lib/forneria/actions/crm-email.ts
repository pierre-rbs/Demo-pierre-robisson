"use server";

/**
 * Forneria — envoi et lecture des emails CRM (carte prospect).
 *
 * Le composeur envoie un VRAI email (from = CRM_EMAIL_FROM, l'adresse
 * pierre@forneria.fr ; reply-to = CRM_EMAIL_REPLY_TO, le sous-domaine inbound
 * Resend qui ramène les réponses dans le CRM). Tout part par sendEmail() →
 * email_outbox — jamais de livraison directe (limite 2/s Resend).
 *
 * Sécurité (conventions actions/crm.ts) : gate isPlatformAdminEmail PUIS
 * service role — les tables prospect_email* sont RLS sans policy. Le serveur
 * fait autorité : désinscription bloquante, pied de désinscription garanti,
 * caps de pièces jointes revalidés (le client valide aussi, pour l'UX).
 * Les pièces jointes arrivent en data-URL (bodySizeLimit 10 Mo) et partent
 * dans le bucket privé — l'outbox ne stocke que les chemins.
 */

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { isPlatformAdminEmail } from "../platform-admin";
import { refreshProspectDenorm } from "../crm";
import { prospectUnsubscribeUrl } from "../public-url";
import { richTextIsEmpty } from "../rich-text";
import {
  crmAttachmentProblem,
  crmEmailDocument,
  emailHtmlToText,
  ensureUnsubscribeFooter,
} from "../crm-email-format";
import { sendEmail } from "../integrations/email";
import type { OutboxAttachment } from "../integrations/email-transport";
import { PRIVATE_BUCKET } from "../integrations/ai-image-generate";
import type { ProspectEmailRow } from "../crm-stages";
import type { CrmResult } from "./crm";

const EMAIL_RE = /^\S+@\S+\.\S+$/;
const ATTACHMENT_FOLDER = "prospect-emails";

/** user connecté + admin plateforme, sinon null. */
async function requireAdmin() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user && isPlatformAdminEmail(user.email) ? user : null;
}

function revalidate() {
  revalidatePath("/dashboard/prospection");
}

function rand() {
  return Math.random().toString(36).slice(2, 10);
}

function parseDataUrl(dataUrl: string): { buffer: Buffer; mime: string; ext: string } | null {
  const m = /^data:([^;]+);base64,([\s\S]+)$/.exec(dataUrl);
  if (!m) return null;
  const mime = m[1];
  const buffer = Buffer.from(m[2], "base64");
  const ext = mime.split("/")[1]?.split("+")[0] || "bin";
  return { buffer, mime, ext };
}

export async function sendProspectEmail(
  prospectId: string,
  input: {
    to: string;
    subject: string;
    /** Fragment HTML TipTap (le serveur enveloppe et dérive le texte). */
    html: string;
    attachments: { fileName: string; dataUrl: string }[];
  }
): Promise<CrmResult> {
  if (!(await requireAdmin())) return { ok: false, error: "Non autorisé." };
  const from = process.env.CRM_EMAIL_FROM;
  if (!from) return { ok: false, error: "Envoi CRM non configuré (CRM_EMAIL_FROM)." };

  const to = input.to.trim().toLowerCase();
  if (!EMAIL_RE.test(to)) return { ok: false, error: "Adresse du destinataire invalide." };
  const subject = input.subject.trim();
  if (!subject) return { ok: false, error: "L'objet est obligatoire." };
  if (richTextIsEmpty(input.html)) return { ok: false, error: "Le message est vide." };

  const service = createServiceClient();
  const { data: prospect } = await service
    .from("prospect")
    .select("id, unsubscribe_token, unsubscribed_at")
    .eq("id", prospectId)
    .maybeSingle();
  if (!prospect) return { ok: false, error: "Prospect introuvable." };
  if (prospect.unsubscribed_at) {
    return { ok: false, error: "Ce prospect s'est désinscrit — plus d'email de prospection." };
  }

  // Pied de désinscription garanti, même sur un mail vierge réécrit.
  const fragment = ensureUnsubscribeFooter(input.html, prospectUnsubscribeUrl(prospect.unsubscribe_token));

  // Pièces jointes : re-validation serveur puis upload dans le bucket privé.
  const storage = service.storage.from(PRIVATE_BUCKET);
  const folder = `${ATTACHMENT_FOLDER}/${crypto.randomUUID()}`;
  const uploaded: { att: OutboxAttachment; size: number }[] = [];
  let totalBytes = 0;
  for (const file of input.attachments) {
    const parsed = parseDataUrl(file.dataUrl);
    if (!parsed) return { ok: false, error: `« ${file.fileName} » est illisible.` };
    const problem = crmAttachmentProblem(
      { name: file.fileName, type: parsed.mime, size: parsed.buffer.length },
      totalBytes
    );
    if (problem) return { ok: false, error: problem };
    totalBytes += parsed.buffer.length;
    const path = `${folder}/${rand()}.${parsed.ext}`;
    const { error } = await storage.upload(path, parsed.buffer, { contentType: parsed.mime, upsert: false });
    if (error) return { ok: false, error: "L'upload d'une pièce jointe a échoué, réessaie." };
    uploaded.push({
      att: { path, filename: file.fileName, contentType: parsed.mime },
      size: parsed.buffer.length,
    });
  }

  const sent = await sendEmail({
    to,
    from,
    replyTo: process.env.CRM_EMAIL_REPLY_TO || undefined,
    subject,
    html: crmEmailDocument(fragment),
    text: emailHtmlToText(fragment),
    attachments: uploaded.map((u) => u.att),
  });
  if (!sent.ok) {
    // L'email n'est pas parti : on ne laisse pas traîner les fichiers.
    if (uploaded.length) await storage.remove(uploaded.map((u) => u.att.path)).then(() => undefined, () => undefined);
    return { ok: false, error: `L'envoi a échoué : ${sent.error}` };
  }

  // Journal + fil d'emails. L'email est en file : ces écritures sont
  // best-effort mais leur échec doit se voir (la carte semblerait vide).
  const { data: contact } = await service
    .from("prospect_contact")
    .insert({
      prospect_id: prospectId,
      kind: "contact",
      method: "email",
      note: `Objet : ${subject}`,
      contacted_at: new Date().toISOString(),
    })
    .select("id")
    .single();

  const { data: emailRow, error: emailErr } = await service
    .from("prospect_email")
    .insert({
      direction: "sent",
      prospect_id: prospectId,
      contact_id: contact?.id ?? null,
      outbox_id: sent.id,
      from_email: from,
      to_email: to,
      subject,
      html: fragment,
      text_body: emailHtmlToText(fragment),
    })
    .select("id")
    .single();
  if (emailErr || !emailRow) return { ok: false, error: "Email envoyé, mais l'archivage a échoué." };

  if (uploaded.length) {
    await service.from("prospect_email_attachment").insert(
      uploaded.map((u) => ({
        email_id: emailRow.id,
        storage_path: u.att.path,
        file_name: u.att.filename,
        mime_type: u.att.contentType,
        file_size: u.size,
      }))
    );
  }

  await refreshProspectDenorm(service, prospectId);
  revalidate();
  return { ok: true };
}

/** Fil d'emails d'une carte (envoyés + reçus), le plus récent d'abord. */
export async function getProspectEmails(
  prospectId: string
): Promise<{ ok: true; emails: ProspectEmailRow[] } | { ok: false; error: string }> {
  if (!(await requireAdmin())) return { ok: false, error: "Non autorisé." };
  const service = createServiceClient();
  const { data, error } = await service
    .from("prospect_email")
    .select(
      "id, direction, from_email, to_email, subject, html, text_body, created_at, contact_id, email_outbox(status, last_error, sent_at, delivery_status, delivery_detail), prospect_email_attachment(id, file_name, mime_type, file_size)"
    )
    .eq("prospect_id", prospectId)
    .order("created_at", { ascending: false });
  if (error) return { ok: false, error: "Le chargement des emails a échoué, réessaie." };
  return {
    ok: true,
    emails: (data ?? []).map((e) => ({
      id: e.id,
      direction: e.direction as ProspectEmailRow["direction"],
      fromEmail: e.from_email,
      toEmail: e.to_email,
      subject: e.subject,
      html: e.html,
      text: e.text_body,
      createdAt: e.created_at,
      contactId: e.contact_id,
      delivery:
        e.direction === "sent" && e.email_outbox
          ? {
              // Le verdict des serveurs mail (webhook) prime sur l'état de la file.
              status: (e.email_outbox.delivery_status ?? e.email_outbox.status) as NonNullable<
                ProspectEmailRow["delivery"]
              >["status"],
              error: e.email_outbox.delivery_detail ?? e.email_outbox.last_error,
              sentAt: e.email_outbox.sent_at,
            }
          : null,
      attachments: (e.prospect_email_attachment ?? []).map((a) => ({
        id: a.id,
        fileName: a.file_name,
        mimeType: a.mime_type,
        fileSize: a.file_size,
      })),
    })),
  };
}

/** URL signée (10 min) d'une pièce jointe du bucket privé. */
export async function getEmailAttachmentUrl(
  attachmentId: string
): Promise<{ ok: true; url: string } | { ok: false; error: string }> {
  if (!(await requireAdmin())) return { ok: false, error: "Non autorisé." };
  const service = createServiceClient();
  const { data: att } = await service
    .from("prospect_email_attachment")
    .select("storage_path")
    .eq("id", attachmentId)
    .maybeSingle();
  if (!att) return { ok: false, error: "Pièce jointe introuvable." };
  const { data, error } = await service.storage.from(PRIVATE_BUCKET).createSignedUrl(att.storage_path, 600);
  if (error || !data?.signedUrl) return { ok: false, error: "Le lien n'a pas pu être généré, réessaie." };
  return { ok: true, url: data.signedUrl };
}
