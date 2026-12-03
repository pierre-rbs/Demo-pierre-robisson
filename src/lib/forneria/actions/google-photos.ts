"use server";
/**
 * Forneria — photos Google Maps : lancement de la récupération et tri manuel.
 *
 * La récupération (SerpAPI + suggestions IA) tourne en arrière-plan
 * (`integrations/menu-photos.ts`) ; ici vivent les actions : lancer /
 * relancer / ignorer un fetch, lire les photos à trier, et surtout
 * `assignGooglePhoto` — la seule écriture de photo sur un article, toujours
 * une décision humaine. La photo attribuée est réhébergée (les URLs
 * googleusercontent ne sont jamais montrées aux clients de la vitrine).
 *
 * Fonctionnalité réservée à l'admin plateforme : c'est un outil de
 * préparation des sites, les pizzaiolos photographient leurs pizzas
 * directement. Chaque action re-vérifie l'admin en plus de l'ownership
 * (le masquage UI côté MenuClient n'est que cosmétique).
 */
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { send } from "@vercel/queue";
import { createClient } from "@/lib/supabase/server";
import { getOwnerContext } from "../owner";
import { isPlatformAdmin } from "../platform-admin";
import { PRIVATE_BUCKET, PUBLIC_BUCKET, enqueueAiImageGeneration } from "../integrations/ai-image-generate";
import { publicUrlToStoragePath } from "../integrations/menu-import";
import { googlePhotoVariant } from "../google-photo-url";
import { isAiImageStyle, type AiImageStyleId } from "../ai-image-styles";
import {
  MENU_PHOTOS_TOPIC,
  PHOTO_ELIGIBLE_TYPES,
  enqueueGooglePhotosFetch,
  runMenuPhotosJob,
} from "../integrations/menu-photos";

type Result = { ok: true } | { ok: false; error: string };

export type TriagePhoto = {
  id: string;
  image_url: string;
  thumbnail_url: string | null;
  position: number;
};

/**
 * Variante redimensionnée : 1600 px suffisent largement à la vitrine et aux
 * générations IA, et le téléchargement est ~5× plus léger que l'original
 * (3024×4032, 2-3 Mo). Les URLs gstatic restent intactes.
 */
const resizedUrl = (url: string) => googlePhotoVariant(url, 1600);

/** Contexte owner + statut admin plateforme : null si l'un des deux manque. */
async function getAdminOwnerContext() {
  if (!(await isPlatformAdmin())) return null;
  return getOwnerContext("owner");
}

/** Corps commun start/retry : upsert pending + dispatch, avec garde d'état. */
async function launch(requireFailed: boolean, newMapsUrl?: string): Promise<Result> {
  const ctx = await getAdminOwnerContext();
  if (!ctx) return { ok: false, error: "Non autorisé." };
  const supabase = await createClient();

  const { data: current } = await supabase
    .from("google_photo_fetch")
    .select("status")
    .eq("pizzeria_id", ctx.pizzeriaId)
    .maybeSingle();
  if (current && (current.status === "pending" || current.status === "processing")) {
    return { ok: false, error: "Une récupération est déjà en cours — attends la fin." };
  }
  if (requireFailed && current?.status !== "failed") {
    return { ok: false, error: "Aucune récupération à relancer." };
  }

  const { data: pz } = await supabase
    .from("pizzeria")
    .select("google_maps_url")
    .eq("id", ctx.pizzeriaId)
    .maybeSingle();

  // Lien fourni par la fenêtre de lancement (mêmes règles de validation que
  // l'import) : mémorisé sur la pizzeria, et cache data_id TOUJOURS invalidé —
  // même à lien identique. La relance manuelle est le geste de réparation
  // quand les photos viennent d'un homonyme : elle doit re-résoudre la fiche,
  // pas resservir un data_id erroné (la résolution ne coûte que des sauts de
  // redirection, SerpAPI n'est appelé qu'en dernier recours).
  if (newMapsUrl !== undefined) {
    const raw = newMapsUrl.trim();
    if (!raw) return { ok: false, error: "Colle le lien de ta fiche Google Maps." };
    if (raw.length > 600) return { ok: false, error: "Lien Google Maps trop long." };
    try {
      const u = new URL(raw);
      if (u.protocol !== "https:" && u.protocol !== "http:") throw new Error();
    } catch {
      return { ok: false, error: "Le lien Google Maps n'est pas une URL valide." };
    }
    const { error } = await supabase
      .from("pizzeria")
      .update({ google_maps_url: raw, google_data_id: null })
      .eq("id", ctx.pizzeriaId);
    if (error) return { ok: false, error: error.message };
  } else if (!pz?.google_maps_url) {
    return { ok: false, error: "Aucun lien de fiche Google Maps — ajoute-le dans la fenêtre d'import." };
  }

  const enq = await enqueueGooglePhotosFetch(supabase, ctx.pizzeriaId);
  if (!enq.ok) return enq;

  try {
    if (process.env.VERCEL) {
      await send(MENU_PHOTOS_TOPIC, enq.job);
    } else {
      // Dev local : Vercel Queue exige un token OIDC absent hors plateforme.
      after(() => runMenuPhotosJob(enq.job));
    }
  } catch (e) {
    const msg = e instanceof Error ? e.message : "File d'attente indisponible";
    await supabase
      .from("google_photo_fetch")
      .update({ status: "failed", error: `Mise en file impossible : ${msg}` })
      .eq("id", enq.job.fetchId)
      .eq("job_token", enq.job.jobToken);
    return { ok: false, error: `Impossible de lancer la récupération : ${msg}` };
  }
  revalidatePath("/dashboard/menu");
  return { ok: true };
}

