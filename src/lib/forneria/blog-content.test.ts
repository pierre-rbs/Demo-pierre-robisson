import { describe, expect, it } from "vitest";
import {
  blogSeoAnalysis,
  blogWordCount,
  buildBlogFeedXml,
  buildBlogSitemapEntries,
  countInternalLinks,
  excerptFromHtml,
  hasH2,
  readingTimeMinutes,
  splitArticleForDisplay,
  stripHtml,
} from "./blog-content";

describe("stripHtml", () => {
  it("retire les balises et normalise les espaces", () => {
    expect(stripHtml("<p>Bonjour <strong>le</strong> monde</p>")).toBe("Bonjour le monde");
  });

  it("décode les entités usuelles", () => {
    expect(stripHtml("<p>Marge &amp; fils&nbsp;: &quot;pizza&quot;</p>")).toBe('Marge & fils : "pizza"');
  });

  it("renvoie une chaîne vide pour du HTML sans texte", () => {
    expect(stripHtml("<p></p><h2></h2>")).toBe("");
  });
});

describe("blogWordCount", () => {
  it("compte les mots accentués du texte visible", () => {
    expect(blogWordCount("<p>Une pâte bien pétrie</p><h2>Cuisson</h2>")).toBe(5);
  });

  it("vaut 0 pour un HTML vide", () => {
    expect(blogWordCount("")).toBe(0);
    expect(blogWordCount("<p></p>")).toBe(0);
  });
});

describe("hasH2", () => {
  it("détecte <h2> nu et avec attributs", () => {
    expect(hasH2("<h2>Titre</h2>")).toBe(true);
    expect(hasH2('<h2 class="x">Titre</h2>')).toBe(true);
  });

  it("ignore les autres niveaux et les faux positifs", () => {
    expect(hasH2("<h3>Titre</h3>")).toBe(false);
    expect(hasH2("<h20>bizarre</h20>")).toBe(false);
    expect(hasH2("")).toBe(false);
  });
});

describe("readingTimeMinutes", () => {
  it("vaut 1 minute minimum", () => {
    expect(readingTimeMinutes("<p>court</p>")).toBe(1);
    expect(readingTimeMinutes("")).toBe(1);
  });

  it("arrondit au supérieur (200 mots/min)", () => {
    const words = Array.from({ length: 201 }, (_, i) => `mot${i}`).join(" ");
    expect(readingTimeMinutes(`<p>${words}</p>`)).toBe(2);
  });
});

describe("excerptFromHtml", () => {
  it("renvoie le texte entier s'il tient dans la limite", () => {
    expect(excerptFromHtml("<p>Petit texte</p>", 50)).toBe("Petit texte");
  });

  it("tronque au dernier mot entier avec une ellipse", () => {
    const excerpt = excerptFromHtml("<p>La pizza napolitaine demande une longue fermentation</p>", 20);
    expect(excerpt).toBe("La pizza napolitaine…");
    expect(excerpt.length).toBeLessThanOrEqual(22);
  });
});

describe("blogSeoAnalysis", () => {
  const goodInput = {
    title: "t".repeat(55),
    description: "d".repeat(150),
    slug: "commande-en-ligne-pizzeria",
    coverImageUrl: "https://exemple.fr/cover.webp",
    contentHtml: `<h2>Section</h2><p><a href="/simulateur">le simulateur</a> et <a href="/blog/four">le four</a> ${Array.from({ length: 800 }, (_, i) => `mot${i}`).join(" ")}</p>`,
    relatedSlugs: ["a", "b"],
  };

  it("score 100 quand tous les critères sont remplis", () => {
    const { criteria, score } = blogSeoAnalysis(goodInput);
    expect(score).toBe(100);
    expect(criteria).toHaveLength(8);
    expect(criteria.every((c) => c.ok)).toBe(true);
  });

  it("score 0 pour un article vide", () => {
    const { criteria, score } = blogSeoAnalysis({
      title: "",
      description: "",
      slug: "",
      coverImageUrl: null,
      contentHtml: "",
      relatedSlugs: [],
    });
    expect(score).toBe(0);
    expect(criteria.every((c) => !c.ok)).toBe(true);
  });

  it("échoue critère par critère hors des bornes", () => {
    const withTitle = blogSeoAnalysis({ ...goodInput, title: "Trop court" });
    expect(withTitle.criteria.find((c) => c.id === "title")?.ok).toBe(false);

    const withDesc = blogSeoAnalysis({ ...goodInput, description: "d".repeat(161) });
    expect(withDesc.criteria.find((c) => c.id === "description")?.ok).toBe(false);

    const withSlug = blogSeoAnalysis({ ...goodInput, slug: "s".repeat(61) });
    expect(withSlug.criteria.find((c) => c.id === "slug")?.ok).toBe(false);

    const withRelated = blogSeoAnalysis({ ...goodInput, relatedSlugs: ["a"] });
    expect(withRelated.criteria.find((c) => c.id === "related")?.ok).toBe(false);

    const withoutLinks = blogSeoAnalysis({ ...goodInput, contentHtml: "<h2>S</h2><p>Sans lien.</p>" });
    expect(withoutLinks.criteria.find((c) => c.id === "internal-links")?.ok).toBe(false);
  });
});

