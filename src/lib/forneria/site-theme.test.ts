import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  hasCustomTheme,
  parseSiteTheme,
  scopeCss,
  sectionVariant,
  themeTokens,
  THEME_SCOPE,
} from "./site-theme";
import { pageStyle } from "./theme";

describe("parseSiteTheme", () => {
  it("retombe sur {} pour toute donnée absente ou abîmée", () => {
    for (const bad of [null, undefined, 0, "", "x", [], [1, 2]]) {
      expect(parseSiteTheme(bad)).toEqual({});
    }
  });

  it("ne retient que les variantes de section du registre", () => {
    const t = parseSiteTheme({ sections: { hero: "plein-ecran", menu: "inconnue", zzz: "x" } });
    expect(t.sections).toEqual({ hero: "plein-ecran" });
  });

  it("garde tokens, font et css tels quels", () => {
    const t = parseSiteTheme({ tokens: { "--x": "1px" }, font: " atelier ", css: ".a{color:red}" });
    expect(t.tokens).toEqual({ "--x": "1px" });
    expect(t.font).toBe("atelier");
    expect(t.css).toBe(".a{color:red}");
  });
});

describe("themeTokens", () => {
  it("écarte les clés qui ne sont pas des variables CSS", () => {
    const out = themeTokens({ tokens: { "--ok": "red", background: "red", "--Bad Key": "red", "-x": "red" } });
    expect(out).toEqual({ "--ok": "red" });
  });

  it("écarte les valeurs vides, non-string ou porteuses de syntaxe", () => {
    const out = themeTokens({
      tokens: {
        "--a": "  ",
        "--b": 12 as unknown as string,
        "--c": "red;color:blue",
        "--d": "}",
        "--e": "<script",
        "--f": "x".repeat(700),
        "--g": " linear-gradient(to top, #000 0%, #fff 100%) ",
      },
    });
    expect(out).toEqual({ "--g": "linear-gradient(to top, #000 0%, #fff 100%)" });
  });
});

describe("sectionVariant", () => {
  it("retombe sur la première variante du registre (= l'existant)", () => {
    expect(sectionVariant(undefined, "hero")).toBe("classique");
    expect(sectionVariant({}, "menu")).toBe("cartes");
    expect(sectionVariant({ sections: { hero: "plein-ecran" } }, "hero")).toBe("plein-ecran");
  });
});

describe("scopeCss", () => {
  it("préfixe les sélecteurs et découpe sur les virgules de premier niveau", () => {
    expect(scopeCss(".a,.b{color:red}")).toBe(`${THEME_SCOPE} .a,${THEME_SCOPE} .b{color:red}`);
    expect(scopeCss(":is(.a,.b) .c{color:red}")).toBe(`${THEME_SCOPE} :is(.a,.b) .c{color:red}`);
  });

  it(":root, html, body et & deviennent le scope lui-même", () => {
    expect(scopeCss(":root{--x:1px}")).toBe(`${THEME_SCOPE}{--x:1px}`);
    expect(scopeCss("body{margin:0}")).toBe(`${THEME_SCOPE}{margin:0}`);
    expect(scopeCss("&:hover{color:red}")).toBe(`${THEME_SCOPE}:hover{color:red}`);
  });

  it("traverse @media et laisse @keyframes intact", () => {
    expect(scopeCss("@media (max-width:700px){.a{color:red}}")).toBe(
      `@media (max-width:700px){${THEME_SCOPE} .a{color:red}}`,
    );
    expect(scopeCss("@keyframes puls{from{opacity:0}to{opacity:1}}")).toBe(
      "@keyframes puls{from{opacity:0}to{opacity:1}}",
    );
  });

  it("retire les commentaires plutôt que de les coller au sélecteur suivant", () => {
    expect(scopeCss("/* le fond */\n.a{color:red}")).toBe(`${THEME_SCOPE} .a{color:red}`);
    expect(scopeCss(".a{color:red} /* la suite */ .b{color:blue}")).toBe(
      `${THEME_SCOPE} .a{color:red}${THEME_SCOPE} .b{color:blue}`,
    );
    expect(scopeCss("/* rien que du commentaire */")).toBe("");
  });

  it("écarte @import et neutralise toute tentative de sortie du <style>", () => {
    expect(scopeCss('@import url("http://x/y.css");.a{color:red}')).not.toContain("@import");
    expect(scopeCss("</style><script>alert(1)</script>.a{color:red}")).not.toContain("<");
  });

  it("ne rend rien pour un CSS vide ou une accolade jamais fermée", () => {
    expect(scopeCss("")).toBe("");
    expect(scopeCss("   ")).toBe("");
    expect(scopeCss(".a{color:red")).toBe("");
  });
});

