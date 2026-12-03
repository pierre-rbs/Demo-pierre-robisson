/**
 * Forneria — variables CSS de couleurs (principale / secondaire / appoint) +
 * dégradé du hero, pour le wrapper Page et les bannières.
 */
import type { CSSProperties } from "react";
import type { PizzeriaConfig } from "./types";
import { CUISINE_META, defaultHero, normalizeCuisine } from "./cuisines";
import { themeTokens, type SiteTheme } from "./site-theme";

/** Dégradé du hero par défaut (chaleur trattoria) quand aucune couleur n'est définie. */
export const DEFAULT_HERO = { from: "#E0A23A", mid: "#C63D26", to: "#7c220f" };

/** Couleurs effectives du dégradé hero : valeur custom, sinon défaut de la
 * CUISINE (= DEFAULT_HERO pour une pizzeria), champ par champ. */
export function heroColors(config: Pick<PizzeriaConfig, "heroFrom" | "heroMid" | "heroTo" | "cuisine">) {
  const base = defaultHero(config.cuisine);
  return {
    from: config.heroFrom || base.from,
    mid: config.heroMid || base.mid,
    to: config.heroTo || base.to,
  };
}

/** Palettes proposées dans « Mes pages » (et par l'assistant, qui les nomme). */
// Couleur principale (--tomato-*) : accent des boutons, prix, liens, badges.
export const PRIMARY_COLORS: { label: string; hex: string }[] = [
  { label: "Tomate", hex: "#C63D26" },
  { label: "Brique", hex: "#A23B1E" },
  { label: "Curcuma", hex: "#C9871F" },
  { label: "Miel", hex: "#B8860B" },
  { label: "Basilic", hex: "#2F5D3A" },
  { label: "Olive", hex: "#5E6B2F" },
  { label: "Sapin", hex: "#1F5C4D" },
  { label: "Bleu nuit", hex: "#27496B" },
  { label: "Ardoise", hex: "#3A4A57" },
  { label: "Aubergine", hex: "#6E3B5C" },
  { label: "Prune", hex: "#7A2E4A" },
  { label: "Cacao", hex: "#5A4636" },
];
// Couleur secondaire (--amber-*) : eyebrows, footer, icônes, dégradé des pizzas.
export const SECONDARY_COLORS: { label: string; hex: string }[] = [
  { label: "Doré", hex: "#E0A23A" },
  { label: "Ocre", hex: "#CC7722" },
  { label: "Corail", hex: "#E2725B" },
  { label: "Rose ancien", hex: "#C4707E" },
  { label: "Framboise", hex: "#A93A57" },
  { label: "Lavande", hex: "#8A7CA8" },
  { label: "Bleu jean", hex: "#4A7BA6" },
  { label: "Turquoise", hex: "#3A8E83" },
  { label: "Sauge", hex: "#7A9B6D" },
  { label: "Olive", hex: "#8A8B3A" },
  { label: "Cuivre", hex: "#B0492F" },
  { label: "Taupe", hex: "#8A7A66" },
];
// Couleur d'appoint (--basil-*) : états « ouvert », succès, icônes infos.
export const ACCENT_COLORS: { label: string; hex: string }[] = [
  { label: "Basilic", hex: "#2F5D3A" },
  { label: "Émeraude", hex: "#1E8A5A" },
  { label: "Menthe", hex: "#4CAF7D" },
  { label: "Sapin", hex: "#1F5C4D" },
  { label: "Bleu canard", hex: "#21667A" },
  { label: "Outremer", hex: "#3567A6" },
  { label: "Violet", hex: "#6D4F9E" },
  { label: "Prune", hex: "#8A3B6B" },
  { label: "Corail", hex: "#D9634C" },
  { label: "Curcuma", hex: "#C9871F" },
  { label: "Olive", hex: "#5E6B2F" },
  { label: "Ardoise", hex: "#46586A" },
];

/** Presets de typographie : paire police titres + police texte (variables chargées dans app/layout.tsx). */
export const FONTS: Record<string, { label: string; display: string; text: string }> = {
  trattoria: { label: "Trattoria", display: "var(--font-oswald)", text: "var(--font-hanken)" },
  elegante: { label: "Élégante", display: "var(--font-playfair)", text: "var(--font-lora)" },
  moderne: { label: "Moderne", display: "var(--font-poppins)", text: "var(--font-inter)" },
  caractere: { label: "Caractère", display: "var(--font-bebas)", text: "var(--font-work)" },
  // Réservées au sur-mesure : pas proposées dans « Mes pages », choisies via
  // site_theme.font quand la maquette du client l'appelle.
  editoriale: { label: "Éditoriale", display: "var(--font-cormorant)", text: "var(--font-karla)" },
  atelier: { label: "Atelier", display: "var(--font-barlow-cond)", text: "var(--font-barlow)" },
  bistrot: { label: "Bistrot", display: "var(--font-fraunces)", text: "var(--font-inter)" },
};

