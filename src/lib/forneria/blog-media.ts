import "server-only";
/**
 * Forneria — les images et fichiers du blog, côté serveur.
 *
 * POURQUOI CE MODULE EXISTE : uploadImage() (upload.ts) compresse au canvas,
 * dans le navigateur — inutilisable depuis un route handler. Le serveur MCP
 * reçoit des URLs ou des data-URLs et doit faire le même travail côté Node.
 *
 * POURQUOI LE RÉHÉBERGEMENT EST OBLIGATOIRE, et pas un confort :
 * — la couverture est rendue par next/image, qui refuse tout hôte absent des
 *   remotePatterns de next.config.ts : une URL trouvée sur le web fait
 *   planter le rendu de l'article ;
 * — dans le corps, @tiptap/extension-image est configurée allowBase64: false
 *   et son parseHTML ignore `img[src^="data:"]` : une image en data-URL n'est
 *   pas mal rendue, elle est PURGÉE dès qu'un humain rouvre l'article dans
 *   l'éditeur ;
 * — et une image restée chez un tiers meurt à la première rotation de son
 *   hébergeur, en silence, sur un canal SEO.
 *
 * sharp s'importe dynamiquement dans un try/catch, comme downloadNormalizedImage
 * de integrations/ai-image-generate.ts : il n'est pas dans serverExternalPackages,
 * et une image qu'il ne sait pas lire doit partir telle quelle plutôt que de
 * faire échouer le geste.
 *
 * ⚠ POURQUOI UNE DATA-URL EST PLAFONNÉE SI BAS, et ce n'est pas la plateforme :
 * une fonction Vercel accepte aujourd'hui jusqu'à 100 Mo de corps de requête.
 * Le vrai coût est ailleurs — dans un appel MCP, c'est LE MODÈLE qui doit
 * écrire le base64 caractère par caractère. Une image de 100 ko fait ~30 000
 * caractères à produire un par un : lent, cher, et ça ne s'accélère jamais.
 * D'où l'ordre de préférence des outils : un schéma s'envoie en SVG (1 à 4 ko
 * de texte), un graphique en données (200 caractères), une image existante par
 * son URL — et pour un fichier posé sur le disque, /api/blog/upload, où ce sont
 * les octets qui voyagent et non des jetons.
 */
import { createServiceClient } from "@/lib/supabase/service";
import { recordPlatformCost } from "./platform-cost";
import { GPT_IMAGE_MODEL, gptImageCostEur, type OpenAiImageUsage } from "./api-pricing";
import { normalizeBlogSvg, svgViewport } from "./blog-svg";

export const PUBLIC_BUCKET = "pizzeria-media";
export const BLOG_IMAGE_FOLDER = "platform/blog";

/** Les formats raster de l'éditeur (accept de BlogEditor). Le SVG n'est pas
 *  dans la liste : il entre par storeBlogSvg, la seule porte qui le nettoie —
 *  un SVG venu d'ailleurs est du balisage qu'on n'a pas relu. */
export const IMAGE_MIMES = new Set(["image/jpeg", "image/png", "image/webp", "image/avif"]);

export const IMAGE_MAX_BYTES = 10 * 1024 * 1024;
/** Non pas une limite de plateforme, mais de patience : au-delà, le base64 que
 *  le modèle doit écrire coûte plus que l'image ne vaut. */
export const DATA_URL_MAX_BYTES = 3 * 1024 * 1024;

const FETCH_TIMEOUT_MS = 15_000;

export type FetchedBytes = { buffer: Buffer; mime: string; ext: string };

