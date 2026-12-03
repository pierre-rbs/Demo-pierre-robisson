import "server-only";
/**
 * Forneria — la porte serveur d'une commande « nouvelle ».
 *
 * Vitrine et standard téléphonique passent par ici : relecture de la carte,
 * règles pures (intake/rules.ts), numéro de commande, insertion, puis les
 * effets — ticket cuisine (emitOrderEvent, qui fait aussi suivre à SumUp),
 * email de confirmation s'il y a une adresse, PostHog.
 *
 * `sideEffects: "after"` renvoie les effets après la réponse (after() de
 * Next) : le standard doit répondre à l'agent vocal en moins d'une seconde,
 * et un envoi SumUp qui traîne n'a pas à faire attendre l'appelant. Hors
 * contexte de requête, after() lève : on retombe alors sur l'exécution
 * en ligne, comme le fait sendEmail.
 *
 * Un paiement en ligne (`paymentStatus: "pending"`) n'émet rien ici : c'est la
 * page de retour Stancer qui confirme et diffuse, comme avant.
 */
import { after } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/supabase";
import { getPostHogClient } from "@/lib/posthog-server";
import { getPickupBooked } from "../queries";
import { nextOrderRef } from "../order-ref";
import { emitOrderEvent } from "../integrations/events";
import { sendOrderConfirmation } from "../order-confirmation";
import { supplementBumpIds } from "../supplements";
import type { OrderItem, OrderSource, PizzeriaConfig } from "../types";
import { checkOrderRules, resolveLines, type IntakeError, type IntakeInput, type IntakeMenuRow, type IntakeRulesOptions } from "./rules";

type Svc = SupabaseClient<Database>;

export type PlaceOrderPizzeria = Pick<
  PizzeriaConfig,
  "id" | "slug" | "name" | "schedule" | "slots" | "timezone" | "forceClosed" | "modes" | "minOrder" | "deliveryFee" | "orderHorizonDays"
> &
  Partial<Pick<PizzeriaConfig, "closures">>;

export type PlaceOrderOptions = Partial<IntakeRulesOptions> & {
  source: OrderSource;
  /** Les lignes viennent du téléphone : articles et suppléments par nom. */
  byName?: boolean;
  now?: Date;
  paymentStatus?: "unpaid" | "pending";
  paymentProvider?: string | null;
  /** Mode « je confirme moi-même » du standard : la commande arrive à confirmer. */
  toConfirm?: boolean;
  /** true/false = choix explicite, undefined = inconnu (NULL en base). */
  marketingConsent?: boolean;
  posthogDistinctId?: string;
  sideEffects?: "inline" | "after" | "none";
  /** La carte déjà chargée par l'appelant (standard : elle vient avec le contexte de l'appel) — évite de la relire. */
  menu?: readonly IntakeMenuRow[];
};

export type PlacedOrder = {
  ok: true;
  orderId: string;
  ref: string;
  total: number;
  items: OrderItem[];
  pizzaCount: number;
  slot: { dateKey: string; mins: number } | null;
};

const MENU_COLUMNS = "id, name, price, type, sizes, dispo, applies_to, special_from, special_until";

/** La moitié sans écriture d'une prise de commande : la carte relue, les règles appliquées. */
async function prepareOrder(svc: Svc, pz: PlaceOrderPizzeria, input: IntakeInput, opts: PlaceOrderOptions) {
  const now = opts.now ?? new Date();
  const byName = opts.byName === true;
  const rules: IntakeRulesOptions = {
    requireSlot: opts.requireSlot ?? byName,
    phoneRule: opts.phoneRule ?? (byName ? "fr" : "lenient"),
    requireEmail: opts.requireEmail ?? !byName,
  };

  let menu = opts.menu;
  if (!menu) {
    // Par nom, il faut toute la carte ; par id, les lignes et leurs suppléments suffisent.
    let query = svc.from("menu_item").select(MENU_COLUMNS).eq("pizzeria_id", pz.id);
    if (!byName) {
      const ids = [...new Set([...input.lines.map((l) => l.id), ...input.lines.flatMap((l) => l.supplements ?? [])].filter((x): x is string => !!x))];
      query = query.in("id", ids.length ? ids : ["00000000-0000-0000-0000-000000000000"]);
    }
    menu = ((await query).data || []) as IntakeMenuRow[];
  }
  const resolved = resolveLines(input.lines, menu, { byName, now, timezone: pz.timezone });
  if (!resolved.ok) return resolved;

  const booked = await getPickupBooked(pz.id);
  const checked = checkOrderRules(pz, input, resolved, booked, now, rules);
  if (!checked.ok) return checked;
  return { ok: true as const, resolved, checked };
}

