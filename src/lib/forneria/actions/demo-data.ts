"use server";
/**
 * Forneria — peuplement d'un site de DÉMO avec des données de démonstration
 * (commandes, réservations, avis, actualités), pour que les captures d'écran
 * montrent un dashboard vivant plutôt que des écrans vides.
 *
 * GARDE-FOUS — l'opération DÉTRUIT les données du site visé avant de réinsérer.
 * Trois barrières indépendantes, parce que le prix d'une erreur serait
 * l'effacement des commandes d'un vrai client :
 *   1. l'appelant doit être admin plateforme (PLATFORM_ADMIN_EMAILS) ;
 *   2. la pizzeria doit porter is_demo = true, relu EN BASE (jamais depuis un
 *      argument) ;
 *   3. elle ne doit ni appartenir à quelqu'un d'autre, ni avoir d'abonnement —
 *      un site facturé est un client, quoi que dise le flag.
 *
 * La purge ne vise que les lignes générées, reconnaissables à leur préfixe de
 * référence (#D… et RD…) : une commande saisie à la main sur la démo pendant
 * une répétition survit. Pas de colonne de marquage — il en faudrait une sur
 * quatre tables, donc une migration à passer en prod, pour une donnée qui ne
 * vit que sur des sites démo.
 */
import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { isPlatformAdminEmail } from "../platform-admin";
import { buildDemoSeed, DEMO_ORDER_REF_PREFIX, DEMO_RESERVATION_REF_PREFIX } from "../demo-seed";
import { mapMenuItem } from "../mappers";
import type { PlatformActionResult } from "./platform";
import type { Json } from "@/types/supabase";
import type { WeekSchedule } from "../types";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Lots d'insertion : borne la taille du corps de requête PostgREST. */
const BATCH = 250;

export type DemoSeedCounts = { orders: number; reservations: number; reviews: number; news: number; revenueEur: number };
export type DemoSeedResult = { ok: true; counts: DemoSeedCounts } | { ok: false; error: string };

type DemoSite = {
  id: string;
  name: string;
  timezone: string | null;
  delivery_fee: number;
  schedule: Json;
};

/**
 * Gate commun aux deux actions : renvoie le site s'il est bien une démo
 * peuplable, sinon le message d'erreur à afficher tel quel.
 */
async function requireDemoSite(pizzeriaId: string): Promise<{ site: DemoSite } | { error: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user || !isPlatformAdminEmail(user.email)) return { error: "Non autorisé." };
  // Un id forgé ne doit pas atteindre un DELETE en service role.
  if (!UUID_RE.test(pizzeriaId)) return { error: "Site introuvable." };

  const service = createServiceClient();
  const { data: row } = await service
    .from("pizzeria")
    .select("id, name, is_demo, owner_id, timezone, delivery_fee, schedule")
    .eq("id", pizzeriaId)
    .maybeSingle();
  if (!row) return { error: "Site introuvable." };
  if (!row.is_demo) return { error: "Réservé aux sites de démo — active d'abord le toggle « Démo »." };
  // Deuxième barrière : un site marqué démo par mégarde appartient toujours à
  // son client. Troisième : un site facturé n'est pas une démo.
  if (row.owner_id && row.owner_id !== user.id) return { error: "Ce site appartient à un client." };
  const { count } = await service
    .from("subscription")
    .select("id", { count: "exact", head: true })
    .eq("pizzeria_id", row.id);
  if ((count ?? 0) > 0) return { error: "Ce site a un abonnement — ce n'est pas une démo." };

  return {
    site: {
      id: row.id,
      name: row.name,
      timezone: row.timezone,
      delivery_fee: Number(row.delivery_fee),
      schedule: row.schedule,
    },
  };
}

/**
 * Efface les lignes générées d'un site démo. `review` et `order_event` partent
 * en cascade avec les commandes (ON DELETE CASCADE) ; réservations et
 * actualités se purgent explicitement. Les triggers remettent seuls
 * pizzeria.rating et menu_item.rating à zéro — ne jamais les écrire à la main.
 */
async function purge(service: ReturnType<typeof createServiceClient>, pizzeriaId: string): Promise<string | null> {
  const steps: [string, PromiseLike<{ error: { message: string } | null }>][] = [
    [
      "commandes",
      service.from("pizza_order").delete().eq("pizzeria_id", pizzeriaId).like("public_ref", `${DEMO_ORDER_REF_PREFIX}%`),
    ],
    [
      "réservations",
      service.from("reservation").delete().eq("pizzeria_id", pizzeriaId).like("public_ref", `${DEMO_RESERVATION_REF_PREFIX}%`),
    ],
    // Les actualités n'ont pas de référence publique : on ne retire que les
    // manuelles, jamais les posts Instagram synchronisés.
    ["actualités", service.from("news_post").delete().eq("pizzeria_id", pizzeriaId).eq("source", "manual")],
  ];
  for (const [label, query] of steps) {
    const { error } = await query;
    if (error) return `Purge des ${label} impossible : ${error.message}`;
  }
  return null;
}

