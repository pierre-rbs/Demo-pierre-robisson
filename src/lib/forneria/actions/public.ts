"use server";
/**
 * Forneria — actions publiques (vitrine) : créer une commande / réservation.
 * Validées et persistées via le service client (la vitrine est anonyme).
 */
import { headers } from "next/headers";
import { createServiceClient } from "@/lib/supabase/service";
import { nextOrderRef } from "../order-ref";
import { placeOrder } from "../intake/place-order";
import { mapPizzeria } from "../mappers";
import { isPlatformHost } from "../domain-resolve";
import { getStancerKeys } from "../stancer-keys";
import { createCheckout, paymentPageUrl } from "../stancer";
import { reservationConfirmationEmail, sendEmail } from "../integrations/email";
import { minToLabel } from "../format";
import { dateKeyLabel } from "../time";
import { DEFAULT_CONFIG } from "../defaults";
import { closureOn, parseClosures } from "../closures";
import { isFrozen, seatingMode, solveDay } from "../salle/seating";
import { NO_TABLE, TAKEN, loadSeatingDay, loadSeatingPlan, seatReservation } from "../salle/seating-store";
import type { OrderMode, PizzeriaReservation } from "../types";
import { getPostHogClient } from "@/lib/posthog-server";

const EMAIL_RE = /^\S+@\S+\.\S+$/;

type CartLine = { id: string; name: string; qty: number; type?: string; size?: string; supplements?: string[]; upsell?: boolean };

/** Construit l'URL absolue de retour, en gérant domaine plateforme vs perso. */
async function buildReturnUrl(slug: string, orderId: string): Promise<string> {
  const h = await headers();
  const rawHost = (h.get("host") || "").toLowerCase();
  const host = rawHost.split(":")[0];
  const proto = h.get("x-forwarded-proto") || (host === "localhost" || host === "127.0.0.1" ? "http" : "https");
  // Sur un domaine perso, le middleware préfixe déjà le slug → on ne le remet pas.
  const path = isPlatformHost(host) ? `/${slug}/commande/retour` : `/commande/retour`;
  return `${proto}://${rawHost}${path}?order=${orderId}`;
}

export async function createOrder(input: {
  slug: string;
  items: CartLine[];
  mode: OrderMode;
  slotDateKey: string | null;
  slotMins: number | null;
  firstName: string;
  lastName: string;
  phone: string;
  email: string;
  address?: string;
  notes?: string;
  marketingConsent?: boolean;
  payOnline?: boolean;
  posthogDistinctId?: string;
}): Promise<{ ok: true; ref: string; redirectUrl?: string } | { ok: false; error: string }> {
  const svc = createServiceClient();

  const { data: row } = await svc.from("pizzeria").select("*").eq("slug", input.slug).maybeSingle();
  if (!row || !row.published) return { ok: false, error: "Pizzeria introuvable." };
  const pz = mapPizzeria(row);

  // Paiement en ligne uniquement si demandé ET activé côté pizzeria.
  const payOnline = !!input.payOnline && pz.onlinePayment === true;

  // Le noyau partagé (intake/) relit les prix sur la carte et applique les
  // règles que la vitrine ne vérifiait pas jusqu'ici : article inconnu ou
  // épuisé, créneau hors horaires / trop tôt / hors horizon / complet, mode
  // désactivé, fermeture exceptionnelle du jour, minimum de livraison. Le
  // créneau peut rester vide (« dès que possible »), l'email est obligatoire,
  // le téléphone reste tolérant : rien ne change pour un panier sain.
  const placed = await placeOrder(
    svc,
    pz,
    {
      lines: (input.items ?? []).map((i) => ({ id: i.id, name: i.name, qty: i.qty, size: i.size, supplements: i.supplements, upsell: i.upsell })),
      mode: input.mode,
      slot: input.slotDateKey && input.slotMins != null ? { dateKey: input.slotDateKey, mins: input.slotMins } : null,
      firstName: input.firstName,
      lastName: input.lastName,
      phone: input.phone,
      email: input.email,
      address: input.address,
      notes: input.notes,
    },
    {
      source: "ligne",
      byName: false,
      requireSlot: false,
      phoneRule: "lenient",
      requireEmail: true,
      paymentStatus: payOnline ? "pending" : "unpaid",
      paymentProvider: payOnline ? "stancer" : null,
      // Trois états : true/false = choix explicite, NULL réservé aux commandes
      // d'avant la case (jamais insérée à NULL depuis la vitrine).
      marketingConsent: input.marketingConsent === true,
      posthogDistinctId: input.posthogDistinctId,
      sideEffects: "inline",
    },
  );
  if (!placed.ok) return { ok: false, error: placed.error.message };
  const { orderId, ref, total } = placed;
  if (!payOnline) return { ok: true, ref };

  const distinctId = input.posthogDistinctId || `order-${orderId}`;
  const posthog = getPostHogClient();
  // Crée le paiement Stancer sur le compte de la pizzeria et renvoie l'URL de redirection.
  const keys = await getStancerKeys(pz.id);
  if (!keys) {
    await svc.from("pizza_order").update({ payment_status: "failed" }).eq("id", orderId);
    return { ok: false, error: "Le paiement en ligne est momentanément indisponible." };
  }
  const returnUrl = await buildReturnUrl(input.slug, orderId);
  const pay = await createCheckout({
    secretKey: keys.secretKey,
    amountCents: Math.round(total * 100),
    description: `${pz.name} · ${ref}`,
    orderId,
    returnUrl,
  });
  if (!pay.ok) {
    await svc.from("pizza_order").update({ payment_status: "failed" }).eq("id", orderId);
    return { ok: false, error: pay.error };
  }
  await svc.from("pizza_order").update({ payment_id: pay.id }).eq("id", orderId);
  posthog.capture({
    distinctId,
    event: "online_payment_initiated",
    properties: {
      order_ref: ref,
      total,
      pizzeria_slug: input.slug,
    },
  });
  await posthog.flush();
  return { ok: true, ref, redirectUrl: paymentPageUrl(keys.publicKey, pay.id) };
}

