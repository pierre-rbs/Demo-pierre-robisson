import "server-only";
/**
 * Forneria — les outils MCP de l'espace « Blog » (forneria.fr/blog).
 *
 * PRINCIPE, repris de content-tools.ts : le MCP ne pense pas. Il donne le
 * contexte et il enregistre. Le cerveau, c'est Claude Desktop.
 *
 * ⚠ UNE EXCEPTION, ET UNE SEULE : blog_generer_couverture appelle un modèle
 * d'image et SE PAIE. C'est le seul outil de tout ce serveur qui coûte quelque
 * chose ; le coût part au journal platform_cost, et sa description le dit en
 * premier. Partout ailleurs le principe tient : aucun appel LLM ici.
 *
 * POURQUOI LE CORPS EST VALIDÉ (normalizeBlogHtml) : le corps est relu par
 * TipTap dès qu'un humain rouvre l'article dans le dashboard, et ce qui sort
 * de son vocabulaire disparaît alors SANS ERREUR — un tableau est aplati, une
 * image en data-URL est purement supprimée (allowBase64: false). Ce n'est pas
 * une question de sécurité, c'est une question de fidélité : ce que Claude
 * écrit doit ressortir intact de l'éditeur.
 *
 * La validation vit ICI et pas dans blog-store.ts, à dessein : le noyau sert
 * aussi le dashboard, où le HTML vient déjà de TipTap. Y poser le contrôle
 * rendrait insauvegardable un vieil article contenant du collé-hors-éditeur,
 * pour protéger d'un problème que le dashboard n'a pas. Le jour où un audit
 * confirme que tous les articles en base passent, ce contrôle peut descendre
 * d'un cran.
 *
 * Toutes les écritures passent par blog-store.ts, le même noyau que les server
 * actions du dashboard : une seule implémentation des invariants, deux portes
 * d'entrée, et revalidatePath garde /blog et le sitemap à jour dans la foulée.
 *
 * Les sorties sont du TEXTE, pas du JSON : c'est un modèle qui les lit. Les
 * identifiants restent bruts pour pouvoir être renvoyés en argument.
 *
 * Les arguments sont décrits en JSON Schema littéral — pas de zod, l'ajouter à
 * la racine met la résolution npm en conflit avec le peer zod@3 d'openai. Et
 * les `default` du schéma sont DÉCLARATIFS : chaque handler pose son repli.
 */
import { fromJsonSchema, type McpServer } from "@modelcontextprotocol/server";

import { getPostForAdmin, listBlogGuidelines, listPostsForAdmin } from "../blog";
import * as store from "../blog-store";
import { escapeHtmlAttr, normalizeBlogHtml, BLOG_HTML_VOCABULARY } from "../blog-html";
import { buildChartSvg, chartAttrValue, CHART_TYPES, type ChartInput, type ChartPoint, type ChartType } from "../blog-chart";
import {
  DATA_URL_MAX_BYTES,
  IMAGE_MIMES,
  fetchSource,
  generateBlogCover,
  rehostBlogImage,
  storeBlogSvg,
} from "../blog-media";
import { buildBlogCoverPrompt, normalizeScene } from "../blog-image-prompt";
import { parisInstant } from "../content-publish";
import {
  BLOG_CATEGORIES,
  BLOG_GUIDELINE_SECTIONS,
  BLOG_STATUSES,
  blogCategoryLabel,
  blogSectionLabel,
  blogSeoAnalysis,
  blogStatusLabel,
  blogWordCount,
} from "../blog-content";
import type { BlogGuidelineRow, BlogPostRow } from "../blog";

type JsonSchema = Parameters<typeof fromJsonSchema>[0];
/** Un schéma d'arguments, typé côté handler. */
const args = <T>(schema: JsonSchema) => fromJsonSchema<T>(schema);

const CATEGORY_ENUM = BLOG_CATEGORIES.map((c) => c.value);
const CHART_TYPE_ENUM = CHART_TYPES.map((t) => t.value);
const STATUS_ENUM = BLOG_STATUSES.map((s) => s.value);
const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "https://forneria.fr").replace(/\/$/, "");

/* ------------------------------------------------------------- Rendus */

const text = (body: string) => ({ content: [{ type: "text" as const, text: body }] });

/** Un échec d'outil doit se voir comme un échec, pas comme un résultat vide. */
const fail = (message: string) => ({ content: [{ type: "text" as const, text: message }], isError: true });

const result = (r: store.BlogActionResult, done: string) =>
  r.ok ? text(`${done}${r.id ? ` (id ${r.id})` : ""}`) : fail(r.error);

const day = (iso: string | null) => (iso ? iso.slice(0, 10) : null);

