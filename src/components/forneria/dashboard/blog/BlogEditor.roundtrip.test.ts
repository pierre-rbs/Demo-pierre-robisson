/**
 * Forneria — le test qui protège le contrat du blog.
 *
 * Ce que le serveur MCP écrit doit ressortir INTACT de l'éditeur. TipTap ne
 * signale rien quand il rencontre du balisage qu'il ne connaît pas : il
 * l'aplatit en silence, et l'article est amputé sans que personne ne le sache.
 * On charge donc ici, dans un vrai éditeur configuré comme celui du dashboard,
 * exactement ce que blog-html.ts autorise — et on vérifie que rien ne tombe.
 *
 * Si ce test casse après un changement de blog-html.ts, ce n'est pas le test
 * qu'il faut corriger : c'est que le vocabulaire autorisé a dépassé ce que
 * l'éditeur sait relire.
 */
import { describe, expect, it } from "vitest";
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { TableKit } from "@tiptap/extension-table";
import { CaptionedImage } from "./CaptionedImage";

const MEDIA = "http://localhost:54331/storage/v1/object/public/pizzeria-media/platform/blog/x.svg";

/** Le même montage que BlogEditor : c'est la référence, pas une approximation. */
function roundtrip(html: string): string {
  const editor = new Editor({
    extensions: [
      StarterKit.configure({ heading: { levels: [2, 3] }, link: { openOnClick: false } }),
      CaptionedImage.configure({ getArticleTitle: () => "" }),
      TableKit.configure({ table: { resizable: false } }),
    ],
    content: html,
  });
  const out = editor.getHTML();
  editor.destroy();
  return out;
}

describe("l'aller-retour dans l'éditeur", () => {
  it("garde le texte et sa mise en forme", () => {
    const out = roundtrip("<h2>Le coût réel</h2><p>Un <strong>constat</strong> et une <em>nuance</em>.</p>");
    expect(out).toContain("<h2>Le coût réel</h2>");
    expect(out).toContain("<strong>constat</strong>");
    expect(out).toContain("<em>nuance</em>");
  });

  it("garde un tableau, ses en-têtes et ses cellules", () => {
    const out = roundtrip(
      "<table><thead><tr><th>Poste</th><th>Coût</th></tr></thead>" +
        "<tbody><tr><td>Farine</td><td>0,42 €</td></tr></tbody></table>",
    );
    expect(out).toContain("<table");
    expect(out).toContain("Poste");
    expect(out).toContain("0,42 €");
  });

  it("garde la fusion de cellules", () => {
    const out = roundtrip('<table><tbody><tr><td colspan="2">Total</td></tr></tbody></table>');
    expect(out).toContain('colspan="2"');
  });

  it("garde l'image ET sa légende — c'est ce que l'extension existe pour faire", () => {
    const out = roundtrip(`<figure><img src="${MEDIA}" alt="Un four"><figcaption>Relevés Forneria, 2026</figcaption></figure>`);
    expect(out).toContain("<figcaption>Relevés Forneria, 2026</figcaption>");
    expect(out).toContain(MEDIA);
    expect(out).toContain('alt="Un four"');
  });

  it("laisse une image sans légende en <img> nu, sans <figure> vide", () => {
    const out = roundtrip(`<p><img src="${MEDIA}" alt="Une pizza"></p>`);
    expect(out).toContain(MEDIA);
    expect(out).not.toContain("<figure>");
  });

  it("garde un corps complet : titres, tableau, deux figures légendées", () => {
    const html = [
      "<h2>Ce que coûte une boule</h2>",
      "<p>Le prix a bougé.</p>",
      "<table><thead><tr><th>Poste</th><th>Coût</th></tr></thead><tbody><tr><td>Farine</td><td>0,42 €</td></tr></tbody></table>",
      `<figure><img src="${MEDIA}" alt="Graphique"><figcaption>Le coût grimpe de 40 %.</figcaption></figure>`,
      "<h3>Le détail</h3>",
      "<ul><li>un point</li><li>un autre</li></ul>",
      `<figure><img src="${MEDIA}" alt="Schéma"><figcaption>Trois étapes.</figcaption></figure>`,
    ].join("");
    const out = roundtrip(html);
    for (const needle of ["Ce que coûte une boule", "<table", "0,42 €", "Le coût grimpe de 40 %.", "Trois étapes.", "Le détail", "un autre"]) {
      expect(out).toContain(needle);
    }
    expect(out.match(/<figcaption>/g)).toHaveLength(2);
  });

  it("est stable : un second passage ne change plus rien", () => {
    const once = roundtrip(`<figure><img src="${MEDIA}" alt="x"><figcaption>Source.</figcaption></figure>`);
    expect(roundtrip(once)).toBe(once);
  });
});

describe("l'aller-retour d'un graphique", () => {
  const data = '{"type":"barres","titre":"Coût matière","points":[{"label":"Janvier","valeur":2.4}],"unite":"€"}';
  const figure = `<figure data-forneria-chart="${data.replace(/"/g, "&quot;")}"><img src="${MEDIA}" alt="Coût matière"><figcaption>Relevés Forneria, 2026</figcaption></figure>`;

  it("garde les données du graphique : sans elles, il redevient une image fixe", () => {
    const out = roundtrip(figure);
    expect(out).toContain("data-forneria-chart=");
    expect(out).toContain("&quot;titre&quot;:&quot;Coût matière&quot;");
    expect(out).toContain("<figcaption>Relevés Forneria, 2026</figcaption>");
  });

  it("garde les données même sans légende", () => {
    const out = roundtrip(figure.replace("<figcaption>Relevés Forneria, 2026</figcaption>", ""));
    expect(out).toContain("data-forneria-chart=");
    expect(out).not.toContain("<figcaption>");
  });

  it("est stable : un second passage ne change plus rien", () => {
    const once = roundtrip(figure);
    expect(roundtrip(once)).toBe(once);
  });
});
