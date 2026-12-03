"use server";
/**
 * Forneria — gestion des actualités (page « Actualités » de la vitrine).
 * CRUD des actus rédigées à la main + pilotage de la liaison Instagram
 * (la connexion elle-même se fait par OAuth, routes /api/instagram/*).
 * Les posts Instagram synchronisés ne sont ni éditables ni supprimables ici :
 * la synchro les régénérerait — d'où le verrou source='manual' sur le CRUD.
 */
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getOwnerContext } from "../owner";
import { syncInstagramPosts } from "../instagram-sync";

type Result = { ok: true } | { ok: false; error: string };

export type NewsInput = {
  title: string;
  body: string;
  image_url?: string | null;
  posted_at?: string | null; // ISO ; défaut : maintenant
  published?: boolean;
};

async function revalidate(slug: string) {
  revalidatePath("/dashboard/actualites");
  revalidatePath(`/${slug}/actualites`);
  revalidatePath(`/${slug}`); // nav TopBar/Footer (lien piloté par has_news)
}

export async function createNewsPost(input: NewsInput): Promise<Result> {
  const ctx = await getOwnerContext("actualites");
  if (!ctx) return { ok: false, error: "Non autorisé." };
  if (!input.title.trim() && !input.body.trim()) return { ok: false, error: "Titre ou texte requis." };
  const supabase = await createClient();
  const { error } = await supabase.from("news_post").insert({
    pizzeria_id: ctx.pizzeriaId,
    source: "manual",
    title: input.title.trim(),
    body: input.body.trim(),
    image_url: input.image_url ?? null,
    posted_at: input.posted_at || new Date().toISOString(),
    published: input.published ?? true,
  });
  if (error) return { ok: false, error: error.message };
  await revalidate(ctx.slug);
  return { ok: true };
}

export async function updateNewsPost(id: string, patch: Partial<NewsInput>): Promise<Result> {
  const ctx = await getOwnerContext("actualites");
  if (!ctx) return { ok: false, error: "Non autorisé." };
  const supabase = await createClient();
  const { error } = await supabase
    .from("news_post")
    .update({
      ...(patch.title !== undefined ? { title: patch.title.trim() } : {}),
      ...(patch.body !== undefined ? { body: patch.body.trim() } : {}),
      ...(patch.image_url !== undefined ? { image_url: patch.image_url } : {}),
      ...(patch.posted_at ? { posted_at: patch.posted_at } : {}),
      ...(patch.published !== undefined ? { published: patch.published } : {}),
    })
    .eq("id", id)
    .eq("pizzeria_id", ctx.pizzeriaId)
    .eq("source", "manual");
  if (error) return { ok: false, error: error.message };
  await revalidate(ctx.slug);
  return { ok: true };
}

export async function deleteNewsPost(id: string): Promise<Result> {
  const ctx = await getOwnerContext("actualites");
  if (!ctx) return { ok: false, error: "Non autorisé." };
  const supabase = await createClient();
  const { error } = await supabase
    .from("news_post")
    .delete()
    .eq("id", id)
    .eq("pizzeria_id", ctx.pizzeriaId)
    .eq("source", "manual");
  if (error) return { ok: false, error: error.message };
  await revalidate(ctx.slug);
  return { ok: true };
}

/**
 * Publie/masque une actu — toutes sources : c'est le seul levier du pizzaiolo
 * sur un post Instagram (la synchro ne touche jamais `published`, un post
 * masqué le reste ; le supprimer le ferait revenir au sync suivant).
 */
export async function setNewsPublished(id: string, published: boolean): Promise<Result> {
  const ctx = await getOwnerContext("actualites");
  if (!ctx) return { ok: false, error: "Non autorisé." };
  const supabase = await createClient();
  const { error } = await supabase
    .from("news_post")
    .update({ published })
    .eq("id", id)
    .eq("pizzeria_id", ctx.pizzeriaId);
  if (error) return { ok: false, error: error.message };
  await revalidate(ctx.slug);
  return { ok: true };
}

/** Relance la synchro Instagram à la demande (bouton des réglages). */
export async function syncInstagramNow(): Promise<Result> {
  const ctx = await getOwnerContext("actualites");
  if (!ctx) return { ok: false, error: "Non autorisé." };

  // Anti-spam : le feed ne bouge pas à la minute, et chaque sync consomme
  // l'API Instagram (rate limit par compte).
  const supabase = await createClient();
  const { data: pz } = await supabase
    .from("pizzeria")
    .select("instagram_last_sync_at")
    .eq("id", ctx.pizzeriaId)
    .maybeSingle();
  const last = pz?.instagram_last_sync_at ? new Date(pz.instagram_last_sync_at).getTime() : 0;
  if (Date.now() - last < 2 * 60 * 1000) return { ok: false, error: "Synchro déjà effectuée à l'instant — réessaie dans 2 minutes." };

  const res = await syncInstagramPosts(ctx.pizzeriaId);
  if (!res.ok) return { ok: false, error: res.error };
  await revalidate(ctx.slug);
  revalidatePath("/dashboard/reglages");
  return { ok: true };
}

/**
 * Délie le compte Instagram : on oublie le token. Les posts déjà synchronisés
 * restent publiés (masquables un à un via setNewsPublished — ils ne seront
 * plus mis à jour ni régénérés).
 */
export async function disconnectInstagram(): Promise<Result> {
  const ctx = await getOwnerContext("actualites");
  if (!ctx) return { ok: false, error: "Non autorisé." };
  const supabase = await createClient();
  const { error: secErr } = await supabase
    .from("pizzeria_secrets")
    .update({ instagram_access_token_enc: null, instagram_token_expires_at: null })
    .eq("pizzeria_id", ctx.pizzeriaId);
  if (secErr) return { ok: false, error: secErr.message };
  const { error } = await supabase
    .from("pizzeria")
    .update({ instagram_connected: false, instagram_username: null, instagram_user_id: null })
    .eq("id", ctx.pizzeriaId);
  if (error) return { ok: false, error: error.message };
  await revalidate(ctx.slug);
  revalidatePath("/dashboard/reglages");
  return { ok: true };
}
