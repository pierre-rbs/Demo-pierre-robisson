import { describe, expect, it } from "vitest";
import { FORUM_HTML_MAX, FORUM_MAX_IMAGES, forumExcerpt, quoteHtml, sanitizeForumHtml } from "./forum-html";

/** Le raccourci des cas qui doivent passer. */
const ok = (html: string) => {
  const r = sanitizeForumHtml(html);
  if ("error" in r) throw new Error(`refusé alors qu'il ne devait pas : ${r.error}`);
  return r;
};

/** Le raccourci des cas qui doivent être refusés. */
const err = (html: string) => {
  const r = sanitizeForumHtml(html);
  if (!("error" in r)) throw new Error(`accepté alors qu'il devait être refusé : ${r.html}`);
  return r.error;
};

/** Le HTML rendu doit repasser par la même porte sans bouger d'un octet. */
const stable = (input: string) => {
  const first = sanitizeForumHtml(input);
  if ("error" in first) return;
  const second = sanitizeForumHtml(first.html);
  if ("error" in second) throw new Error(`le rendu de « ${input} » est refusé au second passage : ${second.error}`);
  expect(second.html, `second passage de « ${input} »`).toBe(first.html);
  expect(second.text, `texte au second passage de « ${input} »`).toBe(first.text);
};

const MEDIA = "https://xyz.supabase.co/storage/v1/object/public/pizzeria-media/platform/forum/abc/x.webp";
const IMG = `<img src="${MEDIA}" alt="" loading="lazy">`;

describe("sanitizeForumHtml — ce qui passe", () => {
  it("laisse intact un message déjà propre", () => {
    const html =
      "<p>Un <strong>constat</strong> et une <em>nuance</em>.</p>" +
      "<ul><li>un point</li><li>un autre</li></ul><blockquote><p>Une citation.</p></blockquote>";
    expect(ok(html).html).toBe(html);
  });

  it("garde le code, la liste ordonnée, le barré, le souligné et le filet", () => {
    const html = "<p><code>npm run dev</code> <s>faux</s> <u>vrai</u></p><ol><li>un</li></ol><hr><pre>a\n  b</pre>";
    expect(ok(html).html).toBe(html);
  });

  it("ramène b, i, del et strike à strong, em et s", () => {
    expect(ok("<p><b>a</b> <i>b</i> <del>c</del> <strike>d</strike></p>").html).toBe(
      "<p><strong>a</strong> <em>b</em> <s>c</s> <s>d</s></p>",
    );
  });

  it("enveloppe le texte libre de la racine dans un <p>", () => {
    expect(ok("Bonjour <strong>à tous</strong>").html).toBe("<p>Bonjour <strong>à tous</strong></p>");
  });

  it("rend le texte nu, entités décodées et blanc replié", () => {
    const r = ok("<p>a&nbsp;&amp;&nbsp;b   &lt;3</p>\n\n<p>c</p>");
    expect(r.text).toBe("a & b <3 c");
    expect(r.html).toBe("<p>a&nbsp;&amp;&nbsp;b &lt;3</p><p>c</p>");
  });
});

