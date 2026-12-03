/**
 * Forneria — les décisions de la publication Instagram, en module PUR.
 *
 * Tout ce qui se décide sans réseau vit ici : quel format un post a
 * réellement, ce qui lui manque pour partir, et quel appel Graph il faudra
 * faire. L'intégration (instagram-publish.ts) ne fait plus que des requêtes
 * HTTP, et le cron ne fait qu'orchestrer — c'est ce module-là qui est testé.
 *
 * Même posture que content-schedule.ts : aucune I/O, aucune Date implicite,
 * les instants arrivent en paramètre.
 */
import { CONTENT_TZ, isoToDateKey } from "./content-schedule";
import { slotInstantUtc } from "./time";
import { CAPTION_MAX, CAROUSEL_MAX } from "./content-types";
import type { ContentPostRow, ContentPostTypeRow, PostMediaFormat } from "./content-types";

/** L'heure de Paris à laquelle un post part quand on ne dit rien — le
 * formulaire du dashboard comme l'outil MCP (Pierre, 25/09 : 14h30). */
export const DEFAULT_PUBLISH_TIME = "14:30";

/**
 * « 2026-10-05 » + « 19:30 » (heure de Paris) → l'instant UTC à envoyer en
 * base. On publie depuis Paris, pas depuis un datacenter : construire la date
 * autrement décalerait d'une heure la moitié de l'année.
 */
export function parisInstant(dayIso: string, hhmm: string): string | null {
  const m = /^(\d{1,2})\s*[h:]\s*(\d{2})$/.exec(hhmm.trim());
  if (!m) return null;
  const hours = Number(m[1]);
  const minutes = Number(m[2]);
  if (hours > 23 || minutes > 59) return null;
  const at = slotInstantUtc(isoToDateKey(dayIso), hours * 60 + minutes, CONTENT_TZ);
  return at ? at.toISOString() : null;
}

/**
 * Le format RÉEL d'un post. `format` explicite d'abord — c'est la seule façon
 * de trancher quand plusieurs lectures sont possibles. Sinon : un post qui ne
 * porte qu'une vidéo et aucune slide décrite est une animation (il n'y a rien
 * d'autre qu'il pourrait être), des slides décrites font un carrousel, et à
 * défaut le format du type fait foi.
 */
export function resolveFormat(
  post: Pick<ContentPostRow, "format" | "slides" | "visualUrls">,
  type: Pick<ContentPostTypeRow, "format">,
): PostMediaFormat {
  if (post.format) return post.format;
  const hasSlides = !!post.slides && post.slides.length > 0;
  const urls = post.visualUrls.filter(Boolean);
  if (!hasSlides && urls.length === 1 && isVideoUrl(urls[0])) return "animation";
  if (hasSlides) return "carrousel";
  return type.format === "carrousel" ? "carrousel" : "statique";
}

/**
 * Une vidéo se reconnaît à son extension : c'est tout ce que la base garde
 * d'un média (visual_urls n'est qu'une liste d'URLs). uploadVideo() garantit
 * le contrat en n'écrivant que des .mp4 et des .mov.
 */
const VIDEO_RE = /\.(mp4|mov|m4v)(\?|$)/i;

export function isVideoUrl(url: string): boolean {
  return VIDEO_RE.test(url);
}

/**
 * Un élément de carrousel. Le « est-ce une vidéo » est décidé ICI, une fois,
 * plutôt que redemandé à l'extension dans chacun des deux clients Meta : ils
 * n'en font pas la même chose (Instagram change de media_type, Facebook change
 * carrément d'endpoint).
 */
export type MediaItem = { url: string; video: boolean };

export type MediaPayload =
  | { kind: "image"; url: string; caption: string }
  | { kind: "carousel"; items: MediaItem[]; caption: string }
  | { kind: "reel"; url: string; caption: string };