const rand = () => `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;

export function parseDataUrl(dataUrl: string): FetchedBytes | null {
  const m = /^data:([^;]+);base64,([\s\S]+)$/.exec(dataUrl);
  if (!m) return null;
  const mime = m[1];
  const buffer = Buffer.from(m[2], "base64");
  const ext = mime.split("/")[1]?.split("+")[0] || "bin";
  return { buffer, mime, ext };
}

/** Le type réel d'après les octets d'en-tête : un content-type absent ou posé
 *  à application/octet-stream ne doit pas suffire à refuser une vraie image. */
export function sniffImageMime(buffer: Buffer): string | null {
  if (buffer.length < 12) return null;
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return "image/jpeg";
  if (buffer.subarray(0, 8).toString("hex") === "89504e470d0a1a0a") return "image/png";
  if (buffer.subarray(0, 4).toString("ascii") === "RIFF" && buffer.subarray(8, 12).toString("ascii") === "WEBP") {
    return "image/webp";
  }
  if (buffer.subarray(4, 8).toString("ascii") === "ftyp" && buffer.subarray(8, 12).toString("ascii").startsWith("avif")) {
    return "image/avif";
  }
  if (buffer.subarray(0, 4).toString("hex") === "25504446") return "application/pdf";
  if (buffer[0] === 0x50 && buffer[1] === 0x4b) return "application/zip";
  return null;
}

/**
 * Une source (URL https ou data-URL) → des octets vérifiés. Le protocole est
 * restreint : http en clair, file: et ftp: n'ont rien à faire ici.
 */
export async function fetchSource(
  source: string,
  opts: { maxBytes: number; mimes: Set<string> },
): Promise<FetchedBytes | { error: string }> {
  const src = source.trim();

  if (src.startsWith("data:")) {
    const parsed = parseDataUrl(src);
    if (!parsed) return { error: "Data-URL illisible — attendu « data:image/png;base64,… »." };
    if (parsed.buffer.length > Math.min(opts.maxBytes, DATA_URL_MAX_BYTES)) {
      return {
        error: `Fichier trop lourd pour une data-URL (${Math.round(DATA_URL_MAX_BYTES / 1024 / 1024)} Mo au plus). Passe une URL https, ou envoie le fichier par POST sur /api/blog/upload — c'est instantané.`,
      };
    }
    const mime = opts.mimes.has(parsed.mime) ? parsed.mime : (sniffImageMime(parsed.buffer) ?? parsed.mime);
    if (!opts.mimes.has(mime)) return { error: `Format non accepté (${mime}).` };
    return { ...parsed, mime };
  }

  if (!/^https:\/\//i.test(src)) {
    return { error: "Seules les URLs https et les data-URLs sont acceptées." };
  }

  let res: Response;
  try {
    res = await fetch(src, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
  } catch {
    return { error: "Téléchargement impossible (délai dépassé ou hôte injoignable)." };
  }
  if (!res.ok) return { error: `Téléchargement impossible (HTTP ${res.status}).` };

  // Le content-length d'abord : inutile de tirer 40 Mo pour les refuser après.
  const declared = Number(res.headers.get("content-length") ?? 0);
  if (declared > opts.maxBytes) return { error: `Fichier trop lourd (${Math.round(opts.maxBytes / 1024 / 1024)} Mo au plus).` };

  const bytes = await res.arrayBuffer();
  if (bytes.byteLength > opts.maxBytes) {
    return { error: `Fichier trop lourd (${Math.round(opts.maxBytes / 1024 / 1024)} Mo au plus).` };
  }
  const buffer = Buffer.from(bytes);

  const header = res.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() || "";
  const mime = opts.mimes.has(header) ? header : (sniffImageMime(buffer) ?? header);
  if (!opts.mimes.has(mime)) {
    return { error: `Format non accepté (${mime || "type inconnu"}). Acceptés : ${[...opts.mimes].join(", ")}.` };
  }
  return { buffer, mime, ext: mime.split("/")[1]?.split("+")[0] || "bin" };
}

/** Dépose des octets déjà vérifiés et rend l'URL publique. */
export async function uploadToBucket(
  buffer: Buffer,
  mime: string,
  ext: string,
  folder: string,
): Promise<{ ok: true; path: string; url: string } | { ok: false; error: string }> {
  const service = createServiceClient();
  const path = `${folder}/${rand()}.${ext}`;
  const up = await service.storage.from(PUBLIC_BUCKET).upload(path, buffer, { contentType: mime, upsert: false });
  if (up.error) return { ok: false, error: `Envoi du fichier : ${up.error.message}` };
  return { ok: true, path, url: service.storage.from(PUBLIC_BUCKET).getPublicUrl(path).data.publicUrl };
}

type Normalized = { buffer: Buffer; mime: string; ext: string; width?: number; height?: number };

/** 1600 px de large au plus, WebP — parité avec uploadImage(…, 1600) côté
 *  navigateur. Best-effort : l'original part tel quel si sharp cale. */
async function toWebp(buffer: Buffer, mime: string, ext: string): Promise<Normalized> {
  try {
    const sharp = (await import("sharp")).default;
    const pipeline = sharp(buffer)
      .rotate()
      .resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 82 });
    const { data, info } = await pipeline.toBuffer({ resolveWithObject: true });
    return { buffer: Buffer.from(data), mime: "image/webp", ext: "webp", width: info.width, height: info.height };
  } catch (e) {
    console.warn("[blog-media] normalisation impossible, envoi tel quel", e);
    return { buffer, mime, ext };
  }
}

export type RehostResult =
  | { ok: true; url: string; bytes: number; mime: string; width?: number; height?: number }
  | { ok: false; error: string };

