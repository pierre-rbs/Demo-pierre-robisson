"use client";
/**
 * Forneria — la séquence de DM Instagram vue depuis la Base : la colonne
 * d'état d'une ligne, et le bandeau de bilan en tête de l'onglet.
 *
 * Tout ce que ces deux vues montrent vient du modèle pur crm-dm.ts (dmStage,
 * dmStateLine) et des compteurs du serveur (getDmStats) : l'écran ne
 * recalcule rien, il lit. Aucune écriture ici — la séquence s'écrit par la
 * routine, via le MCP ; l'admin la regarde, et agit sur la carte du pipeline.
 */
import * as React from "react";
import { MessageCircle, StickyNote } from "lucide-react";
import { DM_STAGE_UI, DM_VARIANTS, dmStage, dmStateLine } from "@/lib/forneria/crm-dm";
import type { DmStage, DmStats } from "@/lib/forneria/crm-dm";
import type { ProspectLeadRow } from "@/lib/forneria/crm-leads";

const STAGE_COLORS: Record<DmStage, string> = {
  jamais: "var(--stone-400)",
  commente: "var(--amber-500)",
  ecrit: "var(--ink-700)",
  relance1: "var(--ink-700)",
  relance2: "var(--ink-700)",
  repondu: "var(--basil-700)",
  pause: "var(--stone-400)",
  coupe: "var(--stone-400)",
};

const day = (iso: string) => new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "short", timeZone: "Europe/Paris" });

const text: React.CSSProperties = { fontFamily: "var(--font-text)", fontSize: 11.5, color: "var(--text-muted)" };

/* --------------------------------------------------- Colonne du tableau */

/**
 * L'état de la séquence d'une ligne. Une maison jamais approchée n'affiche
 * rien : la colonne sert à repérer le travail en cours, pas à rappeler que
 * 6 000 fiches n'ont pas encore reçu de message.
 */
export function LeadDmCell({ lead }: { lead: ProspectLeadRow }) {
  const stage = dmStage(lead);
  const ui = DM_STAGE_UI[stage];
  if (stage === "jamais" && !lead.dmNote && !lead.dmCycle) {
    return (
      <span style={{ color: "var(--stone-400)" }} title={ui.help}>
        —
      </span>
    );
  }

  let detail: string | null = null;
  switch (stage) {
    case "commente":
      detail = `le ${day(lead.dmCommentedAt!)}`;
      break;
    case "ecrit":
      detail = `${day(lead.dmSentAt!)}${lead.dmVariant ? ` · variante ${lead.dmVariant}` : ""}`;
      break;
    case "relance1":
      detail = `le ${day(lead.dmRelance1At!)} · DM du ${day(lead.dmSentAt!)}`;
      break;
    case "relance2":
      detail = `le ${day(lead.dmRelance2At!)} · DM du ${day(lead.dmSentAt!)}`;
      break;
    case "repondu":
      detail = `le ${day(lead.dmRepliedAt!)}`;
      break;
    case "pause":
      detail = `jusqu'au ${day(lead.dmPausedUntil!)}`;
      break;
    case "coupe":
      detail = `à la main, le ${day(lead.dmStoppedAt!)}`;
      break;
    case "jamais":
      detail = `${lead.dmCycle} séquence(s) sans réponse`;
      break;
  }

  return (
    <div title={`${ui.help}\n${dmStateLine(lead)}`} style={{ display: "flex", flexDirection: "column", gap: 3, alignItems: "flex-start" }}>
      <span style={{ fontFamily: "var(--font-text)", fontSize: 12, fontWeight: 600, color: STAGE_COLORS[stage] }}>
        {stage === "jamais" ? "À reprendre" : ui.short}
      </span>
      {detail && <span style={text}>{detail}</span>}
      {/* Une deuxième séquence se dit : l'angle du premier message doit changer. */}
      {lead.dmCycle > 0 && stage !== "jamais" && <span style={text}>{lead.dmCycle + 1}ᵉ séquence</span>}
      {lead.dmNote && (
        <span
          title={lead.dmNote}
          style={{ ...text, display: "inline-flex", alignItems: "center", gap: 3, color: "var(--amber-500)", maxWidth: 124, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}
        >
          <StickyNote size={11} aria-hidden style={{ flex: "none" }} />
          {lead.dmNote}
        </span>
      )}
    </div>
  );
}

/* ------------------------------------------------------ Bandeau de bilan */

const strong: React.CSSProperties = { fontWeight: 600, color: "var(--ink-700)" };

/**
 * Le seul chiffre qui juge la campagne — les réponses pour 100 DM — et les
 * variantes côte à côte. Le test se lit par lots de 30 DM par variante : en
 * dessous, l'écart tient du hasard, et le bandeau le dit.
 */
export function DmStatsStrip({ stats }: { stats: DmStats }) {
  const sent = stats.byVariant.reduce((s, v) => s + v.sent, 0);
  const replied = stats.byVariant.reduce((s, v) => s + v.replied, 0);
  const pct = (n: number, d: number) => (d ? `${Math.round((100 * n) / d)} %` : "—");
  const n = (v: number) => v.toLocaleString("fr-FR");
  return (
    <p
      style={{ margin: 0, fontFamily: "var(--font-text)", fontSize: 13, color: "var(--text-muted)", lineHeight: 1.6 }}
      title="Sept jours glissants pour l'activité de la routine ; les variantes comptent les premiers DM envoyés et les maisons qui ont répondu depuis le début."
    >
      <MessageCircle size={14} aria-hidden style={{ verticalAlign: "-2px", marginRight: 6 }} />
      <span style={strong}>Séquence de DM</span> · <span style={strong}>{n(stats.inSequence)}</span> en cours ·{" "}
      <span style={strong}>{n(replied)}</span> {replied > 1 ? "maisons ont répondu" : "maison a répondu"} sur <span style={strong}>{n(sent)}</span> DM ({pct(replied, sent)}) ·{" "}
      <span style={strong}>{n(stats.paused)}</span> en pause · 7 jours : {n(stats.week.comments)} commentaire(s), {n(stats.week.dms)} DM, {n(stats.week.relances)} relance(s),{" "}
      {n(stats.week.replies)} réponse(s) · Variantes :{" "}
      {stats.byVariant.map((v, i) => (
        <React.Fragment key={v.variant}>
          {i > 0 ? " · " : ""}
          <span title={`${DM_VARIANTS.find((d) => d.value === v.variant)?.label ?? v.variant} — ${v.sent} envoyé(s), ${v.replied} réponse(s)${v.sent < 30 ? ", lot incomplet" : ""}`}>
            <span style={strong}>{v.variant}</span> {v.sent} → {v.replied}
          </span>
        </React.Fragment>
      ))}
      .
    </p>
  );
}
