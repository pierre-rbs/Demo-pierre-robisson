"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { Bike, ShoppingBag, Utensils, Bell, BellOff } from "lucide-react";
import { Button } from "../ui";
import { fmtPrice, minToLabel } from "@/lib/forneria/format";
import { advanceOrder } from "@/lib/forneria/actions/orders";
import { setRoundStatus } from "@/lib/forneria/actions/salle";
import { kitchenCardsOf, ticketOfOrder, type KitchenCard } from "@/lib/forneria/salle/rounds";
import type { Order, OrderStatus, RoomTicket } from "@/lib/forneria/types";

/**
 * Écran cuisine (KDS) — vue plein écran, gros format, pensée pour un écran posé
 * en cuisine. Trois colonnes (à accepter / en préparation / prêtes) ; chaque
 * carte avance d'un statut au tap. Rafraîchissement auto toutes les 15s.
 *
 * UNE TABLE FAIT UNE CARTE PAR ENVOI. Les boissons partent, puis les plats,
 * puis les desserts : trois moments, trois cartes qui vivent leur vie, sinon la
 * suite ferait redescendre les entrées déjà servies dans « en préparation ».
 * Le geste, lui, est le même partout — « Prête » puis, selon le canal,
 * « Remettre » au comptoir ou « Servir » à table.
 *
 * Alerte nouvelle commande : entre deux rafraîchissements, toute commande qui
 * apparaît déclenche un bip (Web Audio, activable) et fait flasher sa carte —
 * indispensable pour ne pas rater une commande en plein coup de feu.
 */

const COLUMNS: { status: OrderStatus; title: string; accent: string }[] = [
  { status: "nouvelle", title: "À accepter", accent: "var(--tomato-500)" },
  { status: "en-cours", title: "En préparation", accent: "var(--amber-500)" },
  { status: "prete", title: "Prêtes", accent: "var(--basil-500)" },
];

const MODE_ICON: Record<string, React.ReactNode> = {
  emporter: <ShoppingBag size={15} />,
  livraison: <Bike size={15} />,
  salle: <Utensils size={15} />,
};

/** On sert une table, on remet un sac : le même geste, le mot du canal. */
const actionLabel = (status: OrderStatus, mode: string, toConfirm = false) =>
  status === "nouvelle" ? (toConfirm ? "Confirmer" : "Accepter") : status === "en-cours" ? "Prête" : status === "prete" ? (mode === "salle" ? "Servir" : "Remettre") : "OK";
const FLASH_MS = 8000;
const SOUND_KEY = "forneria-kds-sound";

function OrderCard({ card, accent, flashing, busy, onAdvance }: { card: KitchenCard; accent: string; flashing: boolean; busy: boolean; onAdvance: (c: KitchenCard) => void }) {
  const order = card.order;
  return (
    <div
      style={{
        background: "var(--surface-card)",
        border: "1px solid var(--border-hair)",
        borderLeft: `5px solid ${accent}`,
        borderRadius: "var(--radius-md)",
        padding: 16,
        display: "flex",
        flexDirection: "column",
        gap: 10,
        boxShadow: "var(--shadow-sm)",
        animation: flashing ? "kds-flash 1s ease-in-out infinite" : undefined,
      }}
    >
      <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 10 }}>
        <span style={{ fontFamily: "var(--font-display)", fontWeight: 700, fontSize: 26, color: "var(--ink-900)" }}>
          {order.public_ref}
          {card.roundLabel && <span style={{ fontSize: 17, color: accent }}> · {card.roundLabel}</span>}
        </span>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 5, fontFamily: "var(--font-text)", fontSize: 14, fontWeight: 700, color: "var(--text-muted)" }}>
          {MODE_ICON[order.mode]} {order.slot_mins != null ? minToLabel(order.slot_mins) : "—"}
        </span>
      </div>
      <div style={{ fontFamily: "var(--font-text)", fontSize: 15, fontWeight: 700, color: "var(--ink-900)" }}>
        {order.client_name}
        {order.payment_status === "paid" && (
          <span style={{ marginLeft: 8, fontSize: 12, fontWeight: 700, color: "var(--basil-600)" }}>· payé</span>
        )}
        {card.status === "nouvelle" && order.to_confirm && (
          <span style={{ marginLeft: 8, padding: "2px 8px", borderRadius: "var(--radius-pill)", background: "var(--amber-100)", color: "var(--amber-500)", fontSize: 12, fontWeight: 700 }}>À confirmer</span>
        )}
      </div>
      <ul style={{ margin: 0, padding: 0, listStyle: "none", display: "flex", flexDirection: "column", gap: 4 }}>
        {card.items.map((it, i) => (
          <li key={i} style={{ fontFamily: "var(--font-text)", fontSize: 17, color: "var(--ink-800)", lineHeight: 1.3 }}>
            <strong style={{ color: accent }}>{it.qty}×</strong> {it.name}
            {it.size ? ` (${it.size})` : ""}
            {(it.supplements ?? []).map((s, j) => (
              <span key={j} style={{ display: "block", paddingLeft: 22, fontSize: 14.5, fontWeight: 700, color: accent }}>
                + {s.name}
              </span>
            ))}
            {/* La consigne se lit sous son article et se voit de loin : c'est
                elle qu'on rate en coup de feu, et celle qui fait revenir une
                assiette en cuisine. */}
            {it.note && (
              <span style={{ display: "block", marginTop: 3, marginLeft: 22, padding: "2px 9px", borderRadius: "var(--radius-pill)", background: "var(--tomato-500)", color: "#fff", fontSize: 14, fontWeight: 700, textTransform: "uppercase", letterSpacing: ".02em" }}>
                {it.note}
              </span>
            )}
          </li>
        ))}
      </ul>
      {order.notes && (
        <div style={{ fontFamily: "var(--font-text)", fontSize: 13.5, fontStyle: "italic", color: "var(--text-muted)" }}>“{order.notes}”</div>
      )}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: 4 }}>
        <span style={{ fontFamily: "var(--font-display)", fontSize: 16, color: "var(--ink-700)", fontVariantNumeric: "tabular-nums" }}>{fmtPrice(card.totalCents / 100)}</span>
        <Button size="sm" variant={card.status === "prete" ? "olive" : "primary"} loading={busy} onClick={() => onAdvance(card)}>
          {actionLabel(card.status, order.mode, order.to_confirm)}
        </Button>
      </div>
    </div>
  );
}

