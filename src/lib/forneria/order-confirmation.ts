import "server-only";
/**
 * Forneria — email de confirmation de commande, partagé entre la création
 * (paiement sur place), la page de retour Stancer (paiement en ligne) et le
 * cron de rattrapage. Best-effort et idempotent : ne throw jamais, ne renvoie
 * pas si confirmation_sent_at est déjà posé (la page de retour est ré-entrante).
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/supabase";
import { orderConfirmationEmail, sendEmail, type OrderEmailLine } from "./integrations/email";
import { dateKeyLabel } from "./time";
import { minToLabel } from "./format";
import type { OrderItem } from "./types";

type Svc = SupabaseClient<Database>;

const MODE_LABEL: Record<string, string> = {
  emporter: "À emporter",
  livraison: "Livraison",
  salle: "Sur place",
};

type MenuLite = { id: string; name: string; price: number; image_url: string | null };

/**
 * Retrouve prix et image des lignes jsonb de la commande depuis menu_item :
 * par id quand il est présent, sinon par nom (même logique que les avis).
 */
async function resolveLines(svc: Svc, pizzeriaId: string, items: OrderItem[]): Promise<OrderEmailLine[]> {
  const ids = [...new Set(items.map((i) => i.id).filter((v): v is string => !!v))];
  const names = [...new Set(items.filter((i) => !i.id && i.name).map((i) => i.name))];
  const byId = new Map<string, MenuLite>();
  const byName = new Map<string, MenuLite>();
  if (ids.length) {
    const { data } = await svc
      .from("menu_item")
      .select("id, name, price, image_url")
      .eq("pizzeria_id", pizzeriaId)
      .in("id", ids);
    for (const m of data || []) byId.set(m.id, { ...m, price: Number(m.price) });
  }
  if (names.length) {
    const { data } = await svc
      .from("menu_item")
      .select("id, name, price, image_url")
      .eq("pizzeria_id", pizzeriaId)
      .in("name", names);
    for (const m of data || []) byName.set(m.name, { ...m, price: Number(m.price) });
  }
  return items.map((it) => {
    const m = (it.id && byId.get(it.id)) || byName.get(it.name) || null;
    // Prix unitaire snapshoté à la commande (tailles) ; re-résolution depuis
    // menu_item en fallback pour les anciennes commandes.
    const unit = it.unit_price ?? m?.price ?? null;
    return {
      name: it.size ? `${it.name} (${it.size})` : it.name,
      qty: it.qty,
      // unit_price inclut déjà les suppléments — leur liste n'est que du détail d'affichage.
      supplements: it.supplements?.length ? it.supplements.map((s) => s.name) : undefined,
      lineTotal: unit != null ? unit * it.qty : null,
      imageUrl: m?.image_url || null,
    };
  });
}

/** Envoie la confirmation si la commande a un email et n'en a pas déjà reçu une. */
export async function sendOrderConfirmation(
  svc: Svc,
  orderId: string
): Promise<"sent" | "skipped" | "failed"> {
  const { data: o } = await svc
    .from("pizza_order")
    .select(
      "id, pizzeria_id, public_ref, client_name, email, items, total, mode, slot_date, slot_mins, address, notes, payment_status, confirmation_sent_at"
    )
    .eq("id", orderId)
    .maybeSingle();
  if (!o || !o.email || o.confirmation_sent_at) return "skipped";

  const { data: pz } = await svc
    .from("pizzeria")
    .select("name, logo_url, email, address, phone, delivery_fee, cuisine")
    .eq("id", o.pizzeria_id)
    .maybeSingle();
  if (!pz) return "skipped";

  const lines = await resolveLines(svc, o.pizzeria_id, (o.items as OrderItem[]) || []);
  const slotLabel =
    o.slot_date && o.slot_mins != null
      ? `${dateKeyLabel(o.slot_date)} à ${minToLabel(o.slot_mins)}`
      : "dès que possible";

  const sent = await sendEmail({
    to: o.email,
    replyTo: pz.email || undefined,
    ...orderConfirmationEmail({
      pizzeriaName: pz.name,
      logoUrl: pz.logo_url,
      cuisine: pz.cuisine,
      clientName: o.client_name || "",
      ref: o.public_ref,
      modeLabel: MODE_LABEL[o.mode] || o.mode,
      slotLabel,
      paid: o.payment_status === "paid",
      total: Number(o.total),
      deliveryFee: o.mode === "livraison" ? Number(pz.delivery_fee) : 0,
      lines,
      address: (o.mode === "livraison" ? o.address : pz.address) || undefined,
      phone: pz.phone || undefined,
      notes: o.notes || undefined,
    }),
  });
  if (!sent.ok) return "failed";
  await svc.from("pizza_order").update({ confirmation_sent_at: new Date().toISOString() }).eq("id", o.id);
  return "sent";
}
