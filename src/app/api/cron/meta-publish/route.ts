import { createServiceClient } from "@/lib/supabase/service";
import { getPost, listPostTypes } from "@/lib/forneria/content";
import {
  buildMediaPayload,
  facebookSkipReason,
  IG_MAX_ATTEMPTS,
  instagramRetryNote,
  isDue,
} from "@/lib/forneria/content-publish";
import { getPlatformMetaTokens, type PlatformMetaTokens } from "@/lib/forneria/platform-meta";
import {
  containerStatus,
  createCarouselChildren,
  createCarouselParent,
  createContainer,
  fetchPermalink,
  publishContainer,
} from "@/lib/forneria/integrations/instagram-publish";
import { fetchPagePermalink, publishToPage } from "@/lib/forneria/integrations/facebook-publish";
import { resolvePublishedAt } from "@/lib/forneria/content-schedule";

/**
 * Cron — la publication du planning éditorial sur les DEUX réseaux de Forneria :
 * la Page Facebook et le compte Instagram qui lui est rattaché.
 *
 * L'API Instagram ne programme rien : elle crée un conteneur puis le publie,
 * tout de suite. Facebook, lui, saurait programmer — on ne s'en sert pas : deux
 * horloges, ce serait un post qui part d'un côté et pas de l'autre. Toutes les
 * cinq minutes, on prend ce qui est dû et on envoie les deux.
 *
 * Quatre précautions qui expliquent la forme du code :
 *  - Le VERROU. Le passage `queued` → `sending` est un update conditionnel : si
 *    deux exécutions se chevauchent, la seconde ne voit plus la ligne.
 *  - L'IDEMPOTENCE PAR RÉSEAU. fb_post_id et ig_media_id valent « déjà parti ».
 *    Un envoi rejoué ne refait que le réseau qui manque — c'est ce qui rend un
 *    échec partiel rattrapable sans doublon.
 *  - LA REPRISE. Un conteneur de vidéo Instagram peut mettre plusieurs minutes,
 *    bien au-delà des 60 s d'une fonction. Son id est gardé dans
 *    ig_container_id et le tick suivant reprend l'attente là où elle en était.
 *    Un carrousel a une étape de plus — ses enfants, gardés dans ig_child_ids,
 *    doivent tous être prêts avant que l'album puisse être monté.
 *  - L'ÉCHEC N'ABÎME RIEN. Le post repasse en `failed` avec sa raison, garde son
 *    statut `pret`, et se reprogramme. publish_state décrit la mécanique,
 *    `status` décrit le travail éditorial : les deux ne se confondent pas.
 *  - LE CONTENEUR MORT SE RECRÉE. Un conteneur Instagram en ERROR ou EXPIRED
 *    est jeté, et l'envoi recommence au tick suivant avec un média neuf, dans
 *    la limite de IG_MAX_ATTEMPTS. Et un envoi qui démarre (`queued` →
 *    `sending`) ne reprend jamais les conteneurs d'un envoi précédent.
 *
 * Facebook part EN PREMIER, parce qu'il répond en un appel : sur un post vidéo,
 * ça évite de faire attendre le réseau rapide derrière le réseau lent. Mais il
 * ne part pas toujours : un carrousel qui porte une vidéo n'existe pas sur une
 * Page, et le post va alors sur Instagram seul plutôt que d'échouer des deux
 * côtés (facebookSkipReason).
 */
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const BATCH = 3;
const DEADLINE_MS = 45_000;
const POLL_DELAYS_MS = [2_000, 3_000, 5_000, 8_000];
/** Un envoi bloqué en `sending` au-delà de ça a perdu son conteneur (24 h de vie). */
const STUCK_MS = 60 * 60 * 1000;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  const auth = request.headers.get("authorization");
  if (!secret || auth !== `Bearer ${secret}`) {
    return Response.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const svc = createServiceClient();
  const startedAt = Date.now();

  // Appelé même quand il n'y a rien à publier : c'est ce passage qui rafraîchit
  // le jeton utilisateur long-lived avant ses 60 jours.
  const account = await getPlatformMetaTokens();

  const nowIso = new Date().toISOString();
  const { data: rows, error } = await svc
    .from("content_post")
    .select("id, publish_state, publish_at, updated_at")
    .in("publish_state", ["queued", "sending"])
    .order("publish_at", { ascending: true })
    .limit(BATCH);
  if (error) return Response.json({ ok: false, error: error.message }, { status: 500 });

  const candidates = (rows ?? []).filter(
    (r) => r.publish_state === "sending" || (r.publish_at != null && r.publish_at <= nowIso),
  );
  if (!candidates.length) return Response.json({ ok: true, published: 0, pending: 0, failed: 0 });

  if (!account) {
    // Rien ne part, mais on le dit dans la file plutôt que d'échouer en silence
    // tous les soirs : sans ça, le post « programmé » resterait indéfiniment en
    // attente sans que rien ne l'explique.
    for (const r of candidates) {
      await svc
        .from("content_post")
        .update({
          publish_state: "failed",
          publish_error: "Le compte Meta de Forneria n'est pas relié (onglet Contenu, bandeau du haut).",
        })
        .eq("id", r.id);
    }
    return Response.json({ ok: false, error: "Compte Meta non relié", failed: candidates.length });
  }

  const types = await listPostTypes();
  let published = 0;
  let pending = 0;
  let failed = 0;

  for (const row of candidates) {
    if (Date.now() - startedAt > DEADLINE_MS) {
      pending++;
      continue;
    }

    // Un envoi bloqué : son conteneur a expiré, on rend la main à l'auteur.
    if (row.publish_state === "sending" && Date.now() - new Date(row.updated_at).getTime() > STUCK_MS) {
      await svc
        .from("content_post")
        .update({
          publish_state: "failed",
          publish_error: "L'envoi est resté bloqué chez Meta — reprogramme le post.",
          ig_container_id: null,
          ig_child_ids: null,
        })
        .eq("id", row.id);
      failed++;
      continue;
    }

    if (row.publish_state === "queued") {
      // Un envoi qui démarre repart de zéro côté Instagram : un conteneur resté
      // d'une tentative précédente est mort ou va expirer (24 h). C'est ce qui
      // faisait échouer à l'identique un post reprogrammé après un échec.
      const { data: locked } = await svc
        .from("content_post")
        .update({ publish_state: "sending", publish_error: null, ig_container_id: null, ig_child_ids: null })
        .eq("id", row.id)
        .eq("publish_state", "queued")
        .select("id");
      if (!locked?.length) continue;
    }

    const outcome = await sendOne(row.id, account, types);
    if (outcome === "published") published++;
    else if (outcome === "pending") pending++;
    else failed++;
  }

  return Response.json({ ok: true, published, pending, failed });
}