/** Des octets déjà en main → 1600 px WebP → stockage. Partagé par le
 *  réhébergement d'une URL et par la route d'upload direct. */
export async function storeBlogImageBytes(
  buffer: Buffer,
  mime: string,
  ext: string,
  // Le forum range ses images sous platform/forum/<membre> : même pipeline
  // (WebP, 1600 px), autre dossier.
  folder: string = BLOG_IMAGE_FOLDER,
): Promise<RehostResult> {
  const norm = await toWebp(buffer, mime, ext);
  const up = await uploadToBucket(norm.buffer, norm.mime, norm.ext, folder);
  if (!up.ok) return { ok: false, error: up.error };
  return { ok: true, url: up.url, bytes: norm.buffer.length, mime: norm.mime, width: norm.width, height: norm.height };
}

/** Le geste complet : source → vérification → 1600 px WebP → stockage. */
export async function rehostBlogImage(source: string): Promise<RehostResult> {
  const fetched = await fetchSource(source, { maxBytes: IMAGE_MAX_BYTES, mimes: IMAGE_MIMES });
  if ("error" in fetched) return { ok: false, error: fetched.error };
  return storeBlogImageBytes(fetched.buffer, fetched.mime, fetched.ext);
}

/**
 * Ratio de la couverture, partout où elle s'affiche : la carte de /blog et
 * l'en-tête de l'article la rendent en `aspectRatio: "2 / 1"`.
 */
export const COVER_WIDTH = 1536;
export const COVER_HEIGHT = 768;

/**
 * gpt-image-1 ne sait pas produire du 2:1 — on demande le format le plus
 * proche (1536 × 1024, du 3:2) et on recadre ici. Sans ce recadrage, un quart
 * de l'image est payé puis jeté par `objectFit: cover` au moment de l'afficher,
 * et ce qui est stocké ne ressemble pas à ce qu'on voit. Le prompt de couverture
 * (blog-image-prompt.ts) réserve le haut et le bas du cadre, donc la coupe ne
 * prend rien d'essentiel. Best-effort, comme toWebp : un sharp qui cale laisse
 * partir l'image telle quelle plutôt que de faire échouer un geste payé.
 */
async function cropToCover(buffer: Buffer): Promise<Buffer> {
  try {
    const sharp = (await import("sharp")).default;
    return Buffer.from(
      await sharp(buffer).resize({ width: COVER_WIDTH, height: COVER_HEIGHT, fit: "cover" }).toBuffer(),
    );
  } catch (e) {
    console.warn("[blog-media] recadrage 2:1 impossible, image conservée telle quelle", e);
    return buffer;
  }
}

/**
 * L'image de départ d'un images.edit, quand on refait une image déjà en place.
 *
 * DEUX EXIGENCES, ET AUCUNE N'EST FACULTATIVE :
 * — l'URL doit pointer NOTRE stockage. Elle vient du corps de l'article, donc
 *   du navigateur : accepter n'importe quelle URL ferait de ce chemin un moyen
 *   de faire télécharger l'hôte de son choix par le serveur, puis de le
 *   renvoyer chez OpenAI. Le contrat du blog veut de toute façon que toute
 *   image du corps soit réhébergée, donc la restriction ne retire rien.
 * — un SVG doit être rastérisé : le modèle d'image ne lit que du raster, et c'est
 *   justement un schéma qu'on veut souvent transformer en photo. On rastérise
 *   à 300 dpi, comme storeBlogSvg, sur fond blanc — un fond transparent
 *   ressort noir une fois aplati.
 */
async function loadEditSource(url: string): Promise<{ buffer: Buffer; mime: string; ext: string } | { error: string }> {
  const service = createServiceClient();
  const prefix = service.storage.from(PUBLIC_BUCKET).getPublicUrl("").data.publicUrl.replace(/\/$/, "");
  if (!url.startsWith(prefix)) {
    return { error: "Cette image n'est pas hébergée par Forneria — importe-la d'abord dans l'article." };
  }

  const mimes = new Set([...IMAGE_MIMES, "image/svg+xml"]);
  const fetched = await fetchSource(url, { maxBytes: IMAGE_MAX_BYTES, mimes });
  if ("error" in fetched) return { error: fetched.error };
  if (fetched.mime !== "image/svg+xml") return fetched;

  try {
    const sharp = (await import("sharp")).default;
    const png = await sharp(fetched.buffer, { density: 300 })
      .resize({ width: 1536, height: 1024, fit: "contain", background: "#ffffff" })
      .png()
      .toBuffer();
    return { buffer: Buffer.from(png), mime: "image/png", ext: "png" };
  } catch (e) {
    console.warn("[blog-media] rastérisation de l'image de départ impossible", e);
    return { error: "Ce dessin n'a pas pu être préparé comme image de départ." };
  }
}

