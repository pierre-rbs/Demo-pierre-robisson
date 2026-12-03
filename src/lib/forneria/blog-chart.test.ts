import { describe, expect, it } from "vitest";
import { buildChartSvg, CHART_COLORS, type ChartInput } from "./blog-chart";
import { normalizeBlogSvg, svgViewport } from "./blog-svg";

const base: ChartInput = {
  type: "barres",
  titre: "Coût matière par mois",
  points: [
    { label: "Janvier", valeur: 2.4 },
    { label: "Février", valeur: 2.65 },
    { label: "Mars", valeur: 3.1 },
  ],
  unite: "€",
  source: "Relevés Forneria, 2026",
};

const svgOf = (input: ChartInput) => {
  const r = buildChartSvg(input);
  if ("error" in r) throw new Error(r.error);
  return r.svg;
};
const errOf = (input: ChartInput) => {
  const r = buildChartSvg(input);
  if (!("error" in r)) throw new Error("accepté alors qu'il devait être refusé");
  return r.error;
};

describe("buildChartSvg — les quatre types", () => {
  for (const type of ["barres", "barres_horizontales", "lignes", "camembert"] as const) {
    it(`produit un SVG valide en ${type}`, () => {
      const svg = svgOf({ ...base, type });
      expect(svg.startsWith("<svg")).toBe(true);
      expect(svg.endsWith("</svg>")).toBe(true);
      expect(svgViewport(svg)).toEqual({ width: 800, height: 450 });
      // Le vrai contrat : ce que le générateur produit doit franchir le
      // nettoyage, sinon le stockage le refuserait.
      expect("error" in normalizeBlogSvg(svg)).toBe(false);
      expect(svg).toContain(CHART_COLORS[0]);
    });
  }
});

describe("buildChartSvg — le contenu", () => {
  it("porte le titre, les libellés, les valeurs et la source", () => {
    const svg = svgOf(base);
    expect(svg).toContain("Coût matière par mois");
    expect(svg).toContain("Janvier");
    expect(svg).toContain("2,4 €");
    expect(svg).toContain("Relevés Forneria, 2026");
  });

  it("échappe ce qui casserait le balisage", () => {
    const svg = svgOf({ ...base, titre: 'Marge < 30 % & "coût"' });
    expect(svg).toContain("&lt; 30 % &amp;");
    expect(svg).not.toContain('"coût"');
  });

  it("donne les pourcentages d'un camembert", () => {
    const svg = svgOf({ ...base, type: "camembert", points: [{ label: "Sur place", valeur: 75 }, { label: "À emporter", valeur: 25 }] });
    expect(svg).toContain("75 %");
    expect(svg).toContain("25 %");
  });

  it("trace un disque entier quand il n'y a qu'une part", () => {
    const svg = svgOf({ ...base, type: "camembert", points: [{ label: "Tout", valeur: 10 }] });
    expect(svg).toContain("100 %");
    expect("error" in normalizeBlogSvg(svg)).toBe(false);
  });

  it("se passe de source sans rien casser", () => {
    expect(svgOf({ ...base, source: undefined })).not.toContain("Relevés");
  });
});

describe("buildChartSvg — les refus", () => {
  it("refuse un graphique sans titre", () => {
    expect(errOf({ ...base, titre: "  " })).toMatch(/titre/);
  });

  it("refuse un graphique sans données", () => {
    expect(errOf({ ...base, points: [] })).toMatch(/point/);
  });

  it("refuse au-delà de douze points", () => {
    const points = Array.from({ length: 13 }, (_, i) => ({ label: `P${i}`, valeur: i + 1 }));
    expect(errOf({ ...base, points })).toMatch(/douze/);
  });

  it("refuse un camembert à plus de cinq parts", () => {
    const points = Array.from({ length: 6 }, (_, i) => ({ label: `P${i}`, valeur: i + 1 }));
    expect(errOf({ ...base, type: "camembert", points })).toMatch(/cinq parts/);
  });

  it("refuse une valeur qui n'est pas un nombre", () => {
    expect(errOf({ ...base, points: [{ label: "x", valeur: Number.NaN }] })).toMatch(/nombre/);
  });

  it("refuse un camembert entièrement nul", () => {
    expect(errOf({ ...base, type: "camembert", points: [{ label: "x", valeur: 0 }] })).toMatch(/nulles/);
  });
});
