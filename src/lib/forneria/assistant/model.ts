/**
 * Forneria — le modèle de l'assistant du tableau de bord, et les paramètres que
 * chaque modèle accepte. Module pur.
 *
 * Sonnet 5.5 par défaut depuis le 01/10/2026 (Opus 5 avant) : même usage des
 * outils pour 2,5× moins cher et plus rapide. ASSISTANT_MODEL permet d'en
 * changer sans toucher au code (retour à un Opus, par exemple).
 */

export const DEFAULT_ASSISTANT_MODEL = "claude-sonnet-5-5";

export function assistantModel(fromEnv: string | undefined = process.env.ASSISTANT_MODEL): string {
  return fromEnv?.trim() || DEFAULT_ASSISTANT_MODEL;
}

export type RequestProfile = {
  thinking?: { type: "adaptive" };
  output_config?: { effort: "low" | "medium" | "high" };
  betas: string[];
  fallbacks?: "default";
};

/** Les modèles qui prennent le repli serveur `fallbacks: "default"`. */
const SERVER_FALLBACK_MODELS = new Set(["claude-sonnet-5-5", "claude-opus-5", "claude-opus-5-5"]);

/**
 * Ce qu'on envoie selon le modèle.
 *  - Sonnet 5.5, Opus 5, Opus 5.5 : réflexion adaptative, effort « medium »
 *    (posé explicitement : le défaut varie d'un modèle à l'autre ; plusieurs
 *    outils à enchaîner, mais une conversation, pas un chantier), et le repli
 *    serveur — si un classifieur refuse à tort, l'API relance sur un modèle de
 *    repli choisi selon la catégorie, dans la même requête.
 *  - Sonnet 5 : pareil, sans repli.
 *  - Haiku 4.5 : ni réflexion adaptative ni effort (il ne les prend pas).
 */
export function requestProfile(model: string): RequestProfile {
  if (model.startsWith("claude-haiku")) return { betas: [] };
  const base: RequestProfile = { thinking: { type: "adaptive" }, output_config: { effort: "medium" }, betas: [] };
  if (SERVER_FALLBACK_MODELS.has(model)) {
    return { ...base, betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" };
  }
  return base;
}

/**
 * L'assistant est-il branché ? Une clé Anthropic, et pas d'interrupteur général
 * (ASSISTANT_DISABLED=1 coupe tout, sans redéployer le code). Sans l'un ou
 * l'autre, le bouton n'apparaît pas et la route refuse.
 */
export function assistantConfigured(env: { key?: string; disabled?: string } = { key: process.env.ANTHROPIC_QWORO_API_KEY, disabled: process.env.ASSISTANT_DISABLED }): boolean {
  return !!env.key && env.disabled !== "1";
}
