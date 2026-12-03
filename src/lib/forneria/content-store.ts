import "server-only";
/**
 * Forneria — le NOYAU d'écriture de l'espace « Contenu ».
 *
 * Pourquoi ce module existe : les server actions de actions/content.ts sont
 * bâties sur requireAdmin(), qui lit la session dans les cookies. Le serveur
 * MCP (/api/mcp), lui, s'authentifie par jeton : il n'a pas de session à
 * présenter. Séparer LE GATE de L'ÉCRITURE évite d'avoir deux implémentations
 * qui divergent — les invariants (published_at ⟺ status, cadences lues en
 * base, dates jamais écrasées) restent tenus à un seul endroit.
 *
 * Ce module ne vérifie AUCUN droit. Chaque appelant est responsable de son
 * propre gate AVANT d'entrer ici : isPlatformAdminEmail côté actions,
 * vérification du jeton côté MCP. Les tables content_* n'ont aucune policy
 * RLS — un appel non gardé écrirait sans filet.
 *
 * revalidatePath reste ici : il fonctionne aussi bien depuis une action que
 * depuis un route handler, et c'est ce qui garde /dashboard/contenu à jour
 * quand Claude écrit depuis Claude Desktop.
 */
import { revalidatePath } from "next/cache";
import { createServiceClient } from "@/lib/supabase/service";
import { getPost, listPostTypes } from "./content";
import { publishGuard, rescheduleGuard } from "./content-publish";
import { getPlatformMetaTokens } from "./platform-meta";
import { deleteMedia } from "./integrations/instagram-publish";
import { deletePagePost } from "./integrations/facebook-publish";
import {
  monthLabel,
  nextMonthToPlan,
  parisDayIso,
  planMonth,
  publishingSlots,
  resolvePublishedAt,
  todayIso,
} from "./content-schedule";
import type {
  ContentSlide,
  ContentStatus,
  ContentStoryboardShot,
  GuidelineSection,
  PostMediaFormat,
} from "./content-types";
import type { Database, Json } from "@/types/supabase";

export type ContentActionResult = { ok: true; id?: string } | { ok: false; error: string };

export type ContentPostInput = {
  id?: string;
  scheduledFor: string;
  typeId: string;
  status: ContentStatus;
  headline: string;
  visualNote: string;
  caption: string;
  slides: ContentSlide[] | null;
  permalink: string;
  notes: string;
  visualUrls: string[];
  /** `null` = hérité du type et des slides. */
  format?: PostMediaFormat | null;
  /** Le découpage d'une animation, `null` hors animation. */
  storyboard?: ContentStoryboardShot[] | null;
};

export type ContentPostTypePatch = Partial<{
  label: string;
  job: string;
  background: string;
  backgroundHex: string;
  format: string;
  monthlyTarget: number;
  boostable: boolean;
  structure: string;
  carouselStructure: string;
  copyRules: string;
  captionGuidance: string;
  defaultSlides: ContentSlide[];
  templateUrl: string;
}>;

export type ContentGuidelineInput = {
  id?: string;
  section: GuidelineSection;
  title: string;
  body: string;
};

/* ------------------------------------------------------------- Planning */

/**
 * Crée ou met à jour un post. L'horodatage de publication suit le statut
 * (resolvePublishedAt) : c'est ici qu'est tenu l'invariant published_at ⟺
 * status = 'publie', plutôt que dans un trigger.
 */
