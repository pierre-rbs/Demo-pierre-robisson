import "server-only";

/**
 * Forneria — lecture des emails reçus via Resend Inbound (fetch brut, pas de
 * SDK — même esprit qu'email-transport.ts). Le webhook email.received ne
 * porte que des métadonnées : le corps et les pièces jointes se récupèrent
 * ici, à la demande, avec la clé API.
 *
 * Endpoints (doc api-reference/emails) :
 *  - GET /emails/receiving/{id} → contenu complet + liste des pièces jointes
 *  - GET /emails/receiving/{id}/attachments/{attachmentId} → { download_url }
 *    puis téléchargement binaire de l'URL (expirante) du CDN inbound.
 */

export type ReceivedEmail = {
  from: string;
  to: string[];
  subject: string;
  html: string | null;
  text: string | null;
  attachments: { id: string; filename: string; contentType: string; size: number }[];
};

function authHeaders(): HeadersInit {
  return { Authorization: `Bearer ${process.env.RESEND_API_KEY}` };
}

/**
 * Selon la taille, Resend peut livrer le champ html en data URI base64
 * (html_format "data_uri") plutôt qu'en HTML nu — on normalise en HTML.
 */
function normalizeHtml(html: unknown): string | null {
  if (typeof html !== "string" || !html) return null;
  const dataUri = /^data:text\/html[^,]*;base64,([\s\S]+)$/.exec(html);
  if (dataUri) {
    try {
      return Buffer.from(dataUri[1], "base64").toString("utf8");
    } catch {
      return null;
    }
  }
  return html;
}

/** Contenu complet d'un email reçu ; null si l'API ne répond pas. */
export async function fetchReceivedEmail(emailId: string): Promise<ReceivedEmail | null> {
  try {
    const res = await fetch(`https://api.resend.com/emails/receiving/${emailId}`, {
      headers: authHeaders(),
    });
    if (!res.ok) return null;
    const body = (await res.json()) as {
      from?: string;
      to?: string[];
      subject?: string;
      html?: string | null;
      text?: string | null;
      attachments?: { id: string; filename?: string; content_type?: string; size?: number }[];
    };
    if (!body?.from) return null;
    return {
      from: body.from,
      to: body.to ?? [],
      subject: body.subject ?? "",
      html: normalizeHtml(body.html),
      text: typeof body.text === "string" ? body.text : null,
      attachments: (body.attachments ?? []).map((a) => ({
        id: a.id,
        filename: a.filename || "piece-jointe",
        contentType: a.content_type || "application/octet-stream",
        size: a.size ?? 0,
      })),
    };
  } catch {
    return null;
  }
}

/** Binaire d'une pièce jointe reçue ; null si indisponible. */
export async function downloadReceivedAttachment(
  emailId: string,
  attachmentId: string
): Promise<Buffer | null> {
  try {
    const res = await fetch(
      `https://api.resend.com/emails/receiving/${emailId}/attachments/${attachmentId}`,
      { headers: authHeaders() }
    );
    if (!res.ok) return null;
    const { download_url: downloadUrl } = (await res.json()) as { download_url?: string };
    if (!downloadUrl) return null;
    const bin = await fetch(downloadUrl);
    if (!bin.ok) return null;
    return Buffer.from(await bin.arrayBuffer());
  } catch {
    return null;
  }
}
