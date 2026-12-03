import "server-only";
/**
 * Forneria — lectures de l'espace « Contenu » (planning éditorial Instagram).
 * Les trois tables content_* n'ont aucune policy RLS : tout passe par le
 * service role, et ces fonctions ne doivent être appelées QU'APRÈS un gate
 * isPlatformAdmin — même posture que blog.ts et crm.ts.
 *
 * Les lignes sont mappées en DTO camelCase (content-types.ts) : les client
 * components ne voient jamais la forme snake_case de la base, et les colonnes
 * jsonb sont typées ici plutôt que castées dans chaque composant.
 */
import { createServiceClient } from "@/lib/supabase/service";
import type { Database } from "@/types/supabase";
import type {
  ContentExample,
  ContentGuidelineRow,
  ContentPostRow,
  ContentPostTypeRow,
  ContentSlide,
  ContentStatus,
  ContentStoryboardShot,
  GuidelineSection,
  PostFormat,
  PostMediaFormat,
  PublishState,
} from "./content-types";

type PostDb = Database["public"]["Tables"]["content_post"]["Row"];
type TypeDb = Database["public"]["Tables"]["content_post_type"]["Row"];
type GuidelineDb = Database["public"]["Tables"]["content_guideline"]["Row"];

/** jsonb → tableau typé : une colonne mal formée ne doit pas casser l'écran. */
function asArray<T>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : [];
}

function toPost(row: PostDb): ContentPostRow {
  return {
    id: row.id,
    scheduledFor: row.scheduled_for,
    typeId: row.type_id,
    status: row.status as ContentStatus,
    headline: row.headline,
    visualNote: row.visual_note ?? "",
    caption: row.caption,
    slides: row.slides == null ? null : asArray<ContentSlide>(row.slides),
    publishedAt: row.published_at,
    permalink: row.permalink ?? "",
    notes: row.notes ?? "",
    visualUrls: asArray<string>(row.visual_urls).filter((u) => typeof u === "string" && u),
    format: (row.format as PostMediaFormat | null) ?? null,
    storyboard: row.storyboard == null ? null : asArray<ContentStoryboardShot>(row.storyboard),
    publishAt: row.publish_at,
    publishState: row.publish_state as PublishState,
    publishError: row.publish_error ?? "",
    igMediaId: row.ig_media_id ?? "",
    igContainerId: row.ig_container_id ?? "",
    igChildIds: asArray<string>(row.ig_child_ids).filter((id) => typeof id === "string" && id),
    fbPostId: row.fb_post_id ?? "",
    fbPermalink: row.fb_permalink ?? "",
  };
}

function toType(row: TypeDb): ContentPostTypeRow {
  return {
    id: row.id,
    label: row.label,
    job: row.job,
    background: row.background,
    backgroundHex: row.background_hex,
    format: row.format as PostFormat,
    monthlyTarget: row.monthly_target,
    boostable: row.boostable,
    structure: row.structure,
    carouselStructure: row.carousel_structure,
    copyRules: row.copy_rules,
    examples: asArray<ContentExample>(row.examples),
    captionGuidance: row.caption_guidance,
    defaultSlides: asArray<ContentSlide>(row.default_slides),
    templateUrl: row.template_url ?? "",
    position: row.position,
  };
}

function toGuideline(row: GuidelineDb): ContentGuidelineRow {
  return {
    id: row.id,
    section: row.section as GuidelineSection,
    title: row.title,
    body: row.body,
    position: row.position,
  };
}

/** Le planning entier, du plus ancien au plus récent. */
export async function listPosts(): Promise<ContentPostRow[]> {
  const service = createServiceClient();
  const { data } = await service.from("content_post").select("*").order("scheduled_for", { ascending: true });
  return (data ?? []).map(toPost);
}

/** Un post précis — le point d'entrée des outils qui travaillent post par post. */
export async function getPost(id: string): Promise<ContentPostRow | null> {
  const service = createServiceClient();
  const { data } = await service.from("content_post").select("*").eq("id", id).maybeSingle();
  return data ? toPost(data) : null;
}

/** Les six fiches types, dans leur ordre d'affichage. */
export async function listPostTypes(): Promise<ContentPostTypeRow[]> {
  const service = createServiceClient();
  const { data } = await service.from("content_post_type").select("*").order("position", { ascending: true });
  return (data ?? []).map(toType);
}

/** Cadrage, invariants et règles rouges, chaque section dans son ordre. */
export async function listGuidelines(): Promise<ContentGuidelineRow[]> {
  const service = createServiceClient();
  const { data } = await service
    .from("content_guideline")
    .select("*")
    .order("section", { ascending: true })
    .order("position", { ascending: true });
  return (data ?? []).map(toGuideline);
}
