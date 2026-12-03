"use client";
/**
 * Forneria — le poste de salle.
 *
 * Une coquille et quatre écrans : le service (le plan), la prise de commande,
 * l'encaissement, et l'éditeur de plan. L'appareil visé est l'iPad en paysage,
 * posé sur le passe ou tenu en main ; le mobile a la même logique en un seul
 * volet.
 *
 * Deux appareils peuvent être sur la même table : l'abonnement realtime remet
 * le ticket à jour dès qu'il bouge ailleurs, et la dernière écriture gagne.
 * C'est le comportement attendu en salle — mieux vaut un ajout de trop, visible
 * tout de suite, qu'une saisie perdue.
 */
import * as React from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { ArrowLeft } from "lucide-react";
import { ServiceView } from "./ServiceView";
import { OrderScreen } from "./OrderScreen";
import { PayScreen } from "./PayScreen";
import { RoomPlanEditor } from "./RoomPlanEditor";
import { ReceiptPreview, type ReceiptData } from "./ReceiptPreview";
import { BtnBig } from "./primitives";
import { createClient } from "@/lib/supabase/client";
import { cleanTable, detachTable, mergeTables, openRoomTicket } from "@/lib/forneria/actions/salle";
import { seatsOfTable, tableTargetLabel, targetLabel, ticketOfTable } from "@/lib/forneria/salle/plan";
import { reservedTags } from "@/lib/forneria/salle/reservation-view";
import { type PlanPatch, type RoomState, applyPlanPatches } from "@/lib/forneria/salle/plan-optimistic";
import { usePending } from "./usePending";
import type { VatRateRow } from "@/lib/forneria/caisse/vat";
import type { MenuItem, PizzeriaConfig, Reservation, RoomPlan, RoomTicket, RoomTicketLine } from "@/lib/forneria/types";

type Screen = "service" | "order" | "pay" | "plan";

const minutesNow = () => {
  const d = new Date();
  return d.getHours() * 60 + d.getMinutes();
};