export async function upsertPost(input: ContentPostInput): Promise<ContentActionResult> {
  if (!input.scheduledFor) return { ok: false, error: "La date de publication est obligatoire." };
  if (!input.typeId) return { ok: false, error: "Le type de post est obligatoire." };

  const service = createServiceClient();

  // published_at existant : il ne se réécrit pas quand on ré-enregistre un
  // post déjà publié (on perdrait la date réelle de mise en ligne).
  let current: string | null = null;
  if (input.id) {
    const { data } = await service.from("content_post").select("published_at").eq("id", input.id).maybeSingle();
    if (!data) return { ok: false, error: "Post introuvable." };
    current = data.published_at;
  }

  const row = {
    scheduled_for: input.scheduledFor,
    type_id: input.typeId,
    status: input.status,
    headline: input.headline.trim(),
    visual_note: input.visualNote.trim() || null,
    caption: input.caption,
    slides: (input.slides && input.slides.length ? input.slides : null) as unknown as Json,
    published_at: resolvePublishedAt(input.status, current, new Date().toISOString()),
    permalink: input.permalink.trim() || null,
    notes: input.notes.trim() || null,
    visual_urls: input.visualUrls.filter(Boolean) as unknown as Json,
    format: input.format ?? null,
    // Renumérotation comme pour les slides : `n` doit toujours coller au rang,
    // sinon le panneau et le brief racontent deux histoires différentes.
    storyboard: (input.storyboard && input.storyboard.length
      ? input.storyboard
          .filter((s) => s.plan?.trim())
          .map((s, i) => ({
            n: i + 1,
            duree: s.duree?.trim() || undefined,
            plan: s.plan.trim(),
            texte_ecran: s.texte_ecran?.trim() || undefined,
            son: s.son?.trim() || undefined,
          }))
      : null) as unknown as Json,
  };

  if (input.id) {
    const { error } = await service.from("content_post").update(row).eq("id", input.id);
    if (error) {
      // Message technique dans les logs serveur : sans lui, une colonne
      // manquante (migration non passée) est indiscernable d'une panne réseau.
      console.error("[content] upsertPost update", error);
      return { ok: false, error: `L'enregistrement a échoué : ${error.message}` };
    }
    revalidatePath("/dashboard/contenu");
    return { ok: true, id: input.id };
  }

  const { data, error } = await service.from("content_post").insert(row).select("id").single();
  if (error || !data) {
    console.error("[content] upsertPost insert", error);
    return { ok: false, error: `Création impossible : ${error?.message ?? "réponse vide"}` };
  }
  revalidatePath("/dashboard/contenu");
  return { ok: true, id: data.id };
}

export async function deletePost(id: string): Promise<ContentActionResult> {
  const service = createServiceClient();
  const { error } = await service.from("content_post").delete().eq("id", id);
  if (error) return { ok: false, error: "La suppression a échoué, réessaie." };
  revalidatePath("/dashboard/contenu");
  return { ok: true };
}

/** Repart d'un post qui a bien marché : même contenu, nouvelle date, à refaire. */
export async function duplicatePost(id: string, scheduledFor: string): Promise<ContentActionResult> {
  if (!scheduledFor) return { ok: false, error: "La date de publication est obligatoire." };

  const service = createServiceClient();
  const { data: source } = await service.from("content_post").select("*").eq("id", id).maybeSingle();
  if (!source) return { ok: false, error: "Post introuvable." };

  // La copie repart à zéro côté publication : ni horodatage, ni permalien, ni
  // observations — ce sont des faits propres au post d'origine.
  const { data, error } = await service
    .from("content_post")
    .insert({
      scheduled_for: scheduledFor,
      type_id: source.type_id,
      status: "a_faire",
      headline: source.headline,
      visual_note: source.visual_note,
      caption: source.caption,
      slides: source.slides,
    })
    .select("id")
    .single();
  if (error || !data) return { ok: false, error: "La duplication a échoué, réessaie." };
  revalidatePath("/dashboard/contenu");
  return { ok: true, id: data.id };
}

/**
 * Crée les posts du mois suivant aux cadences lues en base
 * (content_post_type.monthly_target), sur les lundis / mercredis / vendredis.
 * Une date déjà occupée n'est jamais écrasée : le post glisse au créneau
 * suivant.
 */
export async function generateNextMonth(): Promise<ContentActionResult & { created?: number; month?: string }> {
  const service = createServiceClient();
  const [types, { data: existing }] = await Promise.all([
    listPostTypes(),
    service.from("content_post").select("scheduled_for"),
  ]);
  if (!types.length) return { ok: false, error: "Aucun type de post à planifier." };

  const taken = (existing ?? []).map((r) => r.scheduled_for);
  const { year, month } = nextMonthToPlan(taken, todayIso(new Date()));
  const plan = planMonth(
    types.map((t) => ({ id: t.id, monthlyTarget: t.monthlyTarget, position: t.position })),
    publishingSlots(year, month),
    taken,
  );
  if (!plan.length) return { ok: false, error: `${monthLabel(year, month)} est déjà planifié.` };

  const { error } = await service.from("content_post").insert(
    plan.map((p) => ({
      scheduled_for: p.scheduledFor,
      type_id: p.typeId,
      status: "a_faire",
      headline: "",
      caption: "",
    })),
  );
  if (error) return { ok: false, error: "La génération a échoué, réessaie." };
  revalidatePath("/dashboard/contenu");
  return { ok: true, created: plan.length, month: monthLabel(year, month) };
}

