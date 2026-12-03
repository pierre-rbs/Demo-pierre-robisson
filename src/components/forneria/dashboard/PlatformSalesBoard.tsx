"use client";
/**
 * Forneria — onglet Ventes du super admin : KPIs cross-pizzerias (clientes vs
 * démos, MRR, essais), abonnements à saisie manuelle, activité des clients,
 * résumé du pipeline de prospection et description du client idéal.
 */
import * as React from "react";
import { useRouter } from "next/navigation";
import { Coins, Euro, Hourglass, Pizza, Store, Wallet } from "lucide-react";
import { Badge, Button, Card, Input, Select, Textarea } from "../ui";
import { fmtPrice } from "@/lib/forneria/format";
import { saveIdealCustomerNote, upsertSubscription } from "@/lib/forneria/actions/crm";
import { SaveStatus } from "./SaveStatus";
import { useAutoSave } from "@/hooks/useAutoSave";
import {
  COST_KIND_LABELS,
  PROSPECT_STAGES,
  SUBSCRIPTION_STATUSES,
  type PlatformClientRow,
  type PlatformMetrics,
  type ProspectStage,
  type SubscriptionStatus,
} from "@/lib/forneria/crm-stages";

const DAY = 86400_000;
const fmtDate = (iso: string) => new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" });
const daysLeft = (iso: string) => Math.ceil((new Date(iso).getTime() - Date.now()) / DAY);

const STATUS_TONE: Record<SubscriptionStatus, "amber" | "basil" | "tomato" | "neutral"> = {
  trialing: "amber",
  active: "basil",
  past_due: "tomato",
  canceled: "neutral",
};
const statusLabel = (s: SubscriptionStatus) => SUBSCRIPTION_STATUSES.find((x) => x.value === s)?.label ?? s;

function Stat({ icon, label, value, delta, tone }: { icon: React.ReactNode; label: string; value: string; delta?: string; tone?: "basil" | "amber" }) {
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
      <div style={{ fontFamily: "var(--font-display)", fontWeight: 700, fontSize: 32, color: "var(--ink-900)", marginTop: 14, lineHeight: 1 }}>{value}</div>
      <div style={{ fontFamily: "var(--font-text)", fontSize: 13.5, color: "var(--text-muted)", marginTop: 4 }}>{label}</div>
    </Card>
  );
}

const cellLabel: React.CSSProperties = { fontFamily: "var(--font-text)", fontSize: 12, color: "var(--text-muted)" };
const cellValue: React.CSSProperties = { fontFamily: "var(--font-text)", fontSize: 13.5, fontWeight: 600, color: "var(--ink-800)", fontVariantNumeric: "tabular-nums" };

