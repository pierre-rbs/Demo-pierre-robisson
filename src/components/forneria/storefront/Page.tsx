import * as React from "react";
import { pageStyle } from "@/lib/forneria/theme";
import { hasCustomTheme, scopeCss } from "@/lib/forneria/site-theme";
import type { PizzeriaConfig } from "@/lib/forneria/types";

/**
 * Wrapper de page vitrine : fond + variables de couleurs de marque, et — pour
 * les vitrines sur-mesure — l'attribut de scope et le CSS libre du thème.
 *
 * Sans thème (`site_theme = {}`, le cas de tous les tenants), le rendu est
 * strictement celui d'avant : ni attribut, ni <style>.
 */
export function Page({
  config,
  children,
}: {
  config: Pick<
    PizzeriaConfig,
    "brandColor" | "secondaryColor" | "accentColor" | "font" | "roundness" | "cuisine" | "siteTheme"
  >;
  children: React.ReactNode;
}) {
  const theme = config.siteTheme ?? {};
  // Le CSS est écrit par Forneria (colonne interdite en écriture au tenant) et
  // repasse quand même par scopeCss : confiné à la vitrine, `<` neutralisé.
  const css = theme.css ? scopeCss(theme.css) : "";
  return (
    <div data-forn-theme={hasCustomTheme(theme) ? "custom" : undefined} style={pageStyle(config)}>
      {css && <style dangerouslySetInnerHTML={{ __html: css }} />}
      {children}
    </div>
  );
}
