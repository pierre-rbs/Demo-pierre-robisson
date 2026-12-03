import crypto from "node:crypto";
import { createServiceClient } from "@/lib/supabase/service";
import {
  emailEnabled,
  reservationConfirmationEmail,
  reservationReminderEmail,
  reviewRequestEmail,
  sendEmail,
} from "@/lib/forneria/integrations/email";
import { pickLeastReviewed, resolveOrderMenuItems } from "@/lib/forneria/reviews";
import { sendOrderConfirmation } from "@/lib/forneria/order-confirmation";
import { drainEmailOutbox } from "@/lib/forneria/integrations/email-queue";
import { runJobBoardPasses } from "@/lib/forneria/forum-jobs-cron";
import { dateKeyLabel, slotInstantUtc } from "@/lib/forneria/time";
import { minToLabel } from "@/lib/forneria/format";
import { reviewUrl } from "@/lib/forneria/public-url";
import type { OrderItem } from "@/lib/forneria/types";

/**
 * Cron — emails différés (cf. vercel.json, toutes les 15 min).
 *
 * 1. Demande d'avis 2h après le créneau d'une commande (email + créneau requis).
 * 2. Demande d'avis 6h après une réservation.
 * 3. Rappel de réservation 24h avant (si résa faite plus de 24h à l'avance).
 * 4. Rattrapage des envois manqués (SMTP down) : avis sans sent_at,
 *    confirmations de résa sans confirmation_sent_at.
 * 5. Rattrapage des confirmations de commande (vitrine) sans confirmation_sent_at.
 * 6. Drain de la file email_outbox (retries + envois dont le drain immédiat
 *    a été interrompu) — les passes 1-5 mettent en file, cette passe livre.
 *
 * Idempotent : review.order_id/reservation_id UNIQUE + colonnes *_sent_at.
 * Les créneaux sont en heure locale pizzeria → slotInstantUtc(pz.timezone).
 * Chaque passe est bornée (BATCH + fenêtre temporelle) : au premier déploiement
 * on n'écrit pas à tout l'historique, et un retard d'échéance > 4 jours ne
 * déclenche plus rien.
 */
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const BATCH = 50;
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const ORDER_REVIEW_DELAY = 2 * HOUR;
const RESA_REVIEW_DELAY = 6 * HOUR;
const REVIEW_MAX_LATE = 4 * DAY;
const ORDER_LOOKBACK = 32 * DAY; // créneaux commande jusqu'à J+30 (order_horizon_days)
const RESA_LOOKBACK = 18 * DAY; // résas à J+13 max

type Svc = ReturnType<typeof createServiceClient>;

type PizzeriaLite = {
  id: string;
  slug: string;
  name: string;
  logo_url: string | null;
  email: string | null;
  address: string | null;
  phone: string | null;
  custom_domain: string | null;
  domain_status: string | null;
  timezone: string;
  cuisine: string;
};

async function loadPizzerias(svc: Svc, ids: string[]): Promise<Map<string, PizzeriaLite>> {
  if (!ids.length) return new Map();
  const { data } = await svc
    .from("pizzeria")
    .select("id, slug, name, logo_url, email, address, phone, custom_domain, domain_status, timezone, cuisine")
    .in("id", [...new Set(ids)]);
  return new Map((data || []).map((p) => [p.id, p as PizzeriaLite]));
}

/** Passe 1 — avis 2h après le créneau d'une commande. */
async function orderReviews(svc: Svc, now: number) {
  const { data } = await svc
    .from("pizza_order")
    .select("id, pizzeria_id, client_name, email, items, slot_date, slot_mins")
    .not("email", "is", null)
    .not("slot_date", "is", null)
    .not("slot_mins", "is", null)
    .neq("status", "annulee")
    .not("payment_status", "in", "(pending,failed)")
    .gt("created_at", new Date(now - ORDER_LOOKBACK).toISOString())
    .order("created_at", { ascending: true })
    .limit(500);
  const rows = data || [];
  if (!rows.length) return { sent: 0, errors: 0 };

  const { data: existing } = await svc
    .from("review")
    .select("order_id")
    .in("order_id", rows.map((o) => o.id));
  const done = new Set((existing || []).map((r) => r.order_id));
  const pizzerias = await loadPizzerias(svc, rows.map((o) => o.pizzeria_id));

  let sent = 0;
  let errors = 0;
  for (const o of rows) {
    if (sent >= BATCH) break;
    if (done.has(o.id)) continue;
    const pz = pizzerias.get(o.pizzeria_id);
    if (!pz || !o.email) continue;
    const instant = slotInstantUtc(o.slot_date as string, o.slot_mins as number, pz.timezone);
    if (!instant) continue;
    const due = instant.getTime() + ORDER_REVIEW_DELAY;
    if (now < due || now > due + REVIEW_MAX_LATE) continue;

    const resolved = await resolveOrderMenuItems(svc, pz.id, (o.items as OrderItem[]) || []);
    const picked = pickLeastReviewed(resolved, 2);
    const token = crypto.randomBytes(24).toString("base64url");
    const { data: rev, error } = await svc
      .from("review")
      .insert({ pizzeria_id: pz.id, order_id: o.id, email: o.email, token })
      .select("id")
      .single();
    if (error || !rev) {
      // 23505 : créée par un run concurrent — on passe sans compter d'erreur.
      if (error?.code !== "23505") errors++;
      continue;
    }
    if (picked.length) {
      await svc.from("review_item").insert(picked.map((m) => ({ review_id: rev.id, menu_item_id: m.id })));
    }
    const res = await sendEmail({
      to: o.email,
      replyTo: pz.email || undefined,
      ...reviewRequestEmail({
        pizzeriaName: pz.name,
        logoUrl: pz.logo_url,
      cuisine: pz.cuisine,
        clientName: o.client_name || "",
        url: reviewUrl(pz, token),
        itemNames: picked.map((m) => m.name),
      }),
    });
    if (res.ok) {
      await svc.from("review").update({ sent_at: new Date().toISOString() }).eq("id", rev.id);
      sent++;
    } else errors++;
  }
  return { sent, errors };
}

