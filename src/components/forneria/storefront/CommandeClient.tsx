"use client";
import * as React from "react";
import Link from "next/link";
import { ArrowLeft, ArrowRight, Check, Lock, ShoppingBag, Trash2 } from "lucide-react";
import { priceNotice } from "@/lib/forneria/allergens";
import posthog from "posthog-js";
import { Button, Checkbox, IconButton, Input, PriceTag, QuantityStepper } from "../ui";
import { TopBar } from "./TopBar";
import { CheckoutUpsell } from "./CheckoutUpsell";
import { cartKey, cartUnitPrice, useCart } from "../cart";
import { pickupDays, pickupSlots, type BookedLookup } from "@/lib/forneria/availability";
import { fmtPrice } from "@/lib/forneria/format";
import { createOrder } from "@/lib/forneria/actions/public";
import { loadCustomerPrefill, saveCustomerPrefill } from "@/lib/forneria/customer-prefill";
import type { MenuItem, OrderMode, PickupSlot, PizzeriaConfig } from "@/lib/forneria/types";
import { vocab } from "@/lib/forneria/cuisines";

const STEPS = ["Panier", "Retrait", "Paiement"];
const EMAIL_RE = /^\S+@\S+\.\S+$/;
const CONTACT_FIELDS = ["firstName", "lastName", "phone", "email", "address"] as const;
type ContactField = (typeof CONTACT_FIELDS)[number];

const slotChip = (sel: boolean, full: boolean, low: boolean): React.CSSProperties => ({
  fontFamily: "var(--font-text)",
  fontSize: 14,
  fontWeight: 600,
  fontVariantNumeric: "tabular-nums",
  padding: "9px 13px",
  borderRadius: "var(--radius-pill)",
  cursor: full ? "not-allowed" : "pointer",
  border: `1.5px solid ${sel ? "var(--ink-900)" : full ? "var(--border-hair)" : low ? "var(--amber-400)" : "var(--border-strong)"}`,
  background: sel ? "var(--ink-900)" : "var(--surface-card)",
  color: sel ? "var(--cream-50)" : full ? "var(--text-subtle)" : "var(--ink-800)",
  textDecoration: full ? "line-through" : "none",
  opacity: full ? 0.65 : 1,
  display: "inline-flex",
  alignItems: "center",
  gap: 6,
});

function Stepper({ step }: { step: number }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 28 }}>
      {STEPS.map((label, i) => {
        const done = i < step;
        const active = i === step;
        return (
          <React.Fragment key={label}>
            <div style={{ display: "flex", alignItems: "center", gap: 9 }}>
              <span
                style={{
                  width: 28,
                  height: 28,
                  borderRadius: "var(--radius-pill)",
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontFamily: "var(--font-display)",
                  fontWeight: 700,
                  fontSize: 14,
                  background: done || active ? "var(--tomato-500)" : "var(--cream-300)",
                  color: done || active ? "var(--cream-50)" : "var(--stone-500)",
                }}
              >
                {done ? "✓" : i + 1}
              </span>
              <span style={{ fontFamily: "var(--font-display)", textTransform: "uppercase", letterSpacing: "0.04em", fontWeight: 600, fontSize: 14, color: active ? "var(--ink-900)" : "var(--text-muted)" }}>
                {label}
              </span>
            </div>
            {i < STEPS.length - 1 && <span style={{ flex: "0 1 40px", height: 2, minWidth: 16, background: "var(--border-hair)" }} />}
          </React.Fragment>
        );
      })}
    </div>
  );
}

const dayHeading: React.CSSProperties = { fontFamily: "var(--font-display)", textTransform: "uppercase", letterSpacing: "0.06em", fontSize: 12, color: "var(--text-muted)", fontWeight: 600 };

/**
 * Le choix du créneau : une rangée de jours (ceux de l'horizon de commande qui
 * ont encore un créneau), puis tous les créneaux du jour choisi. Un seul jour
 * possible → pas de puces, juste son intitulé.
 */
