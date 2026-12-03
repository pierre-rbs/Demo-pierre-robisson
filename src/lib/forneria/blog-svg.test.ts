import { describe, expect, it } from "vitest";
import { normalizeBlogSvg, svgViewport } from "./blog-svg";

const ok = (svg: string) => {
  const r = normalizeBlogSvg(svg);
  if ("error" in r) throw new Error(`refusé alors qu'il ne devait pas : ${r.error}`);
  return r.svg;
};
const err = (svg: string) => {
  const r = normalizeBlogSvg(svg);
  if (!("error" in r)) throw new Error("accepté alors qu'il devait être refusé");
  return r.error;
};

const BASE = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 100">';

describe("normalizeBlogSvg — le vocabulaire de dessin", () => {
  it("laisse passer un schéma ordinaire", () => {
    const svg = `${BASE}<rect width="200" height="100" fill="#c63d26"/><text x="10" y="50">Coût</text></svg>`;
    expect(ok(svg)).toBe(svg);
  });

  it("préserve la casse des balises qui en dépendent", () => {
    const svg = `${BASE}<defs><linearGradient id="g"><stop offset="0" stop-color="#fff"/></linearGradient></defs><rect fill="url(#g)" width="200" height="100"/></svg>`;
    expect(ok(svg)).toContain("<linearGradient");
    expect(ok(svg)).toContain("</linearGradient>");
  });

  it("accepte une référence interne", () => {
    expect(ok(`${BASE}<defs><symbol id="p"><circle r="4"/></symbol></defs><use href="#p" x="10" y="10"/></svg>`)).toContain('href="#p"');
  });
});

describe("normalizeBlogSvg — les refus", () => {
  it("refuse un script, en disant pourquoi", () => {
    expect(err(`${BASE}<script>alert(1)</script></svg>`)).toMatch(/JavaScript/i);
  });

  it("refuse foreignObject", () => {
    expect(err(`${BASE}<foreignObject><div>x</div></foreignObject></svg>`)).toMatch(/foreignObject/i);
  });

  it("refuse une image imbriquée", () => {
    expect(err(`${BASE}<image href="https://ailleurs.fr/a.png"/></svg>`)).toMatch(/imbriquée/);
  });

  it("refuse un gestionnaire d'événement", () => {
    expect(err(`${BASE}<rect onload="alert(1)" width="10" height="10"/></svg>`)).toMatch(/onload/);
  });

  it("refuse une référence externe", () => {
    expect(err(`${BASE}<use href="https://ailleurs.fr/x.svg#a"/></svg>`)).toMatch(/hors du fichier/);
  });

  it("refuse une animation SMIL", () => {
    expect(err(`${BASE}<rect width="10" height="10"><animate attributeName="x" to="50"/></rect></svg>`)).toMatch(/SMIL/);
  });

  it("refuse un style qui charge de l'extérieur", () => {
    expect(err(`${BASE}<style>@import url("https://fonts.example.com/x.css");</style><rect width="1" height="1"/></svg>`)).toMatch(/externe/);
  });

  it("refuse ce qui ne commence pas par <svg>", () => {
    expect(err("<div>pas un svg</div>")).toMatch(/<svg>/);
  });

  it("refuse un SVG sans dimensions", () => {
    expect(err('<svg xmlns="http://www.w3.org/2000/svg"><rect/></svg>')).toMatch(/viewBox/);
  });
});

describe("normalizeBlogSvg — le nettoyage silencieux", () => {
  it("ajoute le xmlns manquant, sans quoi <img> ne rend rien", () => {
    expect(ok('<svg viewBox="0 0 10 10"><rect width="10" height="10"/></svg>')).toContain('xmlns="http://www.w3.org/2000/svg"');
  });

  it("retire le prologue XML et les commentaires", () => {
    const r = ok(`<?xml version="1.0"?>${BASE}<!-- une note --><rect width="1" height="1"/></svg>`);
    expect(r).not.toContain("<?xml");
    expect(r).not.toContain("une note");
  });
});

describe("svgViewport", () => {
  it("lit les dimensions du viewBox", () => {
    expect(svgViewport('<svg viewBox="0 0 800 450">')).toEqual({ width: 800, height: 450 });
  });

  it("retombe sur width et height", () => {
    expect(svgViewport('<svg width="320" height="180">')).toEqual({ width: 320, height: 180 });
  });

  it("rend null quand rien n'est déclaré", () => {
    expect(svgViewport("<svg>")).toBeNull();
  });
});