export async function createReservation(input: {
  slug: string;
  name: string;
  phone: string;
  email: string;
  party: number;
  dateKey: string;
  mins: number;
  notes?: string;
  /** L'espace souhaité (une zone du plan) — null ou absent : peu importe. */
  zoneId?: string | null;
}): Promise<{ ok: true; ref: string } | { ok: false; error: string }> {
  const svc = createServiceClient();
  const { data: pz } = await svc
    .from("pizzeria")
    .select("id, name, logo_url, address, phone, email, published, reservation, cuisine, timezone, closures")
    .eq("slug", input.slug)
    .maybeSingle();
  if (!pz || !pz.published) return { ok: false, error: "Pizzeria introuvable." };
  const config = {
    reservation: { ...DEFAULT_CONFIG.reservation, ...((pz.reservation as Partial<PizzeriaReservation> | null) || {}) },
    timezone: pz.timezone || "Europe/Paris",
  };
  if (config.reservation.enabled === false) return { ok: false, error: "Les réservations sont fermées." };
  // Congés, jour férié : ce jour-là, on ne prend pas de table (la grille ne l'a
  // pas proposé ; le serveur ne s'y fie pas).
  if (closureOn({ closures: parseClosures(pz.closures) }, input.dateKey)) return { ok: false, error: "Nous sommes fermés ce jour-là." };
  if (!input.name?.trim() || !input.phone?.trim()) return { ok: false, error: "Coordonnées manquantes." };
  const email = (input.email || "").trim().toLowerCase();
  if (!EMAIL_RE.test(email)) return { ok: false, error: "Email invalide." };
  const party = Math.round(input.party);
  if (!(party >= 1)) return { ok: false, error: "Nombre de couverts invalide." };
  const maxParty = config.reservation.maxParty || 8;
  if (party > maxParty) return { ok: false, error: `Au-delà de ${maxParty} personnes, appelle-nous.` };

  // Une salle dessinée : c'est une TABLE qu'on réserve. On vérifie avant
  // d'écrire — la grille l'a promis, le serveur le confirme — puis on place
  // après l'insertion, la base tranchant si deux clients visent la même table.
  const plan = await loadSeatingPlan(svc, pz.id);
  const tableMode = seatingMode(plan) === "tables";
  const zone = input.zoneId ? plan.zones.find((z) => z.id === input.zoneId) : undefined;
  const zoneId = zone?.id ?? null;
  if (tableMode) {
    const bookings = await loadSeatingDay(svc, pz.id, input.dateKey, config);
    const stable = isFrozen({ date: input.dateKey, mins: input.mins }, config);
    const probe = solveDay(plan, config.reservation.duration || 90, bookings, { key: " candidat", party, mins: input.mins, zoneId }, { stable });
    if (!probe.ok) return { ok: false, error: NO_TABLE(party) };
  }

  const { data: existing } = await svc.from("reservation").select("public_ref").eq("pizzeria_id", pz.id);
  const ref = nextOrderRef((existing || []).map((r) => r.public_ref), "R");

  const { data: inserted, error } = await svc
    .from("reservation")
    .insert({
      pizzeria_id: pz.id,
      public_ref: ref,
      source: "en ligne",
      name: input.name.trim(),
      phone: input.phone.trim(),
      email,
      party,
      date: input.dateKey,
      mins: input.mins,
      status: "confirmee",
      notes: input.notes || null,
      zone_id: zoneId,
    })
    .select("id")
    .single();
  if (error || !inserted) return { ok: false, error: "Impossible d'enregistrer la réservation." };

  if (tableMode) {
    const seated = await seatReservation(svc, { pizzeriaId: pz.id, config, plan, id: inserted.id, dateKey: input.dateKey, mins: input.mins, party, zoneId });
    if (!seated.ok) {
      // Pas de table : on ne garde pas une réservation que personne ne pourra
      // asseoir. Le client choisit un autre créneau, la grille s'est rafraîchie.
      await svc.from("reservation").delete().eq("id", inserted.id);
      return { ok: false, error: seated.code === "taken" ? TAKEN : seated.error };
    }
  }

  // Confirmation best-effort : la résa reste valide si le SMTP est down,
  // le cron emails retente tant que confirmation_sent_at est null.
  const sent = await sendEmail({
    to: email,
    replyTo: pz.email || undefined,
    ...reservationConfirmationEmail({
      pizzeriaName: pz.name,
      logoUrl: pz.logo_url,
      cuisine: pz.cuisine,
      name: input.name.trim(),
      dayLabel: dateKeyLabel(input.dateKey),
      timeLabel: minToLabel(input.mins),
      party,
      address: pz.address || undefined,
      phone: pz.phone || undefined,
      zoneLabel: zone?.name,
    }),
  });
  if (sent.ok) {
    await svc.from("reservation").update({ confirmation_sent_at: new Date().toISOString() }).eq("id", inserted.id);
  }
  return { ok: true, ref };
}