function SlotPicker({
  days,
  dayKey,
  onDay,
  slots,
  value,
  cuisine,
  onPick,
}: {
  days: { dateKey: string; label: string }[];
  dayKey: string | null;
  onDay: (dateKey: string) => void;
  slots: PickupSlot[];
  value: PickupSlot | null;
  cuisine?: string | null;
  onPick: (s: PickupSlot) => void;
}) {
  if (!days.length) {
    return <p style={{ margin: 0, fontFamily: "var(--font-text)", fontSize: 14.5, color: "var(--text-muted)" }}>Aucun créneau disponible pour l&apos;instant. Reviens un peu plus tard !</p>;
  }
  const allFull = slots.length > 0 && slots.every((s) => s.full);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      {days.length === 1 ? (
        <div style={dayHeading}>{days[0].label}</div>
      ) : (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {days.map((d) => {
            const sel = d.dateKey === dayKey;
            return (
              <button key={d.dateKey} onClick={() => onDay(d.dateKey)} style={slotChip(sel, false, false)} aria-pressed={sel}>
                {d.label}
              </button>
            );
          })}
        </div>
      )}
      {allFull && <p style={{ margin: 0, fontFamily: "var(--font-text)", fontSize: 14, color: "var(--text-muted)" }}>Complet ce jour-là — essaie un autre jour.</p>}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        {slots.map((s) => {
          const sel = !!value && value.dateKey === s.dateKey && value.mins === s.mins;
          const low = !s.full && s.remaining <= 2;
          return (
            <button key={s.dateKey + s.mins} disabled={s.full} onClick={() => onPick(s)} style={slotChip(sel, s.full, low)} title={s.full ? "Complet" : vocab(cuisine).capacityTooltip(s.remaining)}>
              {s.t}
              {low && !sel && <span style={{ width: 6, height: 6, borderRadius: "50%", background: "var(--amber-400)" }} />}
            </button>
          );
        })}
      </div>
    </div>
  );
}

const Row = ({ label, value }: { label: string; value: string }) => (
  <div style={{ display: "flex", justifyContent: "space-between", gap: 12, fontFamily: "var(--font-text)", fontSize: 14.5 }}>
    <span style={{ color: "var(--text-muted)", whiteSpace: "nowrap" }}>{label}</span>
    <span style={{ color: "var(--text-body)", fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>{value}</span>
  </div>
);

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div style={{ background: "var(--surface-card)", border: "1px solid var(--border-hair)", borderRadius: "var(--radius-md)", boxShadow: "var(--shadow-sm)", padding: "clamp(18px,3vw,26px)" }}>
      <h2 style={{ margin: "0 0 16px", fontFamily: "var(--font-display)", textTransform: "uppercase", letterSpacing: "0.03em", fontSize: 19, color: "var(--ink-900)" }}>{title}</h2>
      {children}
    </div>
  );
}

