import { describe, expect, it } from "vitest";
import { normalizeBlogHtml } from "./blog-html";

/** Le raccourci des cas qui doivent passer. */
const ok = (html: string) => {
  const r = normalizeBlogHtml(html);
  if ("error" in r) throw new Error(`refusé alors qu'il ne devait pas : ${r.error}`);
  return r.html;
};

/** Le raccourci des cas qui doivent être refusés. */
const err = (html: string) => {
  const r = normalizeBlogHtml(html);
  if (!("error" in r)) throw new Error("accepté alors qu'il devait être refusé");
  return r.error;
};

const MEDIA = "http://127.0.0.1:54321/storage/v1/object/public/pizzeria-media/platform/blog/x.webp";

describe("normalizeBlogHtml — le vocabulaire de l'éditeur", () => {
  it("laisse intact ce que TipTap sait reparser", () => {
    const html =
      "<h2>Le coût réel</h2><p>Un <strong>constat</strong> et une <em>nuance</em>.</p>" +
      "<ul><li>un point</li><li>un autre</li></ul><blockquote><p>Une citation.</p></blockquote>";
    expect(ok(html)).toBe(html);
  });

  it("accepte les titres H2 et H3, le code, les listes ordonnées et le filet", () => {
    const html = "<h3>Sous-partie</h3><ol><li><code>npm run dev</code></li></ol><hr>";
    expect(ok(html)).toBe(html);
  });

  it("refuse une balise hors vocabulaire en disant laquelle", () => {
    expect(err("<p>Avant</p><section><p>x</p></section>")).toMatch(/<section>/);
  });

  it("refuse un <svg> inline, et renvoie vers l'outil qui en fait une image", () => {
    expect(err('<p>x</p><svg viewBox="0 0 1 1"><rect/></svg>')).toMatch(/blog_schema/);
  });

  it("refuse une iframe", () => {
    expect(err('<p>Vidéo</p><iframe src="https://exemple.fr"></iframe>')).toMatch(/<iframe>/);
  });

  it("refuse un script, même vide", () => {
    expect(err("<p>Texte</p><script>alert(1)</script>")).toMatch(/script/i);
  });
});

describe("normalizeBlogHtml — les titres", () => {
  it("refuse un H1 dans le corps", () => {
    expect(err("<h1>Le titre</h1><p>Texte</p>")).toMatch(/H1/);
  });

  it("refuse un H1 même en majuscules ou avec un attribut", () => {
    expect(err('<H1 class="x">Titre</H1>')).toMatch(/H1/);
  });
});

describe("normalizeBlogHtml — tableaux et légendes", () => {
  it("laisse passer un tableau complet", () => {
    const html =
      "<table><thead><tr><th>Poste</th><th>Coût</th></tr></thead>" +
      "<tbody><tr><td>Farine</td><td>0,42 €</td></tr></tbody></table>";
    expect(ok(html)).toBe(html);
  });

  it("garde colspan et rowspan, seuls attributs de cellule que l'éditeur rende", () => {
    expect(ok('<table><tbody><tr><td colspan="2" rowspan="3">x</td></tr></tbody></table>')).toContain('colspan="2"');
  });

  it("retire les attributs de mise en forme d'un tableau", () => {
    expect(ok('<table border="1" style="width:100%"><tbody><tr><td>x</td></tr></tbody></table>')).not.toContain("border");
  });

  it("laisse passer une image légendée", () => {
    const html = `<figure><img src="${MEDIA}" alt="Un four"><figcaption>Relevés Forneria, 2026</figcaption></figure>`;
    expect(ok(html)).toBe(html);
  });
});

describe("normalizeBlogHtml — les liens", () => {
  it("garde un lien externe et ses attributs utiles", () => {
    const html = '<p><a href="https://forneria.fr" target="_blank" rel="noreferrer">Forneria</a></p>';
    expect(ok(html)).toBe(html);
  });

  it("garde un lien interne et une ancre", () => {
    expect(ok('<p><a href="/blog/le-cout">ici</a></p>')).toContain('href="/blog/le-cout"');
    expect(ok('<p><a href="#suite">plus bas</a></p>')).toContain('href="#suite"');
  });

  it("refuse un lien javascript:", () => {
    expect(err('<p><a href="javascript:alert(1)">clic</a></p>')).toMatch(/javascript/);
  });
});

describe("normalizeBlogHtml — les images", () => {
  it("accepte une image du stockage Forneria", () => {
    expect(ok(`<p><img src="${MEDIA}" alt="Une pizza"></p>`)).toContain(MEDIA);
  });

  it("refuse une image externe et renvoie vers l'import", () => {
    expect(err('<p><img src="https://images.example.com/a.jpg"></p>')).toMatch(/blog_importer_image/);
  });

  it("refuse une image sans src", () => {
    expect(err('<p><img alt="rien"></p>')).toMatch(/src/);
  });
});

describe("normalizeBlogHtml — le nettoyage silencieux", () => {
  it("retire style, class et id sans refuser le contenu", () => {
    expect(ok('<p style="color:red" class="x" id="y">Texte</p>')).toBe("<p>Texte</p>");
  });

  it("retire les commentaires HTML", () => {
    expect(ok("<p>Avant</p><!-- une note --><p>Après</p>")).toBe("<p>Avant</p><p>Après</p>");
  });

  it("ferme ce que l'auteur a laissé ouvert", () => {
    expect(ok("<p>Un paragraphe")).toBe("<p>Un paragraphe</p>");
  });

  it("laisse tomber une fermeture orpheline du vocabulaire", () => {
    expect(ok("<p>Texte</p></em>")).toBe("<p>Texte</p>");
  });

  it("refuse une fermeture orpheline hors vocabulaire — c'est du HTML de mise en page", () => {
    expect(err("<p>Texte</p></div>")).toMatch(/<div>/);
  });

  it("ne casse pas un & ni un guillemet dans un attribut", () => {
    expect(ok('<p><a href="https://x.fr/?a=1&b=2">lien</a></p>')).toContain("a=1&amp;b=2");
  });

  it("rend une chaîne vide pour une entrée vide", () => {
    expect(ok("")).toBe("");
  });
});

describe("normalizeBlogHtml — les données d'un graphique", () => {
  const data = '{"type":"barres","titre":"Coût matière","points":[{"label":"Janvier","valeur":2.4}],"unite":"€"}';
  const figure = (attr: string) =>
    `<figure data-forneria-chart="${attr.replace(/"/g, "&quot;")}"><img src="${MEDIA}" alt="Coût matière"><figcaption>Relevés Forneria.</figcaption></figure>`;

  it("garde l'attribut du graphique : c'est lui qui le rend vivant", () => {
    const out = ok(figure(data));
    expect(out).toContain("data-forneria-chart=");
    expect(out).toContain("&quot;titre&quot;:&quot;Coût matière&quot;");
  });

  it("refuse un attribut illisible plutôt que de le nettoyer en silence", () => {
    expect(err(figure("{ceci n'est pas du JSON"))).toMatch(/graphique/i);
  });

  it("refuse des données qui ne se dessineraient pas", () => {
    expect(err(figure('{"type":"camembert","titre":"Répartition","points":[{"label":"x","valeur":-3}]}'))).toMatch(/négative/i);
  });

  it("laisse passer une figure ordinaire, sans attribut", () => {
    const html = `<figure><img src="${MEDIA}" alt="Un four"><figcaption>Source.</figcaption></figure>`;
    expect(ok(html)).toBe(html);
  });
});
