/**
 * Forneria — helpers du texte riche des trames d'appel (TipTap stocke du
 * HTML dans prospect_script.body). Module pur, importé par les client
 * components d'édition (onglet Trames) et de consultation (popup du deal).
 */

function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/**
 * Corps hérité en texte brut (trames d'avant l'éditeur riche) → HTML :
 * paragraphes sur les lignes vides, <br> sur les simples retours. Un corps
 * déjà HTML (contient une balise) passe tel quel.
 */
export function plainToRichHtml(body: string): string {
  if (!body.trim()) return "";
  if (/<[a-z][^>]*>/i.test(body)) return body;
  return body
    .split(/\n{2,}/)
    .map((p) => `<p>${escapeHtml(p.trim()).replace(/\n/g, "<br>")}</p>`)
    .join("");
}

/** true si le HTML ne contient aucun texte visible (ex. "<p></p>"). */
export function richTextIsEmpty(html: string): boolean {
  return !html.replace(/<[^>]*>/g, "").trim();
}