/* ------------------------------------------------------- Types de posts */

/** Édition d'une fiche type, champ par champ (sauvegarde inline). */
export async function updatePostType(id: string, patch: ContentPostTypePatch): Promise<ContentActionResult> {
  const row: Database["public"]["Tables"]["content_post_type"]["Update"] = {};
  if (patch.label !== undefined) {
    if (!patch.label.trim()) return { ok: false, error: "Le nom du type est obligatoire." };
    row.label = patch.label.trim();
  }
  if (patch.job !== undefined) row.job = patch.job.trim();
  if (patch.background !== undefined) row.background = patch.background.trim();
  if (patch.backgroundHex !== undefined) row.background_hex = patch.backgroundHex.trim();
  if (patch.format !== undefined) row.format = patch.format;
  if (patch.monthlyTarget !== undefined) {
    if (!Number.isInteger(patch.monthlyTarget) || patch.monthlyTarget < 0) {
      return { ok: false, error: "La cadence doit être un nombre de posts par mois." };
    }
    row.monthly_target = patch.monthlyTarget;
  }
  if (patch.boostable !== undefined) row.boostable = patch.boostable;
  if (patch.structure !== undefined) row.structure = patch.structure;
  if (patch.carouselStructure !== undefined) row.carousel_structure = patch.carouselStructure;
  if (patch.copyRules !== undefined) row.copy_rules = patch.copyRules;
  if (patch.captionGuidance !== undefined) row.caption_guidance = patch.captionGuidance;
  if (patch.defaultSlides !== undefined) {
    // Une slide sans libellé ne dit rien au panneau qui la propose : on la
    // laisse tomber, et on renumérote pour que `n` colle toujours au rang.
    row.default_slides = patch.defaultSlides
      .filter((s) => s.label.trim())
      .map((s, i) => ({ n: i + 1, label: s.label.trim(), note: s.note?.trim() || undefined }));
  }
  if (patch.templateUrl !== undefined) row.template_url = patch.templateUrl.trim() || null;
  if (!Object.keys(row).length) return { ok: true };

  const service = createServiceClient();
  const { error } = await service.from("content_post_type").update(row).eq("id", id);
  if (error) return { ok: false, error: "L'enregistrement a échoué, réessaie." };
  revalidatePath("/dashboard/contenu");
  return { ok: true };
}

/* -------------------------------------------------------------- Règles */

export async function upsertGuideline(input: ContentGuidelineInput): Promise<ContentActionResult> {
  if (!input.title.trim()) return { ok: false, error: "Le titre est obligatoire." };

  const service = createServiceClient();

  if (input.id) {
    const { error } = await service
      .from("content_guideline")
      .update({ section: input.section, title: input.title.trim(), body: input.body })
      .eq("id", input.id);
    if (error) return { ok: false, error: "L'enregistrement a échoué, réessaie." };
    revalidatePath("/dashboard/contenu");
    return { ok: true, id: input.id };
  }

  // Nouvelle règle : en fin de sa section.
  const { count } = await service
    .from("content_guideline")
    .select("id", { count: "exact", head: true })
    .eq("section", input.section);

  const { data, error } = await service
    .from("content_guideline")
    .insert({ section: input.section, title: input.title.trim(), body: input.body, position: (count ?? 0) + 1 })
    .select("id")
    .single();
  if (error || !data) return { ok: false, error: "Création impossible." };
  revalidatePath("/dashboard/contenu");
  return { ok: true, id: data.id };
}

export async function deleteGuideline(id: string): Promise<ContentActionResult> {
  const service = createServiceClient();
  const { error } = await service.from("content_guideline").delete().eq("id", id);
  if (error) return { ok: false, error: "La suppression a échoué, réessaie." };
  revalidatePath("/dashboard/contenu");
  return { ok: true };
}

/** Réordonne une section (l'ordre reçu fait foi) — calqué sur reorderPlatformDrinks. */
export async function reorderGuidelines(orderedIds: string[]): Promise<ContentActionResult> {
  const service = createServiceClient();
  for (let i = 0; i < orderedIds.length; i++) {
    const { error } = await service.from("content_guideline").update({ position: i + 1 }).eq("id", orderedIds[i]);
    if (error) return { ok: false, error: "Le réordonnancement a échoué, réessaie." };
  }
  revalidatePath("/dashboard/contenu");
  return { ok: true };
}