/** Ligne abonnement d'une pizzeria cliente, avec édition inline. */
function SubscriptionLine({ client }: { client: PlatformClientRow }) {
  const router = useRouter();
  const [editing, setEditing] = React.useState(false);
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const sub = client.subscription;

  const save = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const status = String(fd.get("status")) as SubscriptionStatus;
    const trialStartRaw = String(fd.get("trial_start") || "");
    const trialEndRaw = String(fd.get("trial_end") || "");
    setPending(true);
    setError(null);
    const res = await upsertSubscription(client.pizzeriaId, {
      status,
      monthlyPrice: Number(String(fd.get("monthly_price") || "0").replace(",", ".")),
      trialStart: trialStartRaw ? new Date(trialStartRaw).toISOString() : null,
      trialEnd: trialEndRaw ? new Date(trialEndRaw).toISOString() : null,
      startedAt: status === "active" ? (sub?.startedAt ?? new Date().toISOString()) : (sub?.startedAt ?? null),
      canceledAt: status === "canceled" ? (sub?.canceledAt ?? new Date().toISOString()) : null,
      notes: sub?.notes ?? null,
    });
    setPending(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setEditing(false);
    router.refresh();
  };

  const toInput = (iso: string | null) => (iso ? new Date(iso).toISOString().slice(0, 10) : "");
  // Défaut d'essai proposé : date de récupération du site (claimed_at) + 30 j.
  const defaultTrialStart = sub?.trialStart ?? client.suggestedTrialStart;
  const defaultTrialEnd = sub?.trialEnd ?? (client.suggestedTrialStart ? new Date(new Date(client.suggestedTrialStart).getTime() + 30 * DAY).toISOString() : null);

  return (
    <div style={{ borderTop: "1px solid var(--border-hair)", padding: "12px 0" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <span style={{ fontFamily: "var(--font-text)", fontWeight: 700, fontSize: 14.5, color: "var(--ink-900)" }}>{client.name}</span>
        {sub ? (
          <>
            <Badge tone={STATUS_TONE[sub.status]} dot>
              {statusLabel(sub.status)}
            </Badge>
            {sub.monthlyPrice > 0 && <span style={cellValue}>{fmtPrice(sub.monthlyPrice)}/mois</span>}
            {sub.status === "trialing" && sub.trialEnd && (
              <Badge tone={daysLeft(sub.trialEnd) < 5 ? "tomato" : "neutral"}>
                {daysLeft(sub.trialEnd) >= 0 ? `Essai : J-${daysLeft(sub.trialEnd)}` : "Essai terminé"}
              </Badge>
            )}
            {/* Facturation automatique : la carte, la période payée, les refus. */}
            <span style={cellLabel}>{sub.cardLast4 ? `Carte •••• ${sub.cardLast4}` : "Sans carte"}</span>
            {sub.currentPeriodEnd && <span style={cellLabel}>Payé jusqu&apos;au {fmtDate(sub.currentPeriodEnd)}</span>}
            {sub.cancelRequestedAt && <Badge tone="neutral">Résiliation demandée</Badge>}
            {sub.status === "past_due" && sub.lastChargeError && (
              <span style={{ ...cellLabel, color: "var(--tomato-600)" }}>
                {sub.chargeAttempts} refus · {sub.lastChargeError}
              </span>
            )}
          </>
        ) : (
          <Badge tone="neutral">Aucun abonnement</Badge>
        )}
        <button
          type="button"
          onClick={() => setEditing((v) => !v)}
          style={{ marginLeft: "auto", border: "none", background: "transparent", color: "var(--tomato-600)", fontFamily: "var(--font-text)", fontWeight: 600, fontSize: 13, cursor: "pointer" }}
        >
          {editing ? "Fermer" : sub ? "Modifier" : "Créer l'abonnement"}
        </button>
      </div>
      {editing && (
        <form onSubmit={save} style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))", gap: 10, marginTop: 12, alignItems: "end" }}>
          <Select name="status" label="Statut" defaultValue={sub?.status ?? "trialing"}>
            {SUBSCRIPTION_STATUSES.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </Select>
          <Input name="monthly_price" label="Prix / mois (€)" inputMode="decimal" defaultValue={sub ? String(sub.monthlyPrice) : ""} placeholder="49" />
          <Input name="trial_start" label="Début d'essai" type="date" defaultValue={toInput(defaultTrialStart)} />
          <Input name="trial_end" label="Fin d'essai" type="date" defaultValue={toInput(defaultTrialEnd)} />
          <Button type="submit" size="sm" loading={pending}>
            Enregistrer
          </Button>
          {error && <span style={{ fontFamily: "var(--font-text)", fontSize: 12.5, color: "var(--tomato-600)", gridColumn: "1 / -1" }}>{error}</span>}
        </form>
      )}
    </div>
  );
}

/** Description du client idéal — texte libre plateforme, auto-save (debounce). */
function IdealCustomerCard({ initial }: { initial: string }) {
  const [draft, setDraft] = React.useState(initial);
  const { saveState, persist } = useAutoSave(draft, initial, saveIdealCustomerNote);
  // Changer d'onglet démonte la Card avant la fin du debounce (beforeunload ne
  // couvre pas l'unmount) : on flushe la sauvegarde en attente.
  const stateRef = React.useRef(saveState);
  stateRef.current = saveState;
  React.useEffect(
    () => () => {
      if (stateRef.current === "dirty") void persist();
    },
    [persist],
  );

  return (
    <Card padding="lg">
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 6, minHeight: 34 }}>
        <h3 style={{ margin: 0, fontFamily: "var(--font-display)", textTransform: "uppercase", fontSize: 18, color: "var(--ink-900)" }}>Client idéal</h3>
        {saveState !== "saved" && <SaveStatus state={saveState} onRetry={persist} />}
      </div>
      <p style={{ margin: "0 0 14px", fontFamily: "var(--font-text)", fontSize: 13.5, color: "var(--text-muted)" }}>
        Le portrait de la pizzeria à démarcher en priorité — le repère commun pour trier les prospects.
      </p>
      <Textarea
        rows={7}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        placeholder="Ex. : indépendant, ouvert le soir, du passage mais pas de commande en ligne, actif sur les réseaux, à moins de 30 min…"
      />
    </Card>
  );
}

