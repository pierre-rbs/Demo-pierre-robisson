/**
 * Les robots qui chargent un lien sans humain derrière : l'aperçu que Meta
 * fabrique à l'envoi d'un DM Instagram (plusieurs passages dans la minute,
 * message encore non lu), iMessage, WhatsApp, Slack…, et les moteurs de
 * recherche. Sert à ne pas consigner « le prospect a ouvert son offre » à leur
 * place (Pizzeria Pilote, 25/09/2026 : deux « QR code scanné » à 11:02, DM non lu).
 *
 * Liste explicite plutôt qu'un /bot/ générique, qui prendrait des téléphones
 * pour des robots (« CUBOT X30 » dans l'agent Android). Jamais « Instagram » :
 * c'est le navigateur intégré de l'app, donc le vrai prospect qui clique.
 */
const PREVIEW_AGENTS =
  /facebookexternalhit|facebookcatalog|meta-externalagent|meta-externalfetcher|facebot|twitterbot|whatsapp\/|slackbot|telegrambot|discordbot|linkedinbot|skypeuripreview|googlebot|bingbot|applebot|duckduckbot|yandex|baiduspider|petalbot|ahrefsbot|semrushbot|headlesschrome|curl\/|wget\/|python-requests|go-http-client/i;

/** Un agent vide compte comme robot : un navigateur en envoie toujours un. */
export function isLinkPreviewBot(userAgent: string | null | undefined): boolean {
  const ua = (userAgent ?? "").trim();
  return !ua || PREVIEW_AGENTS.test(ua);
}
