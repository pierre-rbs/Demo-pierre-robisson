import "server-only";
/**
 * Forneria — les SMS liés à une commande : récapitulatif après la prise au
 * standard, décision du pizzaiolo en mode « je confirme moi-même ».
 *
 * Tout est best-effort et silencieux : pas de SMS configurés, pas de mobile,
 * récap désactivé par la pizzeria → on ne fait rien et on le dit au retour.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/supabase";
import { isFrenchMobile, phoneToE164FR } from "../customers";
import { sendSms, smsConfigured } from "../integrations/sms";
import { orderConfirmedSms, orderRecapSms, orderRefusedSms, slotPhrase } from "./sms-texts";

type Svc = SupabaseClient<Database>;
type Outcome = "sent" | "skipped" | "failed";

async function loadOrderForSms(svc: Svc, orderId: string) {
  const { data: o } = await svc
    .from("pizza_order")
    .select("id, pizzeria_id, public_ref, phone, slot_date, slot_mins, total, mode, to_confirm, source")
    .eq("id", orderId)
    .maybeSingle();
  if (!o) return null;
  const { data: pz } = await svc.from("pizzeria").select("id, name, phone, timezone, standard_sms_recap").eq("id", o.pizzeria_id).maybeSingle();
  if (!pz) return null;
  const to = phoneToE164FR(o.phone);
  return { o, pz, to };
}

/** Récap après une commande prise au standard — seulement vers un mobile, si la pizzeria le veut. */
export async function sendOrderRecapSms(svc: Svc, orderId: string): Promise<Outcome> {
  if (!smsConfigured() && process.env.STANDARD_SANDBOX !== "1") return "skipped";
  const loaded = await loadOrderForSms(svc, orderId);
  if (!loaded || !loaded.pz.standard_sms_recap || !isFrenchMobile(loaded.to)) return "skipped";
  const { o, pz, to } = loaded;
  const body = orderRecapSms({
    pizzeriaName: pz.name,
    ref: o.public_ref,
    slot: slotPhrase(o.slot_date, o.slot_mins, new Date(), pz.timezone),
    total: Number(o.total),
    mode: o.mode,
    toConfirm: o.to_confirm === true,
  });
  const res = await sendSms({ to: to!, body, kind: "order-recap", pizzeriaId: pz.id });
  return res.ok ? "sent" : "failed";
}

/** La décision du pizzaiolo sur une commande « à confirmer » : confirmée, ou refusée (annulée). */
export async function sendOrderDecisionSms(svc: Svc, orderId: string, decision: "confirmed" | "refused"): Promise<Outcome> {
  if (!smsConfigured() && process.env.STANDARD_SANDBOX !== "1") return "skipped";
  const loaded = await loadOrderForSms(svc, orderId);
  if (!loaded || !isFrenchMobile(loaded.to)) return "skipped";
  const { o, pz, to } = loaded;
  const slot = slotPhrase(o.slot_date, o.slot_mins, new Date(), pz.timezone);
  const body =
    decision === "confirmed"
      ? orderConfirmedSms({ pizzeriaName: pz.name, ref: o.public_ref, slot })
      : orderRefusedSms({ pizzeriaName: pz.name, ref: o.public_ref, slot, phone: pz.phone || null });
  const res = await sendSms({ to: to!, body, kind: decision === "confirmed" ? "order-confirmed" : "order-refused", pizzeriaId: pz.id });
  return res.ok ? "sent" : "failed";
}
