"use client";
/**
 * Forneria — les appels du standard : tuiles, rappels à faire, liste par
 * jour, et la fiche d'un appel (transcription). Un appel non vu se marque vu
 * à l'ouverture ; un appel qui vient de se terminer sonne comme une commande.
 */
import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { AlertTriangle, CalendarCheck, Check, Info, MessageSquare, PhoneCall as PhoneCallIcon, PhoneIncoming, PhoneMissed, PhoneOutgoing, Receipt, Voicemail } from "lucide-react";
import { Badge, Button, Card } from "../ui";
import { Modal } from "../Modal";
import { markCallSeen, markCallbackDone } from "@/lib/forneria/actions/standard";
import { CALL_OUTCOMES, OUTCOME_FILTERS, callStats, callbackPending, fmtClock, fmtDuration, formatPhoneFR, groupCallsByDay, type OutcomeIcon } from "@/lib/forneria/standard-ui";
import { dateKeyInTz, relativeDayLabel } from "@/lib/forneria/time";
import { fmtPrice } from "@/lib/forneria/format";
import type { PhoneCall, PhoneCallOutcome, PizzeriaConfig } from "@/lib/forneria/types";
import { beep } from "./beep";

const ICONS: Record<OutcomeIcon, React.ReactNode> = {
  receipt: <Receipt size={13} />,
  calendar: <CalendarCheck size={13} />,
  info: <Info size={13} />,
  message: <MessageSquare size={13} />,
  missed: <PhoneMissed size={13} />,
  alert: <AlertTriangle size={13} />,
};

function Stat({ icon, label, value, tone, delta }: { icon: React.ReactNode; label: string; value: string; tone?: "basil" | "amber" | "tomato"; delta?: string | null }) {
  return (
    <Card padding="md">
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <span style={{ width: 38, height: 38, borderRadius: "var(--radius-sm)", display: "inline-flex", alignItems: "center", justifyContent: "center", background: "var(--cream-200)", color: "var(--ink-800)" }}>{icon}</span>
        {delta && (
          <Badge tone={tone} dot>
            {delta}
          </Badge>
        )}
      </div>
      <div style={{ fontFamily: "var(--font-display)", fontWeight: 700, fontSize: 34, color: "var(--ink-900)", marginTop: 14, lineHeight: 1 }}>{value}</div>
      <div style={{ fontFamily: "var(--font-text)", fontSize: 13.5, color: "var(--text-muted)", marginTop: 4 }}>{label}</div>
    </Card>
  );
}

function OutcomeBadge({ call }: { call: PhoneCall }) {
  if (call.status === "en_cours") {
    return (
      <Badge tone="basil" dot>
        En cours…
      </Badge>
    );
  }
  const o = CALL_OUTCOMES[call.outcome ?? "abandon"];
  return (
    <Badge tone={o.tone} solid={o.tone !== "neutral"} style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
      {ICONS[o.icon]} {o.label}
    </Badge>
  );
}

const orderStatusWord: Record<string, string> = { nouvelle: "à accepter", "en-cours": "en préparation", prete: "prête", remise: "remise", annulee: "annulée" };

