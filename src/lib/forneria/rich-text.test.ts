import { describe, expect, it } from "vitest";
import { plainToRichHtml, richTextIsEmpty } from "./rich-text";

describe("plainToRichHtml", () => {
  it("convertit le texte brut en paragraphes et <br>", () => {
    expect(plainToRichHtml("Accroche\nsuite\n\nDécouverte")).toBe("<p>Accroche<br>suite</p><p>Découverte</p>");
  });

  it("échappe le HTML d'un texte brut", () => {
    expect(plainToRichHtml("a < b & c")).toBe("<p>a &lt; b &amp; c</p>");
  });

  it("laisse un corps déjà HTML tel quel", () => {
    const html = "<h2>Accroche</h2><p>Bonjour, je suis <strong>Pierre</strong>.</p>";
    expect(plainToRichHtml(html)).toBe(html);
  });

  it("renvoie une chaîne vide pour un corps vide", () => {
    expect(plainToRichHtml("  \n ")).toBe("");
  });
});

describe("richTextIsEmpty", () => {
  it("détecte le HTML sans texte visible", () => {
    expect(richTextIsEmpty("")).toBe(true);
    expect(richTextIsEmpty("<p></p>")).toBe(true);
    expect(richTextIsEmpty("<p>Bonjour</p>")).toBe(false);
  });
});
