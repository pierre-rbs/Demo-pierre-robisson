/**
 * Forneria — mise en forme des emails envoyés depuis le CRM.
 *
 * Le composeur TipTap produit un fragment HTML (paragraphes, gras, listes).
 * Ce module pur, partagé entre le client (validation des pièces jointes,
 * copie texte) et la server action d'envoi, en dérive :
 *  - le document HTML final (enveloppe minimale sobre — PAS le layout() crème
 *    d'email.ts : un mail de prospection doit ressembler à un mail perso de
 *    Pierre, pas à une newsletter) ;
 *  - le corps texte brut (multipart text/plain, meilleure délivrabilité) ;
 *  - le pied de désinscription garanti côté serveur (obligation de moyen :
 *    même un mail vierge réécrit part avec son lien).
 * Les caps de pièces jointes vivent ici pour être appliqués des deux côtés :
 * les fichiers transitent en data-URL (+33 %) dans une server action limitée
 * à 10 Mo de body (next.config.ts) — 5 Mo par fichier, 7 Mo au total.
 */

export const CRM_ATTACHMENT_MAX_BYTES = 5 * 1024 * 1024;
export const CRM_ATTACHMENT_TOTAL_BYTES = 7 * 1024 * 1024;

/** Aligné sur les pièces jointes du blog (blog.ts) : documents et images. */
export const CRM_ATTACHMENT_MIMES = new Set([
  "application/pdf",
  "application/zip",
  "image/jpeg",
  "image/png",
  "image/webp",
]);

/**
 * Valide un fichier candidat (client au moment du choix, serveur au moment de
 * l'envoi). `currentTotalBytes` = somme des fichiers déjà retenus. Retourne
 * le message d'erreur à afficher, ou null si le fichier passe.
 */
export function crmAttachmentProblem(
  file: { name: string; type: string; size: number },
  currentTotalBytes: number
): string | null {
  if (!CRM_ATTACHMENT_MIMES.has(file.type)) {
    return `« ${file.name} » : format non accepté (PDF, JPEG, PNG, WebP ou ZIP).`;
  }
  if (file.size > CRM_ATTACHMENT_MAX_BYTES) {
    return `« ${file.name} » dépasse 5 Mo.`;
  }
  if (currentTotalBytes + file.size > CRM_ATTACHMENT_TOTAL_BYTES) {
    return "Les pièces jointes dépassent 7 Mo au total.";
  }
  return null;
}

/**
 * Fragment TipTap → document email complet. Enveloppe minimale : largeur
 * bornée, police système, couleurs de la charte — rien qui ressemble à du
 * marketing (pas d'en-tête, pas de carte, pas de bouton).
 */
export function crmEmailDocument(fragmentHtml: string): string {
  return `<!doctype html>
<html lang="fr">
<body style="margin:0;padding:0;background:#ffffff;">
<div style="max-width:600px;margin:0 auto;padding:24px 16px;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.6;color:#2b2018;">
${fragmentHtml}
</div>
</body>
</html>`;
}

/** Entités produites par TipTap/escapeHtml, décodées pour le texte brut. */
function decodeEntities(text: string): string {
  return text
    .replaceAll("&nbsp;", " ")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .replaceAll("&#39;", "'")
    .replaceAll("&amp;", "&");
}

/**
 * Fragment HTML → texte brut pour la partie text/plain : liens dépliés en
 * « libellé (url) » (url seule si le libellé est l'url), paragraphes et items
 * de liste sur leurs lignes, balises restantes retirées, entités décodées.
 */
export function emailHtmlToText(html: string): string {
  const text = html
    .replace(/<a\b[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi, (_m, href: string, label: string) => {
      const plain = label.replace(/<[^>]*>/g, "").trim();
      return !plain || plain === href ? href : `${plain} (${href})`;
    })
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|h1|h2|h3|div|blockquote)>/gi, "\n\n")
    .replace(/<li[^>]*>/gi, "- ")
    .replace(/<\/li>/gi, "\n")
    .replace(/<\/(ul|ol)>/gi, "\n")
    .replace(/<[^>]*>/g, "");
  return decodeEntities(text)
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * Garantit le lien de désinscription dans le fragment : s'il est absent, un
 * pied identique à celui des templates (closing() de prospect-emails.ts) est
 * ajouté. Appelé par la server action — le client ne fait pas autorité.
 */
export function ensureUnsubscribeFooter(fragmentHtml: string, unsubscribeUrl: string): string {
  if (fragmentHtml.includes(unsubscribeUrl)) return fragmentHtml;
  return `${fragmentHtml}<p>—<br>Vous ne souhaitez plus recevoir de message de ma part : <a href="${unsubscribeUrl}">${unsubscribeUrl}</a></p>`;
}