/** Passe 2 — avis 6h après une réservation. */
async function reservationReviews(svc: Svc, now: number) {
  const { data } = await svc
    .from("reservation")
    .select("id, pizzeria_id, name, email, date, mins")
    .not("email", "is", null)
    .eq("status", "confirmee")
    .gt("created_at", new Date(now - RESA_LOOKBACK).toISOString())
    .order("created_at", { ascending: true })
    .limit(500);
  const rows = data || [];
  if (!rows.length) return { sent: 0, errors: 0 };

  const { data: existing } = await svc
    .from("review")
    .select("reservation_id")
    .in("reservation_id", rows.map((r) => r.id));
  const done = new Set((existing || []).map((r) => r.reservation_id));
  const pizzerias = await loadPizzerias(svc, rows.map((r) => r.pizzeria_id));

  let sent = 0;
  let errors = 0;
  for (const r of rows) {
    if (sent >= BATCH) break;
    if (done.has(r.id)) continue;
    const pz = pizzerias.get(r.pizzeria_id);
    if (!pz || !r.email) continue;
    const instant = slotInstantUtc(r.date, r.mins, pz.timezone);
    if (!instant) continue;
    const due = instant.getTime() + RESA_REVIEW_DELAY;
    if (now < due || now > due + REVIEW_MAX_LATE) continue;

    const token = crypto.randomBytes(24).toString("base64url");
    const { data: rev, error } = await svc
      .from("review")
      .insert({ pizzeria_id: pz.id, reservation_id: r.id, email: r.email, token })
      .select("id")
      .single();
    if (error || !rev) {
      if (error?.code !== "23505") errors++;
      continue;
    }
    const res = await sendEmail({
      to: r.email,
      replyTo: pz.email || undefined,
      ...reviewRequestEmail({
        pizzeriaName: pz.name,
        logoUrl: pz.logo_url,
      cuisine: pz.cuisine,
        clientName: r.name || "",
        url: reviewUrl(pz, token),
        itemNames: [],
      }),
    });
    if (res.ok) {
      await svc.from("review").update({ sent_at: new Date().toISOString() }).eq("id", rev.id);
      sent++;
    } else errors++;
  }
  return { sent, errors };
}

/** Passe 3 — rappel 24h avant la réservation. */
async function reservationReminders(svc: Svc, now: number) {
  const { data } = await svc
    .from("reservation")
    .select("id, pizzeria_id, name, email, party, date, mins, created_at")
    .not("email", "is", null)
    .eq("status", "confirmee")
    .is("reminder_sent_at", null)
    .gt("created_at", new Date(now - RESA_LOOKBACK).toISOString())
    .order("created_at", { ascending: true })
    .limit(500);
  const rows = data || [];
  if (!rows.length) return { sent: 0, errors: 0 };
  const pizzerias = await loadPizzerias(svc, rows.map((r) => r.pizzeria_id));

  let sent = 0;
  let errors = 0;
  for (const r of rows) {
    if (sent >= BATCH) break;
    const pz = pizzerias.get(r.pizzeria_id);
    if (!pz || !r.email) continue;
    const instant = slotInstantUtc(r.date, r.mins, pz.timezone);
    if (!instant) continue;
    const t = instant.getTime();
    // Rappel seulement si la résa a été prise plus de 24h à l'avance, dans la
    // fenêtre [T-24h, T-1h[ — jamais de rappel après coup.
    if (new Date(r.created_at).getTime() > t - DAY) continue;
    if (now < t - DAY || now >= t - HOUR) continue;

    const res = await sendEmail({
      to: r.email,
      replyTo: pz.email || undefined,
      ...reservationReminderEmail({
        pizzeriaName: pz.name,
        logoUrl: pz.logo_url,
      cuisine: pz.cuisine,
        name: r.name || "",
        dayLabel: dateKeyLabel(r.date),
        timeLabel: minToLabel(r.mins),
        party: r.party,
        address: pz.address || undefined,
        phone: pz.phone || undefined,
      }),
    });
    if (res.ok) {
      await svc.from("reservation").update({ reminder_sent_at: new Date().toISOString() }).eq("id", r.id);
      sent++;
    } else errors++;
  }
  return { sent, errors };
}

