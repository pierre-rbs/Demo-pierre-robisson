import "server-only";
/**
 * Forneria — envoi de SMS (Twilio Messages), best-effort.
 *
 * Deux usages, tous deux nés du standard téléphonique : le récapitulatif
 * envoyé au client après une commande prise au téléphone, et la décision du
 * pizzaiolo en mode « je confirme moi-même » (confirmée / refusée). Un SMS
 * n'est pas un email : pas de file email_outbox, pas de retry — un récap
 * perdu ne vaut pas un système de plus, l'appel a déjà tout dit au client.
 * Rien ici ne lève jamais : un échec se journalise et rend { ok: false }.
 *
 * L'expéditeur (TWILIO_SMS_FROM) est un Alpha Sender ID pré-enregistré chez
 * Twilio pour la France (« Forneria ») ou un numéro mobile français du
 * compte. Transactionnel : exempt de la plage 20h–8h et du « STOP », mais le
 * corps nomme toujours la pizzeria.
 *
 * STANDARD_SANDBOX=1 : aucun appel réseau, le SMS est journalisé en console.
 */
import { createServiceClient } from "@/lib/supabase/service";
import { recordPlatformCost } from "../platform-cost";
import { twilioSmsCostEur } from "../api-pricing";
import { phoneToE164FR } from "../customers";

export type SmsKind = "order-recap" | "order-confirmed" | "order-refused";

export function smsConfigured(): boolean {
  return !!(process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN && process.env.TWILIO_SMS_FROM);
}

export async function sendSms(input: {
  to: string;
  body: string;
  kind: SmsKind;
  pizzeriaId?: string | null;
}): Promise<{ ok: true; sid: string } | { ok: false; error: string }> {
  const to = phoneToE164FR(input.to);
  if (!to) return { ok: false, error: "Numéro invalide." };
  const body = input.body.trim().slice(0, 480);
  if (!body) return { ok: false, error: "Message vide." };

  if (process.env.STANDARD_SANDBOX === "1") {
    console.info(`[sms:sandbox] ${input.kind} → ${to} : ${body}`);
    return { ok: true, sid: `SM_sandbox_${Date.now()}` };
  }
  if (!smsConfigured()) return { ok: false, error: "SMS non configurés (TWILIO_*)." };

  const sid = process.env.TWILIO_ACCOUNT_SID!;
  const token = process.env.TWILIO_AUTH_TOKEN!;
  const from = process.env.TWILIO_SMS_FROM!;
  try {
    const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Messages.json`, {
      method: "POST",
      headers: {
        Authorization: `Basic ${Buffer.from(`${sid}:${token}`).toString("base64")}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({ To: to, From: from, Body: body }).toString(),
      signal: AbortSignal.timeout(10_000),
    });
    const data = (await res.json().catch(() => null)) as { sid?: string; num_segments?: string; message?: string } | null;
    if (!res.ok || !data?.sid) {
      const error = data?.message || `Twilio HTTP ${res.status}`;
      console.error(`[sms] échec ${input.kind} → ${to} : ${error}`);
      return { ok: false, error };
    }
    await recordPlatformCost(createServiceClient(), {
      provider: "twilio",
      kind: "sms",
      amountEur: twilioSmsCostEur(Number(data.num_segments) || 1),
      pizzeriaId: input.pizzeriaId ?? null,
      detail: { sid: data.sid, kind: input.kind, segments: Number(data.num_segments) || 1 },
    });
    return { ok: true, sid: data.sid };
  } catch (e) {
    const error = e instanceof Error ? e.message : "Envoi impossible";
    console.error(`[sms] échec ${input.kind} → ${to} : ${error}`);
    return { ok: false, error };
  }
}