/**
 * Lance la récupération des photos de la fiche Google Maps. `mapsUrl` permet
 * de corriger le lien de la fiche au passage, sans réimporter la carte.
 */
export async function startGooglePhotosFetch(mapsUrl?: string): Promise<Result> {
  return launch(false, mapsUrl);
}

/** Relance une récupération échouée depuis le bandeau. */
export async function retryGooglePhotosFetch(): Promise<Result> {
  return launch(true);
}

/** Abandonne une récupération échouée : supprime la ligne, le bandeau disparaît. */
export async function dismissGooglePhotosFetch(): Promise<Result> {
  const ctx = await getAdminOwnerContext();
  if (!ctx) return { ok: false, error: "Non autorisé." };
  const supabase = await createClient();
  const { error } = await supabase
    .from("google_photo_fetch")
    .delete()
    .eq("pizzeria_id", ctx.pizzeriaId)
    .eq("status", "failed");
  if (error) return { ok: false, error: error.message };
  revalidatePath("/dashboard/menu");
  return { ok: true };
}

/** Les photos restantes à trier, dans l'ordre de la fiche. */
export async function getGooglePhotosForTriage(): Promise<
  { ok: true; photos: TriagePhoto[]; skippedCount: number } | { ok: false; error: string }
> {
  const ctx = await getAdminOwnerContext();
  if (!ctx) return { ok: false, error: "Non autorisé." };
  const supabase = await createClient();
  const [{ data, error }, { count }] = await Promise.all([
    supabase
      .from("google_photo")
      .select("id, image_url, thumbnail_url, position")
      .eq("pizzeria_id", ctx.pizzeriaId)
      .eq("status", "pending")
      .order("position", { ascending: true })
      .limit(300),
    supabase
      .from("google_photo")
      .select("id", { count: "exact", head: true })
      .eq("pizzeria_id", ctx.pizzeriaId)
      .eq("status", "skipped"),
  ]);
  if (error) return { ok: false, error: error.message };
  return { ok: true, photos: data ?? [], skippedCount: count ?? 0 };
}

/**
 * Arrête définitivement le tri : les photos restantes passent en `skipped`,
 * le bandeau « photos à trier » et le badge disparaissent. Rien n'est perdu —
 * « Revoir les photos passées » (fin de tri) les remet en jeu.
 */
export async function dismissRemainingGooglePhotos(): Promise<Result> {
  const ctx = await getAdminOwnerContext();
  if (!ctx) return { ok: false, error: "Non autorisé." };
  const supabase = await createClient();
  const { error } = await supabase
    .from("google_photo")
    .update({ status: "skipped" })
    .eq("pizzeria_id", ctx.pizzeriaId)
    .eq("status", "pending");
  if (error) return { ok: false, error: error.message };
  revalidatePath("/dashboard/menu");
  return { ok: true };
}