describe("intégration au rendu de la vitrine", () => {
  const legacy = { brandColor: null, secondaryColor: null, accentColor: null, font: null, roundness: null } as const;

  it("site_theme vide = sortie de pageStyle strictement historique (anti-régression)", () => {
    for (const siteTheme of [undefined, {}]) {
      expect(pageStyle({ ...legacy, cuisine: "pizzeria", siteTheme })).toEqual({
        background: "var(--cream-100)",
        minHeight: "100vh",
      });
    }
    expect(hasCustomTheme({})).toBe(false);
    expect(hasCustomTheme(undefined)).toBe(false);
  });

  it("les tokens du sur-mesure gagnent sur les couleurs du tenant", () => {
    const out = pageStyle({
      ...legacy,
      brandColor: "#111111",
      cuisine: "pizzeria",
      siteTheme: { tokens: { "--tomato-500": "#c8a24a", "--page-max": "1240px" } },
    }) as Record<string, string>;
    expect(out["--tomato-500"]).toBe("#c8a24a");
    expect(out["--page-max"]).toBe("1240px");
  });

  it("la police du sur-mesure prime, une clé inconnue est ignorée", () => {
    const custom = pageStyle({ ...legacy, font: "moderne", cuisine: "pizzeria", siteTheme: { font: "editoriale" } }) as Record<string, string>;
    expect(custom["--font-display"]).toContain("--font-cormorant");
    const fallback = pageStyle({ ...legacy, font: "moderne", cuisine: "pizzeria", siteTheme: { font: "nawak" } }) as Record<string, string>;
    expect(fallback["--font-display"]).toContain("--font-poppins");
  });
});

describe("tokens de la vitrine", () => {
  const root = path.resolve(__dirname, "../../..");
  const css = readFileSync(path.join(root, "src/app/globals.css"), "utf8");
  /** Variables déclarées dans le :root de globals.css. */
  const declared = new Set([...css.matchAll(/^\s*(--[a-z0-9-]+)\s*:/gim)].map((m) => m[1]));
  /** Variables posées à l'exécution (pageStyle, style inline du hero). */
  const runtime = new Set(["--hero-from", "--hero-mid", "--hero-to"]);

  const files = [
    ...readdirSync(path.join(root, "src/components/forneria/storefront"))
      .filter((f) => f.endsWith(".tsx"))
      .map((f) => `src/components/forneria/storefront/${f}`),
    "src/components/forneria/PizzaCard.tsx",
    "src/components/forneria/ui.tsx",
  ];

  it("chaque var(--…) consommée par la vitrine est déclarée dans globals.css", () => {
    // Les composants appellent var(--x) SANS valeur de repli : supprimer un
    // token de globals.css casserait la vitrine en silence. Ce test l'attrape.
    const manquants = new Map<string, string[]>();
    for (const rel of files) {
      const src = readFileSync(path.join(root, rel), "utf8");
      for (const m of src.matchAll(/var\(\s*(--[a-z0-9-]+)\s*([,)])/gi)) {
        const [, name, next] = m;
        // `var(--x, repli)` se débrouille seule ; on ne garde que les nues.
        if (next === ",") continue;
        if (declared.has(name) || runtime.has(name)) continue;
        manquants.set(name, [...(manquants.get(name) ?? []), rel]);
      }
    }
    expect(Object.fromEntries(manquants)).toEqual({});
  });
});