describe("countInternalLinks", () => {
  it("compte les liens qui mènent ailleurs sur le site", () => {
    const html = '<p><a href="/simulateur">a</a> <a href=\'/blog/four\'>b</a></p>';
    expect(countInternalLinks(html)).toBe(2);
  });

  it("ignore les liens externes et les ancres", () => {
    const html = '<p><a href="https://google.fr">a</a><a href="#suite">b</a><a href="mailto:x@y.fr">c</a></p>';
    expect(countInternalLinks(html)).toBe(0);
  });

  it("vaut 0 sur un corps sans lien", () => {
    expect(countInternalLinks("<p>Rien.</p>")).toBe(0);
  });
});

describe("buildBlogSitemapEntries", () => {
  const now = new Date("2026-08-01T00:00:00Z");

  it("contient toujours l'index /blog en tête", () => {
    const entries = buildBlogSitemapEntries("https://forneria.fr", [], now);
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ url: "https://forneria.fr/blog", priority: 0.7 });
  });

  it("ajoute chaque article avec lastModified = updated_at et tolère le slash final", () => {
    const entries = buildBlogSitemapEntries(
      "https://forneria.fr/",
      [
        { slug: "four-a-bois", category: "metier", published_at: "2026-07-01T00:00:00Z", updated_at: "2026-07-15T00:00:00Z" },
        { slug: "click-collect", category: "metier", published_at: "2026-07-10T00:00:00Z", updated_at: "2026-07-10T00:00:00Z" },
      ],
      now,
    );
    expect(entries.map((e) => e.url)).toEqual([
      "https://forneria.fr/blog",
      "https://forneria.fr/blog/four-a-bois",
      "https://forneria.fr/blog/click-collect",
      "https://forneria.fr/blog/categorie/metier",
    ]);
    expect(entries[1].lastModified).toEqual(new Date("2026-07-15T00:00:00Z"));
  });

  it("n'ajoute que les catégories peuplées, dans l'ordre du catalogue", () => {
    const entries = buildBlogSitemapEntries(
      "https://forneria.fr",
      [
        { slug: "a", category: "metier", published_at: null, updated_at: "2026-07-01T00:00:00Z" },
        { slug: "b", category: "gestion", published_at: null, updated_at: "2026-07-02T00:00:00Z" },
      ],
      now,
    );
    const categories = entries.filter((e) => e.url.includes("/categorie/")).map((e) => e.url);
    expect(categories).toEqual([
      "https://forneria.fr/blog/categorie/gestion",
      "https://forneria.fr/blog/categorie/metier",
    ]);
  });

  it("date une catégorie de son article le plus récemment modifié", () => {
    const entries = buildBlogSitemapEntries(
      "https://forneria.fr",
      [
        { slug: "a", category: "gestion", published_at: null, updated_at: "2026-07-01T00:00:00Z" },
        { slug: "b", category: "gestion", published_at: null, updated_at: "2026-07-20T00:00:00Z" },
      ],
      now,
    );
    const categorie = entries.find((e) => e.url.endsWith("/categorie/gestion"));
    expect(categorie?.lastModified).toEqual(new Date("2026-07-20T00:00:00Z"));
  });
});