/* ---------------------------------------------------------- Publication */

/**
 * Programme l'envoi vers Instagram. Le contrôle a lieu ICI, pas au moment du
 * cron : découvrir qu'il manque un visuel pendant le coup de feu du soir
 * serait le découvrir trop tard. `when` est un instant ISO (UTC).
 */
export async function schedulePublish(id: string, when: string): Promise<ContentActionResult> {
  const at = new Date(when);
  if (Number.isNaN(at.getTime())) return { ok: false, error: "Date de publication illisible." };

  const post = await getPost(id);
  if (!post) return { ok: false, error: "Post introuvable." };
  if (post.publishState === "sent") return { ok: false, error: "Ce post a déjà été publié." };
  if (post.publishState === "sending") return { ok: false, error: "Un envoi est déjà en cours pour ce post." };

  const types = await listPostTypes();
  const type = types.find((t) => t.id === post.typeId);
  if (!type) return { ok: false, error: "Type de post introuvable." };

  const problem = publishGuard(post, type);
  if (problem) return { ok: false, error: problem };

  const service = createServiceClient();
  const { error } = await service
    .from("content_post")
    .update({
      publish_at: at.toISOString(),
      publish_state: "queued",
      publish_error: null,
      ig_media_id: null,
      // Les conteneurs d'un envoi raté sont morts : les garder, c'était
      // réinterroger le même album en erreur au lieu d'en monter un neuf.
      // fb_post_id, lui, reste : Facebook déjà parti n'est pas refait.
      ig_container_id: null,
      ig_child_ids: null,
    })
    .eq("id", id);
  if (error) return { ok: false, error: "La programmation a échoué, réessaie." };
  revalidatePath("/dashboard/contenu");
  return { ok: true, id };
}

/**
 * REPROGRAMME un post déjà parti : les publications en ligne sont retirées
 * TOUT DE SUITE, et le post repart dans la file pour l'instant demandé.
 *
 * C'est le geste de la faute d'orthographe repérée trop tard. Ni Instagram ni
 * Facebook ne savent modifier la légende d'un post publié : la seule correction
 * possible est de dépublier et de renvoyer. Le retrait est donc immédiat, et
 * volontairement pas différé jusqu'à l'heure du renvoi — laisser en ligne
 * quelques heures un post qu'on sait fautif est exactement ce qu'on cherche à
 * éviter.
 *
 * Ce qui se perd avec l'ancien post : ses likes, ses commentaires, ses
 * partages, et son permalien. C'est irréversible, d'où la confirmation exigée
 * côté dashboard.
 *
 * Le retrait se fait RÉSEAU PAR RÉSEAU et chaque succès est écrit dans la
 * foulée : si le second refuse, la base dit la vérité sur ce qui reste en
 * ligne, et une seconde tentative ne redemande que ce qui manque. Même
 * idempotence par réseau que le cron, dans l'autre sens.
 *
 * `igAlreadyRemoved` est la porte de sortie quand Meta refuse le retrait
 * Instagram — permission `instagram_manage_contents` absente du jeton, le
 * cas du « (#10) Insufficient permissions ». L'auteur retire le post à la main
 * depuis l'application, le dit, et la reprogrammation reprend son cours. Sans
 * cette porte, un refus de Meta rendrait la fonction inutilisable ET laisserait
 * le post à moitié retiré, Facebook parti et Instagram encore en ligne.
 */
