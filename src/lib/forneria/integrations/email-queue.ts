import "server-only";
import { createServiceClient } from "@/lib/supabase/service";
import { deliver, type OutboxAttachment } from "./email-transport";

/**
 * Forneria — drain de la file email_outbox.
 *
 * Réclame des lots (claim_email_outbox, SKIP LOCKED), attend le créneau global
 * (next_email_slot, 600 ms entre deux envois toutes instances confondues, soit
 * < 2 req/s Resend), livre, puis marque sent / pending(retry) / failed.
 * Déclenché après chaque mise en file (after()) et par le cron emails en filet.
 * Ne throw jamais ; plusieurs drains concurrents sont sûrs.
 */

const BATCH = 10;
const MAX_ATTEMPTS = 5;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function drainEmailOutbox(
  budgetMs = 20_000
): Promise<{ sent: number; failed: number; requeued: number }> {
  const svc = createServiceClient();
  const started = Date.now();
  const stats = { sent: 0, failed: 0, requeued: 0 };
  try {
    while (Date.now() - started < budgetMs) {
      const { data: rows, error } = await svc.rpc("claim_email_outbox", { batch: BATCH });
      if (error || !rows?.length) break;
      for (const row of rows) {
        const { data: slot } = await svc.rpc("next_email_slot");
        // Borne l'attente : un slot aberrant (gros backlog) ne bloque pas le
        // process — la ligne repartira au prochain drain.
        const waitMs = slot ? Math.min(Math.max(new Date(slot).getTime() - Date.now(), 0), 15_000) : 600;
        if (waitMs > 0) await sleep(waitMs);

        const res = await deliver({
          id: row.id,
          to: row.to_email,
          from: row.from_email,
          replyTo: row.reply_to,
          subject: row.subject,
          html: row.html,
          text: row.text_body,
          attachments: (row.attachments as OutboxAttachment[] | null) ?? [],
        });
        if (res.ok) {
          await svc
            .from("email_outbox")
            .update({
              status: "sent",
              sent_at: new Date().toISOString(),
              last_error: null,
              resend_id: res.providerId ?? null,
            })
            .eq("id", row.id);
          stats.sent++;
        } else {
          const dead = row.attempts >= MAX_ATTEMPTS;
          // Backoff exponentiel 1, 2, 4, 8 min — sauf indication du transport
          // (429 : la limite est passagère, on repasse dans 2 s).
          const delayMs = res.retryInMs ?? Math.min(2 ** (row.attempts - 1), 8) * 60_000;
          await svc
            .from("email_outbox")
            .update({
              status: dead ? "failed" : "pending",
              next_attempt_at: new Date(Date.now() + delayMs).toISOString(),
              last_error: res.error,
            })
            .eq("id", row.id);
          if (dead) stats.failed++;
          else stats.requeued++;
        }
      }
    }
  } catch {
    // Best-effort : le cron emails repassera.
  }
  return stats;
}