/** Le grand côté recommandé par l'API Anthropic : au-delà, l'image est réduite
 *  chez eux et on aura payé le transport pour rien. */
const VISION_MAX_EDGE = 1568;

/** Ce que Claude sait lire. L'AVIF, que notre stockage accepte pourtant, n'en
 *  est pas — d'où la conversion systématique plutôt qu'un simple passe-plat. */
const VISION_MIMES = new Set(["image/jpeg", "image/png", "image/webp"]);

export type VisionImage = { base64: string; mediaType: "image/webp" | "image/png" | "image/jpeg" };

/**
 * L'image de départ telle qu'on la donne à LIRE à Claude, avant de la refaire.
 *
 * Elle passe par loadEditSource et hérite donc de ses deux exigences : l'URL
 * doit pointer notre stockage (elle vient du corps de l'article, donc du
 * navigateur), et un SVG est rastérisé — un schéma dessiné est justement ce
 * qu'on veut le plus souvent faire relire, et aucun modèle de vision ne lit du
 * balisage.
 *
 * Best-effort comme toWebp : si sharp cale sur un format déjà lisible, les
 * octets partent tels quels ; sur un AVIF, il n'y a rien à tenter.
 */
export async function loadBlogVisionImage(url: string): Promise<VisionImage | { error: string }> {
  const loaded = await loadEditSource(url);
  if ("error" in loaded) return loaded;

  try {
    const sharp = (await import("sharp")).default;
    const webp = await sharp(loaded.buffer)
      .rotate()
      .resize({ width: VISION_MAX_EDGE, height: VISION_MAX_EDGE, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 82 })
      .toBuffer();
    return { base64: Buffer.from(webp).toString("base64"), mediaType: "image/webp" };
  } catch (e) {
    console.warn("[blog-media] préparation de l'image pour la relecture impossible", e);
    if (!VISION_MIMES.has(loaded.mime)) {
      return { error: "Cette image n'a pas pu être préparée pour la relecture." };
    }
    return {
      base64: loaded.buffer.toString("base64"),
      mediaType: loaded.mime as VisionImage["mediaType"],
    };
  }
}

export type BlogImageOptions = {
  /** Recadre en 2:1 avant de ranger — le cadre des couvertures. */
  crop?: boolean;
  /** URL d'une image de NOTRE stockage à refaire (images.edit au lieu de generate). */
  sourceUrl?: string | null;
};

/**
 * L'image générée — LE SEUL GESTE PAYANT du blog, quelle que soit sa porte
 * d'entrée (couverture depuis le dashboard ou le MCP, image de corps depuis
 * l'éditeur).
 *
 * DEUX RÉGIMES. Sans image de départ, c'est un images.generate : le prompt est
 * seul à décider. Avec, c'est un images.edit — le même appel que les photos de
 * carte (generateAiPng, integrations/ai-image-generate.ts) ; le modèle lit
 * l'image de départ en haute fidélité, ce qui colle à ce qui est fourni plutôt
 * que d'en produire une version « inspirée de ». C'est ce régime qui permet de partir
 * d'un schéma déjà dessiné.
 *
 * Le prompt attendu vient de blog-image-prompt.ts : la grammaire visuelle de
 * Forneria y est déjà, et c'est elle qui fait que les images d'un article
 * ressemblent à celles des autres.
 *
 * Le coût part au journal platform_cost comme partout ailleurs — best-effort,
 * un échec d'écriture de coût ne casse pas le geste.
 */