describe("sanitizeForumHtml — les vecteurs d'attaque", () => {
  it("laisse tomber une image qui n'est pas hébergée par Forneria, onerror compris", () => {
    const r = ok("<p>ok</p><img src=x onerror=alert(1)>");
    expect(r.html).toBe("<p>ok</p>");
  });

  it("laisse tomber un lien javascript: quelle que soit sa casse, en gardant le texte", () => {
    expect(ok('<p><a href="jAvAsCrIpT:alert(1)">clic</a></p>').html).toBe("<p>clic</p>");
  });

  it("laisse tomber un lien javascript: déguisé en entités", () => {
    expect(ok('<p><a href="&#106;avascript:alert(1)">clic</a></p>').html).toBe("<p>clic</p>");
    expect(ok('<p><a href="&#x6A;avascript:alert(1)">clic</a></p>').html).toBe("<p>clic</p>");
  });

  it("retire un <svg> avec tout ce qu'il contient", () => {
    expect(ok("<p>ok</p><svg><script>alert(1)</script></svg>").html).toBe("<p>ok</p>");
  });

  it("retire un <script> dans un <p> avec son contenu", () => {
    expect(ok("<p>ok<script>alert(1)</script> encore</p>").html).toBe("<p>ok encore</p>");
  });

  it("retire un <style> et un <script> jamais fermés jusqu'à la fin", () => {
    expect(ok("<p>ok</p><style>p{display:none}").html).toBe("<p>ok</p>");
    expect(ok("<p>ok</p><script>alert(1)").html).toBe("<p>ok</p>");
  });

  it("retire les balises dangereuses dans toutes leurs graphies", () => {
    expect(ok("<p>ok</p><SCRIPT type='x'>a</SCRIPT><iframe src=x></iframe><object></object><form><input></form>").html).toBe(
      "<p>ok</p>",
    );
  });

  it("ne se laisse pas reconstituer un <script> par retrait", () => {
    expect(ok("<p>ok</p><scr<script></script>ipt>alert(1)</script>").html).toBe("<p>ok</p>");
  });

  it("ne garde que href sur un lien externe, avec le rel du forum", () => {
    expect(ok('<p><a href="https://x.com" target="_blank" onclick="alert(1)">lien</a></p>').html).toBe(
      '<p><a href="https://x.com" rel="nofollow ugc noopener">lien</a></p>',
    );
  });

  it("traite un lien protocole-relatif comme externe", () => {
    expect(ok('<p><a href="//evil.com/x">lien</a></p>').html).toContain('rel="nofollow ugc noopener"');
    expect(ok('<p><a href="/\\evil.com/x">lien</a></p>').html).toContain('rel="nofollow ugc noopener"');
  });

  it("retire style, class, id et les gestionnaires d'événements partout", () => {
    expect(ok('<p style="x" class="y" id="z" onclick="a()">ok</p>').html).toBe("<p>ok</p>");
  });

  it("échappe un « < » ou un « > » perdu dans le texte", () => {
    expect(ok("<p>2 < 3 et 4 > 1</p>").html).toBe("<p>2 &lt; 3 et 4 &gt; 1</p>");
    expect(ok("<p>oui <b 2").html).toBe("<p>oui &lt;b 2</p>");
  });

  it("retire commentaires, DOCTYPE et instructions de traitement", () => {
    expect(ok("<!DOCTYPE html><?xml version='1'?><!-- x --><p>ok</p><!-- jamais fermé <p>caché</p>").html).toBe("<p>ok</p>");
  });

  it("borne la profondeur d'imbrication", () => {
    const deep = "<blockquote>".repeat(200) + "fond" + "</blockquote>".repeat(200);
    const r = ok(deep);
    expect((r.html.match(/<blockquote>/g) ?? []).length).toBeLessThan(40);
    expect(r.text).toBe("fond");
  });

  it("répond en un temps raisonnable à une soupe de guillemets déséquilibrés", () => {
    const soup = "<a href='x ".repeat(3000) + "<p>fin</p>";
    const start = Date.now();
    ok(soup);
    expect(Date.now() - start).toBeLessThan(3000);
  });
});