/**
 * Ce qui, dans le MÉDIA lui-même, empêche un envoi — indépendamment de l'état
 * éditorial du post. Séparé de publishGuard parce qu'une reprogrammation part
 * d'un post `publie`, pas `pret` : le statut n'y veut plus rien dire, mais la
 * légende et les visuels, eux, doivent toujours tenir.
 */
export function mediaGuard(
  post: Pick<ContentPostRow, "format" | "slides" | "caption" | "visualUrls">,
  type: Pick<ContentPostTypeRow, "format">,
): string | null {
  if (!post.caption.trim()) return "La légende est vide.";
  if (post.caption.length > CAPTION_MAX) return `La légende dépasse ${CAPTION_MAX} signes.`;

  const urls = post.visualUrls.filter(Boolean);
  if (!urls.length) return "Aucun visuel n'est attaché au post.";

  const format = resolveFormat(post, type);
  if (format === "animation") {
    if (!isVideoUrl(urls[0])) return "Une animation demande une vidéo (.mp4 ou .mov) en premier média.";
    return null;
  }
  if (format === "carrousel") {
    // Photos et vidéos se mélangent librement dans l'album — Instagram, lui,
    // le monte. Facebook ne saura pas le porter (facebookSkipReason), et ce
    // n'est pas un motif de refus : le post part alors sur Instagram seul.
    if (urls.length < 2) return "Un carrousel demande au moins deux visuels.";
    if (urls.length > CAROUSEL_MAX) return `Instagram plafonne un carrousel à ${CAROUSEL_MAX} visuels.`;
    return null;
  }
  if (urls.some(isVideoUrl)) {
    return "Un post statique n'accepte qu'une image — passe le format en Animation pour publier une vidéo.";
  }
  return null;
}

/**
 * Ce qu'il manque au post pour pouvoir être programmé — un message en
 * français, ou null si tout est là. Appelé À LA PROGRAMMATION, pas au moment
 * de l'envoi : découvrir qu'il manque un visuel pendant le coup de feu du cron
 * serait découvrir trop tard.
 */
export function publishGuard(
  post: Pick<ContentPostRow, "format" | "slides" | "caption" | "visualUrls" | "status">,
  type: Pick<ContentPostTypeRow, "format">,
): string | null {
  if (post.status !== "pret") return "Le post doit être « Prêt » avant d'être programmé.";
  return mediaGuard(post, type);
}

/**
 * Ce qui empêche de REPROGRAMMER un post déjà parti — le geste qui retire les
 * publications en ligne pour les renvoyer plus tard, une faute d'orthographe
 * corrigée entre-temps.
 *
 * Seul un envoi TERMINÉ se reprogramme : un `failed` ou un `none` se
 * programment déjà normalement (publishGuard), et un `queued` s'annule. Un
 * `sending` est entre les mains de Meta — retirer sous ses pieds le média
 * qu'il est en train de publier ne se rattraperait pas.
 *
 * Le statut éditorial n'est pas regardé : après un envoi le post est `publie`,
 * ce que publishGuard refuserait — d'où mediaGuard seul.
 */
export function rescheduleGuard(
  post: Pick<
    ContentPostRow,
    "format" | "slides" | "caption" | "visualUrls" | "publishState" | "igMediaId" | "fbPostId"
  >,
  type: Pick<ContentPostTypeRow, "format">,
): string | null {
  if (post.publishState === "sending") {
    return "L'envoi est en cours : attends qu'il soit terminé pour reprogrammer.";
  }
  if (post.publishState !== "sent") {
    return "Seul un post déjà envoyé peut être reprogrammé.";
  }
  if (!post.igMediaId && !post.fbPostId) {
    return "Ce post n'a aucune publication en ligne à remplacer.";
  }
  return mediaGuard(post, type);
}

/**
 * L'appel Graph à faire. Un statique dont plusieurs visuels traînent ne part
 * qu'avec le premier : l'ordre de visual_urls fait foi partout ailleurs, il
 * fait foi ici aussi.
 */
