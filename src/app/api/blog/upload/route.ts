import { verifyMcpToken } from "@/lib/forneria/mcp/auth";
import {
  IMAGE_MAX_BYTES,
  IMAGE_MIMES,
  SVG_MAX_BYTES,
  sniffImageMime,
  storeBlogImageBytes,
  storeBlogSvg,
} from "@/lib/forneria/blog-media";

/**
 * Forneria — poser un fichier dans le stockage du blog, en un POST.
 *
 * POURQUOI CETTE ROUTE EXISTE, alors que blog_importer_image fait déjà le
 * travail : dans un appel MCP, une image ne peut voyager qu'en base64, et ce
 * base64, c'est LE MODÈLE qui l'écrit — caractère par caractère. Une image de
 * 100 ko fait ~30 000 caractères à produire un par un. C'est lent, c'est cher,
 * et ça ne s'accélère pas.
 *
 * Ici, ce sont les octets qui voyagent, pas des jetons : un `curl -F` envoie le
 * fichier en une fois, et l'agent n'écrit qu'une ligne de commande. Le même
 * fichier passe de plusieurs minutes à quelques centaines de millisecondes.
 *
 * Ce que ça n'est PAS : un moyen pour le serveur de lire un fichier « posé
 * localement ». Le serveur tourne sur Vercel, le fichier est sur la machine de
 * l'admin — les octets doivent traverser dans tous les cas. Ce qui change, ce
 * n'est pas le trajet, c'est QUI les écrit.
 *
 * Même jeton que le serveur MCP (MCP_TOKEN) : c'est la même porte et le même
 * porteur, l'admin plateforme. Les tables et le bucket n'ont pas de policy pour
 * lui — sans ce gate, la route écrirait sans filet.
 *
 * Un SVG passe par storeBlogSvg, donc par le nettoyage : c'est la seule porte
 * par laquelle du SVG entre chez Forneria, et rien ne doit la contourner.
 */
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const json = (body: unknown, status = 200) => Response.json(body, { status });

export async function POST(request: Request) {
  const bearer = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!verifyMcpToken(request, bearer)) {
    return json({ ok: false, error: "Unauthorized" }, 401);
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return json(
      { ok: false, error: "Envoie un multipart/form-data avec un champ « file » : curl -F file=@schema.png" },
      400,
    );
  }

  const file = form.get("file");
  if (!(file instanceof File)) {
    return json({ ok: false, error: "Champ « file » manquant : curl -F file=@schema.png" }, 400);
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  if (!buffer.length) return json({ ok: false, error: "Fichier vide." }, 400);

  const declared = (file.type || "").split(";")[0].trim().toLowerCase();
  const name = file.name || "";

  // Un SVG : du texte, reconnaissable au contenu autant qu'au nom.
  const looksSvg =
    declared === "image/svg+xml" ||
    /\.svg$/i.test(name) ||
    /^\s*(<\?xml|<svg[\s>])/i.test(buffer.subarray(0, 200).toString("utf8"));

  if (looksSvg) {
    if (buffer.length > SVG_MAX_BYTES) {
      return json({ ok: false, error: `SVG trop lourd (${Math.round(SVG_MAX_BYTES / 1024)} Ko au plus).` }, 413);
    }
    const raster = form.get("raster");
    const stored = await storeBlogSvg(buffer.toString("utf8"), {
      raster: raster === "1" || raster === "true",
    });
    if (!stored.ok) return json({ ok: false, error: stored.error }, 422);
    return json({
      ok: true,
      url: stored.url,
      rasterUrl: stored.rasterUrl,
      bytes: stored.bytes,
      mime: "image/svg+xml",
      width: stored.width,
      height: stored.height,
    });
  }

  if (buffer.length > IMAGE_MAX_BYTES) {
    return json({ ok: false, error: `Image trop lourde (${Math.round(IMAGE_MAX_BYTES / 1024 / 1024)} Mo au plus).` }, 413);
  }

  // Le type réel d'après les octets : un navigateur ou un curl peut poser un
  // content-type absent ou générique.
  const mime = IMAGE_MIMES.has(declared) ? declared : (sniffImageMime(buffer) ?? "");
  if (!IMAGE_MIMES.has(mime)) {
    return json(
      { ok: false, error: `Format non accepté (${mime || declared || "type inconnu"}). Acceptés : ${[...IMAGE_MIMES].join(", ")}, plus le SVG.` },
      415,
    );
  }

  const stored = await storeBlogImageBytes(buffer, mime, mime.split("/")[1] ?? "bin");
  if (!stored.ok) return json({ ok: false, error: stored.error }, 500);
  return json(stored);
}