export function StandardCalls({ config, calls, sound }: { config: PizzeriaConfig; calls: PhoneCall[]; sound: boolean }) {
  const router = useRouter();
  const tz = config.timezone || "Europe/Paris";
  const [filter, setFilter] = React.useState<PhoneCallOutcome | "tous">("tous");
  const [open, setOpen] = React.useState<PhoneCall | null>(null);
  const [seenIds, setSeenIds] = React.useState<Set<string>>(new Set());
  const [doneIds, setDoneIds] = React.useState<Set<string>>(new Set());

  // Un appel qui vient de se terminer : toast (+ bip si le son est armé).
  // La première lecture amorce sans rien dire, comme la liste des commandes.
  const known = React.useRef<Map<string, string> | null>(null);
  const soundRef = React.useRef(sound);
  soundRef.current = sound;
  React.useEffect(() => {
    if (!known.current) {
      known.current = new Map(calls.map((c) => [c.id, c.status]));
      return;
    }
    const fresh = calls.filter((c) => c.status === "terminee" && known.current!.get(c.id) !== "terminee");
    calls.forEach((c) => known.current!.set(c.id, c.status));
    if (!fresh.length) return;
    const c = fresh[0];
    const text =
      c.outcome === "commande" ? `Nouvelle commande ${c.order_ref ?? ""} prise au standard` : c.outcome === "reservation" ? `Réservation ${c.reservation_ref ?? ""} prise au standard` : callbackPending(c) ? "Nouvel appel · à rappeler" : "Nouvel appel au standard";
    toast.success(text.trim(), { icon: "📞" });
    if (soundRef.current) beep();
  }, [calls]);

  const now = new Date();
  const todayKey = dateKeyInTz(now, tz);
  const stats = callStats(calls, now, tz);
  const isSeen = (c: PhoneCall) => !!c.seen_at || seenIds.has(c.id);
  const isDone = (c: PhoneCall) => !!c.callback_done_at || doneIds.has(c.id);
  const callbacks = calls.filter((c) => callbackPending(c) && !isDone(c));
  const filtered = filter === "tous" ? calls : calls.filter((c) => (c.outcome ?? "abandon") === filter);
  const groups = groupCallsByDay(filtered, tz);
  const counts = (v: PhoneCallOutcome | "tous") => (v === "tous" ? calls.length : calls.filter((c) => (c.outcome ?? "abandon") === v).length);

  const openCall = (c: PhoneCall) => {
    setOpen(c);
    if (!isSeen(c) && c.status !== "en_cours") {
      setSeenIds((s) => new Set(s).add(c.id));
      void markCallSeen(c.id);
    }
  };
  const done = async (c: PhoneCall) => {
    setDoneIds((s) => new Set(s).add(c.id));
    const res = await markCallbackDone(c.id);
    if (!res.ok) {
      setDoneIds((s) => {
        const n = new Set(s);
        n.delete(c.id);
        return n;
      });
      toast.error(res.error ?? "Impossible d'enregistrer.");
      return;
    }
    router.refresh();
  };

  const who = (c: PhoneCall) => c.customer_name?.trim() || formatPhoneFR(c.customer_phone || c.caller_number);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))", gap: 12 }}>
        <Stat icon={<PhoneIncoming size={18} />} label="Appels aujourd'hui" value={String(stats.today)} />
        <Stat icon={<PhoneCallIcon size={18} />} label="Cette semaine" value={String(stats.week)} />
        <Stat icon={<Receipt size={18} />} label="Commandes prises · 7 j" value={String(stats.orders7d)} tone="basil" />
        <Stat icon={<CalendarCheck size={18} />} label="Réservations · 7 j" value={String(stats.reservations7d)} />
        <Stat icon={<Voicemail size={18} />} label="À rappeler" value={String(callbacks.length)} tone={callbacks.length ? "tomato" : "basil"} delta={callbacks.length ? "à faire" : "à jour"} />
      </div>

      {callbacks.length > 0 && (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <h3 style={{ margin: 0, fontFamily: "var(--font-display)", textTransform: "uppercase", letterSpacing: "0.03em", fontSize: 16, color: "var(--ink-900)" }}>À rappeler</h3>
          {callbacks.map((c) => (
            <Card key={c.id} padding="md" style={{ borderColor: "var(--amber-400)" }}>
              <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 14, flexWrap: "wrap" }}>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontFamily: "var(--font-text)", fontSize: 15, fontWeight: 700, color: "var(--ink-900)" }}>
                    {who(c)} <span style={{ color: "var(--text-muted)", fontWeight: 500 }}>· {relativeDayLabel(dateKeyInTz(new Date(c.started_at), tz), todayKey)} {fmtClock(c.started_at, tz)}</span>
                  </div>
                  <div style={{ fontFamily: "var(--font-text)", fontSize: 14, color: "var(--text-body)", whiteSpace: "pre-wrap", marginTop: 4 }}>{c.callback_note || c.summary || "—"}</div>
                  {(c.customer_phone || c.caller_number) && (
                    <a href={`tel:${c.customer_phone || c.caller_number}`} style={{ display: "inline-block", marginTop: 6, fontFamily: "var(--font-text)", fontSize: 14, fontWeight: 600, color: "var(--tomato-600)" }}>
                      {formatPhoneFR(c.customer_phone || c.caller_number)}
                    </a>
                  )}
                </div>
                <Button size="sm" variant="olive" iconLeft={<Check size={14} />} onClick={() => done(c)}>
                  Fait
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}

      <div className="forn-scroll-x" style={{ display: "flex", gap: 8 }}>
        {OUTCOME_FILTERS.map(([v, l]) => {
          const on = filter === v;
          return (
            <button key={v} onClick={() => setFilter(v)} style={{ cursor: "pointer", flex: "none", whiteSpace: "nowrap", border: `1px solid ${on ? "var(--ink-900)" : "var(--border-hair)"}`, background: on ? "var(--ink-900)" : "var(--surface-card)", color: on ? "var(--cream-50)" : "var(--ink-800)", borderRadius: "var(--radius-pill)", padding: "7px 14px", fontFamily: "var(--font-text)", fontSize: 13, fontWeight: 600 }}>
              {l} <span style={{ opacity: 0.7 }}>{counts(v)}</span>
            </button>
          );
        })}
      </div>

      {groups.length === 0 && (
        <Card padding="lg">
          <p style={{ margin: 0, fontFamily: "var(--font-text)", fontSize: 14.5, color: "var(--text-muted)" }}>{filter === "tous" ? "Aucun appel pour l'instant. Dès que ton renvoi est en place, les appels que tu ne prends pas arrivent ici — avec ce que le client voulait." : "Aucun appel de ce type."}</p>
        </Card>
      )}
      {groups.map((g) => (
        <div key={g.key}>
          <div style={{ display: "flex", alignItems: "baseline", gap: 8, margin: "4px 0 8px" }}>
            <span style={{ fontFamily: "var(--font-display)", textTransform: "uppercase", letterSpacing: "0.04em", fontSize: 13, fontWeight: 600, color: "var(--ink-800)" }}>{relativeDayLabel(g.key, todayKey)}</span>
            <span style={{ fontFamily: "var(--font-text)", fontSize: 12.5, color: "var(--text-muted)" }}>
              {g.calls.length} appel{g.calls.length > 1 ? "s" : ""}
            </span>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {g.calls.map((c) => {
              const unseen = !isSeen(c) && c.status !== "en_cours";
              return (
                <Card key={c.id} padding="sm" hover onClick={() => openCall(c)} style={{ cursor: "pointer", borderColor: unseen ? "var(--tomato-400)" : "var(--border-hair)" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
                    <span style={{ width: 8, height: 8, borderRadius: "50%", background: unseen ? "var(--tomato-500)" : "transparent", flex: "none" }} />
                    <span style={{ fontFamily: "var(--font-display)", fontWeight: 700, fontSize: 16, color: "var(--ink-900)", fontVariantNumeric: "tabular-nums", minWidth: 52 }}>{fmtClock(c.started_at, tz)}</span>
                    <span style={{ fontFamily: "var(--font-text)", fontSize: 14.5, fontWeight: unseen ? 700 : 600, color: "var(--ink-900)", display: "inline-flex", alignItems: "center", gap: 6 }}>
                      {c.direction === "sortant" ? <PhoneOutgoing size={14} style={{ color: "var(--text-muted)" }} /> : null}
                      {who(c)}
                    </span>
                    <span style={{ fontFamily: "var(--font-text)", fontSize: 12.5, color: "var(--text-muted)", fontVariantNumeric: "tabular-nums" }}>{fmtDuration(c.duration_s)}</span>
                    <OutcomeBadge call={c} />
                    {callbackPending(c) && !isDone(c) && <Badge tone="amber">À rappeler</Badge>}
                    <span style={{ flex: 1, minWidth: 120, fontFamily: "var(--font-text)", fontSize: 13.5, color: "var(--text-muted)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{c.summary || ""}</span>
                    {c.order_ref && (
                      <Link href={`/dashboard/commandes?ref=${encodeURIComponent(c.order_ref)}`} onClick={(e) => e.stopPropagation()} style={{ fontFamily: "var(--font-text)", fontSize: 13, fontWeight: 700, color: "var(--tomato-600)", whiteSpace: "nowrap" }}>
                        {c.order_ref}
                        {c.order_total != null ? ` · ${fmtPrice(c.order_total)}` : ""}
                        {c.order_to_confirm && c.order_status === "nouvelle" ? " · à confirmer" : c.order_status ? ` · ${orderStatusWord[c.order_status] ?? c.order_status}` : ""}
                      </Link>
                    )}
                    {c.reservation_ref && (
                      <Link href="/dashboard/reservations" onClick={(e) => e.stopPropagation()} style={{ fontFamily: "var(--font-text)", fontSize: 13, fontWeight: 700, color: "var(--tomato-600)", whiteSpace: "nowrap" }}>
                        {c.reservation_ref}
                      </Link>
                    )}
                  </div>
                </Card>
              );
            })}
          </div>
        </div>
      ))}

      {open && (
        <Modal title={`Appel de ${who(open)}`} onClose={() => setOpen(null)} width={640} fitViewport headerExtra={<OutcomeBadge call={open} />} footer={<Button variant="outline" onClick={() => setOpen(null)}>Fermer</Button>}>
          {/* La modale laisse le padding à son contenu ; un seul défilement, celui du corps (fitViewport). */}
          <div style={{ padding: "18px 22px 22px" }}>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(120px,1fr))", gap: 12, marginBottom: 16, paddingBottom: 16, borderBottom: "1px solid var(--border-hair)" }}>
              {[
                ["Date", relativeDayLabel(dateKeyInTz(new Date(open.started_at), tz), todayKey)],
                ["Heure", fmtClock(open.started_at, tz)],
                ["Durée", fmtDuration(open.duration_s)],
                ["Numéro", formatPhoneFR(open.customer_phone || open.caller_number)],
              ].map(([k, v]) => (
                <div key={k}>
                  <div style={{ fontFamily: "var(--font-text)", fontSize: 12, color: "var(--text-muted)" }}>{k}</div>
                  <div style={{ fontFamily: "var(--font-text)", fontSize: 14.5, fontWeight: 600, color: "var(--ink-900)" }}>{v}</div>
                </div>
              ))}
            </div>
            {open.summary && <p style={{ margin: "0 0 14px", fontFamily: "var(--font-text)", fontSize: 14.5, color: "var(--text-body)", lineHeight: 1.6 }}>{open.summary}</p>}
            {(open.order_ref || open.reservation_ref) && (
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 14 }}>
                {open.order_ref && (
                  <Link href={`/dashboard/commandes?ref=${encodeURIComponent(open.order_ref)}`}>
                    <Button variant="outline" size="sm" iconLeft={<Receipt size={14} />}>
                      Commande {open.order_ref}
                    </Button>
                  </Link>
                )}
                {open.reservation_ref && (
                  <Link href="/dashboard/reservations">
                    <Button variant="outline" size="sm" iconLeft={<CalendarCheck size={14} />}>
                      Réservation {open.reservation_ref}
                    </Button>
                  </Link>
                )}
              </div>
            )}
            {callbackPending(open) && (
              <Card padding="sm" style={{ borderColor: "var(--amber-400)", marginBottom: 14 }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
                  <div style={{ fontFamily: "var(--font-text)", fontSize: 14, color: "var(--ink-900)", whiteSpace: "pre-wrap" }}>{open.callback_note || "Le client demande à être rappelé."}</div>
                  {!isDone(open) && (
                    <Button size="sm" variant="olive" iconLeft={<Check size={14} />} onClick={() => done(open)}>
                      Fait
                    </Button>
                  )}
                </div>
              </Card>
            )}
            {!callbackPending(open) && open.callback_note && <p style={{ margin: "0 0 14px", fontFamily: "var(--font-text)", fontSize: 14, color: "var(--text-body)", whiteSpace: "pre-wrap" }}>{open.callback_note}</p>}
            <div style={{ fontFamily: "var(--font-display)", textTransform: "uppercase", letterSpacing: "0.04em", fontSize: 13, fontWeight: 600, color: "var(--ink-800)", margin: "4px 0 10px" }}>Transcription</div>
            {open.transcript.length === 0 ? (
              <p style={{ margin: 0, fontFamily: "var(--font-text)", fontSize: 14, color: "var(--text-muted)" }}>Pas de transcription pour cet appel.</p>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {open.transcript.map((l, i) => (
                  <div key={i} style={{ alignSelf: l.role === "agent" ? "flex-start" : "flex-end", maxWidth: "85%" }}>
                    <div style={{ fontFamily: "var(--font-text)", fontSize: 11, color: "var(--text-muted)", margin: l.role === "agent" ? "0 0 2px 4px" : "0 4px 2px 0", textAlign: l.role === "agent" ? "left" : "right" }}>{l.role === "agent" ? "Standard" : "Client"}</div>
                    <div style={{ padding: "8px 12px", borderRadius: 14, fontFamily: "var(--font-text)", fontSize: 14, lineHeight: 1.45, background: l.role === "agent" ? "var(--cream-200)" : "var(--ink-900)", color: l.role === "agent" ? "var(--ink-900)" : "var(--cream-50)" }}>{l.text}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </Modal>
      )}
    </div>
  );
}
