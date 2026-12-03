"use client";
/**
 * Compta — ce que le comptable reçoit, sans rien imprimer à la main :
 *  1. l'envoi au comptable (son email, l'envoi automatique du mois écoulé) ;
 *  2. l'export d'un mois en tableur, à télécharger ou à envoyer tout de suite ;
 *  3. les clôtures (Z) des journées, mois et années, réimprimables.
 * Tout vient du registre de caisse : les ventes encaissées dans Forneria.
 */
import * as React from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { Download, Mail, Printer, Send } from "lucide-react";
import { Badge, Button, Card, Input, Switch } from "../ui";
import { fmtPrice } from "@/lib/forneria/format";
import { saveAccountantSettings, sendMonthToAccountant } from "@/lib/forneria/actions/compta";
import { reprintCashClosure } from "@/lib/forneria/actions/caisse";
import { printTextDocument } from "../printText";

type Month = { label: string; name: string; current: boolean; closed: boolean; hasSales: boolean };
type Closure = { id: string; kind: string; label: string; ticketCount: number; totalCents: number; createdAt: string };

const text: React.CSSProperties = { margin: 0, fontFamily: "var(--font-text)", fontSize: 13.5, lineHeight: 1.55, color: "var(--text-muted)" };
const title: React.CSSProperties = { margin: "0 0 4px", fontFamily: "var(--font-display)", textTransform: "uppercase", fontSize: 18, color: "var(--ink-900)" };

const KIND_TABS: [string, string][] = [
  ["jour", "Journées"],
  ["mois", "Mois"],
  ["annee", "Années"],
];

/** Le libellé d'une période close : « mar. 30 sept. 2026 », « septembre 2026 », « 2026 ». */
function periodName(kind: string, label: string): string {
  if (kind === "jour") {
    const [y, m, d] = label.split("-").map(Number);
    return new Intl.DateTimeFormat("fr-FR", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(y, m - 1, d)));
  }
  if (kind === "mois") {
    const [y, m] = label.split("-").map(Number);
    return new Intl.DateTimeFormat("fr-FR", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(y, m - 1, 1)));
  }
  return label;
}

