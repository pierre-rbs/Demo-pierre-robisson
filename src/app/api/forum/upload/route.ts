import { getSessionUser } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { IMAGE_MAX_BYTES, IMAGE_MIMES, sniffImageMime } from "@/lib/forneria/blog-media";
import { storeForumImage } from "@/lib/forneria/forum-media";

/**
 * Forneria — une image dans un message du forum.
 *
 * Pourquoi une route et pas un upload depuis le navigateur : les policies
 * Storage ne donnent plus d'écriture aux comptes sans pizzeria (un membre du
 * forum en est un), et le pipeline serveur (WebP, 1600 px) garantit qu'aucune
 * photo de 8 Mo ne se retrouve dans une page. Le gate est la session : un
 * membre non banni, et lui seul, range ses images sous platform/forum/<lui>.
 */
export const dynamic = "force-dynamic";
export const maxDuration = 30;

const json = (body: unknown, status = 200) => Response.json(body, { status });

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user) return json({ ok: false, error: "Connecte-toi pour ajouter une image." }, 401);
  const service = createServiceClient();
  const { data: member } = await service
    .from("forum_member")
    .select("id, is_banned")
    .eq("user_id", user.id)
    .maybeSingle();
  if (!member) return json({ ok: false, error: "Choisis d'abord ton pseudo." }, 403);
  if (member.is_banned) return json({ ok: false, error: "Ce compte ne peut plus publier." }, 403);

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return json({ ok: false, error: "Fichier illisible." }, 400);
  }
  const file = form.get("file");
  if (!(file instanceof File)) return json({ ok: false, error: "Aucun fichier reçu." }, 400);
  const buffer = Buffer.from(await file.arrayBuffer());
  if (!buffer.length) return json({ ok: false, error: "Fichier vide." }, 400);
  if (buffer.length > IMAGE_MAX_BYTES) {
    return json({ ok: false, error: `Image trop lourde (${Math.round(IMAGE_MAX_BYTES / 1024 / 1024)} Mo au plus).` }, 413);
  }
  const declared = (file.type || "").split(";")[0].trim().toLowerCase();
  const mime = IMAGE_MIMES.has(declared) ? declared : (sniffImageMime(buffer) ?? "");
  if (!IMAGE_MIMES.has(mime)) return json({ ok: false, error: "Formats acceptés : JPEG, PNG, WebP, AVIF." }, 415);

  const stored = await storeForumImage(buffer, mime, mime.split("/")[1] ?? "bin", member.id);
  if (!stored.ok) return json({ ok: false, error: stored.error }, 500);
  return json({ ok: true, url: stored.url, width: stored.width, height: stored.height });
}