export function KdsClient({ orders, roomTickets = [] }: { orders: Order[]; roomTickets?: RoomTicket[] }) {
  const router = useRouter();
  const [soundOn, setSoundOn] = React.useState(false);
  const [flashing, setFlashing] = React.useState<Set<string>>(new Set());

  const seenRef = React.useRef<Set<string> | null>(null);
  const audioCtxRef = React.useRef<AudioContext | null>(null);

  // Une commande de salle s'éclate en une carte par envoi ; les autres restent
  // ce qu'elles sont. Un envoi servi disparaît, comme une commande remise.
  const active = React.useMemo(
    () =>
      orders
        .filter((o) => o.status !== "annulee")
        .flatMap((o) => kitchenCardsOf(o, ticketOfOrder(o.id, roomTickets)))
        .filter((c) => c.status !== "remise" && c.status !== "annulee"),
    [orders, roomTickets],
  );

  // Bip d'alerte : double note courte via Web Audio (aucun fichier asset requis).
  const beep = React.useCallback(() => {
    const ctx = audioCtxRef.current;
    if (!ctx) return;
    const tone = (at: number) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.connect(g);
      g.connect(ctx.destination);
      o.type = "sine";
      o.frequency.value = 880;
      g.gain.setValueAtTime(0.0001, ctx.currentTime + at);
      g.gain.exponentialRampToValueAtTime(0.35, ctx.currentTime + at + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + at + 0.22);
      o.start(ctx.currentTime + at);
      o.stop(ctx.currentTime + at + 0.24);
    };
    tone(0);
    tone(0.28);
  }, []);

  // Préférence son persistée. L'AudioContext ne peut s'initialiser que sur un
  // geste utilisateur (politique navigateur) : on l'arme via le bouton.
  React.useEffect(() => {
    if (typeof window !== "undefined" && window.localStorage.getItem(SOUND_KEY) === "on") {
      setSoundOn(true);
    }
  }, []);

  const toggleSound = () => {
    const next = !soundOn;
    setSoundOn(next);
    if (typeof window !== "undefined") window.localStorage.setItem(SOUND_KEY, next ? "on" : "off");
    if (next) {
      try {
        const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!audioCtxRef.current) audioCtxRef.current = new Ctx();
        void audioCtxRef.current.resume();
        beep(); // confirmation audible que le son est armé
      } catch {
        /* ignore */
      }
    }
  };

  // Détection des nouvelles commandes à chaque rafraîchissement.
  React.useEffect(() => {
    const currentIds = active.map((c) => c.key);
    const current = new Set(currentIds);

    // Premier rendu : on mémorise sans alerter (sinon tout l'historique sonne).
    if (seenRef.current === null) {
      seenRef.current = current;
      return;
    }

    const fresh = currentIds.filter((id) => !seenRef.current!.has(id));
    seenRef.current = current;
    if (fresh.length === 0) return;

    if (soundOn) beep();
    setFlashing((prev) => new Set([...prev, ...fresh]));
    const timer = setTimeout(() => {
      setFlashing((prev) => {
        const n = new Set(prev);
        fresh.forEach((id) => n.delete(id));
        return n;
      });
    }, FLASH_MS);
    return () => clearTimeout(timer);
  }, [active, soundOn, beep]);

  // Rafraîchissement auto.
  React.useEffect(() => {
    const id = setInterval(() => router.refresh(), 15000);
    return () => clearInterval(id);
  }, [router]);

  // Anti double-tap : la carte reste verrouillée (balayage animé) jusqu'à ce
  // que le refresh livre le nouveau statut, pas seulement la fin de l'action.
  const [busy, setBusy] = React.useState<Record<string, OrderStatus>>({});
  React.useEffect(() => {
    setBusy((p) => {
      if (!Object.keys(p).length) return p;
      const n = { ...p };
      let changed = false;
      const byKey = new Map(active.map((c) => [c.key, c]));
      Object.keys(n).forEach((key) => {
        const c = byKey.get(key);
        if (!c || c.status !== n[key]) {
          delete n[key];
          changed = true;
        }
      });
      return changed ? n : p;
    });
  }, [active]);

  // Un envoi n'avance pas comme une commande : c'est le rang d'envoi qui bouge,
  // sur les lignes du ticket de salle, et la commande en déduit son statut.
  const advance = async (card: KitchenCard) => {
    if (busy[card.key]) return;
    setBusy((p) => ({ ...p, [card.key]: card.status }));
    const unlock = () =>
      setBusy((p) => {
        const n = { ...p };
        delete n[card.key];
        return n;
      });
    try {
      const ticket = ticketOfOrder(card.order.id, roomTickets);
      const res =
        card.sendNo != null && ticket
          ? await setRoundStatus(ticket.id, card.sendNo, card.status === "prete" ? "servie" : "prete")
          : await advanceOrder(card.order.id, card.status);
      if (!res.ok) return unlock();
      router.refresh();
    } catch {
      unlock();
    }
  };

  return (
    <div style={{ minHeight: "100vh", background: "var(--cream-100)", padding: "20px 24px" }}>
      <style>{`@keyframes kds-flash {
        0%, 100% { box-shadow: var(--shadow-sm); }
        50% { box-shadow: 0 0 0 3px var(--tomato-400), 0 8px 24px rgba(214,69,40,0.35); }
      }`}</style>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16, flexWrap: "wrap", gap: 10 }}>
        <h1 style={{ margin: 0, fontFamily: "var(--font-display)", textTransform: "uppercase", fontSize: 26, color: "var(--ink-900)" }}>Écran cuisine</h1>
        <div style={{ display: "flex", alignItems: "center", gap: 16, flexWrap: "wrap" }}>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 8, fontFamily: "var(--font-text)", fontSize: 13.5, color: "var(--text-muted)" }}>
            <span style={{ width: 8, height: 8, borderRadius: "50%", background: "var(--basil-500)" }} /> En direct · {active.length} en cours
          </span>
          <Button size="sm" variant={soundOn ? "olive" : "outline"} onClick={toggleSound} iconLeft={soundOn ? <Bell size={15} /> : <BellOff size={15} />}>
            {soundOn ? "Son activé" : "Activer le son"}
          </Button>
        </div>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: 16, alignItems: "start" }}>
        {COLUMNS.map((col) => {
          const list = active.filter((c) => c.status === col.status);
          return (
            <div key={col.status} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "0 2px" }}>
                <span style={{ width: 10, height: 10, borderRadius: "50%", background: col.accent }} />
                <h2 style={{ margin: 0, fontFamily: "var(--font-display)", textTransform: "uppercase", fontSize: 17, color: "var(--ink-900)" }}>{col.title}</h2>
                <span style={{ fontFamily: "var(--font-text)", fontSize: 14, fontWeight: 700, color: "var(--text-muted)" }}>{list.length}</span>
              </div>
              {list.length === 0 && (
                <div style={{ fontFamily: "var(--font-text)", fontSize: 13.5, color: "var(--text-subtle)", padding: "12px 2px" }}>Rien ici.</div>
              )}
              {list.map((c) => (
                <OrderCard key={c.key} card={c} accent={col.accent} flashing={flashing.has(c.key)} busy={!!busy[c.key]} onAdvance={advance} />
              ))}
            </div>
          );
        })}
      </div>
    </div>
  );
}
