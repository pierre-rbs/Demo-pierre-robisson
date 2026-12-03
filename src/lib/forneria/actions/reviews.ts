"use server";
/**
 * Forneria — actions du système d'avis : soumission publique (invité, par
 * token secret reçu par email) et modération des commentaires (pizzaiolo).
 */
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { getOwnerContext } from "../owner";
import type { CommentStatus } from "../types";

const validRating = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= 1 && (n as number) <= 5;

export async function submitReview(input: {
  token: string;
  rating: number;
  itemRatings: { menuItemId: string; rating: number }[];
  comment?: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!input.token) return { ok: false, error: "Lien invalide." };
  if (!validRating(input.rating)) return { ok: false, error: "Note globale manquante." };

  const svc = createServiceClient();
  const { data: review } = await svc
    .from("review")
    .select("id, submitted_at, review_item(menu_item_id)")
    .eq("token", input.token)
    .maybeSingle();
  if (!review) return { ok: false, error: "Lien invalide." };
  if (review.submitted_at) return { ok: false, error: "Cet avis a déjà été enregistré." };

  // Seuls les produits épinglés à l'envoi de l'email peuvent être notés.
  const allowed = new Set((review.review_item || []).map((ri) => ri.menu_item_id));
  const itemRatings = (input.itemRatings || []).filter((ir) => allowed.has(ir.menuItemId) && validRating(ir.rating));

  for (const ir of itemRatings) {
    const { error } = await svc
      .from("review_item")
      .update({ rating: ir.rating })
      .eq("review_id", review.id)
      .eq("menu_item_id", ir.menuItemId);
    if (error) return { ok: false, error: "Impossible d'enregistrer l'avis." };
  }
  const comment = (input.comment || "").trim().slice(0, 2000);
  const { error } = await svc
    .from("review")
    .update({
      rating: input.rating,
      comment: comment || null,
      submitted_at: new Date().toISOString(),
    })
    .eq("id", review.id);
  if (error) return { ok: false, error: "Impossible d'enregistrer l'avis." };
  return { ok: true };
}

export async function setCommentStatus(reviewId: string, status: CommentStatus) {
  const ctx = await getOwnerContext("avis");
  if (!ctx) return { ok: false as const, error: "Non autorisé." };
  const supabase = await createClient();
  const { error } = await supabase
    .from("review")
    .update({ comment_status: status })
    .eq("id", reviewId)
    .eq("pizzeria_id", ctx.pizzeriaId);
  if (error) return { ok: false as const, error: error.message };
  revalidatePath("/dashboard/avis");
  return { ok: true as const };
}
