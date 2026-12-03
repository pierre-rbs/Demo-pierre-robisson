import { createServiceClient } from "@/lib/supabase/service";

/**
 * Forneria — désinscription en un clic des notifications du forum.
 * ?token=<forum_member_private.unsubscribe_token>[&topic=<id>] : avec un
 * sujet, on cesse de le suivre ; sans, on coupe toutes les notifications de
 * réponse. Idempotent, et muet sur un jeton inconnu (rien à apprendre ici).
 */
export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function page(title: string, body: string) {
  return new Response(
    `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="robots" content="noindex"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title} · Forneria</title>
<style>body{margin:0;background:#fcf8f0;font-family:system-ui,-apple-system,sans-serif;color:#141210}main{max-width:520px;margin:12vh auto;padding:32px 24px;background:#fff;border:1px solid #ded7c8;border-radius:14px}h1{margin:0 0 12px;font-size:22px}p{margin:0 0 12px;line-height:1.6;color:#322d27}a{color:#ab3019}</style></head>
<body><main><h1>${title}</h1>${body}<p><a href="/forum">Retour au forum</a></p></main></body></html>`,
    { status: 200, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } },
  );
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const token = url.searchParams.get("token") ?? "";
  const topic = url.searchParams.get("topic");
  if (!UUID.test(token)) return page("Lien invalide", "<p>Ce lien de désinscription n'est pas valide.</p>");

  const svc = createServiceClient();
  const { data: priv } = await svc
    .from("forum_member_private")
    .select("member_id")
    .eq("unsubscribe_token", token)
    .maybeSingle();
  if (!priv) return page("C'est noté", "<p>Aucune notification ne partira de ce lien.</p>");

  if (topic && UUID.test(topic)) {
    await svc.from("forum_topic_follow").delete().eq("topic_id", topic).eq("member_id", priv.member_id);
    return page(
      "Tu ne suis plus ce sujet",
      "<p>Tu ne recevras plus d'email pour ce sujet. Tu peux le suivre à nouveau depuis sa page.</p>",
    );
  }
  await svc.from("forum_member_private").update({ notify_replies: false }).eq("member_id", priv.member_id);
  return page(
    "Notifications coupées",
    "<p>Tu ne recevras plus aucun email de réponse du forum. Tu peux les réactiver depuis ton profil.</p>",
  );
}
