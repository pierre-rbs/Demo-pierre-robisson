"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { Check, Copy, Globe, RefreshCw, Trash2 } from "lucide-react";
import { Badge, Button, Card, Input } from "../ui";
import {
  attachCustomDomain,
  checkCustomDomain,
  removeCustomDomain,
  type DomainResult,
} from "@/lib/forneria/actions/domain";
import type { DnsRecord } from "@/lib/vercel/domains";
import type { DomainStatus, PizzeriaConfig } from "@/lib/forneria/types";

function StatusBadge({ status }: { status: DomainStatus }) {
  if (status === "active") return <Badge tone="basil" solid>En ligne</Badge>;
  if (status === "pending") return <Badge tone="amber" solid>En attente DNS</Badge>;
  if (status === "error") return <Badge tone="tomato" solid>Erreur</Badge>;
  return <Badge tone="neutral">Non relié</Badge>;
}

const mono: React.CSSProperties = {
  fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
  fontSize: 13,
  color: "var(--ink-900)",
};

function CopyField({ value }: { value: string }) {
  const [copied, setCopied] = React.useState(false);
  return (
    <button
      onClick={() => {
        navigator.clipboard?.writeText(value);
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      }}
      title="Copier"
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 8,
        ...mono,
        background: "var(--cream-200)",
        border: "1px solid var(--border-hair)",
        borderRadius: "var(--radius-sm)",
        padding: "6px 10px",
        cursor: "pointer",
        maxWidth: "100%",
      }}
    >
      <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{value}</span>
      {copied ? <Check size={14} color="var(--basil-600)" /> : <Copy size={14} color="var(--text-muted)" />}
    </button>
  );
}

function DnsTable({ records }: { records: DnsRecord[] }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      {records.map((r, i) => (
        <div
          key={i}
          className="forn-dns-row"
          style={{
            padding: "10px 12px",
            background: "var(--surface-card)",
            border: "1px solid var(--border-hair)",
            borderRadius: "var(--radius-sm)",
          }}
        >
          <span><Badge tone="neutral">{r.type}</Badge></span>
          <span style={mono}>{r.name}</span>
          <CopyField value={r.value} />
        </div>
      ))}
    </div>
  );
}

function Block({ title, desc, children }: { title: string; desc?: string; children: React.ReactNode }) {
  return (
    <Card padding="lg" style={{ marginBottom: 18 }}>
      <h3 style={{ margin: "0 0 4px", fontFamily: "var(--font-display)", textTransform: "uppercase", fontSize: 18, color: "var(--ink-900)" }}>{title}</h3>
      {desc && <p style={{ margin: "0 0 18px", fontFamily: "var(--font-text)", fontSize: 13.5, color: "var(--text-muted)" }}>{desc}</p>}
      {children}
    </Card>
  );
}