/** Insère `rows` par lots ; rend le message d'erreur du premier lot fautif. */
async function insertBatched<T>(
  insert: (chunk: T[]) => PromiseLike<{ error: { message: string } | null }>,
  rows: T[],
  label: string,
): Promise<string | null> {
  for (let i = 0; i < rows.length; i += BATCH) {
    const { error } = await insert(rows.slice(i, i + BATCH));
    if (error) return `Insertion des ${label} impossible : ${error.message}`;
  }
  return null;
}

/**
 * Purge puis regénère les données de démonstration du site. Rejouable : le
 * générateur est déterministe (graine dérivée de l'id), donc deux passages
 * donnent le même jeu et le volume ne dérive pas.
 */
export async function seedDemoData(pizzeriaId: string): Promise<DemoSeedResult> {
  const guard = await requireDemoSite(pizzeriaId);
  if ("error" in guard) return { ok: false, error: guard.error };
  const { site } = guard;
  const service = createServiceClient();

  const purgeError = await purge(service, site.id);
  if (purgeError) return { ok: false, error: purgeError };

  // La carte réelle du site : les paniers sont tirés dedans, donc le top
  // articles et les avis produits parlent des vraies pizzas.
  const { data: menuRows } = await service.from("menu_item").select("*").eq("pizzeria_id", site.id);
  const menu = (menuRows ?? []).map((row) => mapMenuItem(row));
  if (!menu.length) return { ok: false, error: "Ce site n'a pas encore de carte — impossible de générer des commandes." };

  const plan = buildDemoSeed({
    pizzeriaId: site.id,
    menu,
    schedule: (site.schedule as WeekSchedule) ?? {},
    timezone: site.timezone || "Europe/Paris",
    deliveryFee: site.delivery_fee,
    now: new Date(),
  });

  // Les avis désignent leur commande par son INDEX dans le plan. Plutôt que de
  // relire les ids après insertion — l'ordre de retour de PostgREST n'est pas
  // contractuel, et un décalage rattacherait les avis aux mauvaises commandes —
  // on tire les uuid ici et on les pose nous-mêmes. Bonus : plus besoin de
  // .select() sur des centaines de lignes.
  const orderIds = plan.orders.map(() => randomUUID());
  const orderError = await insertBatched(
    (chunk) => service.from("pizza_order").insert(chunk),
    plan.orders.map((o, i) => ({ ...o, id: orderIds[i], pizzeria_id: site.id, items: o.items as unknown as Json })),
    "commandes",
  );
  if (orderError) return { ok: false, error: orderError };

  const reservationError = await insertBatched(
    (chunk) => service.from("reservation").insert(chunk),
    plan.reservations.map((r) => ({ ...r, pizzeria_id: site.id })),
    "réservations",
  );
  if (reservationError) return { ok: false, error: reservationError };

  // Avis puis notes par produit, dans cet ordre : le trigger review_item_rating
  // ne compte que les items d'un avis DÉJÀ soumis (jointure sur submitted_at).
  const reviewIds = plan.reviews.map(() => randomUUID());
  const reviewRows = plan.reviews.map((r, i) => ({
    id: reviewIds[i],
    pizzeria_id: site.id,
    order_id: orderIds[r.orderIndex],
    email: r.email,
    token: r.token,
    rating: r.rating,
    comment: r.comment,
    comment_status: r.comment_status,
    sent_at: r.sent_at,
    submitted_at: r.submitted_at,
    created_at: r.created_at,
  }));
  const reviewError = await insertBatched((chunk) => service.from("review").insert(chunk), reviewRows, "avis");
  if (reviewError) return { ok: false, error: reviewError };

  const reviewItems = plan.reviews.flatMap((r, i) =>
    r.itemIds.map((menuItemId) => ({
      review_id: reviewIds[i],
      menu_item_id: menuItemId,
      // Note du produit calée sur celle de l'avis : un 5 étoiles global avec
      // une pizza notée 2 serait incohérent à l'écran.
      rating: r.rating,
    })),
  );
  const reviewItemError = await insertBatched((chunk) => service.from("review_item").insert(chunk), reviewItems, "notes produits");
  if (reviewItemError) return { ok: false, error: reviewItemError };

  const newsError = await insertBatched(
    (chunk) => service.from("news_post").insert(chunk),
    plan.news.map((n) => ({ ...n, pizzeria_id: site.id })),
    "actualités",
  );
  if (newsError) return { ok: false, error: newsError };

  revalidatePath("/dashboard", "layout");
  revalidatePath("/dashboard/sites");
  return {
    ok: true,
    counts: {
      orders: plan.orders.length,
      reservations: plan.reservations.length,
      reviews: plan.reviews.filter((r) => r.submitted_at).length,
      news: plan.news.length,
      revenueEur: Math.round(plan.orders.filter((o) => o.status !== "annulee").reduce((s, o) => s + o.total, 0)),
    },
  };
}

/** Efface les données de démonstration sans en regénérer — pour repartir d'un
 * site vide (capture d'un état « premier jour », par exemple). */
export async function clearDemoData(pizzeriaId: string): Promise<PlatformActionResult> {
  const guard = await requireDemoSite(pizzeriaId);
  if ("error" in guard) return { ok: false, error: guard.error };
  const service = createServiceClient();
  const purgeError = await purge(service, guard.site.id);
  if (purgeError) return { ok: false, error: purgeError };
  revalidatePath("/dashboard", "layout");
  revalidatePath("/dashboard/sites");
  return { ok: true };
}
