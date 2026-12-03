/**
 * Forneria — désinscription des emails de prospection (lien en pied des
 * mails du CRM). GET public : pose prospect.unsubscribed_at via le token
 * opaque et consigne l'événement au journal du prospect. Toujours la même
 * page sobre en retour — token inconnu ou déjà désinscrit compris, pour ne
 * rien révéler de la base de prospection.
 */
import { createServiceClient } from "@/lib/supabase/service";

export const dynamic = "force-dynamic";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const PAGE = `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta name="robots" content="noindex" />
<title>Désinscription — Forneria</title>
<style>
  body { margin: 0; min-height: 100dvh; display: flex; align-items: center; justify-content: center;
    background: #f6f1e7; color: #2b2018; font-family: system-ui, sans-serif; padding: 24px; }
  main { max-width: 420px; text-align: center; }
  h1 { font-size: 22px; margin: 0 0 12px; }
  p { font-size: 15px; line-height: 1.6; color: #4a3c31; margin: 0; }
</style>
</head>
<body>
<main>
  <h1>C'est noté.</h1>
  <p>Vous ne recevrez plus de message de ma part. Bonne continuation !</p>
</main>
</body>
</html>`;

export async function GET(request: Request): Promise<Response> {
  const token = new URL(request.url).searchParams.get("token");
  if (token && UUID_RE.test(token)) {
    try {
      const service = createServiceClient();
      // Idempotent : un token déjà désinscrit ne matche plus, donc pas de
      // second événement au journal ni d'écrasement de la date d'origine.
      const { data } = await service
        .from("prospect")
        .update({ unsubscribed_at: new Date().toISOString() })
        .eq("unsubscribe_token", token)
        .is("unsubscribed_at", null)
        .select("id");
      const prospectId = data?.[0]?.id;
      if (prospectId) {
        await service
          .from("prospect_contact")
          .insert({ prospect_id: prospectId, kind: "event", note: "Désinscription des emails de prospection" });
      }
    } catch (e) {
      // La page de confirmation part quand même : le prospect n'a pas à voir
      // nos erreurs, et un retry manuel du lien refera l'update.
      console.warn("[prospection] désinscription échouée", e);
    }
  }
  return new Response(PAGE, { headers: { "Content-Type": "text/html; charset=utf-8" } });
}