/** Passe 4 — rattrapage : avis créés mais jamais partis, confirmations manquées. */
async function retryPending(svc: Svc, now: number) {
  let sent = 0;
  let errors = 0;

  const { data: reviews } = await svc
    .from("review")
    .select(
      "id, token, email, pizzeria_id, pizza_order(client_name), reservation(name), review_item(menu_item(name))"
    )
    .is("sent_at", null)
    .gt("created_at", new Date(now - 2 * DAY).toISOString())
    .limit(BATCH);
  const revRows = reviews || [];
  const pizzerias = await loadPizzerias(svc, revRows.map((r) => r.pizzeria_id));
  for (const r of revRows) {
    const pz = pizzerias.get(r.pizzeria_id);
    if (!pz) continue;
    const res = await sendEmail({
      to: r.email,
      replyTo: pz.email || undefined,
      ...reviewRequestEmail({
        pizzeriaName: pz.name,
        logoUrl: pz.logo_url,
      cuisine: pz.cuisine,
        clientName: r.pizza_order?.client_name || r.reservation?.name || "",
        url: reviewUrl(pz, r.token),
        itemNames: (r.review_item || []).map((ri) => ri.menu_item?.name).filter((n): n is string => !!n),
      }),
    });
    if (res.ok) {
      await svc.from("review").update({ sent_at: new Date().toISOString() }).eq("id", r.id);
      sent++;
    } else errors++;
  }

  const { data: resas } = await svc
    .from("reservation")
    .select("id, pizzeria_id, name, email, party, date, mins")
    .not("email", "is", null)
    .eq("status", "confirmee")
    .is("confirmation_sent_at", null)
    .gt("created_at", new Date(now - DAY).toISOString())
    .limit(BATCH);
  const resaRows = resas || [];
  const pzResa = await loadPizzerias(svc, resaRows.map((r) => r.pizzeria_id));
  for (const r of resaRows) {
    const pz = pzResa.get(r.pizzeria_id);
    if (!pz || !r.email) continue;
    const res = await sendEmail({
      to: r.email,
      replyTo: pz.email || undefined,
      ...reservationConfirmationEmail({
        pizzeriaName: pz.name,
        logoUrl: pz.logo_url,
      cuisine: pz.cuisine,
        name: r.name || "",
        dayLabel: dateKeyLabel(r.date),
        timeLabel: minToLabel(r.mins),
        party: r.party,
        address: pz.address || undefined,
        phone: pz.phone || undefined,
      }),
    });
    if (res.ok) {
      await svc.from("reservation").update({ confirmation_sent_at: new Date().toISOString() }).eq("id", r.id);
      sent++;
    } else errors++;
  }

  return { sent, errors };
}

/**
 * Passe 5 — rattrapage : confirmations de commande jamais parties.
 * Uniquement les commandes de la vitrine (source "ligne") : une saisie manuelle
 * par le pizzaiolo ne doit pas déclencher d'email au client. Les paiements en
 * ligne non aboutis (pending/failed/refunded) n'ont rien à confirmer.
 */
async function orderConfirmations(svc: Svc, now: number) {
  const { data } = await svc
    .from("pizza_order")
    .select("id")
    .not("email", "is", null)
    .is("confirmation_sent_at", null)
    .eq("source", "ligne")
    .neq("status", "annulee")
    .not("payment_status", "in", "(pending,failed,refunded)")
    .gt("created_at", new Date(now - DAY).toISOString())
    .order("created_at", { ascending: true })
    .limit(BATCH);

  let sent = 0;
  let errors = 0;
  for (const o of data || []) {
    const res = await sendOrderConfirmation(svc, o.id);
    if (res === "sent") sent++;
    else if (res === "failed") errors++;
  }
  return { sent, errors };
}

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  const auth = request.headers.get("authorization");
  if (!secret || auth !== `Bearer ${secret}`) {
    return Response.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }
  if (!emailEnabled()) {
    return Response.json({ ok: true, skipped: "SMTP non configuré" });
  }

  const svc = createServiceClient();
  const now = Date.now();
  const results = {
    orderReviews: await orderReviews(svc, now),
    reservationReviews: await reservationReviews(svc, now),
    reminders: await reservationReminders(svc, now),
    retries: await retryPending(svc, now),
    orderConfirmations: await orderConfirmations(svc, now),
    // Section Emploi du forum : expiration, rappels J-3, purge des CV.
    jobs: await runJobBoardPasses(svc, new Date(now)),
    outbox: await drainEmailOutbox(30_000),
  };
  return Response.json({ ok: true, ...results });
}