const kb = (bytes: number) =>
  bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} Mo` : `${Math.round(bytes / 1024)} Ko`;

const escAttr = (v: string) => v.replace(/"/g, "&quot;");

/**
 * La réponse d'un visuel rangé : l'URL, et le bloc HTML tout prêt à coller.
 * On rend le balisage plutôt que de le laisser recomposer — c'est là qu'une
 * légende s'oublie, et qu'un alt finit vide.
 */
function visualReply(
  done: string,
  stored: { url: string; rasterUrl?: string; bytes: number; width: number; height: number },
  alt: string,
  legende?: string,
  chart?: ChartInput,
): string {
  const img = `<img src="${stored.url}" alt="${escAttr(alt)}">`;
  const caption = legende?.trim() ? `<figcaption>${legende.trim().replace(/</g, "&lt;")}</figcaption>` : "";
  // Les données voyagent avec la figure : la page publique les relit pour
  // redessiner le graphique vivant, l'<img> reste le repli. Sans figure, pas
  // d'attribut — donc un graphique se colle toujours en <figure>.
  const attr = chart ? ` data-forneria-chart="${escapeHtmlAttr(chartAttrValue(chart))}"` : "";
  const block = chart || caption ? `<figure${attr}>${img}${caption}</figure>` : img;

  const lines = [
    `${done} — ${kb(stored.bytes)}, ${stored.width} × ${stored.height}, en SVG (net à tout zoom).`,
    stored.url,
    "",
    "À coller dans le corps, entre deux paragraphes :",
    block,
  ];
  if (chart) {
    lines.push(
      "",
      "Colle le bloc ENTIER : l'attribut data-forneria-chart porte les chiffres, et c'est lui qui rend le graphique vivant sur la page (valeur au survol, entrée animée). Sans lui, il redevient l'image fixe qui reste en repli.",
    );
  }
  if (stored.rasterUrl) {
    lines.push(
      "",
      "Version couverture (WebP — la couverture passe par next/image, qui ne sert pas de SVG) :",
      stored.rasterUrl,
      "À repasser en couverture_url de blog_enregistrer_article.",
    );
  }
  if (!legende?.trim()) {
    lines.push("", "Pense à la légende : `legende` ajoute un <figcaption>, et c'est là que se met la source des chiffres.");
  }
  return lines.join("\n");
}

/** L'analyse SEO d'un article tel qu'il est en base. */
function seoOf(p: BlogPostRow) {
  return blogSeoAnalysis({
    title: p.title,
    description: p.description,
    slug: p.slug,
    coverImageUrl: p.cover_image_url,
    contentHtml: p.content_html,
    relatedSlugs: p.related_slugs,
  });
}

/** L'état d'un article en une ligne, avec ce qui lui manque. */
function postLine(p: BlogPostRow, citedBy: number): string {
  const seo = seoOf(p);
  const bits = [
    `/blog/${p.slug}`,
    blogCategoryLabel(p.category),
    p.status === "published"
      ? `publié le ${day(p.published_at) ?? "?"}`
      : p.status === "scheduled"
        ? `programmé le ${day(p.scheduled_at) ?? "?"}`
        : "brouillon",
    `${blogWordCount(p.content_html)} mots`,
    `SEO ${seo.score} %`,
    `${p.related_slugs.length} lié(s)`,
    citedBy ? `cité par ${citedBy}` : "jamais cité",
  ];
  if (!p.cover_image_url) bits.push("SANS COUVERTURE");
  return `- [${p.id}] ${p.title}\n  ${bits.join(" · ")}`;
}

function guidelineBlock(section: string, rows: BlogGuidelineRow[]): string {
  const mine = rows.filter((g) => g.section === section);
  if (!mine.length) return "";
  return [
    `## ${blogSectionLabel(section)}`,
    ...mine.map((g, i) => `${i + 1}. ${g.title}\n${htmlToLines(g.body)}`),
  ].join("\n\n");
}