describe("sanitizeForumHtml — la mise en page étrangère", () => {
  it("efface un <div> en gardant le paragraphe qu'il contient", () => {
    expect(ok('<div style="x"><p>ok</p></div>').html).toBe("<p>ok</p>");
  });

  it("sépare deux <div> collés en deux paragraphes", () => {
    expect(ok("<div>ligne 1</div><div>ligne 2</div>").html).toBe("<p>ligne 1</p><p>ligne 2</p>");
  });

  it("rend un titre comme un paragraphe en gras", () => {
    expect(ok("<h2>Titre</h2><p>x</p>").html).toBe("<p><strong>Titre</strong></p><p>x</p>");
  });

  it("garde le texte d'un tableau dans des paragraphes", () => {
    expect(ok("<table><tr><td>a</td><td>b</td></tr></table>").html).toBe("<p>a</p><p>b</p>");
  });

  it("efface une balise en ligne inconnue sans toucher au texte", () => {
    expect(ok('<p>a <span style="x">b</span> c</p>').html).toBe("<p>a b c</p>");
  });

  it("garde le gras d'un bloc collé depuis un éditeur, de part et d'autre du paragraphe", () => {
    expect(ok("<strong>a<p>b</p>c</strong>").html).toBe("<p><strong>a</strong></p><p><strong>b</strong></p><p><strong>c</strong></p>");
  });

  it("ferme un <p> resté ouvert quand un bloc s'ouvre", () => {
    expect(ok("<p>a<ul><li>b</li></ul></p>").html).toBe("<p>a</p><ul><li>b</li></ul>");
  });

  it("ferme un <li> resté ouvert quand le suivant s'ouvre", () => {
    expect(ok("<ul><li>a<li>b</ul>").html).toBe("<ul><li>a</li><li>b</li></ul>");
  });

  it("enveloppe dans un <li> ce qu'une liste contient sans item", () => {
    expect(ok("<ul>a<p>b</p></ul>").html).toBe("<ul><li>a<p>b</p></li></ul>");
    expect(ok("<ol><p>a</p><li>b</li></ol>").html).toBe("<ol><li><p>a</p></li><li>b</li></ol>");
  });

  it("efface un <li> hors liste et sépare ce qu'il séparait", () => {
    expect(ok("<li>a</li><li>b</li>").html).toBe("<p>a</p><p>b</p>");
  });

  it("garde deux lignes d'une citation sur deux lignes", () => {
    expect(ok("<blockquote><div>a</div><div>b</div></blockquote>").html).toBe("<blockquote>a<br>b</blockquote>");
  });
});

describe("sanitizeForumHtml — le blanc et le vide", () => {
  it("retire les paragraphes vides et ceux qui ne contiennent qu'un <br>", () => {
    expect(ok("<p>a</p><p></p><p><br></p><p>&nbsp;</p><p> </p><p>b</p>").html).toBe("<p>a</p><p>b</p>");
  });

  it("limite une rafale de <br> à deux et n'en laisse pas en bord de bloc", () => {
    expect(ok("<p><br>a<br><br><br><br>b<br></p>").html).toBe("<p>a<br><br>b</p>");
  });

  it("rogne le blanc collé aux bords d'un bloc, à travers l'inline", () => {
    expect(ok("<p> <strong> a </strong> b </p>").html).toBe("<p><strong>a </strong>b</p>");
  });

  it("efface une balise en ligne vide sans perdre l'espace qu'elle portait", () => {
    expect(ok("<p>a<strong> </strong>b <em></em></p>").html).toBe("<p>a b</p>");
  });

  it("préserve le blanc dans un <pre>", () => {
    const html = "<pre>  deux\n\n    quatre  </pre>";
    expect(ok(html).html).toBe(html);
  });

  it("refuse un message vide, quelle que soit sa forme", () => {
    expect(err("")).toBe("Le message est vide.");
    expect(err("   \n ")).toBe("Le message est vide.");
    expect(err("<p></p><br><div></div>")).toBe("Le message est vide.");
    expect(err("<p>&nbsp;</p>")).toBe("Le message est vide.");
    expect(err("<p>x</p>")).toBe("Le message est vide.");
  });

  it("accepte un message qui n'est qu'une image", () => {
    const r = ok(`<img src="${MEDIA}">`);
    expect(r.html).toBe(`<p>${IMG}</p>`);
    expect(r.text).toBe("");
  });

  it("refuse un message trop long", () => {
    expect(err("<p>" + "a".repeat(FORUM_HTML_MAX) + "</p>")).toBe("Message trop long (40 000 caractères au maximum).");
  });

  it("refuse un message dont la forme enregistrée dépasserait la limite", () => {
    const link = '<a href="https://x.fr/a">l</a>';
    const input = "<p>" + link.repeat(Math.floor((FORUM_HTML_MAX - 10) / link.length)) + "</p>";
    expect(input.length).toBeLessThanOrEqual(FORUM_HTML_MAX);
    expect(err(input)).toMatch(/trop long/);
  });
});