export function ComptaClient({
  accountantEmail,
  accountantAuto,
  lastSent,
  months,
  closures,
  timezone,
}: {
  accountantEmail: string;
  accountantAuto: boolean;
  lastSent: string | null;
  months: Month[];
  closures: Closure[];
  timezone: string;
}) {
  const router = useRouter();
  const [email, setEmail] = React.useState(accountantEmail);
  const [auto, setAuto] = React.useState(accountantAuto);
  const [saving, setSaving] = React.useState(false);
  // Par défaut, le dernier mois terminé qui a des ventes : c'est lui qu'on
  // exporte en général ; sinon le mois en cours.
  const [month, setMonth] = React.useState((months.find((m) => !m.current && m.hasSales) ?? months[0])?.label ?? "");
  const [sending, setSending] = React.useState(false);
  const [kind, setKind] = React.useState("jour");
  const [printing, setPrinting] = React.useState<string | null>(null);

  const dirty = email.trim() !== accountantEmail || auto !== accountantAuto;
  const selected = months.find((m) => m.label === month);
  const stamp = new Intl.DateTimeFormat("fr-FR", { timeZone: timezone, dateStyle: "short", timeStyle: "short" });

  const save = async () => {
    setSaving(true);
    const res = await saveAccountantSettings({ email, auto });
    setSaving(false);
    if (!res.ok) return void toast.error(res.error);
    toast.success("Enregistré");
    router.refresh();
  };

  const send = async () => {
    if (dirty) return void toast.error("Enregistre d'abord l'email du comptable.");
    setSending(true);
    const res = await sendMonthToAccountant(month);
    setSending(false);
    if (!res.ok) return void toast.error(res.error);
    toast.success(`Ventes de ${selected?.name ?? month} envoyées à ${res.to}`);
    router.refresh();
  };

  const reprint = async (c: Closure) => {
    setPrinting(c.id);
    const res = await reprintCashClosure(c.id);
    setPrinting(null);
    if (!res.ok) return void toast.error(res.error);
    if (res.queued) toast.success("Z envoyé à l'imprimante");
    else printTextDocument(res.text, `Z ${c.label}`);
  };

  const shown = closures.filter((c) => c.kind === kind);

  return (
    <div style={{ display: "grid", gap: 18, maxWidth: 860 }}>
      <Card padding="lg">
        <h3 style={title}>Envoi au comptable</h3>
        <p style={{ ...text, marginBottom: 16 }}>Plus besoin d&apos;imprimer tes commandes pour le comptable : chaque mois, il reçoit tes ventes par email, au format tableur.</p>
        <div style={{ display: "grid", gap: 14, maxWidth: 520 }}>
          <Input label="Email du comptable" type="email" value={email} placeholder="cabinet@exemple.fr" onChange={(e) => setEmail(e.target.value)} />
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16 }}>
            <div>
              <div style={{ fontFamily: "var(--font-text)", fontSize: 15, fontWeight: 600, color: "var(--ink-900)" }}>Envoyer chaque mois automatiquement</div>
              <div style={{ ...text, fontSize: 13 }}>Le 1er du mois, une fois le mois clôturé : les ventes par jour et le journal des tickets.</div>
            </div>
            <Switch checked={auto} onChange={setAuto} />
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
            <Button variant="primary" size="sm" onClick={save} loading={saving} disabled={!dirty}>
              Enregistrer
            </Button>
            {lastSent && <span style={{ ...text, fontSize: 13 }}>Dernier envoi : {lastSent}</span>}
          </div>
        </div>
      </Card>

      <Card padding="lg">
        <h3 style={title}>Exporter un mois</h3>
        <p style={{ ...text, marginBottom: 16 }}>Deux fichiers tableur (Excel, LibreOffice) : les ventes par jour — TVA par taux, règlements par moyen, Z de chaque journée — et le journal de tous les tickets.</p>
        <div style={{ display: "flex", alignItems: "flex-end", gap: 12, flexWrap: "wrap" }}>
          <label style={{ display: "flex", flexDirection: "column", gap: 6, fontFamily: "var(--font-text)", fontSize: 13, fontWeight: 600, color: "var(--ink-800)" }}>
            Mois
            <select
              value={month}
              onChange={(e) => setMonth(e.target.value)}
              style={{ minWidth: 220, padding: "9px 11px", borderRadius: "var(--radius-sm)", border: "1px solid var(--border-strong)", background: "var(--surface-card)", fontFamily: "var(--font-text)", fontSize: 14, color: "var(--ink-900)" }}
            >
              {months.map((m) => (
                <option key={m.label} value={m.label}>
                  {m.name}
                  {m.current ? " (en cours)" : !m.hasSales ? " — aucune vente" : m.closed ? "" : " (non clôturé)"}
                </option>
              ))}
            </select>
          </label>
          <a href={`/api/dashboard/compta/export?month=${month}&file=jour`} style={{ textDecoration: "none" }}>
            <Button variant="outline" size="sm" iconLeft={<Download size={15} />}>
              Ventes par jour
            </Button>
          </a>
          <a href={`/api/dashboard/compta/export?month=${month}&file=tickets`} style={{ textDecoration: "none" }}>
            <Button variant="outline" size="sm" iconLeft={<Download size={15} />}>
              Journal des tickets
            </Button>
          </a>
          <Button variant="primary" size="sm" iconLeft={<Send size={15} />} onClick={send} loading={sending} disabled={!accountantEmail || sending}>
            Envoyer au comptable
          </Button>
        </div>
        <p style={{ ...text, fontSize: 12.5, marginTop: 12 }}>
          {selected?.current
            ? "Mois en cours : les chiffres sont provisoires, ils bougent jusqu'à la clôture du mois."
            : selected && !selected.hasSales
              ? "Aucune vente enregistrée ce mois-là."
              : selected && !selected.closed
              ? "Ce mois sera clôturé à l'envoi : le comptable reçoit des chiffres figés."
              : "Mois clôturé : les chiffres sont figés."}
          {!accountantEmail && " Renseigne l'email du comptable pour l'envoyer d'un clic."}
        </p>
        <p style={{ ...text, fontSize: 12.5, marginTop: 6, display: "flex", gap: 6 }}>
          <Mail size={14} style={{ flex: "none", marginTop: 2 }} /> L&apos;export couvre les ventes encaissées dans Forneria (en ligne, comptoir, salle). Une vente encaissée sur une autre caisse n&apos;y figure pas.
        </p>
      </Card>

      <Card padding="lg">
        <h3 style={title}>Clôtures de caisse (Z)</h3>
        <p style={{ ...text, marginBottom: 14 }}>Chaque clôture fige et scelle une période. Une journée oubliée se clôture toute seule dans la nuit ; le mois et l&apos;année aussi, une fois terminés.</p>
        <div style={{ display: "flex", gap: 8, marginBottom: 12, flexWrap: "wrap" }}>
          {KIND_TABS.map(([k, label]) => {
            const on = kind === k;
            return (
              <button
                key={k}
                onClick={() => setKind(k)}
                style={{ cursor: "pointer", border: `1px solid ${on ? "var(--ink-900)" : "var(--border-hair)"}`, background: on ? "var(--ink-900)" : "var(--surface-card)", color: on ? "var(--cream-50)" : "var(--ink-800)", borderRadius: "var(--radius-pill)", padding: "7px 14px", fontFamily: "var(--font-display)", textTransform: "uppercase", fontSize: 12.5, fontWeight: 600 }}
              >
                {label}
              </button>
            );
          })}
        </div>
        <div style={{ display: "grid" }}>
          {shown.map((c) => (
            <div key={c.id} style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 0", borderBottom: "1px solid var(--border-hair)", flexWrap: "wrap" }}>
              <span style={{ flex: "1 1 180px", fontFamily: "var(--font-text)", fontSize: 14, fontWeight: 600, color: "var(--ink-900)", textTransform: kind === "jour" ? "none" : "capitalize" }}>{periodName(c.kind, c.label)}</span>
              <span style={{ ...text, fontSize: 13, minWidth: 80 }}>
                {c.ticketCount} ticket{c.ticketCount > 1 ? "s" : ""}
              </span>
              <span style={{ fontFamily: "var(--font-text)", fontSize: 14, fontWeight: 700, minWidth: 90, textAlign: "right" }}>{fmtPrice(c.totalCents / 100)}</span>
              <span style={{ ...text, fontSize: 12.5, minWidth: 120 }}>le {stamp.format(new Date(c.createdAt))}</span>
              <Button variant="ghost" size="sm" iconLeft={<Printer size={14} />} loading={printing === c.id} onClick={() => reprint(c)}>
                Imprimer
              </Button>
            </div>
          ))}
          {!shown.length && (
            <p style={{ ...text, padding: "8px 0" }}>
              <Badge tone="neutral">Aucune</Badge> Pas encore de clôture {kind === "jour" ? "de journée" : kind === "mois" ? "mensuelle" : "annuelle"}.
            </p>
          )}
        </div>
      </Card>
    </div>
  );
}