describe("buildBlogFeedXml", () => {
  const now = new Date("2026-08-01T00:00:00Z");
  const meta = { title: "Le blog", description: "Des conseils" };

  it("annonce le canal, son lien self et la langue", () => {
    const xml = buildBlogFeedXml("https://forneria.fr/", [], now, meta);
    expect(xml).toContain('<rss version="2.0"');
    expect(xml).toContain("<link>https://forneria.fr/blog</link>");
    expect(xml).toContain('<atom:link href="https://forneria.fr/blog/feed.xml" rel="self"');
    expect(xml).toContain("<language>fr-FR</language>");
    expect(xml).toContain("<lastBuildDate>Sat, 01 Aug 2026 00:00:00 GMT</lastBuildDate>");
    expect(xml).not.toContain("<item>");
  });

  it("rend un article avec sa date de publication au format RFC 822", () => {
    const xml = buildBlogFeedXml(
      "https://forneria.fr",
      [
        {
          slug: "four-a-bois",
          title: "Le four à bois",
          description: "Ce qu'il coûte",
          category: "metier",
          published_at: "2026-07-15T09:30:00Z",
          updated_at: "2026-07-20T00:00:00Z",
        },
      ],
      now,
      meta,
    );
    expect(xml).toContain("<link>https://forneria.fr/blog/four-a-bois</link>");
    expect(xml).toContain('<guid isPermaLink="true">https://forneria.fr/blog/four-a-bois</guid>');
    expect(xml).toContain("<pubDate>Wed, 15 Jul 2026 09:30:00 GMT</pubDate>");
    expect(xml).toContain("<category>Métier de pizzaiolo</category>");
  });

  it("retombe sur updated_at quand l'article n'a pas de date de publication", () => {
    const xml = buildBlogFeedXml(
      "https://forneria.fr",
      [
        {
          slug: "x",
          title: "X",
          description: "",
          category: "gestion",
          published_at: null,
          updated_at: "2026-07-20T00:00:00Z",
        },
      ],
      now,
      meta,
    );
    expect(xml).toContain("<pubDate>Mon, 20 Jul 2026 00:00:00 GMT</pubDate>");
  });

  it("échappe le XML des titres et descriptions", () => {
    const xml = buildBlogFeedXml(
      "https://forneria.fr",
      [
        {
          slug: "x",
          title: "Marge & coût < 30 %",
          description: 'Le « juste » prix',
          category: "gestion",
          published_at: "2026-07-15T09:30:00Z",
          updated_at: "2026-07-15T09:30:00Z",
        },
      ],
      now,
      meta,
    );
    expect(xml).toContain("<title>Marge &amp; coût &lt; 30 %</title>");
    expect(xml).not.toMatch(/<title>[^<]*&(?!amp;|lt;|gt;|quot;|apos;)/);
  });
});

describe("splitArticleForDisplay — les graphiques sortent du flux HTML", () => {
  const MEDIA = "http://127.0.0.1:54321/storage/v1/object/public/pizzeria-media/platform/blog/x.svg";
  const data = '{"type":"barres","titre":"Coût matière","points":[{"label":"Janvier","valeur":2.4}],"unite":"€"}';
  const figure = (attr: string) =>
    `<figure data-forneria-chart="${attr.replace(/"/g, "&quot;")}"><img src="${MEDIA}" alt="Coût matière"><figcaption>Relevés Forneria, 2026</figcaption></figure>`;

  it("rend un seul segment quand l'article n'a pas de graphique", () => {
    const html = "<p>Le prix a bougé.</p>";
    expect(splitArticleForDisplay(html)).toEqual([{ kind: "html", html }]);
  });

  it("coupe autour du graphique et en relit les données et la légende", () => {
    const segments = splitArticleForDisplay(`<p>Avant.</p>${figure(data)}<p>Après.</p>`);
    expect(segments.map((s) => s.kind)).toEqual(["html", "chart", "html"]);
    expect(segments[0]).toEqual({ kind: "html", html: "<p>Avant.</p>" });
    const chart = segments[1];
    if (chart.kind !== "chart") throw new Error("segment de graphique attendu");
    expect(chart.input.titre).toBe("Coût matière");
    expect(chart.input.points).toEqual([{ label: "Janvier", valeur: 2.4 }]);
    expect(chart.legende).toBe("Relevés Forneria, 2026");
    expect(segments[2]).toEqual({ kind: "html", html: "<p>Après.</p>" });
  });

  it("laisse la figure en HTML quand les données sont illisibles : l'image reste", () => {
    const html = `<p>Avant.</p>${figure("{cassé")}`;
    const segments = splitArticleForDisplay(html);
    expect(segments).toEqual([{ kind: "html", html }]);
  });

  it("tient deux graphiques dans le même article", () => {
    const segments = splitArticleForDisplay(`${figure(data)}<p>Entre les deux.</p>${figure(data)}`);
    expect(segments.map((s) => s.kind)).toEqual(["chart", "html", "chart"]);
  });
});
