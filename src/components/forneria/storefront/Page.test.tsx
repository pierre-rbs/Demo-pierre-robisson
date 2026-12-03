/**
 * Wrapper de vitrine — l'invariant du thème sur-mesure : sans thème, le DOM
 * est EXACTEMENT celui d'avant (pas d'attribut de scope, pas de <style>).
 * Tous les tenants sont dans ce cas ; seule une vitrine livrée sur-mesure en
 * sort.
 */
import * as React from "react";
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Page } from "./Page";
import { THEME_SCOPE, type SiteTheme } from "@/lib/forneria/site-theme";

const base = {
  brandColor: null,
  secondaryColor: null,
  accentColor: null,
  font: null,
  roundness: null,
  cuisine: "pizzeria" as const,
};

const mount = (siteTheme?: SiteTheme) =>
  render(
    <Page config={{ ...base, siteTheme }}>
      <span>contenu</span>
    </Page>,
  ).container.firstElementChild as HTMLElement;

describe("Page (wrapper vitrine)", () => {
  it("sans thème : ni scope ni feuille de style injectée", () => {
    for (const theme of [undefined, {}]) {
      const el = mount(theme);
      expect(el.hasAttribute("data-forn-theme")).toBe(false);
      expect(el.querySelector("style")).toBeNull();
      expect(el.getAttribute("style")).toBe("background: var(--cream-100); min-height: 100vh;");
    }
  });

  it("avec thème : scope posé, tokens appliqués, CSS confiné à la vitrine", () => {
    const el = mount({ tokens: { "--page-max": "980px" }, css: "body{margin:0}" });
    expect(el.getAttribute("data-forn-theme")).toBe("custom");
    expect(el.style.getPropertyValue("--page-max")).toBe("980px");
    expect(el.querySelector("style")?.innerHTML).toBe(`${THEME_SCOPE}{margin:0}`);
  });

  it("un thème sans effet réel ne pose pas de scope", () => {
    // Une clé de section inconnue est écartée au parse ; un token rejeté aussi.
    const el = mount({ tokens: { "pas-une-variable": "x" } });
    expect(el.hasAttribute("data-forn-theme")).toBe(false);
  });
});