/** Remet les photos passées dans le tri (rattrapage d'un « Passer » trop rapide). */
export async function restoreSkippedGooglePhotos(): Promise<Result> {
  const ctx = await getAdminOwnerContext();
  if (!ctx) return { ok: false, error: "Non autorisé." };
  const supabase = await createClient();
  const { error } = await supabase
    .from("google_photo")
    .update({ status: "pending" })
    .eq("pizzeria_id", ctx.pizzeriaId)
    .eq("status", "skipped");
  if (error) return { ok: false, error: error.message };
  revalidatePath("/dashboard/menu");
  return { ok: true };
}

/**
 * Attribue une photo Google à un article : réhébergement (bucket public +
 * originale privée pour les générations IA) puis mise à jour de la fiche.
 * Autorisé même si l'article a déjà une photo (remplacement — la confirmation
 * est demandée côté UI) ; les anciens fichiers sont purgés en best-effort.
 * Si `aiStyle` est fourni (choisi en début de session de tri), la génération
 * IA est lancée en arrière-plan et sa variante sera AUTO-APPLIQUÉE au done —
 * la photo Google reste dans uploaded_image_url (« Ma photo » dans la fiche).
 */
export async function assignGooglePhoto(photoId: string, itemId: string, aiStyle?: string | null): Promise<Result> {
  const ctx = await getAdminOwnerContext();
  if (!ctx) return { ok: false, error: "Non autorisé." };
  if (aiStyle && !isAiImageStyle(aiStyle)) return { ok: false, error: "Style de visuel inconnu." };
  // Clé OpenAI absente : l'attribution reste valable, on saute juste la génération.
  const style: AiImageStyleId | null = aiStyle && isAiImageStyle(aiStyle) && process.env.OPENAI_QWORO_API_KEY ? aiStyle : null;
  if (aiStyle && !style) console.warn("[google-photos] génération IA ignorée : OPENAI_QWORO_API_KEY manquante");
  const supabase = await createClient();

  const { data: photo } = await supabase
    .from("google_photo")
    .select("id, image_url, status")
    .eq("id", photoId)
    .eq("pizzeria_id", ctx.pizzeriaId)
    .in("status", ["pending", "skipped"])
    .maybeSingle();
  if (!photo) {
    return { ok: false, error: "Cette photo n'est plus disponible — la liste a peut-être été rafraîchie." };
  }

  const { data: item } = await supabase
    .from("menu_item")
    .select("id, type, image_url, uploaded_image_url, source_image_path, menu_item_ai_image(url)")
    .eq("id", itemId)
    .eq("pizzeria_id", ctx.pizzeriaId)
    .maybeSingle();
  if (!item) return { ok: false, error: "Article introuvable." };
  if (!PHOTO_ELIGIBLE_TYPES.includes(item.type)) {
    return { ok: false, error: "Cet article ne peut pas recevoir de photo (boisson/supplément)." };
  }

  // Téléchargement d'une variante 1600 px (jamais persistée telle quelle) —
  // repli sur l'original si la variante répond mal.
  let buf: Buffer;
  let contentType: string;
  try {
    let res = await fetch(resizedUrl(photo.image_url), { signal: AbortSignal.timeout(15_000) });
    if (!res.ok) res = await fetch(photo.image_url, { signal: AbortSignal.timeout(15_000) });
    if (!res.ok) throw new Error(`download ${res.status}`);
    const bytes = await res.arrayBuffer();
    if (bytes.byteLength > 10 * 1024 * 1024) throw new Error("photo trop lourde");
    buf = Buffer.from(bytes);
    contentType = res.headers.get("content-type")?.split(";")[0] || "image/jpeg";
  } catch {
    return { ok: false, error: "La photo Google n'est plus accessible — passe à la suivante." };
  }

  const stamp = `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
  const publicPath = `menu/google/${ctx.pizzeriaId}/${stamp}.jpg`;
  const privatePath = `originals/${ctx.pizzeriaId}/${stamp}.jpg`;
  const [up1, up2] = await Promise.all([
    supabase.storage.from(PUBLIC_BUCKET).upload(publicPath, buf, { contentType, upsert: true }),
    supabase.storage.from(PRIVATE_BUCKET).upload(privatePath, buf, { contentType, upsert: true }),
  ]);
  if (up1.error) return { ok: false, error: `Envoi de la photo : ${up1.error.message}` };
  const { data: pub } = supabase.storage.from(PUBLIC_BUCKET).getPublicUrl(publicPath);

  const { error: updErr } = await supabase
    .from("menu_item")
    .update({
      image_url: pub.publicUrl,
      uploaded_image_url: pub.publicUrl,
      source_image_path: up2.error ? null : privatePath,
    })
    .eq("id", itemId)
    .eq("pizzeria_id", ctx.pizzeriaId);
  if (updErr) return { ok: false, error: updErr.message };

  await supabase
    .from("google_photo")
    .update({ status: "assigned", assigned_item_id: itemId })
    .eq("id", photoId)
    .eq("pizzeria_id", ctx.pizzeriaId)
    // Anti double-clic / deux onglets : conditionné au statut encore triable.
    .in("status", ["pending", "skipped"]);

  // Le reste ne conditionne pas la réponse : exécuté après le retour pour un
  // tri fluide (l'utilisateur enchaîne les photos).
  after(async () => {
    // Les générations IA en vol portaient sur l'ancienne photo : on les
    // invalide (même pattern que uploadMenuItemPhoto).
    await supabase
      .from("menu_item_ai_image")
      .update({ job_token: null, status: "failed", error: "Photo remplacée pendant la génération — relance-la." })
      .eq("menu_item_id", itemId)
      .eq("pizzeria_id", ctx.pizzeriaId)
      .in("status", ["pending", "processing"]);

    // Purge best-effort des anciens fichiers de l'article — jamais un fichier
    // référencé par une variante IA (l'image affichée peut être une variante).
    try {
      const aiUrls = new Set((item.menu_item_ai_image ?? []).map((v) => v.url));
      const oldPublic = [item.image_url, item.uploaded_image_url]
        .filter((u): u is string => !!u && !aiUrls.has(u))
        .map(publicUrlToStoragePath)
        // Jamais les fichiers platform/ (partagés entre tenants) — inatteignable
        // ici (les boissons sont refusées plus haut), pure défense en profondeur.
        .filter((p): p is string => !!p && !p.startsWith("platform/"));
      if (oldPublic.length) await supabase.storage.from(PUBLIC_BUCKET).remove([...new Set(oldPublic)]);
      if (item.source_image_path) await supabase.storage.from(PRIVATE_BUCKET).remove([item.source_image_path]);
    } catch (e) {
      console.warn(`[google-photos] purge des anciens fichiers incomplète`, e);
    }

    // Génération IA (style choisi au tri) : lancée APRÈS l'invalidation
    // ci-dessus pour que la variante fraîche ne soit jamais tuée par elle
    // (ordre garanti dans un même after()). Deux attributions rapprochées sur
    // le même article peuvent entrelacer leurs after() — auto-réparable via
    // job_token, pas de sur-ingénierie. Jamais bloquant pour l'attribution.
    if (style) {
      // Source privée : si l'upload parallèle a échoué, on retente avec le
      // buffer déjà en mémoire (moins cher que le backfill de requestAiImage,
      // qui re-téléchargerait l'image publique qu'on vient d'uploader).
      let sourcePath = up2.error ? null : privatePath;
      if (!sourcePath) {
        const retry = await supabase.storage.from(PRIVATE_BUCKET).upload(privatePath, buf, { contentType, upsert: true });
        if (!retry.error) {
          sourcePath = privatePath;
          await supabase
            .from("menu_item")
            .update({ source_image_path: privatePath })
            .eq("id", itemId)
            .eq("pizzeria_id", ctx.pizzeriaId);
        }
      }
      if (!sourcePath) {
        console.warn(`[google-photos] pas d'originale privée pour ${itemId} — génération IA sautée`);
      } else {
        const enq = await enqueueAiImageGeneration(
          supabase,
          { menuItemId: itemId, pizzeriaId: ctx.pizzeriaId, style, sourcePath, autoApply: true },
          // Déjà dans un after() : exécution directe en dev, pas d'after imbriqué.
          "inline",
        );
        if (!enq.ok) console.warn(`[google-photos] génération IA non lancée pour ${itemId} : ${enq.error}`);
      }
    }
  });

  revalidatePath("/dashboard/menu");
  revalidatePath(`/${ctx.slug}`);
  return { ok: true };
}

/** Écarte définitivement une photo du tri. */
export async function skipGooglePhoto(photoId: string): Promise<Result> {
  const ctx = await getAdminOwnerContext();
  if (!ctx) return { ok: false, error: "Non autorisé." };
  const supabase = await createClient();
  const { error } = await supabase
    .from("google_photo")
    .update({ status: "skipped" })
    .eq("id", photoId)
    .eq("pizzeria_id", ctx.pizzeriaId)
    .eq("status", "pending");
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}