/** Le HTML d'une règle en lignes lisibles — les puces gardent leur tiret. */
function htmlToLines(html: string): string {
  return html
    .replace(/<li[^>]*>/gi, "\n- ")
    .replace(/<\/(p|div|h[1-6]|ul|ol)>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .join("\n");
}

/** Les `src` et `href` d'un corps, pour les diagnostics de blog_article. */
function bodyLinks(html: string): { images: string[]; links: string[] } {
  const images = [...html.matchAll(/<img[^>]+src\s*=\s*["']([^"']+)["']/gi)].map((m) => m[1]);
  const links = [...html.matchAll(/<a[^>]+href\s*=\s*["']([^"']+)["']/gi)].map((m) => m[1]);
  return { images, links };
}

/** Combien d'articles publiés citent chaque slug (maillage entrant). */
function citationCounts(posts: BlogPostRow[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const p of posts) {
    if (p.status !== "published") continue;
    for (const s of p.related_slugs) counts.set(s, (counts.get(s) ?? 0) + 1);
  }
  return counts;
}

/* -------------------------------------------------------------- Outils */

export function registerBlogTools(server: McpServer): void {
  /* ------------------------------------------------------------ Lecture */

  server.registerTool(
    "blog_doctrine",
    {
      title: "Doctrine du blog Forneria",
      description:
        "Ce qu'il faut savoir AVANT d'écrire une ligne : à qui s'adresse le blog, la forme attendue d'un article, les cibles SEO chiffrées et les règles rouges — le tout lu en base, donc à jour. Plus les six catégories, le vocabulaire HTML exact dans lequel le corps doit être écrit, et la règle des images. À lire en premier, et à relire quand un enregistrement est refusé.",
      inputSchema: args<Record<string, never>>({ type: "object", properties: {} }),
    },
    async () => {
      const guidelines = await listBlogGuidelines();
      const parts = [
        "# La doctrine",
        ...BLOG_GUIDELINE_SECTIONS.map((s) => guidelineBlock(s.value, guidelines)).filter(Boolean),
        "# Catégories",
        ...BLOG_CATEGORIES.map((c) => `- ${c.value} — ${c.label}`),
        "# Le corps de l'article",
        BLOG_HTML_VOCABULARY,
        "# Enrichir un article",
        "- Des chiffres se lisent mieux dans un TABLEAU que dans un graphique : c'est du texte, Google l'indexe, et il se replie sur mobile. Commence par là.",
        "- blog_graphique dessine une série de données (barres, courbe, camembert) à la charte Forneria — tu ne donnes que les chiffres.",
        "- blog_schema range un SVG que tu écris toi-même : un flux, un comparatif, une anatomie, tout ce qui n'est pas une série de données.",
        "- Les deux rendent une URL d'image à poser en <img>, et acceptent une légende — mets-y la source des chiffres.",
        "# Les images",
        "- Aucune image ne vient d'ailleurs : blog_importer_image télécharge, vérifie, redimensionne à 1600 px, ré-encode en WebP et range dans le stockage Forneria. Il rend l'URL à poser.",
        "- N'encode une image en data-URL qu'en dernier recours : c'est toi qui en écris chaque caractère, et 100 ko en font 30 000. Un fichier posé sur le disque part par un POST sur /api/blog/upload (curl -F file=@x.png, même jeton que ce serveur) : instantané, parce que ce sont les octets qui voyagent et non tes jetons.",
        "- Une URL extérieure en couverture fait planter le rendu de l'article (next/image n'accepte que les hôtes déclarés).",
        "- Une image en data-URL dans le corps disparaît dès qu'un humain rouvre l'article dans l'éditeur.",
        "- JPEG, PNG, WebP et AVIF. Pas de SVG.",
        "# Ce que le serveur calcule tout seul",
        "- Le slug, déduit du titre s'il n'est pas donné.",
        "- Le temps de lecture (200 mots par minute).",
        "- L'auteur, « L'équipe Forneria » par défaut.",
        "# Le cycle de vie",
        "- brouillon → programmé → publié. Le serveur regarde les programmations toutes les cinq minutes.",
        "- La date de première publication est posée une fois et jamais remise à zéro : une dépublication temporaire ne rajeunit pas l'article aux yeux de Google.",
        "- Changer le slug d'un article publié casse son URL et son référencement.",
      ];
      return text(parts.join("\n\n"));
    },
  );

  server.registerTool(
    "blog_articles",
    {
      title: "Les articles du blog",
      description:
        "La liste des articles, brouillons compris, avec pour chacun son état, son score SEO et ce qui lui manque. C'est ici qu'on cherche à quoi se lier avant d'écrire — le maillage interne pèse sur le référencement — et qu'on repère les articles publiés que personne ne cite. Sans argument, rend tout, du plus récemment modifié au plus ancien.",
      inputSchema: args<{ recherche?: string; statut?: string; categorie?: string; combien?: number }>({
        type: "object",
        properties: {
          recherche: { type: "string", description: "Filtre sur le titre, le slug, la description et les tags." },
          statut: { type: "string", enum: STATUS_ENUM, description: "Ne garder qu'un statut. Omis = tous." },
          categorie: { type: "string", enum: CATEGORY_ENUM },
          combien: { type: "number", default: 40, description: "40 par défaut, 100 au plus." },
        },
      }),
    },
    async (a) => {
      const posts = await listPostsForAdmin();
      const counts = citationCounts(posts);
      const limit = Math.min(a.combien ?? 40, 100);

      const q = a.recherche?.trim().toLowerCase();
      const kept = posts.filter((p) => {
        if (a.statut && p.status !== a.statut) return false;
        if (a.categorie && p.category !== a.categorie) return false;
        if (!q) return true;
        return [p.title, p.slug, p.description, ...p.tags].join(" ").toLowerCase().includes(q);
      });

      const published = posts.filter((p) => p.status === "published");
      const orphans = published.filter((p) => !counts.get(p.slug));
      const head = [
        `${posts.length} article(s) — ${published.length} publié(s), ${posts.filter((p) => p.status === "scheduled").length} programmé(s), ${posts.filter((p) => p.status === "draft").length} brouillon(s).`,
        `Orphelins (publiés que personne ne cite) : ${orphans.length}${orphans.length ? ` — ${orphans.map((p) => p.slug).join(", ")}` : ""}`,
        "",
        `${kept.length} article(s) dans cette vue${kept.length > limit ? ` (les ${limit} premiers)` : ""} :`,
      ];
      const body = kept.length
        ? kept.slice(0, limit).map((p) => postLine(p, counts.get(p.slug) ?? 0))
        : ["(aucun)"];
      return text([...head, ...body].join("\n"));
    },
  );

  server.registerTool(
    "blog_article",
    {
      title: "Un article en détail",
      description:
        "Tout ce que porte un article : métadonnées, analyse SEO critère par critère avec ce qui cloche, maillage entrant et sortant, images du corps, pièces jointes, et le corps HTML tel qu'il est stocké. À lire AVANT de modifier : blog_enregistrer_article n'écrit que les champs fournis, mais réécrire un corps sans l'avoir relu, c'est écrire à l'aveugle.",
      inputSchema: args<{ reference: string; corps?: boolean }>({
        type: "object",
        properties: {
          reference: { type: "string", description: "L'identifiant ou le slug de l'article." },
          corps: { type: "boolean", default: true, description: "Inclure le corps HTML complet. false pour un coup d'œil sur un article long." },
        },
        required: ["reference"],
      }),
    },
    async ({ reference, corps }) => {
      const posts = await listPostsForAdmin();
      const post = posts.find((p) => p.id === reference || p.slug === reference);
      if (!post) return fail("Article introuvable — cherche-le avec blog_articles.");

      const found = await getPostForAdmin(post.id);
      const attachments = found?.attachments ?? [];
      const counts = citationCounts(posts);
      const seo = seoOf(post);
      const { images, links } = bodyLinks(post.content_html);

      const parts = [
        `# ${post.title}`,
        `id : ${post.id} · /blog/${post.slug}`,
        `Catégorie : ${blogCategoryLabel(post.category)} · Auteur : ${post.author_name}`,
        `Statut : ${blogStatusLabel(post.status)}${post.published_at ? ` · première publication le ${day(post.published_at)}` : ""}${post.scheduled_at ? ` · programmé le ${post.scheduled_at}` : ""}`,
        `${post.reading_time_minutes} min de lecture · ${blogWordCount(post.content_html)} mots${post.tags.length ? ` · Tags : ${post.tags.join(", ")}` : ""}`,
        "",
        `MÉTA-DESCRIPTION (${post.description.length}/160) :`,
        post.description || "(vide)",
        "",
        `COUVERTURE : ${post.cover_image_url || "(aucune — c'est un critère SEO manqué, vois blog_importer_image)"}`,
        ...(post.cover_image_url
          ? [`Texte alternatif : ${post.cover_image_alt || "(vide — l'image passe pour décorative, écris ce qu'elle montre)"}`]
          : []),
        "",
        `ANALYSE SEO — ${seo.score} % (${seo.criteria.filter((c) => c.ok).length} critères sur ${seo.criteria.length})`,
        ...seo.criteria.map((c) => `${c.ok ? "tenu  " : "manque"} · ${c.label} — ${c.detail}`),
        "",
        "MAILLAGE",
        `Liés (sortants) : ${
          post.related_slugs.length
            ? post.related_slugs
                .map((s) => {
                  const target = posts.find((p) => p.slug === s);
                  if (!target) return `${s} (INTROUVABLE)`;
                  return target.status === "published" ? s : `${s} (${blogStatusLabel(target.status).toUpperCase()} — il ne s'affichera pas en bas de page)`;
                })
                .join(", ")
            : "(aucun — il en faut au moins deux)"
        }`,
        `Cité par : ${
          posts.filter((p) => p.status === "published" && p.related_slugs.includes(post.slug)).map((p) => p.slug).join(", ") ||
          "(personne)"
        }`,
      ];

      if (images.length) {
        parts.push(
          "",
          `IMAGES DU CORPS (${images.length}) :`,
          ...images.map((u, i) => `${i + 1}. ${u}`),
        );
      }
      if (links.length) parts.push("", `LIENS SORTANTS (${links.length}) : ${links.join(", ")}`);

      parts.push(
        "",
        `PIÈCES JOINTES (${attachments.length}) :`,
        ...(attachments.length
          ? attachments.map((f) => `- [${f.id}] ${f.display_name} · ${kb(f.file_size)} · ${f.file_url}`)
          : ["(aucune)"]),
      );

      if (corps !== false) parts.push("", "CORPS :", post.content_html || "(vide)");

      return text(parts.join("\n"));
    },
  );

  /* ----------------------------------------------------------- Écriture */

  server.registerTool(
    "blog_enregistrer_article",
    {
      title: "Créer ou modifier un article",
      description:
        "Sans `id`, crée un article EN BROUILLON et rend son identifiant. Avec `id`, ne modifie QUE les champs fournis — le corps d'un article pèse trop lourd pour être renvoyé en entier chaque fois qu'on retouche un titre. Le corps s'écrit dans le vocabulaire HTML de blog_doctrine : tout ce qui en sort est REFUSÉ sans rien enregistrer, en disant quoi corriger, parce que l'éditeur du dashboard l'effacerait en silence à la relecture. Le slug se déduit du titre s'il n'est pas donné ; le changer sur un article publié casse son URL et son référencement. La couverture attend une URL rendue par blog_importer_image, jamais une URL trouvée sur le web. Publier est un autre geste : blog_statut_article.",
      inputSchema: args<{
        id?: string;
        titre?: string;
        slug?: string;
        description?: string;
        corps_html?: string;
        categorie?: string;
        tags?: string[];
        auteur?: string;
        couverture_url?: string;
        couverture_alt?: string;
        articles_lies?: string[];
      }>({
        type: "object",
        properties: {
          id: { type: "string", description: "Article existant à modifier. Omis = création." },
          titre: { type: "string", description: "Le titre de la page. Vise 50 à 60 signes." },
          slug: { type: "string", description: "L'URL sous /blog/. Omis à la création = déduit du titre." },
          description: { type: "string", description: "La méta-description affichée par Google sous le titre. Vise 140 à 160 signes." },
          corps_html: { type: "string", description: "Le corps, dans le vocabulaire de blog_doctrine. REMPLACE intégralement le corps existant." },
          categorie: { type: "string", enum: CATEGORY_ENUM },
          tags: { type: "array", items: { type: "string" }, description: "Remplace la liste. Mis en minuscules et dédoublonnés côté serveur." },
          auteur: { type: "string", default: "L'équipe Forneria" },
          couverture_url: { type: "string", description: "L'URL rendue par blog_importer_image. Chaîne vide pour retirer la couverture." },
          couverture_alt: { type: "string", description: "Ce que la couverture montre, en une phrase : lu par Google Images et les lecteurs d'écran. Vide = image traitée comme décorative." },
          articles_lies: { type: "array", items: { type: "string" }, description: "Les slugs des articles « À lire aussi ». Remplace la liste. Vise au moins deux, et uniquement des articles publiés." },
        },
      }),
    },
    async (a) => {
      const posts = await listPostsForAdmin();
      const existing = a.id ? posts.find((p) => p.id === a.id) : null;
      if (a.id && !existing) return fail("Article introuvable.");

      // Les obligations de création se vérifient ici et non en `required` :
      // un `required` interdirait la modification d'un seul champ.
      if (!existing) {
        if (!a.titre?.trim()) return fail("Un nouvel article a besoin d'un titre.");
        if (!a.description?.trim()) {
          return fail("Un nouvel article a besoin de sa méta-description : c'est ce que Google affiche sous le titre.");
        }
        if (!a.categorie) return fail(`Un nouvel article a besoin d'une catégorie : ${CATEGORY_ENUM.join(", ")}.`);
      }

      let contentHtml = existing?.content_html ?? "";
      if (a.corps_html !== undefined) {
        const norm = normalizeBlogHtml(a.corps_html);
        if ("error" in norm) return fail(`Le corps est refusé : ${norm.error}`);
        contentHtml = norm.html;
      }

      // La couverture ne s'efface jamais par omission — seule une chaîne vide
      // la retire, comme les visuels d'un post de contenu.
      const cover =
        a.couverture_url === undefined
          ? (existing?.cover_image_url ?? null)
          : a.couverture_url.trim() === ""
            ? null
            : a.couverture_url.trim();

      const input: store.BlogPostInput = {
        title: a.titre ?? existing?.title ?? "",
        slug: a.slug ?? existing?.slug ?? "",
        description: a.description ?? existing?.description ?? "",
        contentHtml,
        coverImageUrl: cover,
        // Une couverture retirée emmène son texte alternatif : le garder
        // décrirait une image qui n'est plus là.
        coverImageAlt: cover === null ? "" : (a.couverture_alt ?? existing?.cover_image_alt ?? ""),
        category: a.categorie ?? existing?.category ?? "gestion",
        tags: a.tags ?? existing?.tags ?? [],
        authorName: a.auteur ?? existing?.author_name ?? "",
        relatedSlugs: a.articles_lies ?? existing?.related_slugs ?? [],
      };

      const saved = existing ? await store.updatePost(existing.id, input) : await store.createPost(input);
      if (!saved.ok) return fail(saved.error);

      // Relu en base : le slug et le temps de lecture sont calculés serveur.
      const after = (await listPostsForAdmin()).find((p) => p.id === (saved.id ?? existing?.id));
      const lines = [existing ? "Article enregistré." : `Article créé (id ${saved.id}).`];
      if (after) {
        const seo = seoOf(after);
        const missing = seo.criteria.filter((c) => !c.ok).map((c) => c.label.toLowerCase());
        lines.push(
          `Slug : /blog/${after.slug}`,
          `${after.reading_time_minutes} min de lecture · ${blogWordCount(after.content_html)} mots`,
          `SEO : ${seo.score} %${missing.length ? ` — il manque : ${missing.join(", ")}.` : " — tous les critères sont tenus."}`,
        );

        const warnings = after.related_slugs
          .map((s) => {
            const target = posts.find((p) => p.slug === s);
            if (!target) return `l'article lié « ${s} » n'existe pas`;
            if (target.status !== "published") return `l'article lié « ${s} » est en ${blogStatusLabel(target.status).toLowerCase()}, il ne s'affichera pas en bas de page`;
            return null;
          })
          .filter(Boolean);
        if (warnings.length) lines.push("", `Attention : ${warnings.join(" ; ")}.`);
      }
      lines.push("", "Relis avec blog_article, puis publie ou programme avec blog_statut_article.");
      return text(lines.join("\n"));
    },
  );

  server.registerTool(
    "blog_statut_article",
    {
      title: "Publier, dépublier ou programmer un article",
      description:
        "Le seul geste qui décide de ce que le public voit. « publie » met l'article en ligne tout de suite et horodate sa première publication — cette date n'est jamais remise à zéro, même après une dépublication. « brouillon » le retire du site et annule au passage une programmation en cours. « programme » exige `quand` : l'article part tout seul à l'échéance (le serveur regarde toutes les cinq minutes) et portera la date choisie, pas celle du passage du robot. Un article déjà publié ne se programme pas : repasse-le en brouillon d'abord. Ne publie pas un article dont blog_article laisse des critères SEO ouverts.",
      inputSchema: args<{ id: string; statut: string; quand?: string }>({
        type: "object",
        properties: {
          id: { type: "string" },
          statut: { type: "string", enum: ["publie", "brouillon", "programme"] },
          quand: {
            type: "string",
            description: "Uniquement avec « programme ». « AAAA-MM-JJ » (09:00 par défaut, heure de Paris) ou « AAAA-MM-JJ 09:30 ».",
          },
        },
        required: ["id", "statut"],
      }),
    },
    async ({ id, statut, quand }) => {
      if (statut === "programme") {
        if (!quand) return fail("« programme » a besoin de `quand` — « AAAA-MM-JJ » ou « AAAA-MM-JJ 09:30 » (heure de Paris).");
        const m = /^(\d{4}-\d{2}-\d{2})(?:[ T](\d{1,2}\s*[h:]\s*\d{2}))?$/.exec(quand.trim());
        if (!m) return fail("La date s'écrit « AAAA-MM-JJ » ou « AAAA-MM-JJ 09:30 » (heure de Paris).");
        const when = parisInstant(m[1], m[2] || "09:00");
        if (!when) return fail("Heure illisible — attendu « 09:30 » ou « 9h30 ».");
        return result(await store.schedulePost(id, when), `Publication programmée le ${m[1]} à ${m[2] || "09:00"} (Paris).`);
      }

      if (statut === "brouillon") {
        return result(await store.setPostStatus(id, "draft"), "Article repassé en brouillon (et déprogrammé s'il l'était).");
      }

      if (statut !== "publie") return fail("Statut inconnu — attendu « publie », « brouillon » ou « programme ».");

      const r = await store.setPostStatus(id, "published");
      if (!r.ok) return fail(r.error);
      const post = (await listPostsForAdmin()).find((p) => p.id === id);
      return text(`Article en ligne : ${SITE_URL}/blog/${post?.slug ?? ""}`);
    },
  );

  /* -------------------------------------------------------------- Images */

  server.registerTool(
    "blog_importer_image",
    {
      title: "Réhéberger une image dans le stockage Forneria",
      description:
        "Prend une image d'où qu'elle vienne — une URL https ou une data-URL — la télécharge, la vérifie, la redimensionne à 1600 px, la ré-encode en WebP et la range dans le stockage Forneria. Rend l'URL publique à repasser en `couverture_url` de blog_enregistrer_article, ou à coller dans une balise <img> du corps. C'est un passage OBLIGÉ : une URL extérieure fait planter le rendu de la couverture, et une image en data-URL disparaît du corps dès que l'article est rouvert dans l'éditeur. JPEG, PNG, WebP et AVIF ; 10 Mo au plus pour une URL, 3 Mo pour une data-URL ; quinze secondes pour répondre.\n\nLA DATA-URL EST LE DERNIER RECOURS : c'est toi qui dois en écrire chaque caractère, et une image de 100 ko en fait 30 000 — plusieurs minutes, pour un résultat qu'un autre chemin donne en une seconde. Avant d'y aller : un schéma que tu fabriques passe par blog_schema (le SVG fait 1 à 4 ko de texte), un graphique par blog_graphique (200 caractères de données), une image déjà en ligne par son URL, et un fichier posé sur le disque par un POST sur /api/blog/upload (`curl -H \"Authorization: Bearer $FORNERIA_MCP_TOKEN\" -F file=@schema.png https://forneria.fr/api/blog/upload`) — là, ce sont les octets qui voyagent, pas tes jetons.",
      inputSchema: args<{ source: string; alt?: string; legende?: string }>({
        type: "object",
        properties: {
          source: { type: "string", description: "Une URL https, ou une data-URL « data:image/png;base64,… »." },
          alt: { type: "string", description: "Le texte alternatif de la balise rendue en réponse. Décris ce qu'on voit." },
          legende: { type: "string", description: "La légende du <figcaption>, sous l'image dans l'article : ce qu'on regarde, et d'où ça vient." },
        },
        required: ["source"],
      }),
    },
    async ({ source, alt, legende }) => {
      const r = await rehostBlogImage(source);
      if (!r.ok) return fail(r.error);
      const img = `<img src="${r.url}" alt="${escAttr(alt ?? "")}">`;
      const block = legende?.trim()
        ? `<figure>${img}<figcaption>${legende.trim().replace(/</g, "&lt;")}</figcaption></figure>`
        : img;
      return text(
        [
          `Image réhébergée — ${kb(r.bytes)}, ${r.mime}${r.width && r.height ? `, ${r.width} × ${r.height}` : ""}.`,
          r.url,
          "",
          "Pour la couverture : repasse cette URL en couverture_url de blog_enregistrer_article.",
          "Pour le corps, colle ce bloc entre deux paragraphes :",
          block,
        ].join("\n"),
      );
    },
  );

  server.registerTool(
    "blog_graphique",
    {
      title: "Dessiner un graphique de données",
      description:
        "Tu donnes des chiffres, le serveur dessine — palette, typographie, axes et marges sont tenus à un seul endroit, pour que tous les graphiques du blog se ressemblent. Rend un bloc <figure> à coller dans le corps : il porte l'image ET les données, et la page publique s'en sert pour redessiner le graphique vivant (la valeur exacte au survol ou au doigt, la barre visée mise en avant, l'entrée animée quand il arrive à l'écran). AVANT de l'appeler, demande-toi si un tableau ne dirait pas mieux : pour quelques lignes de chiffres, un tableau est du texte que Google indexe, un graphique est une image. Le graphique gagne quand c'est la FORME qui parle — une progression, un écart, une répartition. Pour un schéma qui n'est pas une série de données, c'est blog_schema.",
      inputSchema: args<{
        type: string;
        titre: string;
        points: ChartPoint[];
        unite?: string;
        source?: string;
        legende?: string;
        pour_couverture?: boolean;
      }>({
        type: "object",
        properties: {
          type: {
            type: "string",
            enum: CHART_TYPE_ENUM,
            description: CHART_TYPES.map((t) => t.label).join(" · "),
          },
          titre: { type: "string", description: "Dessiné en haut du graphique. Il doit se suffire à lui-même, hors de l'article." },
          points: {
            type: "array",
            description: "Les données, dans l'ordre d'affichage. Douze au plus, cinq pour un camembert.",
            items: {
              type: "object",
              properties: {
                label: { type: "string", description: "Le libellé de l'axe, court : « Janv. », « Sur place »." },
                valeur: { type: "number" },
              },
              required: ["label", "valeur"],
            },
          },
          unite: { type: "string", description: "Collée aux valeurs : « € », « %», « min ». Omise = des nombres nus." },
          source: { type: "string", description: "Dessinée en bas : d'où viennent les chiffres. Un graphique sans source ne vaut rien." },
          legende: { type: "string", description: "La légende du <figcaption>, sous l'image dans l'article. C'est du texte que Google lit." },
          pour_couverture: { type: "boolean", default: false, description: "Produit en plus une version WebP utilisable en couverture d'article." },
        },
        required: ["type", "titre", "points"],
      }),
    },
    async (a) => {
      const input: ChartInput = {
        type: a.type as ChartType,
        titre: a.titre,
        points: a.points ?? [],
        unite: a.unite,
        source: a.source,
      };
      const chart = buildChartSvg(input);
      if ("error" in chart) return fail(chart.error);

      const stored = await storeBlogSvg(chart.svg, { raster: a.pour_couverture === true });
      if (!stored.ok) return fail(stored.error);
      return text(visualReply("Graphique dessiné", stored, a.titre, a.legende, input));
    },
  );

  server.registerTool(
    "blog_schema",
    {
      title: "Ranger un schéma dessiné en SVG",
      description:
        "Pour tout ce qui n'est pas une série de chiffres : un flux, des étapes, un comparatif avant/après, l'anatomie de quelque chose. Tu écris le SVG, le serveur le vérifie et le range ; il rend une URL d'image à poser dans le corps. Dessine sur un fond blanc, en 800 × 450 environ, avec la palette Forneria — tomate #c63d26, basilic #2f5d3a, ambre #e0a23a, encre #141210 — et des polices nommées avec un repli (un SVG chargé en image ne voit que les polices du système). Pas de script, pas d'animation, pas d'image imbriquée : le dessin doit se suffire.",
      inputSchema: args<{ svg: string; alt: string; legende?: string; pour_couverture?: boolean }>({
        type: "object",
        properties: {
          svg: { type: "string", description: "Le SVG complet, avec son viewBox. Le xmlns est ajouté s'il manque." },
          alt: { type: "string", description: "Ce que montre le schéma, pour qui ne le voit pas. Obligatoire." },
          legende: { type: "string", description: "La légende du <figcaption>, sous l'image dans l'article." },
          pour_couverture: { type: "boolean", default: false, description: "Produit en plus une version WebP utilisable en couverture d'article." },
        },
        required: ["svg", "alt"],
      }),
    },
    async (a) => {
      if (!a.alt?.trim()) return fail("Le schéma a besoin d'un texte alternatif : décris ce qu'il montre.");
      const stored = await storeBlogSvg(a.svg, { raster: a.pour_couverture === true });
      if (!stored.ok) return fail(stored.error);
      return text(visualReply("Schéma rangé", stored, a.alt, a.legende));
    },
  );

  server.registerTool(
    "blog_generer_couverture",
    {
      title: "Générer la couverture d'un article",
      description:
        "PAYANT — c'est le seul outil de ce serveur qui appelle un modèle et coûte de l'argent ; chaque appel part au journal des coûts de la plateforme. Ne l'utilise que si aucune image existante ne convient, et une seule fois par article. Rend une image 1536 × 768 (le cadre 2:1 de la couverture) rangée dans le stockage Forneria, dont l'URL se repasse en `couverture_url` de blog_enregistrer_article. Toutes les couvertures du blog sont des ILLUSTRATIONS IMPRIMÉES en aplats de couleur, jamais des photos : une ou deux formes principales, grandes, prises dans le quotidien d'un gérant. Tu ne décris QUE le sujet — la technique, la palette, le cadrage et le rendu sont imposés par la charte Forneria, ajoutés après toi, et ne se négocient pas. Ni texte, ni logo, ni personne, ni pizza en gros plan (ça, c'est une photo de carte).",
      inputSchema: args<{ scene: string }>({
        type: "object",
        properties: {
          scene: {
            type: "string",
            description:
              "Le sujet, en une phrase française : une ou deux formes principales (un four, une pelle, un carnet de commandes, une ardoise, un carton de livraison, un comptoir…) et la façon dont elles sont disposées — de face, en coupe, de trois quarts, répétées en rangée. Elles évoquent le thème de l'article sans le raconter. Le dessin permet ce que la photo interdit : un objet démesuré, une coupe, un cadrage impossible. Ne parle ni de la technique, ni de la palette, ni du cadrage.",
          },
        },
        required: ["scene"],
      }),
    },
    async ({ scene }) => {
      const clean = normalizeScene(scene);
      if (!clean) return fail("Décris le sujet que la couverture doit montrer.");
      const r = await generateBlogCover(buildBlogCoverPrompt(clean));
      if (!r.ok) return fail(r.error);
      return text(
        [
          `Couverture générée — ${kb(r.bytes)}${r.width && r.height ? `, ${r.width} × ${r.height}` : ""}. Le coût est au journal de la plateforme.`,
          r.url,
          "",
          "Repasse cette URL en couverture_url de blog_enregistrer_article.",
        ].join("\n"),
      );
    },
  );

  /* -------------------------------------------------------- Pièces jointes */

  server.registerTool(
    "blog_piece_jointe",
    {
      title: "Ajouter ou retirer une pièce jointe",
      description:
        "Les fichiers téléchargeables affichés en fin d'article : un modèle de fiche technique, une check-list PDF. « ajouter » exige l'article et une source — URL https ou data-URL ; PDF, zip, JPEG, PNG ou WebP, 5 Mo au plus (3 Mo en data-URL). « retirer » prend l'identifiant de la pièce, lu dans blog_article, et efface aussi le fichier du stockage. Une pièce jointe n'est pas une illustration : pour ça, c'est blog_importer_image.",
      inputSchema: args<{ action: string; article_id?: string; source?: string; nom_affiche?: string; piece_id?: string }>({
        type: "object",
        properties: {
          action: { type: "string", enum: ["ajouter", "retirer"] },
          article_id: { type: "string", description: "Obligatoire pour « ajouter »." },
          source: { type: "string", description: "URL https ou data-URL du fichier. Obligatoire pour « ajouter »." },
          nom_affiche: { type: "string", description: "Ce que le lecteur lira, « Check-list photos de carte ». Défaut : le nom du fichier." },
          piece_id: { type: "string", description: "Obligatoire pour « retirer », lu dans blog_article." },
        },
        required: ["action"],
      }),
    },
    async (a) => {
      if (a.action === "retirer") {
        if (!a.piece_id) return fail("« retirer » a besoin de `piece_id` — lis-le dans blog_article.");
        return result(await store.deleteAttachment(a.piece_id), "Pièce jointe retirée (fichier compris).");
      }
      if (a.action !== "ajouter") return fail("Action inconnue — attendu « ajouter » ou « retirer ».");
      if (!a.article_id || !a.source) return fail("« ajouter » a besoin de `article_id` et de `source`.");

      const fetched = await fetchSource(a.source, {
        maxBytes: store.ATTACHMENT_MAX_BYTES,
        mimes: store.ATTACHMENT_MIMES,
      });
      if ("error" in fetched) return fail(fetched.error);

      const fromUrl = a.source.startsWith("data:") ? "" : decodeURIComponent(a.source.split("/").pop()?.split("?")[0] ?? "");
      return result(
        await store.addAttachmentFromBuffer(a.article_id, {
          buffer: fetched.buffer,
          mime: fetched.mime,
          displayName: a.nom_affiche?.trim() || fromUrl || "Fichier à télécharger",
        }),
        `Pièce jointe ajoutée (${kb(fetched.buffer.length)}, ${fetched.mime}).`,
      );
    },
  );
}

/** Les catégories et statuts, exposés pour la doc du serveur. */
export const MCP_BLOG_CATEGORIES = CATEGORY_ENUM;
export const MCP_BLOG_LIMITS = { dataUrlMaxBytes: DATA_URL_MAX_BYTES, imageMimes: [...IMAGE_MIMES] };
