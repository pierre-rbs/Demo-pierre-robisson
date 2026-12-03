import Link from "next/link";
import { notFound } from "next/navigation";
import { Check, X } from "lucide-react";
import { Button } from "@/components/forneria/ui";
import { TopBar } from "@/components/forneria/storefront/TopBar";
import { Footer } from "@/components/forneria/storefront/Footer";
import { getPizzeriaBySlug } from "@/lib/forneria/queries";
import { createServiceClient } from "@/lib/supabase/service";
import { getStancerKeys } from "@/lib/forneria/stancer-keys";
import { getCheckout, isPaid } from "@/lib/forneria/stancer";
import { emitOrderEvent } from "@/lib/forneria/integrations/events";
import { registerOrderInCashRegister } from "@/lib/forneria/caisse/register-order";
import { sendOrderConfirmation } from "@/lib/forneria/order-confirmation";
import { vocab } from "@/lib/forneria/cuisines";

type Outcome = "paid" | "failed" | "unknown";

/**
 * Retour de paiement Stancer. On NE fait PAS confiance au simple retour :
 * on relit le statut réel auprès de Stancer (source de vérité) et on met la
 * commande à jour. Idempotent : un rechargement ne casse rien.
 */
async function resolvePayment(orderId: string): Promise<{ outcome: Outcome; ref?: string; name?: string; email?: string }> {
  const svc = createServiceClient();
  const { data: order } = await svc
    .from("pizza_order")
    .select("id, pizzeria_id, public_ref, client_name, email, payment_status, payment_id")
    .eq("id", orderId)
    .maybeSingle();
  if (!order) return { outcome: "unknown" };

  const base = { ref: order.public_ref, name: order.client_name, email: order.email || undefined };
  if (order.payment_status === "paid") {
    await emitOrderEvent(order.id, "order.created"); // idempotent : sûr au rechargement
    await registerOrderInCashRegister({ orderId: order.id }); // idempotent : un ticket, pas deux
    await sendOrderConfirmation(svc, order.id); // idempotent : garde confirmation_sent_at
    return { outcome: "paid", ...base };
  }
  if (!order.payment_id) return { outcome: "failed", ...base };

  const keys = await getStancerKeys(order.pizzeria_id);
  if (!keys) return { outcome: "unknown", ...base };

  const res = await getCheckout({ secretKey: keys.secretKey, id: order.payment_id });
  if (!res.ok) return { outcome: "unknown", ...base };

  if (isPaid(res.payment)) {
    await svc
      .from("pizza_order")
      .update({ payment_status: "paid", paid_at: new Date().toISOString() })
      .eq("id", order.id);
    // Paiement confirmé → la commande entre dans le flux cuisine : on la diffuse.
    await emitOrderEvent(order.id, "order.created");
    // ...et au registre de caisse, qui doit connaître tout règlement encaissé.
    await registerOrderInCashRegister({ orderId: order.id });
    // Le reçu promis à l'écran : envoyé maintenant que le paiement est confirmé.
    await sendOrderConfirmation(svc, order.id);
    return { outcome: "paid", ...base };
  }
  // Ce que Stancer a répondu, dans les logs Vercel : sans le code de la banque
  // (A1, 05, 51…), un refus ne s'explique qu'en fouillant le compte du pizzaiolo.
  const p = res.payment;
  console.warn(
    `[stancer] paiement non abouti ${order.public_ref} (${order.payment_id}) : statut=${p.status ?? "—"} réponse=${p.response ?? "—"} 3ds=${p.auth?.status ?? "—"}`,
  );
  await svc.from("pizza_order").update({ payment_status: "failed" }).eq("id", order.id);
  return { outcome: "failed", ...base };
}

export default async function PaymentReturnPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ order?: string }>;
}) {
  const { slug } = await params;
  const { order } = await searchParams;
  const config = await getPizzeriaBySlug(slug);
  if (!config) notFound();

  const result = order ? await resolvePayment(order) : { outcome: "unknown" as Outcome };
  const paid = result.outcome === "paid";

  return (
    <>
      <TopBar config={config} slug={slug} active={null} />
      <main style={{ maxWidth: 1120, margin: "0 auto", padding: "clamp(32px,5vw,56px) 20px clamp(56px,8vw,88px)" }}>
        <div style={{ maxWidth: 560, margin: "0 auto", textAlign: "center", padding: "clamp(24px,4vw,48px) 0" }}>
          <div
            style={{
              width: 76,
              height: 76,
              margin: "0 auto 20px",
              borderRadius: "var(--radius-pill)",
              background: paid ? "var(--basil-50)" : "var(--tomato-50)",
              color: paid ? "var(--basil-500)" : "var(--tomato-600)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            {paid ? <Check size={38} /> : <X size={38} />}
          </div>
          <h1
            style={{
              margin: "0 0 12px",
              fontFamily: "var(--font-display)",
              fontWeight: 700,
              textTransform: "uppercase",
              fontSize: "clamp(28px,4vw,44px)",
              color: "var(--ink-900)",
              lineHeight: 1.04,
            }}
          >
            {paid ? `${vocab(config.cuisine).thanks} ${result.name?.split(" ")[0] || ""} !` : "Paiement non abouti"}
          </h1>
          <p style={{ margin: "0 auto 8px", maxWidth: 420, fontFamily: "var(--font-text)", fontSize: 17, lineHeight: 1.6, color: "var(--text-body)" }}>
            {paid ? (
              <>
                Ta commande <strong>{result.ref}</strong> est payée et part {vocab(config.cuisine).atStation}. {vocab(config.cuisine).emoji}
              </>
            ) : result.outcome === "failed" ? (
              <>Le paiement a été refusé ou annulé. Ta commande n&apos;a pas été validée — tu peux réessayer.</>
            ) : (
              <>On n&apos;a pas pu confirmer ce paiement. Si tu as été débité, contacte le restaurant.</>
            )}
          </p>
          {paid && (
            <p style={{ margin: "0 auto 28px", maxWidth: 420, fontFamily: "var(--font-text)", fontSize: 14.5, color: "var(--text-muted)" }}>
              On t&apos;a envoyé le reçu à {result.email || "ton email"}. À tout de suite !
            </p>
          )}
          <div style={{ marginTop: 24, display: "flex", gap: 12, justifyContent: "center", flexWrap: "wrap" }}>
            {!paid && (
              <Link href={`/${slug}/commande`} style={{ textDecoration: "none" }}>
                <Button variant="primary" size="lg">
                  Réessayer
                </Button>
              </Link>
            )}
            <Link href={`/${slug}`} style={{ textDecoration: "none" }}>
              <Button variant={paid ? "primary" : "outline"} size="lg">
                Retour à la carte
              </Button>
            </Link>
          </div>
        </div>
      </main>
      <Footer config={config} slug={slug} />
    </>
  );
}