/** Les seules paires proposées au pizzaiolo dans « Mes pages ». */
export const TENANT_FONT_KEYS = ["trattoria", "elegante", "moderne", "caractere"] as const;

/** Presets de style des coins : surcharge l'échelle de rayon (les pills restent rondes). */
export const ROUNDNESS: Record<string, { label: string; vars: Record<string, string> }> = {
  doux: { label: "Doux", vars: {} }, // défaut (valeurs de globals.css)
  net: {
    label: "Net",
    vars: { "--radius-xs": "2px", "--radius-sm": "3px", "--radius-md": "4px", "--radius-lg": "6px", "--radius-xl": "8px" },
  },
  rond: {
    label: "Très arrondi",
    vars: { "--radius-xs": "10px", "--radius-sm": "16px", "--radius-md": "22px", "--radius-lg": "28px", "--radius-xl": "36px" },
  },
};

/** Couleur principale → palette `--tomato-*` (boutons, prix, liens, badges). */
export function brandVars(hex?: string | null): Record<string, string> {
  if (!hex) return {};
  return {
    "--tomato-50": `color-mix(in srgb, ${hex} 12%, white)`,
    "--tomato-100": `color-mix(in srgb, ${hex} 26%, white)`,
    "--tomato-400": `color-mix(in srgb, ${hex} 85%, white)`,
    "--tomato-500": hex,
    "--tomato-600": `color-mix(in srgb, ${hex} 84%, black)`,
    "--tomato-700": `color-mix(in srgb, ${hex} 68%, black)`,
  };
}

/** Couleur secondaire (doré) → palette `--amber-*` (eyebrows, footer, icônes, pizzas). */
export function secondaryVars(hex?: string | null): Record<string, string> {
  if (!hex) return {};
  return {
    "--amber-100": `color-mix(in srgb, ${hex} 38%, white)`,
    "--amber-400": hex,
    "--amber-500": `color-mix(in srgb, ${hex} 82%, black)`,
  };
}

/** Couleur d'appoint (vert) → palette `--basil-*` (états « ouvert », succès, infos). */
export function accentVars(hex?: string | null): Record<string, string> {
  if (!hex) return {};
  return {
    "--basil-50": `color-mix(in srgb, ${hex} 14%, white)`,
    "--basil-100": `color-mix(in srgb, ${hex} 30%, white)`,
    "--basil-500": hex,
    "--basil-600": `color-mix(in srgb, ${hex} 80%, black)`,
    "--basil-700": `color-mix(in srgb, ${hex} 62%, black)`,
  };
}

/**
 * Style du wrapper de page : fond crème + coins + typographie + les 3
 * couleurs de marque. Les défauts viennent de la CUISINE (cuisines.ts) : pour
 * une pizzeria ils sont tous null → sortie strictement identique à
 * l'historique (les valeurs de globals.css s'appliquent) ; pour les autres
 * cuisines, la palette/typo/coins de l'univers s'applique tant que le tenant
 * n'a rien personnalisé.
 */
export function pageStyle(
  config: Pick<PizzeriaConfig, "brandColor" | "secondaryColor" | "accentColor" | "font" | "roundness" | "cuisine"> & {
    siteTheme?: SiteTheme;
  },
): CSSProperties {
  const cuisine = normalizeCuisine(config.cuisine);
  const meta = CUISINE_META[cuisine];
  const theme = config.siteTheme ?? {};
  // La police du sur-mesure prime sur le preset choisi dans « Mes pages » ;
  // une clé inconnue est ignorée plutôt que de retomber sur globals.css.
  const themeFont = theme.font && FONTS[theme.font] ? theme.font : null;
  const fontKey = themeFont ?? config.font ?? meta.font;
  const roundKey = config.roundness ?? meta.roundness;
  const f = fontKey ? FONTS[fontKey] : undefined;
  const r = roundKey ? ROUNDNESS[roundKey] : undefined;
  const brand = config.brandColor ?? (cuisine === "pizzeria" ? null : meta.brand.primary);
  const secondary = config.secondaryColor ?? (cuisine === "pizzeria" ? null : meta.brand.secondary);
  return {
    background: "var(--cream-100)",
    minHeight: "100vh",
    ...(r?.vars ?? {}),
    ...(f
      ? {
          "--font-display": `${f.display}, "Arial Narrow", sans-serif`,
          "--font-text": `${f.text}, system-ui, sans-serif`,
        }
      : {}),
    ...brandVars(brand),
    ...secondaryVars(secondary),
    ...accentVars(config.accentColor),
    // Le sur-mesure passe EN DERNIER : il gagne sur les couleurs du tenant.
    ...themeTokens(theme),
  } as CSSProperties;
}