type Types = Awaited<ReturnType<typeof listPostTypes>>;

async function sendOne(
  postId: string,
  account: PlatformMetaTokens,
  types: Types,
): Promise<"published" | "pending" | "failed"> {
  const svc = createServiceClient();

  const fail = async (message: string) => {
    await svc.from("content_post").update({ publish_state: "failed", publish_error: message }).eq("id", postId);
    return "failed" as const;
  };

  const post = await getPost(postId);
  if (!post) return "failed";

  const type = types.find((t) => t.id === post.typeId);
  if (!type) return fail("Type de post introuvable.");
  // La date a pu reculer entre la sélection et le verrou — mais un envoi déjà
  // entamé sur un réseau va jusqu'au bout, sinon il resterait à moitié fait.
  if (!post.fbPostId && !post.igMediaId && !post.igContainerId && !isDue(post, new Date().toISOString())) {
    await svc.from("content_post").update({ publish_state: "queued" }).eq("id", postId);
    return "pending";
  }

  const payload = buildMediaPayload(post, type);
  // Ce que la Page ne sait pas porter n'est même pas tenté : le refus de
  // Facebook, qui part en premier, emporterait sinon l'envoi Instagram avec lui.
  const fbSkip = facebookSkipReason(payload);

  /* --------------------------------------------------------- Facebook */

  if (!post.fbPostId && !fbSkip) {
    const done = await publishToPage(payload, {
      pageToken: account.pageToken,
      pageId: account.pageId,
      postId,
    });
    if (!done.ok) return fail(`Facebook : ${done.error}`);
    const permalink = await fetchPagePermalink(done.id, account.pageToken);
    await svc
      .from("content_post")
      .update({ fb_post_id: done.id, fb_permalink: permalink || null })
      .eq("id", postId);
  }

  /* -------------------------------------------------------- Instagram */

  if (!account.igUserId) {
    return fail(
      fbSkip
        ? "La Page Facebook n'a aucun compte Instagram rattaché — et ce post ne peut pas partir sur Facebook."
        : "La Page Facebook n'a aucun compte Instagram rattaché — publié sur Facebook seulement.",
    );
  }

  const igCtx = { token: account.pageToken, igUserId: account.igUserId, postId };
  // Ne pas promettre un post Facebook quand il n'a pas été tenté.
  const sinceFacebook = fbSkip ? "" : " (le post est déjà en ligne sur Facebook)";

  // Un conteneur mort se jette — son id ne reste jamais sur la ligne — et
  // Instagram recommence au tick suivant avec un média neuf, tant qu'il reste
  // des essais. Facebook, déjà parti, n'est pas refait.
  const restartInstagram = async (reason: string) => {
    const note = instagramRetryNote(post.publishError, reason);
    await svc
      .from("content_post")
      .update(
        note
          ? { publish_error: note, ig_container_id: null, ig_child_ids: null }
          : {
              publish_state: "failed",
              publish_error: `Instagram : ${reason} — abandon après ${IG_MAX_ATTEMPTS} essais${sinceFacebook}.`,
              ig_container_id: null,
              ig_child_ids: null,
            },
      )
      .eq("id", postId);
    return note ? ("pending" as const) : ("failed" as const);
  };

  let mediaId = post.igMediaId;

  if (!mediaId) {
    let containerId = post.igContainerId;

    if (!containerId && payload.kind === "carousel") {
      // Un album se monte sur des enfants tous prêts. Les créer, puis les
      // attendre, peut demander plus d'un tick — d'où les ids gardés en base.
      let childIds = post.igChildIds;
      if (!childIds.length) {
        const children = await createCarouselChildren(payload.items, igCtx);
        if (!children.ok) return fail(`Instagram : ${children.error}${sinceFacebook}`);
        childIds = children.ids;
        await svc.from("content_post").update({ ig_child_ids: childIds }).eq("id", postId);
      }

      const ready = await waitForContainers(childIds, igCtx.token);
      if (ready === "pending") return "pending";
      if (ready !== "ready") {
        if (ready.dead) return restartInstagram(ready.error);
        return fail(`Instagram : ${ready.error}${sinceFacebook}`);
      }

      const album = await createCarouselParent(childIds, payload.caption, igCtx);
      if (!album.ok) return fail(`Instagram : ${album.error}${sinceFacebook}`);
      containerId = album.id;
      // Les enfants ont fait leur travail : l'album porte la suite.
      await svc
        .from("content_post")
        .update({ ig_container_id: containerId, ig_child_ids: null })
        .eq("id", postId);
    }

    if (!containerId) {
      if (payload.kind === "carousel") return fail(`Instagram : l'album n'a pas pu être monté${sinceFacebook}.`);
      const created = await createContainer(payload, igCtx);
      if (!created.ok) return fail(`Instagram : ${created.error}${sinceFacebook}`);
      containerId = created.id;
      await svc.from("content_post").update({ ig_container_id: containerId }).eq("id", postId);
    }

    const ready = await waitForContainers([containerId], igCtx.token);
    if (ready === "pending") return "pending";
    if (ready !== "ready") {
      if (ready.dead) return restartInstagram(ready.error);
      return fail(`Instagram : ${ready.error}${sinceFacebook}`);
    }

    const done = await publishContainer(containerId, igCtx);
    if (!done.ok) return fail(`Instagram : ${done.error}${sinceFacebook}`);
    mediaId = done.id;
  }

  /* ------------------------------------------------------------ Clôture */

  const permalink = await fetchPermalink(mediaId, igCtx.token);
  await svc
    .from("content_post")
    .update({
      publish_state: "sent",
      publish_error: null,
      ig_media_id: mediaId,
      ig_container_id: null,
      ig_child_ids: null,
      status: "publie",
      published_at: resolvePublishedAt("publie", post.publishedAt, new Date().toISOString()),
      permalink: permalink || post.permalink || null,
    })
    .eq("id", postId);
  return "published";
}