export async function reschedulePublish(
  id: string,
  when: string,
  opts: { igAlreadyRemoved?: boolean } = {},
): Promise<ContentActionResult & { igDeleteRefused?: boolean }> {
  const at = new Date(when);
  if (Number.isNaN(at.getTime())) return { ok: false, error: "Date de publication illisible." };

  const post = await getPost(id);
  if (!post) return { ok: false, error: "Post introuvable." };

  const types = await listPostTypes();
  const type = types.find((t) => t.id === post.typeId);
  if (!type) return { ok: false, error: "Type de post introuvable." };

  const problem = rescheduleGuard(post, type);
  if (problem) return { ok: false, error: problem };

  const account = await getPlatformMetaTokens();
  if (!account) {
    return {
      ok: false,
      error: "Le compte Meta de Forneria n'est pas relié : les posts en ligne ne peuvent pas être retirés.",
    };
  }

  const service = createServiceClient();

  if (post.fbPostId) {
    const gone = await deletePagePost(post.fbPostId, account.pageToken);
    if (!gone.ok) return { ok: false, error: `${gone.error} Rien n'a été reprogrammé.` };
    await service.from("content_post").update({ fb_post_id: null, fb_permalink: null }).eq("id", id);
  }

  if (post.igMediaId && !opts.igAlreadyRemoved) {
    const gone = await deleteMedia(post.igMediaId, account.pageToken);
    if (!gone.ok) {
      return {
        ok: false,
        error: `${gone.error} Retire-le à la main depuis Instagram, puis reprends la reprogrammation.`,
        igDeleteRefused: true,
      };
    }
    await service.from("content_post").update({ ig_media_id: null, permalink: null }).eq("id", id);
  }

  // Le jour du planning suit le nouvel envoi : sans ça, un post reprogrammé
  // plus tard resterait affiché à sa date d'origine, en retard, alors qu'il
  // n'y a plus rien à y faire.
  const { data: queued, error } = await service
    .from("content_post")
    .update({
      scheduled_for: parisDayIso(at),
      publish_at: at.toISOString(),
      publish_state: "queued",
      publish_error: null,
      ig_media_id: null,
      ig_container_id: null,
      ig_child_ids: null,
      fb_post_id: null,
      fb_permalink: null,
      permalink: null,
      // Le post n'est plus en ligne : le dire, plutôt que de garder un
      // « publié » qui ne correspond plus à rien. Le cron le repassera en
      // `publie` quand il sera reparti.
      status: "pret",
      published_at: resolvePublishedAt("pret", post.publishedAt, new Date().toISOString()),
    })
    .eq("id", id)
    .eq("publish_state", "sent")
    .select("id");
  if (error) return { ok: false, error: "La reprogrammation a échoué, réessaie." };
  if (!queued?.length) {
    return { ok: false, error: "L'état du post a changé entre-temps — recharge la page." };
  }
  revalidatePath("/dashboard/contenu");
  return { ok: true, id };
}

/** Retire un post de la file. Un envoi déjà parti ne se rattrape pas. */
export async function cancelPublish(id: string): Promise<ContentActionResult> {
  const service = createServiceClient();
  const { data } = await service.from("content_post").select("publish_state").eq("id", id).maybeSingle();
  if (!data) return { ok: false, error: "Post introuvable." };
  if (data.publish_state === "sent") return { ok: false, error: "Ce post est déjà publié." };
  if (data.publish_state === "sending") return { ok: false, error: "L'envoi est en cours, il ne peut plus être annulé." };

  const { error } = await service
    .from("content_post")
    .update({ publish_at: null, publish_state: "none", publish_error: null })
    .eq("id", id);
  if (error) return { ok: false, error: "L'annulation a échoué, réessaie." };
  revalidatePath("/dashboard/contenu");
  return { ok: true, id };
}

/* ------------------------------------------------------------- Raccourcis */

/** Changer le seul statut — le geste le plus fréquent du planning. */
export async function setPostStatus(id: string, status: ContentStatus): Promise<ContentActionResult> {
  const service = createServiceClient();
  const { data } = await service.from("content_post").select("published_at").eq("id", id).maybeSingle();
  if (!data) return { ok: false, error: "Post introuvable." };

  const { error } = await service
    .from("content_post")
    .update({ status, published_at: resolvePublishedAt(status, data.published_at, new Date().toISOString()) })
    .eq("id", id);
  if (error) return { ok: false, error: "Le changement de statut a échoué, réessaie." };
  revalidatePath("/dashboard/contenu");
  return { ok: true, id };
}

/**
 * Ajoute des visuels à la suite de ceux déjà en place. L'ordre fait foi
 * partout (slide 1 = premier visuel) : on ajoute EN FIN, jamais en tête.
 */
export async function appendVisuals(id: string, urls: string[]): Promise<ContentActionResult> {
  const clean = urls.map((u) => u.trim()).filter(Boolean);
  if (!clean.length) return { ok: false, error: "Aucun visuel à ajouter." };

  const post = await getPost(id);
  if (!post) return { ok: false, error: "Post introuvable." };

  const service = createServiceClient();
  const { error } = await service
    .from("content_post")
    .update({ visual_urls: [...post.visualUrls, ...clean] as unknown as Json })
    .eq("id", id);
  if (error) return { ok: false, error: "L'ajout des visuels a échoué, réessaie." };
  revalidatePath("/dashboard/contenu");
  return { ok: true, id };
}