export async function generateBlogImage(prompt: string, opts: BlogImageOptions = {}): Promise<RehostResult> {
  if (!process.env.OPENAI_QWORO_API_KEY) {
    return { ok: false, error: "Clé OpenAI manquante (OPENAI_QWORO_API_KEY) : la génération est indisponible." };
  }

  let source: { buffer: Buffer; mime: string; ext: string } | null = null;
  if (opts.sourceUrl) {
    const loaded = await loadEditSource(opts.sourceUrl);
    if ("error" in loaded) return { ok: false, error: loaded.error };
    source = loaded;
  }

  let png: Buffer;
  let usage: OpenAiImageUsage | null = null;
  try {
    const { default: OpenAI, toFile } = await import("openai");
    const openai = new OpenAI({ apiKey: process.env.OPENAI_QWORO_API_KEY, timeout: 120_000 });
    const result = source
      ? await openai.images.edit({
          model: GPT_IMAGE_MODEL,
          image: await toFile(source.buffer, `source.${source.ext}`, { type: source.mime }),
          prompt,
          size: "1536x1024",
          quality: "high",
        })
      : await openai.images.generate({
          model: GPT_IMAGE_MODEL,
          prompt,
          size: "1536x1024",
          quality: "high",
        });
    const b64 = result.data?.[0]?.b64_json;
    if (!b64) return { ok: false, error: "La génération n'a renvoyé aucune image." };
    png = Buffer.from(b64, "base64");
    usage = result.usage ?? null;
  } catch (e) {
    return { ok: false, error: `Génération impossible : ${e instanceof Error ? e.message : "erreur inconnue"}` };
  }

  await recordPlatformCost(createServiceClient(), {
    provider: "openai-image",
    kind: "blog-cover",
    amountEur: gptImageCostEur(usage),
    detail: { prompt: prompt.slice(0, 300), mode: source ? "edit" : "generate" },
  });

  const norm = await toWebp(opts.crop ? await cropToCover(png) : png, "image/png", "png");
  const up = await uploadToBucket(norm.buffer, norm.mime, norm.ext, BLOG_IMAGE_FOLDER);
  if (!up.ok) return { ok: false, error: up.error };

  return { ok: true, url: up.url, bytes: norm.buffer.length, mime: norm.mime, width: norm.width, height: norm.height };
}

/** La couverture : la même génération, au cadre 2:1. */
export function generateBlogCover(prompt: string): Promise<RehostResult> {
  return generateBlogImage(prompt, { crop: true });
}


/* ------------------------------------------------- Schémas et graphiques */

/** Un SVG passe rarement les 200 ko ; au-delà, c'est qu'il embarque autre
 *  chose qu'un dessin. */
export const SVG_MAX_BYTES = 200 * 1024;

export type SvgStoreResult =
  | { ok: true; url: string; rasterUrl?: string; bytes: number; width: number; height: number }
  | { ok: false; error: string };

/**
 * Range un schéma ou un graphique. Le SVG est nettoyé AVANT d'atteindre le
 * stockage — c'est le seul chemin par lequel du SVG entre chez Forneria, et
 * rien ne doit pouvoir le contourner.
 *
 * Il est stocké tel quel : net à tout zoom, quelques kilo-octets, et son texte
 * reste du texte. Le corps de l'article l'affiche par une balise <img>, où un
 * SVG s'exécute en mode restreint.
 *
 * `raster` produit EN PLUS un WebP : la couverture passe par next/image, qui
 * ne sert pas de SVG. On rastérise à 300 dpi avant de réduire, sinon
 * l'agrandissement d'un dessin de 800 px de large rend un texte flou. Le cadre
 * est celui de toutes les couvertures (2:1), en `contain` : un schéma se lit
 * en entier, quitte à laisser du blanc sur les côtés — le recadrer couperait
 * le dessin.
 */
export async function storeBlogSvg(svg: string, opts: { raster?: boolean } = {}): Promise<SvgStoreResult> {
  const clean = normalizeBlogSvg(svg);
  if ("error" in clean) return { ok: false, error: clean.error };

  const buffer = Buffer.from(clean.svg, "utf8");
  if (buffer.length > SVG_MAX_BYTES) {
    return { ok: false, error: `Le SVG est trop lourd (${Math.round(SVG_MAX_BYTES / 1024)} Ko au plus) — simplifie le dessin.` };
  }
  const box = svgViewport(clean.svg) ?? { width: 800, height: 450 };

  const up = await uploadToBucket(buffer, "image/svg+xml", "svg", BLOG_IMAGE_FOLDER);
  if (!up.ok) return { ok: false, error: up.error };

  let rasterUrl: string | undefined;
  if (opts.raster) {
    try {
      const sharp = (await import("sharp")).default;
      const png = await sharp(buffer, { density: 300 })
        .resize({ width: COVER_WIDTH, height: COVER_HEIGHT, fit: "contain", background: "#ffffff" })
        .webp({ quality: 90 })
        .toBuffer();
      const rasterUp = await uploadToBucket(png, "image/webp", "webp", BLOG_IMAGE_FOLDER);
      if (rasterUp.ok) rasterUrl = rasterUp.url;
    } catch (e) {
      // Le SVG est déjà en place : une rastérisation ratée ne doit pas perdre
      // le dessin, elle prive seulement de la version couverture.
      console.warn("[blog-media] rastérisation du SVG impossible", e);
    }
  }

  return { ok: true, url: up.url, rasterUrl, bytes: buffer.length, width: box.width, height: box.height };
}