export function buildMediaPayload(
  post: Pick<ContentPostRow, "format" | "slides" | "caption" | "visualUrls">,
  type: Pick<ContentPostTypeRow, "format">,
): MediaPayload {
  const urls = post.visualUrls.filter(Boolean);
  const caption = post.caption;
  const format = resolveFormat(post, type);
  if (format === "animation") return { kind: "reel", url: urls[0], caption };
  if (format === "carrousel") {
    const items = urls.slice(0, CAROUSEL_MAX).map((url) => ({ url, video: isVideoUrl(url) }));
    return { kind: "carousel", items, caption };
  }
  return { kind: "image", url: urls[0], caption };
}

/**
 * Pourquoi la Page Facebook ne peut pas porter ce post — ou null quand elle le
 * peut. Un seul cas, mais il est structurel : un post de fil n'accepte pas de
 * vidéo dans son album. `attached_media` ne prend que des ids de PHOTOS, et
 * l'upload d'une vidéo non publiée est un post publicitaire, réservé à
 * `pages_manage_ads` ; Facebook lui-même refuse la composition photo+vidéo
 * dans son interface de Page. Aucune permission ne rouvre cette porte.
 *
 * Instagram, lui, monte parfaitement l'album mixte. Plutôt que d'échouer des
 * deux côtés — ce que faisait le cron, Facebook partant en premier —, le post
 * part sur Instagram seul et le dashboard dit pourquoi.
 */
export function facebookSkipReason(payload: MediaPayload): string | null {
  if (payload.kind !== "carousel") return null;
  if (!payload.items.some((item) => item.video)) return null;
  return "Facebook n'accepte pas de vidéo dans un album : ce carrousel part sur Instagram seul.";
}

/**
 * Le post est-il dû ? Le cron filtre déjà en SQL ; ce garde-fou relit la ligne
 * APRÈS le verrou, au cas où la date aurait bougé entre la sélection et
 * l'envoi.
 */
export function isDue(post: Pick<ContentPostRow, "publishAt">, nowIso: string): boolean {
  return !!post.publishAt && post.publishAt <= nowIso;
}

/**
 * Combien de fois un envoi peut recommencer Instagram avec un média neuf.
 *
 * Un conteneur en ERROR (ou EXPIRED) ne se répare pas : Meta dit lui-même de
 * le recréer. Le cas qui l'a montré, deux fois en une semaine (28/09 et 02/10) :
 * quatre visuels FINISHED, puis l'album en « 2207032 — Create media fail »,
 * une erreur passagère de leur côté. Sans nouvel essai, le post restait en
 * échec — et pire, gardait l'id de l'album mort, que l'envoi suivant
 * réinterrogeait au lieu d'en créer un autre.
 *
 * Les essais sont espacés d'un tick (5 min) : une panne passagère de Meta a le
 * temps de passer. Trois, c'est assez pour l'absorber, et assez peu pour qu'une
 * erreur qui tient au média (format, ratio) remonte vite.
 */
export const IG_MAX_ATTEMPTS = 3;

/**
 * Le compte tient dans `publish_error`, faute de colonne : pendant un envoi
 * (`sending`), il est nul au premier essai — le verrou de la file le remet à
 * null — et porte « Essai n sur 3 — … » à partir du deuxième. C'est aussi ce
 * que le dashboard affiche : on y voit qu'un nouvel essai est en route, et
 * pourquoi.
 */
const ATTEMPT_RE = /^Essai (\d+) sur \d+/;

export function instagramAttempt(publishError: string | null | undefined): number {
  const m = publishError ? ATTEMPT_RE.exec(publishError) : null;
  return m ? Number(m[1]) : 1;
}

/** La note de l'essai suivant, ou null quand ils sont tous consommés. */
export function instagramRetryNote(publishError: string | null | undefined, reason: string): string | null {
  const next = instagramAttempt(publishError) + 1;
  if (next > IG_MAX_ATTEMPTS) return null;
  return `Essai ${next} sur ${IG_MAX_ATTEMPTS} — ${reason.replace(/[.\s]+$/, "")}. Nouvel envoi Instagram avec un média neuf.`;
}