export function DomainSettings({ config }: { config: PizzeriaConfig }) {
  const router = useRouter();
  const [domain, setDomain] = React.useState(config.customDomain || "");
  const [status, setStatus] = React.useState<DomainStatus>(config.domainStatus || "none");
  const [dns, setDns] = React.useState<DnsRecord[]>([]);
  const [verification, setVerification] = React.useState<DomainResult["verification"]>([]);
  const [busy, setBusy] = React.useState<"" | "attach" | "check" | "remove">("");
  const [error, setError] = React.useState<string | null>(null);
  const [info, setInfo] = React.useState<string | null>(null);

  const relié = status !== "none" && !!config.customDomain;

  const apply = (res: DomainResult) => {
    if (!res.ok) {
      setError(res.error || "Une erreur est survenue.");
      return false;
    }
    setError(null);
    if (res.status) setStatus(res.status);
    if (res.dns) setDns(res.dns);
    setVerification(res.verification || []);
    return true;
  };

  const onAttach = async () => {
    setBusy("attach");
    setInfo(null);
    const res = await attachCustomDomain(domain);
    if (apply(res)) {
      setInfo("Domaine enregistré. Crée l'enregistrement DNS ci-dessous, puis vérifie.");
      router.refresh();
    }
    setBusy("");
  };

  const onCheck = async () => {
    setBusy("check");
    setInfo(null);
    const res = await checkCustomDomain();
    if (apply(res)) {
      setInfo(res.status === "active" ? "Domaine vérifié et en ligne 🎉" : "DNS pas encore détecté — la propagation peut prendre jusqu'à 48 h.");
      router.refresh();
    }
    setBusy("");
  };

  const onRemove = async () => {
    if (!confirm("Détacher ce domaine de ta vitrine ?")) return;
    setBusy("remove");
    setInfo(null);
    const res = await removeCustomDomain();
    if (apply(res)) {
      setDomain("");
      setDns([]);
      setInfo(null);
      router.refresh();
    }
    setBusy("");
  };

  return (
    <div>
      <Block
        title="Domaine personnalisé"
        desc="Branche ton propre nom de domaine (ex : ma-pizzeria.fr) sur ta vitrine Forneria. Tes clients accèdent au site avec ton adresse, et le certificat HTTPS est généré automatiquement."
      >
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 16 }}>
          <Globe size={18} color="var(--text-muted)" />
          <StatusBadge status={status} />
          {relié && config.customDomain && (
            <span style={{ ...mono, color: "var(--ink-800)" }}>{config.customDomain}</span>
          )}
        </div>

        {!relié && (
          <div style={{ display: "flex", gap: 10, alignItems: "flex-end", flexWrap: "wrap" }}>
            <Input
              label="Ton nom de domaine"
              placeholder="ma-pizzeria.fr"
              value={domain}
              onChange={(e) => setDomain(e.target.value)}
              containerStyle={{ flex: 1, minWidth: 240 }}
            />
            <Button variant="primary" onClick={onAttach} disabled={busy === "attach" || !domain.trim()}>
              {busy === "attach" ? "Connexion…" : "Relier"}
            </Button>
          </div>
        )}

        {relié && (
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <Button variant="outline" size="sm" onClick={onCheck} disabled={busy === "check"} iconLeft={<RefreshCw size={15} />}>
              {busy === "check" ? "Vérification…" : "Vérifier le DNS"}
            </Button>
            <Button variant="ghost" size="sm" onClick={onRemove} disabled={busy === "remove"} iconLeft={<Trash2 size={15} />}>
              Détacher
            </Button>
          </div>
        )}

        {error && (
          <p style={{ margin: "14px 0 0", fontFamily: "var(--font-text)", fontSize: 13.5, color: "var(--tomato-600)" }}>{error}</p>
        )}
        {info && !error && (
          <p style={{ margin: "14px 0 0", fontFamily: "var(--font-text)", fontSize: 13.5, color: "var(--basil-600)" }}>{info}</p>
        )}
      </Block>

      {relié && status !== "active" && (
        <Block
          title="Configuration DNS"
          desc="Ajoute ces enregistrements chez ton hébergeur de domaine (OVH, Gandi, Cloudflare…). La version avec et sans « www » est gérée automatiquement : l'une redirige vers l'autre. Une fois fait, clique sur « Vérifier le DNS »."
        >
          {dns.length > 0 ? (
            <DnsTable records={dns} />
          ) : (
            <p style={{ margin: 0, fontFamily: "var(--font-text)", fontSize: 13.5, color: "var(--text-muted)" }}>
              Clique sur « Vérifier le DNS » pour (ré)afficher l&apos;enregistrement à créer.
            </p>
          )}

          {verification && verification.length > 0 && (
            <div style={{ marginTop: 18 }}>
              <p style={{ margin: "0 0 10px", fontFamily: "var(--font-text)", fontSize: 13.5, color: "var(--text-muted)" }}>
                Ton domaine est déjà utilisé ailleurs : ajoute aussi cet enregistrement {verification[0].type} pour prouver que tu le possèdes.
              </p>
              <DnsTable records={verification.map((v) => ({ type: v.type as DnsRecord["type"], name: v.domain, value: v.value }))} />
            </div>
          )}
        </Block>
      )}
    </div>
  );
}