describe("sanitizeForumHtml — les liens et les images", () => {
  it("garde un lien interne sans rel", () => {
    expect(ok('<p><a href="/forum/sujet-1">ici</a> <a href="#haut">haut</a></p>').html).toBe(
      '<p><a href="/forum/sujet-1">ici</a> <a href="#haut">haut</a></p>',
    );
  });

  it("met le rel du forum sur mailto et tel", () => {
    expect(ok('<p><a href="mailto:a@b.fr">mail</a></p>').html).toContain('href="mailto:a@b.fr" rel="nofollow ugc noopener"');
    expect(ok('<p><a href="tel:+33600000000">tel</a></p>').html).toContain('href="tel:+33600000000" rel=');
  });

  it("laisse tomber un lien sans href en gardant le texte", () => {
    expect(ok('<p><a name="x">texte</a></p>').html).toBe("<p>texte</p>");
  });

  it("ne casse pas un & dans un href, ni un guillemet", () => {
    expect(ok('<p><a href="https://x.fr/?a=1&b=2">lien</a></p>').html).toContain('href="https://x.fr/?a=1&amp;b=2"');
    expect(ok('<p><a href="https://x.fr/?a=1&amp;b=2">lien</a></p>').html).toContain('href="https://x.fr/?a=1&amp;b=2"');
  });

  it("garde une image Forneria avec son alt, en chargement différé", () => {
    expect(ok(`<p><img src="${MEDIA}" alt="Le four" width="10" onload="x()"></p>`).html).toBe(
      `<p><img src="${MEDIA}" alt="Le four" loading="lazy"></p>`,
    );
  });

  it("tronque un alt interminable", () => {
    const r = ok(`<p><img src="${MEDIA}" alt="${"a".repeat(300)}"></p>`);
    expect(r.html).toContain(`alt="${"a".repeat(200)}"`);
  });

  it("laisse tomber la septième image", () => {
    const r = ok("<p>photos</p>" + `<img src="${MEDIA}">`.repeat(FORUM_MAX_IMAGES + 1));
    expect((r.html.match(/<img /g) ?? []).length).toBe(FORUM_MAX_IMAGES);
  });

  it("ne rend jamais un lien dans un lien", () => {
    expect(ok('<p><a href="/a">x<a href="/b">y</a></a></p>').html).toBe('<p><a href="/a">x</a><a href="/b">y</a></p>');
  });
});