/** `dead` : un conteneur en ERROR ou EXPIRED, à recréer — pas un appel raté. */
type WaitOutcome = "ready" | "pending" | { error: string; dead?: boolean };

/**
 * Attend que TOUS les conteneurs soient prêts, dans le budget d'un tick.
 * « pending » n'est pas un échec : la ligne reste en `sending` avec ses ids, et
 * le tick suivant reprend l'attente là où celui-ci l'a laissée. C'est ce qui
 * permet à une vidéo de mettre plusieurs minutes à s'encoder sans jamais tenir
 * une fonction ouverte au-delà de ses 60 s.
 */
async function waitForContainers(ids: string[], token: string): Promise<WaitOutcome> {
  for (let i = 0; ; i++) {
    let allReady = true;
    for (const id of ids) {
      const status = await containerStatus(id, token);
      if (!status.ok) return { error: status.error };
      if (status.status === "ERROR") return { error: status.detail ?? "Instagram a rejeté le média", dead: true };
      if (status.status === "EXPIRED") return { error: "le média a expiré avant d'être publié", dead: true };
      if (status.status !== "FINISHED" && status.status !== "PUBLISHED") allReady = false;
    }
    if (allReady) return "ready";
    if (i >= POLL_DELAYS_MS.length) return "pending";
    await sleep(POLL_DELAYS_MS[i]);
  }
}