export function PlatformSalesBoard({ metrics, idealCustomer }: { metrics: PlatformMetrics; idealCustomer: string }) {
  const trialCount = metrics.clients.filter((c) => c.subscription?.status === "trialing").length;
  const pipelineMax = Math.max(1, ...Object.values(metrics.pipeline));
  const STAGE_TONES: Record<ProspectStage, string> = {
    a_prospecter: "var(--stone-400)",
    relance: "var(--tomato-400)",
    discussion: "var(--tomato-500)",
    gagne: "var(--basil-500)",
    perdu: "var(--stone-400)",
  };

  return (
    <div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 16, marginBottom: 26 }}>
        <Stat icon={<Store size={19} />} label="Pizzerias clientes" value={String(metrics.clientCount)} delta={metrics.clientCount ? "en production" : undefined} tone="basil" />
        <Stat icon={<Pizza size={19} />} label="Sites démo" value={String(metrics.demoCount)} />
        <Stat icon={<Euro size={19} />} label="MRR (abonnements actifs)" value={fmtPrice(metrics.mrr)} tone="basil" />
        <Stat icon={<Hourglass size={19} />} label="Essais en cours" value={String(trialCount)} tone="amber" />
        <Stat icon={<Wallet size={19} />} label="Dépense acquisition (total)" value={fmtPrice(metrics.acquisition.totalEur)} />
        <Stat
          icon={<Coins size={19} />}
          label="Coût moyen / lead"
          value={fmtPrice(metrics.acquisition.avgPerLeadEur)}
          delta={metrics.acquisition.leadsWithCost ? `${metrics.acquisition.leadsWithCost} lead${metrics.acquisition.leadsWithCost > 1 ? "s" : ""}` : undefined}
        />
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 340px), 1fr))", gap: 20 }}>
        <Card padding="lg" style={{ gridColumn: "1 / -1" }}>
          <h3 style={{ margin: "0 0 6px", fontFamily: "var(--font-display)", textTransform: "uppercase", fontSize: 18, color: "var(--ink-900)" }}>Abonnements</h3>
          {!metrics.clients.length && (
            <p style={{ fontFamily: "var(--font-text)", fontSize: 14, color: "var(--text-muted)" }}>
              Aucune pizzeria cliente pour le moment — les sites transférés à un client apparaîtront ici.
            </p>
          )}
          {metrics.clients.map((c) => (
            <SubscriptionLine key={c.pizzeriaId} client={c} />
          ))}
        </Card>

        <Card padding="lg">
          <h3 style={{ margin: "0 0 16px", fontFamily: "var(--font-display)", textTransform: "uppercase", fontSize: 18, color: "var(--ink-900)" }}>Activité clients (30 j)</h3>
          {!metrics.clients.length && <p style={{ fontFamily: "var(--font-text)", fontSize: 14, color: "var(--text-muted)" }}>Rien à afficher.</p>}
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            {metrics.clients.map((c) => {
              const dormant = !c.ownerLastSeenAt || Date.now() - new Date(c.ownerLastSeenAt).getTime() > 14 * DAY;
              return (
                <div key={c.pizzeriaId} style={{ borderTop: "1px solid var(--border-hair)", paddingTop: 12 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
                    <span style={{ fontFamily: "var(--font-text)", fontWeight: 700, fontSize: 14, color: "var(--ink-900)" }}>{c.name}</span>
                    {dormant && (
                      <Badge tone="tomato" dot>
                        dormant
                      </Badge>
                    )}
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(110px, 1fr))", gap: 8 }}>
                    <div>
                      <div style={cellLabel}>Commandes</div>
                      <div style={cellValue}>{c.orders30d}</div>
                    </div>
                    <div>
                      <div style={cellLabel}>CA resto</div>
                      <div style={cellValue}>{fmtPrice(c.revenue30d)}</div>
                    </div>
                    <div>
                      <div style={cellLabel}>Dernière commande</div>
                      <div style={cellValue}>{c.lastOrderAt ? fmtDate(c.lastOrderAt) : "—"}</div>
                    </div>
                    <div>
                      <div style={cellLabel}>Dernière connexion</div>
                      <div style={cellValue}>{c.ownerLastSeenAt ? fmtDate(c.ownerLastSeenAt) : "—"}</div>
                    </div>
                    <div>
                      {/* L'argent de Forneria (abonnement encaissé à date), par
                          opposition au CA resto (les commandes du client, 30 j). */}
                      <div style={cellLabel}>CA Forneria (à date)</div>
                      <div style={cellValue}>{c.revenueToDateEur ? fmtPrice(c.revenueToDateEur) : "—"}</div>
                    </div>
                    <div>
                      <div style={cellLabel}>Coût acquisition</div>
                      <div style={cellValue}>{c.acquisitionCostEur ? fmtPrice(c.acquisitionCostEur) : "—"}</div>
                    </div>
                    <div>
                      <div style={cellLabel}>Marge (abonnement − coûts)</div>
                      <div style={{ ...cellValue, color: c.revenueToDateEur - c.acquisitionCostEur >= 0 ? "var(--basil-600, var(--basil-500))" : "var(--tomato-600)" }}>
                        {fmtPrice(c.revenueToDateEur - c.acquisitionCostEur)}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </Card>

        <Card padding="lg">
          <h3 style={{ margin: "0 0 20px", fontFamily: "var(--font-display)", textTransform: "uppercase", fontSize: 18, color: "var(--ink-900)" }}>Pipeline de prospection</h3>
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            {PROSPECT_STAGES.map((s) => {
              const n = metrics.pipeline[s.value] ?? 0;
              return (
                <div key={s.value}>
                  <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6, fontFamily: "var(--font-text)", fontSize: 14 }}>
                    <span style={{ color: "var(--ink-800)", fontWeight: 600 }}>{s.label}</span>
                    <span style={{ color: "var(--text-muted)", fontVariantNumeric: "tabular-nums" }}>{n}</span>
                  </div>
                  <div style={{ height: 10, borderRadius: "var(--radius-pill)", background: "var(--cream-200)", overflow: "hidden" }}>
                    <div style={{ width: `${(n / pipelineMax) * 100}%`, height: "100%", borderRadius: "var(--radius-pill)", background: STAGE_TONES[s.value] }} />
                  </div>
                </div>
              );
            })}
          </div>
        </Card>

        <Card padding="lg">
          <h3 style={{ margin: "0 0 6px", fontFamily: "var(--font-display)", textTransform: "uppercase", fontSize: 18, color: "var(--ink-900)" }}>Dépenses d&apos;acquisition</h3>
          <p style={{ margin: "0 0 14px", fontFamily: "var(--font-text)", fontSize: 13.5, color: "var(--text-muted)" }}>
            Tout ce que la prospection coûte réellement — courriers, IA, photos — ventilé par nature.
          </p>
          {!Object.keys(metrics.acquisition.byKind).length && (
            <p style={{ fontFamily: "var(--font-text)", fontSize: 14, color: "var(--text-muted)" }}>Aucune dépense enregistrée pour le moment.</p>
          )}
          <div style={{ display: "flex", flexDirection: "column" }}>
            {Object.entries(metrics.acquisition.byKind)
              .sort(([, a], [, b]) => b - a)
              .map(([kind, amount]) => (
                <div key={kind} style={{ display: "flex", justifyContent: "space-between", gap: 10, borderTop: "1px solid var(--border-hair)", padding: "9px 0", fontFamily: "var(--font-text)", fontSize: 14 }}>
                  <span style={{ color: "var(--ink-800)", fontWeight: 600 }}>{COST_KIND_LABELS[kind] ?? kind}</span>
                  <span style={{ color: "var(--ink-900)", fontVariantNumeric: "tabular-nums" }}>{fmtPrice(amount)}</span>
                </div>
              ))}
            {metrics.acquisition.platformSharedEur > 0 && (
              <div style={{ display: "flex", justifyContent: "space-between", gap: 10, borderTop: "1px solid var(--border-hair)", padding: "9px 0", fontFamily: "var(--font-text)", fontSize: 12.5, color: "var(--text-muted)" }}>
                <span>dont frais plateforme mutualisés (non attribués aux leads)</span>
                <span style={{ fontVariantNumeric: "tabular-nums" }}>{fmtPrice(metrics.acquisition.platformSharedEur)}</span>
              </div>
            )}
          </div>
        </Card>

        <IdealCustomerCard initial={idealCustomer} />
      </div>
    </div>
  );
}