describe("sanitizeForumHtml — l'idempotence", () => {
  const INPUTS = [
    '<div style="x"><b>Bonjour</b> <i>tout</i> le monde<br><br><br></div><div>ligne 2</div>',
    "<ul><li>a<ul><li>b<li>c</ul><li>d</ul>texte après",
    `<blockquote><p><a href="/u/x">@x</a> : citation</p></blockquote><p>Réponse avec <img src="${MEDIA}" alt="four"> et <a href="https://x.fr">lien</a></p>`,
    '<p>xss<img src=x onerror=alert(1)><a href="javascript:alert(1)">j</a><svg><script>1</script></svg><script>2</script></p>',
    "<pre>  code\n\n  <b>gras</b>  </pre>\n<h2> Titre </h2><table><tr><td>a</td><td>b</td></tr></table>",
    "<strong>a<p>b</p>c</strong><em>d<hr>e</em>",
    "<p>AT&T &amp; co &lt;3 &#233;t&#xE9; 2 < 3 > 1 &nbsp; fin</p>",
    "<a href='/x'><h2>titre lié</h2></a><li>orphelin</li></div><p>fin</p></p></em>",
    "<ol><p>a</p><li><blockquote>b<li>c</blockquote></li></ol>",
    "<p>a<br><strong><br></strong><br>b<strong> </strong>c</p>",
  ];

  for (const input of INPUTS) {
    it(`est stable sur « ${input.slice(0, 50)}… »`, () => stable(input));
  }

  it("est stable sur des centaines de soupes de balises aléatoires", () => {
    const fragments = [
      "<p>", "</p>", "<b>", "</b>", "<em>", "</em>", "<ul>", "</ul>", "<ol>", "<li>", "</li>", "<br>", "<hr>",
      "<blockquote>", "</blockquote>", "<pre>", "</pre>", "<h2>", "</h2>", "<div>", "</div>", "<span>", "</span>",
      '<a href="/x">', '<a href="https://e.fr">', "</a>", `<img src="${MEDIA}" alt="i">`, "<img src=x>",
      "<code>", "</code>", "<script>1</script>", "<table><tr><td>", "</td></tr></table>", "<u>", "</u>",
      " ", "\n", "x", "y ", " z", "&amp;", "&", "<", ">", "&nbsp;", "&#233;", "<!-- c -->", "<p",
    ];
    let seed = 20260922;
    const rnd = () => {
      seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff;
      return seed / 0x7fffffff;
    };
    for (let i = 0; i < 400; i++) {
      const n = 1 + Math.floor(rnd() * 24);
      let s = "";
      for (let j = 0; j < n; j++) s += fragments[Math.floor(rnd() * fragments.length)];
      stable(s);
    }
  });

  it("est stable sur le bloc d'une citation", () => {
    const q = quoteHtml({ username: "marco", href: "/forum/u/marco", text: 'Il a dit "non" & <si>' });
    expect(ok(q).html).toBe(q);
  });
});

describe("quoteHtml", () => {
  it("échappe le nom, le lien et le texte", () => {
    expect(quoteHtml({ username: 'a<b>"c', href: "/u/a", text: "1 < 2 & 3" })).toBe(
      '<blockquote><p><a href="/u/a">@a&lt;b&gt;&quot;c</a> : 1 &lt; 2 &amp; 3</p></blockquote>',
    );
  });

  it("tronque le texte cité à 280 caractères", () => {
    const q = quoteHtml({ username: "x", href: "/u/x", text: "mot ".repeat(200) });
    expect(q).toContain("…");
    expect(q.length).toBeLessThan(340);
  });

  it("retombe sur « # » si le lien n'est pas un chemin interne", () => {
    expect(quoteHtml({ username: "x", href: "https://evil.com", text: "t" })).toContain('href="#"');
    expect(quoteHtml({ username: "x", href: "//evil.com", text: "t" })).toContain('href="#"');
  });
});

describe("forumExcerpt", () => {
  it("rend tel quel un texte assez court", () => {
    expect(forumExcerpt("Une pâte à 65 % d'hydratation.")).toBe("Une pâte à 65 % d'hydratation.");
  });

  it("coupe sur un mot et ajoute des points de suspension", () => {
    expect(forumExcerpt("Une pâte à soixante-cinq pour cent, pousse lente, four à bois", 30)).toBe("Une pâte à soixante-cinq pour…");
  });

  it("coupe net quand aucun espace n'est à portée", () => {
    expect(forumExcerpt("a".repeat(50), 10)).toBe("aaaaaaaaaa…");
  });

  it("ne laisse pas une virgule avant les points de suspension", () => {
    expect(forumExcerpt("Farine, eau, sel, levure", 12)).toBe("Farine, eau…");
  });

  it("compte les emojis comme un caractère et ne les coupe pas", () => {
    expect(forumExcerpt("🍕".repeat(5), 3)).toBe("🍕🍕🍕…");
  });
});