export type QuotedOrder = { ok: true; total: number; items: OrderItem[]; pizzaCount: number; slot: { dateKey: string; mins: number } | null };

/**
 * Le devis d'une commande : mêmes contrôles que placeOrder (carte, ruptures,
 * tailles, créneau, minimum, téléphone), rien n'est écrit. Le standard s'en
 * sert pour faire valider la commande et son total au client AVANT de
 * l'enregistrer.
 */
export async function quoteOrder(svc: Svc, pz: PlaceOrderPizzeria, input: IntakeInput, opts: PlaceOrderOptions): Promise<QuotedOrder | { ok: false; error: IntakeError }> {
  const prepared = await prepareOrder(svc, pz, input, opts);
  if (!prepared.ok) return prepared;
  return { ok: true, total: prepared.checked.total, items: prepared.resolved.items, pizzaCount: prepared.resolved.pizzaCount, slot: input.slot };
}

export async function placeOrder(
  svc: Svc,
  pz: PlaceOrderPizzeria,
  input: IntakeInput,
  opts: PlaceOrderOptions,
): Promise<PlacedOrder | { ok: false; error: IntakeError }> {
  const prepared = await prepareOrder(svc, pz, input, opts);
  if (!prepared.ok) return prepared;
  const { resolved, checked } = prepared;

  const { data: existing } = await svc.from("pizza_order").select("public_ref").eq("pizzeria_id", pz.id);
  const ref = nextOrderRef((existing || []).map((o) => o.public_ref));
  const firstName = input.firstName.trim();
  const lastName = (input.lastName || "").trim();
  const paymentStatus = opts.paymentStatus ?? "unpaid";

  const { data: inserted, error } = await svc
    .from("pizza_order")
    .insert({
      pizzeria_id: pz.id,
      public_ref: ref,
      source: opts.source,
      client_name: [firstName, lastName].filter(Boolean).join(" "),
      first_name: firstName,
      last_name: lastName || null,
      phone: checked.phone,
      email: checked.email,
      address: input.address?.trim() || null,
      marketing_consent: opts.marketingConsent ?? null,
      items: resolved.items,
      pizza_count: resolved.pizzaCount,
      total: checked.total,
      mode: input.mode,
      slot_date: input.slot?.dateKey ?? null,
      slot_mins: input.slot?.mins ?? null,
      status: "nouvelle",
      payment_status: paymentStatus,
      payment_provider: opts.paymentProvider ?? null,
      notes: input.notes?.trim() || null,
      to_confirm: opts.toConfirm === true,
    })
    .select("id")
    .single();
  if (error || !inserted) return { ok: false, error: { code: "empty_cart", message: "Impossible d'enregistrer la commande." } };

  const effects = async () => {
    // Compteur de popularité des suppléments : best-effort, la commande est enregistrée.
    const bumpIds = supplementBumpIds(resolved.items);
    if (bumpIds.length) {
      try {
        await svc.rpc("bump_menu_item_order_counts", { p_ids: bumpIds });
      } catch {
        // Un compteur raté ne remonte jamais.
      }
    }
    const posthog = getPostHogClient();
    posthog.capture({
      distinctId: opts.posthogDistinctId || `order-${inserted.id}`,
      event: "order_placed",
      properties: {
        order_ref: ref,
        source: opts.source,
        mode: input.mode,
        total: checked.total,
        item_count: resolved.items.length,
        pizza_count: resolved.pizzaCount,
        pay_online: paymentStatus === "pending",
        to_confirm: opts.toConfirm === true,
        pizzeria_slug: pz.slug,
      },
    });
    // Paiement sur place : la commande entre tout de suite dans le flux cuisine.
    // Le paiement en ligne n'est diffusé qu'une fois confirmé (page de retour).
    if (paymentStatus !== "pending") {
      await emitOrderEvent(inserted.id, "order.created");
      await sendOrderConfirmation(svc, inserted.id);
    }
    await posthog.flush();
  };

  const mode = opts.sideEffects ?? "inline";
  if (mode === "inline") await effects();
  else if (mode === "after") {
    try {
      after(() => effects());
    } catch {
      await effects();
    }
  }

  return { ok: true, orderId: inserted.id, ref, total: checked.total, items: resolved.items, pizzaCount: resolved.pizzaCount, slot: input.slot };
}