export function CommandeClient({
  config,
  slug,
  bookedRows,
  menu,
}: {
  config: PizzeriaConfig;
  slug: string;
  bookedRows: { date: string; mins: number; pizzas: number }[];
  menu: MenuItem[];
}) {
  const cart = useCart();
  const [step, setStep] = React.useState(0);
  const [mode, setMode] = React.useState<OrderMode>("emporter");
  const [slot, setSlot] = React.useState<PickupSlot | null>(null);
  const [form, setForm] = React.useState({ firstName: "", lastName: "", phone: "", email: "", address: "", notes: "" });
  // Soft opt-in pré-coché : le client commande déjà chez cette pizzeria.
  const [marketingConsent, setMarketingConsent] = React.useState(true);
  const [prefilled, setPrefilled] = React.useState(false);
  const onlineAvailable = config.onlinePayment === true;
  const [payMethod, setPayMethod] = React.useState<"online" | "onsite">(onlineAvailable ? "online" : "onsite");
  const [pending, setPending] = React.useState(false);
  const [err, setErr] = React.useState<string | null>(null);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));

  // Coordonnées mémorisées lors d'une commande précédente (même sur une autre
  // pizzeria du domaine) : préremplies au montage, la note reste vierge.
  React.useEffect(() => {
    const saved = loadCustomerPrefill();
    if (!saved) return;
    setForm((f) => ({ ...f, firstName: saved.firstName, lastName: saved.lastName, phone: saved.phone, email: saved.email, address: saved.address }));
    setPrefilled(true);
  }, []);

  const booked: BookedLookup = React.useCallback(
    (dateKey, mins) => bookedRows.filter((b) => b.date === dateKey && b.mins === mins).reduce((s, b) => s + b.pizzas, 0),
    [bookedRows],
  );
  // Les jours ouverts de l'horizon de commande, chacun avec tous ses créneaux
  // (un jour qui n'en a plus — aujourd'hui après la fermeture — disparaît),
  // puis le jour choisi : le premier qui a encore une place, sauf choix du client.
  const days = React.useMemo(() => {
    const now = new Date();
    return pickupDays(config, now)
      .map((d) => ({ ...d, slots: pickupSlots(config, cart.count || 1, booked, Infinity, now, { dateKey: d.dateKey }) }))
      .filter((d) => d.slots.length);
  }, [config, cart.count, booked]);
  const [dayKey, setDayKey] = React.useState<string | null>(null);
  const day = days.find((d) => d.dateKey === dayKey) || days.find((d) => d.slots.some((s) => !s.full)) || days[0] || null;
  const slots = React.useMemo(() => (day ? day.slots : []), [day]);

  React.useEffect(() => {
    if (!slots.length) {
      setSlot(null);
      return;
    }
    setSlot((prev) => (prev && slots.some((s) => s.dateKey === prev.dateKey && s.mins === prev.mins && !s.full) ? prev : slots.find((s) => !s.full) || null));
  }, [slots]);

  const slotLabel = slot ? `${slot.dayLabel} à ${slot.t}` : "—";
  const fees = mode === "livraison" ? config.deliveryFee || 0 : 0;
  const total = cart.subtotal + fees;
  const canStep1 = cart.items.length > 0;
  const fieldErrors: Partial<Record<ContactField, string>> = {};
  if (!form.firstName.trim()) fieldErrors.firstName = "Indique ton prénom.";
  if (!form.lastName.trim()) fieldErrors.lastName = "Indique ton nom.";
  if (!form.phone.trim()) fieldErrors.phone = "Indique ton téléphone.";
  if (!form.email.trim()) fieldErrors.email = "Indique ton email pour recevoir le reçu.";
  else if (!EMAIL_RE.test(form.email.trim())) fieldErrors.email = "Cet email n'a pas l'air valide (ex. toi@email.fr).";
  if (mode === "livraison" && !form.address.trim()) fieldErrors.address = "Indique ton adresse de livraison.";
  const canStep2 = !!slot && !CONTACT_FIELDS.some((k) => fieldErrors[k]);
  // Une erreur s'affiche quand on quitte le champ, ou partout dès qu'on tente
  // de continuer : le bouton reste grisé mais cliquable pour dire ce qui manque.
  const [touched, setTouched] = React.useState<Partial<Record<ContactField, boolean>>>({});
  const [showErrors, setShowErrors] = React.useState(false);
  const errorOf = (k: ContactField) => (showErrors || touched[k] ? fieldErrors[k] : undefined);
  const touch = (k: ContactField) => () => setTouched((t) => ({ ...t, [k]: true }));
  const revealErrors = () => {
    setShowErrors(true);
    const first = CONTACT_FIELDS.find((k) => fieldErrors[k]);
    const el = first ? document.getElementById(`cmd-${first}`) : null;
    // Centré plutôt que collé en haut : la barre de la vitrine masquerait l'intitulé.
    el?.scrollIntoView({ block: "center", behavior: "smooth" });
    el?.focus({ preventScroll: true });
  };

  const next = () => {
    const nextStep = Math.min(step + 1, 3);
    if (step === 0) {
      posthog.capture("checkout_started", {
        item_count: cart.items.length,
        subtotal: cart.subtotal,
        pizzeria_slug: slug,
        prefill_used: prefilled,
      });
    }
    setStep(nextStep);
  };
  const back = () => setStep((s) => Math.max(s - 1, 0));

  const payOnline = onlineAvailable && payMethod === "online";

  const confirm = async () => {
    setPending(true);
    setErr(null);
    // Mémorisé AVANT l'appel : les coordonnées survivent même si le paiement
    // échoue ou si la redirection Stancer interrompt la page.
    saveCustomerPrefill({
      firstName: form.firstName.trim(),
      lastName: form.lastName.trim(),
      phone: form.phone.trim(),
      email: form.email.trim(),
      address: form.address.trim(),
    });
    const res = await createOrder({
      slug,
      // Suppléments : ids uniquement — noms et prix revalidés côté serveur.
      items: cart.items.map((it) => ({
        id: it.id,
        name: it.name,
        qty: it.qty,
        type: it.type,
        size: it.size,
        supplements: (it.supplements ?? []).map((s) => s.id),
        upsell: it.upsell || undefined,
      })),
      mode,
      slotDateKey: slot ? slot.dateKey : null,
      slotMins: slot ? slot.mins : null,
      firstName: form.firstName,
      lastName: form.lastName,
      phone: form.phone,
      email: form.email,
      address: form.address,
      notes: form.notes,
      marketingConsent,
      payOnline,
      posthogDistinctId: posthog.get_distinct_id(),
    });
    if (res.ok) {
      cart.clear();
      if (res.redirectUrl) {
        // Redirection vers la page de paiement hébergée Stancer.
        window.location.href = res.redirectUrl;
        return;
      }
      posthog.capture("checkout_completed", {
        order_ref: res.ref,
        mode,
        pay_method: payMethod,
        total,
        pizzeria_slug: slug,
        marketing_consent: marketingConsent,
      });
      setPending(false);
      setStep(3);
    } else {
      setPending(false);
      setErr(res.error);
    }
  };

  const availableModes = ([
    ["emporter", "À emporter", "Prête au créneau choisi"],
    ["livraison", "Livraison", `+${fmtPrice(config.deliveryFee || 0)} · sous ${config.deliveryRadius || 3} km`],
  ] as [OrderMode, string, string][]).filter(([v]) => config.modes?.[v as "emporter" | "livraison"] !== false);

  return (
    <>
      <TopBar config={config} slug={slug} active={null} />
      <main style={{ maxWidth: 1120, margin: "0 auto", padding: "clamp(32px,5vw,56px) 20px clamp(56px,8vw,88px)" }}>
        <Link href={`/${slug}#carte`} style={{ display: "inline-flex", alignItems: "center", gap: 7, color: "var(--text-muted)", textDecoration: "none", fontFamily: "var(--font-text)", fontSize: 14.5, marginBottom: 18 }}>
          <ArrowLeft size={16} /> Continuer mes achats
        </Link>

        {step === 3 ? (
          <div style={{ maxWidth: 560, margin: "0 auto", textAlign: "center", padding: "clamp(24px,4vw,48px) 0" }}>
            <div style={{ width: 76, height: 76, margin: "0 auto 20px", borderRadius: "var(--radius-pill)", background: "var(--basil-50)", color: "var(--basil-500)", display: "flex", alignItems: "center", justifyContent: "center" }}>
              <Check size={38} />
            </div>
            <h1 style={{ margin: "0 0 12px", fontFamily: "var(--font-display)", fontWeight: 700, textTransform: "uppercase", fontSize: "clamp(30px,4vw,46px)", color: "var(--ink-900)", lineHeight: 1.02 }}>
              {vocab(config.cuisine).thanks} {form.firstName} !
            </h1>
            <p style={{ margin: "0 auto 8px", maxWidth: 420, fontFamily: "var(--font-text)", fontSize: 17, lineHeight: 1.6, color: "var(--text-body)" }}>
              Ta commande est {vocab(config.cuisine).atStation}. {mode === "livraison" ? "On arrive chez toi" : "Tu peux venir la chercher"} — <strong>{slotLabel.toLowerCase()}</strong>.
            </p>
            <p style={{ margin: "0 auto 28px", maxWidth: 420, fontFamily: "var(--font-text)", fontSize: 14.5, color: "var(--text-muted)" }}>
              On t&apos;a envoyé le reçu à {form.email}. À tout de suite ! {vocab(config.cuisine).emoji}
            </p>
            <Link href={`/${slug}`} style={{ textDecoration: "none" }}>
              <Button variant="primary" size="lg">
                Retour à la carte
              </Button>
            </Link>
          </div>
        ) : (
          <>
            <h1 style={{ margin: "0 0 22px", fontFamily: "var(--font-display)", fontWeight: 700, textTransform: "uppercase", fontSize: "clamp(28px,3.6vw,46px)", color: "var(--ink-900)", lineHeight: 1 }}>
              Ta commande
            </h1>
            <Stepper step={step} />
            <div className="cmd-grid" style={{ display: "grid", gridTemplateColumns: "minmax(0,1.6fr) minmax(0,1fr)", gap: "clamp(24px,4vw,44px)", alignItems: "start" }}>
              <div>
                {step === 0 &&
                  (cart.items.length === 0 ? (
                    <div style={{ background: "var(--surface-card)", border: "1px solid var(--border-hair)", borderRadius: "var(--radius-md)", padding: "56px 24px", textAlign: "center", color: "var(--text-muted)" }}>
                      {/* Le preflight Tailwind met les svg en display:block : sans inline-block, l'icône ignore le text-align:center */}
                      <ShoppingBag size={36} style={{ display: "inline-block" }} />
                      <p style={{ margin: "14px 0 18px", fontFamily: "var(--font-text)", fontSize: 16 }}>Ton panier est vide. {vocab(config.cuisine).cartEmpty}</p>
                      <Link href={`/${slug}#carte`} style={{ textDecoration: "none" }}>
                        <Button variant="primary">Voir la carte</Button>
                      </Link>
                    </div>
                  ) : (
                    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                      {cart.items.map((it) => (
                        <div key={cartKey(it)} style={{ display: "flex", gap: 14, alignItems: "center", background: "var(--surface-card)", border: "1px solid var(--border-hair)", borderRadius: "var(--radius-md)", boxShadow: "var(--shadow-sm)", padding: 14 }}>
                          {it.image ? (
                            <img src={it.image} alt={it.name} style={{ width: 64, height: 64, borderRadius: "var(--radius-sm)", flex: "none", objectFit: "cover" }} />
                          ) : (
                            <div style={{ width: 64, height: 64, borderRadius: "var(--radius-sm)", flex: "none", background: "radial-gradient(circle at 38% 32%, var(--amber-400), var(--tomato-600))" }} />
                          )}
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ fontFamily: "var(--font-display)", fontWeight: 600, textTransform: "uppercase", fontSize: 18, color: "var(--ink-900)" }}>{it.name}</div>
                            {it.size && (
                              <div style={{ margin: "2px 0 0", fontFamily: "var(--font-text)", fontSize: 13, color: "var(--text-muted)" }}>{it.size}</div>
                            )}
                            {(it.supplements ?? []).map((s) => (
                              <div key={s.id} style={{ margin: "2px 0 0", fontFamily: "var(--font-text)", fontSize: 13, color: "var(--text-muted)" }}>
                                + {s.name} · {fmtPrice(s.price)}
                              </div>
                            ))}
                            {it.ingredients && (
                              <p style={{ margin: "2px 0 0", fontFamily: "var(--font-text)", fontSize: 13, color: "var(--text-muted)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: 320 }}>{it.ingredients}</p>
                            )}
                          </div>
                          <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 8 }}>
                            <PriceTag amount={cartUnitPrice(it) * it.qty} size="md" />
                            <QuantityStepper value={it.qty} min={1} size="sm" onChange={(n) => cart.setQty(cartKey(it), n)} />
                          </div>
                          <IconButton variant="ghost" label="Retirer" onClick={() => cart.remove(cartKey(it))}>
                            <Trash2 size={18} />
                          </IconButton>
                        </div>
                      ))}
                      <CheckoutUpsell menu={menu} slug={slug} timezone={config.timezone} />
                    </div>
                  ))}

                {step === 1 && (
                  <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
                    <Block title="Comment tu récupères ?">
                      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))", gap: 10 }}>
                        {availableModes.map(([v, t, s]) => (
                          <label
                            key={v}
                            onClick={() => setMode(v)}
                            style={{
                              cursor: "pointer",
                              border: `1.5px solid ${mode === v ? "var(--ink-900)" : "var(--border-hair)"}`,
                              background: mode === v ? "var(--cream-50)" : "var(--surface-card)",
                              borderRadius: "var(--radius-md)",
                              padding: "14px 16px",
                              display: "flex",
                              flexDirection: "column",
                              gap: 3,
                            }}
                          >
                            <span style={{ fontFamily: "var(--font-display)", textTransform: "uppercase", fontWeight: 600, fontSize: 16, color: "var(--ink-900)" }}>{t}</span>
                            <span style={{ fontFamily: "var(--font-text)", fontSize: 13, color: "var(--text-muted)" }}>{s}</span>
                          </label>
                        ))}
                      </div>
                      <div style={{ marginTop: 18 }}>
                        <div style={{ fontFamily: "var(--font-text)", fontSize: 13, fontWeight: 600, color: "var(--ink-800)", marginBottom: 10 }}>Choisis ton créneau</div>
                        <SlotPicker days={days} dayKey={day?.dateKey ?? null} onDay={setDayKey} slots={slots} value={slot} cuisine={config.cuisine} onPick={setSlot} />
                      </div>
                    </Block>
                    <Block title="Tes coordonnées">
                      <p style={{ margin: "-6px 0 14px", fontFamily: "var(--font-text)", fontSize: 13, color: "var(--text-muted)" }}>
                        Les champs marqués d&apos;un <span style={{ color: "var(--tomato-600)" }}>*</span> sont obligatoires.
                      </p>
                      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(200px,1fr))", gap: 14 }}>
                        <Input id="cmd-firstName" label="Prénom" required autoComplete="given-name" placeholder="Giulia" value={form.firstName} onChange={set("firstName")} onBlur={touch("firstName")} error={errorOf("firstName")} />
                        <Input id="cmd-lastName" label="Nom" required autoComplete="family-name" placeholder="Rossi" value={form.lastName} onChange={set("lastName")} onBlur={touch("lastName")} error={errorOf("lastName")} />
                      </div>
                      <div style={{ marginTop: 14, display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(200px,1fr))", gap: 14 }}>
                        <Input id="cmd-phone" label="Téléphone" type="tel" required autoComplete="tel" placeholder="06 12 34 56 78" value={form.phone} onChange={set("phone")} onBlur={touch("phone")} error={errorOf("phone")} />
                        <Input id="cmd-email" label="Email" type="email" required autoComplete="email" placeholder="toi@email.fr" hint="On t'enverra le reçu ici" value={form.email} onChange={set("email")} onBlur={touch("email")} error={errorOf("email")} />
                      </div>
                      {mode === "livraison" && (
                        <div style={{ marginTop: 14 }}>
                          <Input id="cmd-address" label="Adresse de livraison" required autoComplete="street-address" placeholder="12 rue des Oliviers, Aix" value={form.address} onChange={set("address")} onBlur={touch("address")} error={errorOf("address")} />
                        </div>
                      )}
                      <div style={{ marginTop: 14 }}>
                        <Input label="Note pour la cuisine (optionnel)" placeholder="Bien cuite, sans oignon, allergie aux noix…" value={form.notes} onChange={set("notes")} />
                      </div>
                      <div style={{ marginTop: 16 }}>
                        <Checkbox
                          checked={marketingConsent}
                          onChange={(e) => setMarketingConsent(e.target.checked)}
                          label={`Je veux bien recevoir les offres de ${config.name}`}
                        />
                      </div>
                    </Block>
                  </div>
                )}

                {step === 2 && (
                  <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
                    <Block title="Paiement">
                      {onlineAvailable ? (
                        <>
                          <div style={{ display: "flex", gap: 10, marginBottom: 16, color: "var(--text-muted)", alignItems: "center", fontFamily: "var(--font-text)", fontSize: 13.5 }}>
                            <Lock size={15} /> Paiement sécurisé
                          </div>
                          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(180px,1fr))", gap: 10 }}>
                            {([
                              ["online", "Payer en ligne", "Carte bancaire · sécurisé"],
                              ["onsite", "Payer sur place", mode === "livraison" ? "À la livraison" : "À l'enlèvement"],
                            ] as ["online" | "onsite", string, string][]).map(([v, t, s]) => (
                              <label
                                key={v}
                                onClick={() => setPayMethod(v)}
                                style={{
                                  cursor: "pointer",
                                  border: `1.5px solid ${payMethod === v ? "var(--ink-900)" : "var(--border-hair)"}`,
                                  background: payMethod === v ? "var(--cream-50)" : "var(--surface-card)",
                                  borderRadius: "var(--radius-md)",
                                  padding: "14px 16px",
                                  display: "flex",
                                  flexDirection: "column",
                                  gap: 3,
                                }}
                              >
                                <span style={{ fontFamily: "var(--font-display)", textTransform: "uppercase", fontWeight: 600, fontSize: 16, color: "var(--ink-900)" }}>{t}</span>
                                <span style={{ fontFamily: "var(--font-text)", fontSize: 13, color: "var(--text-muted)" }}>{s}</span>
                              </label>
                            ))}
                          </div>
                        </>
                      ) : (
                        <p style={{ margin: 0, fontFamily: "var(--font-text)", fontSize: 15, lineHeight: 1.6, color: "var(--text-body)" }}>
                          Tu régleras ta commande sur place, {mode === "livraison" ? "à la livraison" : "à l'enlèvement"}.
                        </p>
                      )}
                    </Block>
                    <Block title="Tu commandes pour">
                      <p style={{ margin: 0, fontFamily: "var(--font-text)", fontSize: 15, lineHeight: 1.7, color: "var(--text-body)" }}>
                        <strong style={{ color: "var(--ink-900)" }}>{`${form.firstName} ${form.lastName}`.trim() || "—"}</strong> · {form.phone || "—"}
                        <br />
                        {mode === "livraison" ? `Livraison · ${form.address || "—"}` : "À emporter"} · {slotLabel}
                      </p>
                    </Block>
                  </div>
                )}

                {err && <p style={{ margin: "14px 0 0", color: "var(--tomato-600)", fontFamily: "var(--font-text)", fontSize: 14 }}>{err}</p>}

                <div style={{ display: "flex", justifyContent: "space-between", gap: 12, marginTop: 24, flexWrap: "wrap" }}>
                  {step > 0 ? (
                    <Button variant="outline" onClick={back} iconLeft={<ArrowLeft size={16} />}>
                      Retour
                    </Button>
                  ) : (
                    <span />
                  )}
                  {step === 0 && (
                    <Button variant="primary" size="lg" disabled={!canStep1} onClick={next} iconRight={<ArrowRight size={18} />}>
                      Continuer
                    </Button>
                  )}
                  {step === 1 && (
                    <Button variant="primary" size="lg" aria-disabled={!canStep2} onClick={canStep2 ? next : revealErrors} style={canStep2 ? undefined : { opacity: 0.45 }} iconRight={<ArrowRight size={18} />}>
                      Aller au paiement
                    </Button>
                  )}
                  {step === 2 && (
                    <Button variant="primary" size="lg" disabled={pending} onClick={confirm} iconRight={<Check size={18} />}>
                      {pending ? "Un instant…" : payOnline ? `Payer ${fmtPrice(total)}` : "Confirmer la commande"}
                    </Button>
                  )}
                </div>
              </div>

              <aside style={{ background: "var(--surface-card)", border: "1px solid var(--border-hair)", borderRadius: "var(--radius-md)", boxShadow: "var(--shadow-sm)", padding: 22, position: "sticky", top: 86 }}>
                <h3 style={{ margin: "0 0 14px", fontFamily: "var(--font-display)", textTransform: "uppercase", letterSpacing: "0.03em", fontSize: 18, color: "var(--ink-900)" }}>Récapitulatif</h3>
                <div style={{ display: "flex", flexDirection: "column", gap: 10, marginBottom: 14 }}>
                  {cart.items.map((it) => (
                    <div key={cartKey(it)} style={{ display: "flex", justifyContent: "space-between", gap: 10, fontFamily: "var(--font-text)", fontSize: 14.5 }}>
                      <span style={{ color: "var(--text-body)" }}>
                        <strong style={{ color: "var(--ink-900)" }}>{it.qty}×</strong> {it.name}
                        {it.size ? ` (${it.size})` : ""}
                        {(it.supplements ?? []).map((s) => (
                          <span key={s.id} style={{ display: "block", fontSize: 13, color: "var(--text-muted)" }}>+ {s.name}</span>
                        ))}
                      </span>
                      <span style={{ color: "var(--text-body)", fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>{fmtPrice(cartUnitPrice(it) * it.qty)}</span>
                    </div>
                  ))}
                </div>
                <div style={{ borderTop: "1px solid var(--border-hair)", paddingTop: 12, display: "flex", flexDirection: "column", gap: 10 }}>
                  <Row label="Sous-total" value={fmtPrice(cart.subtotal)} />
                  {fees > 0 && <Row label="Frais de livraison" value={fmtPrice(fees)} />}
                </div>
                <div style={{ borderTop: "1px solid var(--border-hair)", marginTop: 12, paddingTop: 14, display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
                  <span style={{ fontFamily: "var(--font-display)", textTransform: "uppercase", fontSize: 16, color: "var(--ink-900)" }}>Total</span>
                  <PriceTag amount={total} size="lg" />
                </div>
                <p style={{ margin: "6px 0 0", textAlign: "right", fontFamily: "var(--font-text)", fontSize: 12, color: "var(--text-subtle)" }}>{priceNotice(config)}</p>
              </aside>
            </div>
          </>
        )}
      </main>
      {/* minmax(0,1fr) et non 1fr : le minimum implicite `auto` d'1fr empêche la colonne
          de rétrécir sous la largeur intrinsèque des lignes du panier (description nowrap…),
          ce qui faisait déborder toute la page sur mobile. */}
      <style>{`@media (max-width: 760px){ .cmd-grid{ grid-template-columns: minmax(0,1fr) !important; } .cmd-grid aside{ position: static !important; } }`}</style>
    </>
  );
}
