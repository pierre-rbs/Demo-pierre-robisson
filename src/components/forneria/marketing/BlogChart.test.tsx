/**
 * Ce que ce test protège : un graphique doit être ENTIER sans JavaScript.
 * Le survol est un confort ; les valeurs, les libellés et la source sont du
 * contenu, et ils doivent être dans le rendu serveur — sinon on a remplacé une
 * image lisible par un composant vide pour Google et pour qui ne charge pas le
 * script.
 */
import { describe, expect, it } from "vitest";
import { fireEvent, render } from "@testing-library/react";
import { BlogChart } from "./BlogChart";
import { chartAttrValue, type ChartInput } from "@/lib/forneria/blog-chart";
import { escapeHtmlAttr, normalizeBlogHtml } from "@/lib/forneria/blog-html";
import { splitArticleForDisplay } from "@/lib/forneria/blog-content";

const input: ChartInput = {
  type: "barres",
  titre: "Coût matière par mois",
  points: [
    { label: "Janvier", valeur: 2.4 },
    { label: "Février", valeur: 2.65 },
  ],
  unite: "€",
  source: "Relevés Forneria, 2026",
};

describe("BlogChart — le rendu sans JavaScript", () => {
  it("porte le titre, les valeurs, les libellés et la source", () => {
    const { container } = render(<BlogChart input={input} legende="Le coût grimpe de 40 %." />);
    const text = container.textContent ?? "";
    expect(text).toContain("Coût matière par mois");
    expect(text).toContain("2,4 €");
    expect(text).toContain("Février");
    expect(text).toContain("Relevés Forneria, 2026");
    expect(text).toContain("Le coût grimpe de 40 %.");
  });

  it("énumère les points pour un lecteur d'écran — ce que l'image ne faisait pas", () => {
    const { container } = render(<BlogChart input={input} />);
    expect(container.querySelector("desc")?.textContent).toContain("Janvier : 2,4 €");
  });

  it("ne rend rien quand les données ne se dessinent pas", () => {
    const { container } = render(<BlogChart input={{ ...input, points: [] }} />);
    expect(container.firstChild).toBeNull();
  });
});

describe("BlogChart — le survol", () => {
  it("montre le libellé et la valeur de la marque visée", () => {
    const { container } = render(<BlogChart input={input} />);
    expect(container.querySelector(".forn-chart-tip")).toBeNull();

    const mark = container.querySelector('[data-mark="1"]');
    if (!mark) throw new Error("marque introuvable");
    fireEvent.pointerEnter(mark);

    const tip = container.querySelector(".forn-chart-tip");
    expect(tip?.textContent).toContain("Février");
    expect(tip?.textContent).toContain("2,65 €");
  });

  it("donne la part d'un camembert, que le graphique ne dessine pas sur la part", () => {
    const { container } = render(
      <BlogChart
        input={{ ...input, type: "camembert", points: [{ label: "Sur place", valeur: 75 }, { label: "À emporter", valeur: 25 }] }}
      />,
    );
    const mark = container.querySelector('[data-mark="0"]');
    if (!mark) throw new Error("marque introuvable");
    fireEvent.pointerEnter(mark);
    expect(container.querySelector(".forn-chart-tip")?.textContent).toContain("75 %");
  });
});

describe("de blog_graphique à la page", () => {
  it("survit au trajet complet : bloc rendu, corps normalisé, article découpé, graphique dessiné", () => {
    // Exactement ce que visualReply colle dans le corps.
    const bloc =
      `<figure data-forneria-chart="${escapeHtmlAttr(chartAttrValue(input))}">` +
      `<img src="http://127.0.0.1:54321/storage/v1/object/public/pizzeria-media/platform/blog/x.svg" alt="${input.titre}">` +
      `<figcaption>Relevés Forneria, 2026</figcaption></figure>`;

    const normalized = normalizeBlogHtml(`<p>Avant.</p>${bloc}<p>Après.</p>`);
    if ("error" in normalized) throw new Error(normalized.error);

    const segments = splitArticleForDisplay(normalized.html);
    const chart = segments.find((s) => s.kind === "chart");
    if (chart?.kind !== "chart") throw new Error("le graphique n'a pas survécu au trajet");

    const { container } = render(<BlogChart input={chart.input} legende={chart.legende} />);
    expect(container.textContent).toContain("Coût matière par mois");
    expect(container.textContent).toContain("2,65 €");
    expect(container.textContent).toContain("Relevés Forneria, 2026");
  });
});
