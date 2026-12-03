import "server-only";
import nodemailer from "nodemailer";
import type Mail from "nodemailer/lib/mailer";
import { createServiceClient } from "@/lib/supabase/service";
import { PRIVATE_BUCKET } from "./ai-image-generate";

/**
 * Forneria — livraison effective d'un email (couche transport).
 *
 * Deux transports : Resend (prod, si RESEND_API_KEY) ou SMTP (local : Mailpit
 * du Supabase local sur localhost:54325 sans auth). Personne n'appelle deliver()
 * directement hors de la file : les envois passent par sendEmail() qui met en
 * file dans email_outbox, drainée à ≤ 2/s (limite Resend).
 *
 * Les pièces jointes ne vivent jamais en base : l'outbox porte des chemins du
 * bucket privé, téléchargés ici au moment de livrer (base64 pour Resend,
 * Buffer pour nodemailer). Un from par message (emails CRM signés Pierre) ;
 * null = EMAIL_FROM global, les transactionnels ne changent pas.
 */

export type OutboxAttachment = {
  /** Chemin dans le bucket privé pizzeria-private. */
  path: string;
  filename: string;
  contentType: string;
};

export type EmailPayload = {
  /** id de la ligne email_outbox — sert de clé d'idempotence côté Resend. */
  id: string;
  to: string;
  from: string | null;
  replyTo: string | null;
  subject: string;
  html: string;
  text: string;
  attachments: OutboxAttachment[];
};

export type DeliverResult =
  /** providerId : id Resend de l'envoi — le webhook y rattache ensuite les
   * événements delivered/bounced/complained (absent en SMTP local). */
  | { ok: true; providerId?: string }
  | { ok: false; error: string; retryInMs?: number };

export function emailEnabled(): boolean {
  return !!(process.env.RESEND_API_KEY || process.env.SMTP_HOST);
}

function fromAddress(): string {
  return process.env.EMAIL_FROM || process.env.SMTP_FROM || "Forneria <no-reply@forneria.local>";
}

/**
 * Télécharge les pièces jointes depuis le bucket privé. Un échec fait échouer
 * la livraison entière (retour null) : la queue requeue avec son backoff — on
 * n'envoie jamais un email amputé d'une pièce.
 */
async function loadAttachments(
  atts: OutboxAttachment[]
): Promise<{ att: OutboxAttachment; content: Buffer }[] | null> {
  if (!atts.length) return [];
  const storage = createServiceClient().storage.from(PRIVATE_BUCKET);
  const loaded: { att: OutboxAttachment; content: Buffer }[] = [];
  for (const att of atts) {
    const { data, error } = await storage.download(att.path);
    if (error || !data) return null;
    loaded.push({ att, content: Buffer.from(await data.arrayBuffer()) });
  }
  return loaded;
}

async function deliverViaResend(p: EmailPayload): Promise<DeliverResult> {
  const attachments = await loadAttachments(p.attachments);
  if (!attachments) return { ok: false, error: "Pièce jointe introuvable dans le storage" };
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
      "Content-Type": "application/json",
      // Rejouer la même ligne d'outbox (retry après erreur réseau) ne crée
      // pas de doublon côté Resend.
      "Idempotency-Key": `outbox/${p.id}`,
    },
    body: JSON.stringify({
      from: p.from || fromAddress(),
      to: [p.to],
      reply_to: p.replyTo || undefined,
      subject: p.subject,
      html: p.html,
      text: p.text,
      attachments: attachments.length
        ? attachments.map(({ att, content }) => ({
            filename: att.filename,
            content: content.toString("base64"),
            content_type: att.contentType,
          }))
        : undefined,
    }),
  });
  if (res.ok) {
    const body = (await res.json().catch(() => null)) as { id?: string } | null;
    return { ok: true, providerId: body?.id };
  }
  const body = await res.text().catch(() => "");
  return {
    ok: false,
    error: `Resend ${res.status}: ${body.slice(0, 300)}`,
    // 429 : limite passagère — repasser vite, sans backoff long.
    retryInMs: res.status === 429 ? 2_000 : undefined,
  };
}

let transporter: nodemailer.Transporter | null = null;

function getTransporter(): nodemailer.Transporter {
  if (!transporter) {
    const port = Number(process.env.SMTP_PORT || 587);
    transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port,
      secure: port === 465,
      auth: process.env.SMTP_USER
        ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
        : undefined,
    });
  }
  return transporter;
}

async function deliverViaSmtp(p: EmailPayload): Promise<DeliverResult> {
  const attachments = await loadAttachments(p.attachments);
  if (!attachments) return { ok: false, error: "Pièce jointe introuvable dans le storage" };
  const msg: Mail.Options = {
    from: p.from || fromAddress(),
    to: p.to,
    subject: p.subject,
    html: p.html,
    text: p.text,
  };
  if (p.replyTo) msg.replyTo = p.replyTo;
  if (attachments.length) {
    msg.attachments = attachments.map(({ att, content }) => ({
      filename: att.filename,
      content,
      contentType: att.contentType,
    }));
  }
  await getTransporter().sendMail(msg);
  return { ok: true };
}

/** Livre un email via le transport configuré. Ne throw jamais. */
export async function deliver(p: EmailPayload): Promise<DeliverResult> {
  try {
    if (process.env.RESEND_API_KEY) return await deliverViaResend(p);
    if (process.env.SMTP_HOST) return await deliverViaSmtp(p);
    return { ok: false, error: "Email non configuré (RESEND_API_KEY ou SMTP_HOST)" };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Envoi impossible" };
  }
}