export function SalleClient({
  config,
  plan,
  tickets,
  menu,
  rates,
  reservations = [],
  operator,
  canManage,
  openTableId,
}: {
  config: PizzeriaConfig;
  plan: RoomPlan;
  tickets: RoomTicket[];
  menu: MenuItem[];
  rates: VatRateRow[];
  /** Les réservations confirmées du jour : elles s'affichent sur les tables. */
  reservations?: Reservation[];
  operator: string;
  canManage: boolean;
  /** Table à ouvrir d'emblée : l'écran Commandes renvoie ici pour encaisser. */
  openTableId?: string;
}) {
  const router = useRouter();
  const [screen, setScreen] = React.useState<Screen>("service");
  const [ticketId, setTicketId] = React.useState<string | null>(null);
  const [pendingTable, setPendingTable] = React.useState<string | null>(null);
  const [receipt, setReceipt] = React.useState<ReceiptData | null>(null);
  const [compact, setCompact] = React.useState(false);
  // L'heure tourne : une réservation passée quitte la table d'elle-même.
  const [nowMins, setNowMins] = React.useState(minutesNow);

  React.useEffect(() => {
    const measure = () => setCompact(window.innerWidth < 760);
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);
  React.useEffect(() => {
    const id = window.setInterval(() => setNowMins(minutesNow()), 60_000);
    return () => window.clearInterval(id);
  }, []);
  const tags = React.useMemo(() => reservedTags(reservations, config.reservation, nowMins), [reservations, config.reservation, nowMins]);

  // Un autre iPad ajoute un article ? On le voit. Le filtre est posé sur la
  // pizzeria : les lignes n'ont pas de pizzeria_id, on les rattrape par le
  // rafraîchissement du ticket qu'elles font bouger.
  React.useEffect(() => {
    const supabase = createClient();
    const channel = supabase
      .channel(`salle-${config.id}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "room_ticket", filter: `pizzeria_id=eq.${config.id}` }, () => router.refresh())
      .on("postgres_changes", { event: "*", schema: "public", table: "room_ticket_line" }, () => router.refresh())
      .on("postgres_changes", { event: "*", schema: "public", table: "room_table", filter: `pizzeria_id=eq.${config.id}` }, () => router.refresh())
      // Une réservation prise en ligne pendant le service se voit sur le plan.
      .on("postgres_changes", { event: "*", schema: "public", table: "reservation", filter: `pizzeria_id=eq.${config.id}` }, () => router.refresh())
      .on("postgres_changes", { event: "*", schema: "public", table: "reservation_table", filter: `pizzeria_id=eq.${config.id}` }, () => router.refresh())
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [config.id, router]);

  // Coller ou décoller deux tables demande au serveur de créer un groupe, de
  // fusionner les tickets et de recompter les couverts — deux à trois secondes
  // avec le rafraîchissement. Le plan bouge donc SOUS LE DOIGT, et les données
  // serveur reprennent la main dès qu'elles arrivent.
  const server = React.useMemo<RoomState>(() => ({ plan, tickets }), [plan, tickets]);
  const moves = usePending<RoomState, PlanPatch>(server);
  const groupKey = React.useRef(0);
  const view = React.useMemo(() => applyPlanPatches(server, moves.live.map((m) => m.item)), [server, moves.live]);

  /** Pose le geste à l'écran, écrit derrière, revient en arrière si ça casse. */
  const movePlan = async (patch: PlanPatch, write: () => Promise<{ ok: true } | { ok: false; error: string }>) => {
    const key = moves.push(patch);
    const res = await write();
    if (!res.ok) {
      moves.drop([key]);
      return toast.error(res.error);
    }
    moves.settle([key]);
    router.refresh();
  };

  const ticket = view.tickets.find((t) => t.id === ticketId) ?? null;
  // Le ticket a été scellé ailleurs (ou par nous) : on ne reste pas sur un
  // écran qui parle d'une addition qui n'existe plus.
  React.useEffect(() => {
    if (ticketId && !ticket && screen !== "service" && screen !== "plan") {
      setScreen("service");
      setTicketId(null);
    }
  }, [ticketId, ticket, screen]);

  const labelOf = (tk: RoomTicket) => targetLabel(tk, view.plan);

  const openTable = async (tableId: string) => {
    const table = view.plan.tables.find((t) => t.id === tableId);
    if (!table) return;
    const existing = ticketOfTable(tableId, view.tickets, view.plan.groups);
    if (existing) {
      setTicketId(existing.id);
      setScreen(existing.status === "addition" ? "pay" : "order");
      return;
    }
    setPendingTable(tableId);
  };

  // Arriver par « Ouvrir la table » depuis la file de commandes doit tomber
  // directement sur le ticket, pas sur le plan : celui qui clique sait déjà
  // quelle table il veut. Une seule fois — sinon revenir au plan y renverrait.
  const jumped = React.useRef(false);
  React.useEffect(() => {
    if (!openTableId || jumped.current) return;
    const existing = ticketOfTable(openTableId, tickets, plan.groups);
    if (!existing) return;
    jumped.current = true;
    setTicketId(existing.id);
    setScreen(existing.status === "addition" ? "pay" : "order");
  }, [openTableId, tickets, plan.groups]);

  const confirmSeats = async (seats: number) => {
    const tableId = pendingTable;
    setPendingTable(null);
    if (!tableId) return;
    const table = view.plan.tables.find((t) => t.id === tableId);
    const target = table?.groupId ? { groupId: table.groupId } : { tableId };
    const res = await openRoomTicket(target, seats);
    if (!res.ok) return toast.error(res.error);
    setTicketId(res.id);
    setScreen("order");
    router.refresh();
  };

  return (
    <div style={{ position: "relative", flex: 1, height: "100%", minHeight: 0, background: "var(--cream-100)", fontFamily: "var(--font-text)", overflow: "hidden" }}>
      {screen === "service" && (
        <ServiceView
          plan={view.plan}
          tickets={view.tickets}
          tags={tags}
          operator={operator}
          compact={compact}
          canManage={canManage}
          onOpenTable={openTable}
          onMerge={(a, b) =>
            movePlan({ kind: "merge", dragId: a, dropId: b, groupId: `optimistic-group-${++groupKey.current}` }, () => mergeTables(a, b))
          }
          onDetach={(id) => movePlan({ kind: "detach", tableId: id }, () => detachTable(id))}
          onCleanZone={async (ids) => {
            for (const id of ids) {
              const res = await cleanTable(id);
              if (!res.ok) return toast.error(res.error);
            }
            router.refresh();
          }}
          onEditPlan={() => setScreen("plan")}
        />
      )}

      {screen === "plan" && (
        <div style={{ height: "100%", overflowY: "auto", padding: compact ? 12 : 18 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 14, flexWrap: "wrap" }}>
            <button type="button" onClick={() => setScreen("service")} style={{ display: "inline-flex", alignItems: "center", gap: 7, minHeight: 44, padding: "0 14px", borderRadius: 999, border: "1px solid var(--border-hair)", background: "#fff", cursor: "pointer", fontFamily: "var(--font-text)", fontWeight: 600, fontSize: 14 }}>
              <ArrowLeft size={17} /> Service
            </button>
            <div style={{ fontFamily: "var(--font-display)", textTransform: "uppercase", fontSize: 19, color: "var(--ink-900)" }}>Modifier le plan</div>
          </div>
          <RoomPlanEditor plan={plan} tickets={tickets} />
        </div>
      )}

      {screen === "order" && ticket && (
        <OrderScreen
          ticket={ticket}
          target={labelOf(ticket)}
          config={config}
          menu={menu}
          canManage={canManage}
          compact={compact}
          onBack={() => {
            setScreen("service");
            setTicketId(null);
          }}
          onPay={() => setScreen("pay")}
          onPreview={(lines: RoomTicketLine[], sendNo: number) => setReceipt({ kind: "cuisine", ticket, target: labelOf(ticket), lines, sendNo })}
        />
      )}

      {screen === "pay" && ticket && (
        <PayScreen
          ticket={ticket}
          target={labelOf(ticket)}
          canManage={canManage}
          compact={compact}
          onBack={() => {
            setScreen("service");
            setTicketId(null);
          }}
          onResume={() => setScreen("order")}
          onClosed={({ text, queued }) => {
            setReceipt({ kind: "ticket", ticket, target: labelOf(ticket), text, queued });
            setScreen("service");
            setTicketId(null);
            router.refresh();
          }}
        />
      )}

      {pendingTable &&
        (() => {
          const t = view.plan.tables.find((x) => x.id === pendingTable);
          if (!t) return null;
          // Une table collée s'ouvre sous le nom et la capacité du groupe : la 4
          // et la 5 mènent au même « Tables 4 + 5 · 8 couverts ». Une table
          // réservée propose d'emblée les couverts de la réservation.
          const tag = tags[t.id];
          return (
            <SeatsSheet
              label={tableTargetLabel(t, view.plan)}
              seats={tag ? tag.party : seatsOfTable(t, view.plan)}
              hint={tag ? `Réservée ${tag.label.split(" · ")[0]} · ${tag.name}` : undefined}
              onCancel={() => setPendingTable(null)}
              onDone={confirmSeats}
            />
          );
        })()}

      {receipt && (
        <ReceiptPreview
          data={receipt}
          shopName={config.name}
          shopAddress={config.address}
          shopPhone={config.phone}
          rates={rates}
          onClose={() => setReceipt(null)}
        />
      )}
    </div>
  );
}

/** Combien de couverts ? Pavé rapide, puis le pas à pas. */
function SeatsSheet({ label, seats, hint, onCancel, onDone }: { label: string; seats: number; hint?: string; onCancel: () => void; onDone: (n: number) => void }) {
  const [n, setN] = React.useState(seats || 2);
  // Le pavé va au moins jusqu'à 8, et jusqu'à la capacité quand un groupe
  // l'excède : proposer 8 pour une tablée de 12 obligerait à pianoter.
  const quick = Array.from({ length: Math.min(12, Math.max(8, seats)) }, (_, i) => i + 1);
  return (
    <div onClick={onCancel} style={{ position: "absolute", inset: 0, background: "rgba(28,22,19,.5)", zIndex: 50, display: "grid", placeItems: "center", padding: 20 }}>
      <div onClick={(e) => e.stopPropagation()} style={{ background: "#fff", borderRadius: 16, padding: 20, width: 340, maxWidth: "100%" }}>
        <div style={{ fontFamily: "var(--font-display)", textTransform: "uppercase", fontSize: 19, color: "var(--ink-900)", letterSpacing: ".02em" }}>{label}</div>
        {hint && <div style={{ fontSize: 13, color: "var(--tomato-600)", fontFamily: "var(--font-text)", fontWeight: 600 }}>{hint}</div>}
        <div style={{ fontSize: 13, color: "var(--text-muted)", fontFamily: "var(--font-text)", marginBottom: 14 }}>Combien de couverts ?</div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 8, marginBottom: 12 }}>
          {quick.map((v) => (
            <button
              key={v}
              type="button"
              onClick={() => setN(v)}
              style={{ minHeight: 52, borderRadius: 10, border: `1px solid ${n === v ? "var(--ink-900)" : "var(--border-hair)"}`, background: n === v ? "var(--ink-900)" : "#fff", color: n === v ? "var(--cream-50)" : "var(--ink-900)", fontFamily: "var(--font-display)", fontSize: 18, cursor: "pointer" }}
            >
              {v}
            </button>
          ))}
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 14 }}>
          <button type="button" onClick={() => setN(Math.max(1, n - 1))} style={{ width: 48, minHeight: 48, borderRadius: 10, border: "1px solid var(--border-hair)", background: "#fff", cursor: "pointer", fontSize: 20 }}>
            −
          </button>
          <span style={{ flex: 1, textAlign: "center", fontFamily: "var(--font-display)", fontSize: 22 }}>
            {n} couvert{n > 1 ? "s" : ""}
          </span>
          <button type="button" onClick={() => setN(n + 1)} style={{ width: 48, minHeight: 48, borderRadius: 10, border: "1px solid var(--border-hair)", background: "#fff", cursor: "pointer", fontSize: 20 }}>
            +
          </button>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <BtnBig tone="ghost" onClick={onCancel} style={{ flex: 1 }}>
            Annuler
          </BtnBig>
          <BtnBig tone="tomato" onClick={() => onDone(n)} style={{ flex: 1 }}>
            Ouvrir
          </BtnBig>
        </div>
      </div>
    </div>
  );
}
