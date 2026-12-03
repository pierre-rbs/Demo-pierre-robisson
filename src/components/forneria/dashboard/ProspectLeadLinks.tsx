"use client";
/**
 * Forneria — la fiche d'un lead du vivier : trois icônes de liens dans le
 * tableau de la Base (site, Instagram, Facebook), et la fenêtre qui les
 * corrige — devenue la fiche du lead, liens PUIS passage social.
 *
 * En icônes parce qu'une colonne de tableau n'a pas la place pour trois URL, et
 * éditables parce que le classeur d'extraction ne remonte pas les réseaux —
 * c'est en repérant qu'on les trouve. La loupe ouvre la recherche Google de la
 * maison : le geste d'avant, quand il n'y a encore rien à afficher.
 *
 * Les deux blocs sont là ensemble parce que le geste l'est aussi : on trouve le
 * compte Instagram, et dans la foulée on s'y abonne. Séparer les deux fenêtres
 * ferait rouvrir la même fiche deux fois de suite.
 */
import * as React from "react";
import { Ban, Check, Facebook, Globe, Instagram, Pencil, Search, Sparkles, ThumbsDown, X } from "lucide-react";
import { Button, Input } from "../ui";
import { LeadSocialPanel } from "./ProspectLeadSocial";
import { LEAD_LINK_FIELDS, LEAD_LINK_LABELS, SOCIAL_NETWORKS, leadSearchUrl } from "@/lib/forneria/crm-leads";
import { LEAD_ENRICH_ESTIMATE_EUR } from "@/lib/forneria/api-pricing";
import type { LeadLinkField, ProspectLeadRow } from "@/lib/forneria/crm-leads";
import { enrichProspectLead, resolveLeadSuggestion, updateProspectLeadLinks } from "@/lib/forneria/actions/crm-leads";

const ICONS: Record<LeadLinkField, typeof Globe> = {
  website: Globe,
  instagramUrl: Instagram,
  facebookUrl: Facebook,
};

/** Rangée compacte d'icônes : allumée = lien qui s'ouvre, éteinte = à trouver.
 *  Puis les trois gestes du repérage, dans l'ordre où on les tente : chercher
 *  soi-même (la loupe), faire chercher (l'étincelle), corriger (le crayon). */
export function LeadLinks({
  lead,
  onEdit,
  onEnrich,
  enriching = false,
}: {
  lead: ProspectLeadRow;
  onEdit: () => void;
  /** Lance la recherche assistée sur cette seule ligne. */
  onEnrich: () => void;
  /** Une recherche tourne (ici ou sur un lot) : on ne la relance pas par-dessus. */
  enriching?: boolean;
}) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
      {LEAD_LINK_FIELDS.map((field) => {
        const Icon = ICONS[field];
        const url = lead[field];
        const label = LEAD_LINK_LABELS[field];
        if (!url) {
          // Un réseau cherché en vain ne se lit pas comme un réseau jamais
          // cherché : c'est ce qui permet de contrôler le repérage de la routine.
          const network = SOCIAL_NETWORKS.find((n) => n.urlField === field);
          const searchedAt = network ? lead[network.searchedField] : null;
          const state = network ? (searchedAt ? `cherché le ${new Date(searchedAt).toLocaleDateString("fr-FR")}, introuvable` : "pas encore cherché") : "inconnu";
          return (
            <span key={field} title={`${label} — ${state}`} aria-label={`${label} : ${state}`} style={{ display: "inline-flex", padding: 3, color: "var(--stone-300)" }}>
              <Icon size={15} />
            </span>
          );
        }
        return (
          <a
            key={field}
            href={url}
            target="_blank"
            rel="noreferrer"
            title={`${label} — ${url}`}
            aria-label={`${label} de ${lead.name}`}
            style={{ display: "inline-flex", padding: 3, color: "var(--ink-700)" }}
          >
            <Icon size={15} />
          </a>
        );
      })}
      <a
        href={leadSearchUrl(lead)}
        target="_blank"
        rel="noreferrer"
        title={`Chercher « ${lead.name} ${lead.city ?? lead.postalCode ?? ""} » sur Google`}
        aria-label={`Chercher ${lead.name} sur Google`}
        style={{ display: "inline-flex", padding: 3, color: "var(--ink-700)" }}
      >
        <Search size={15} />
      </a>
      <button
        type="button"
        onClick={onEnrich}
        disabled={enriching}
        title={
          lead.enrichedAt
            ? `Chercher à nouveau les liens de cette maison (~${LEAD_ENRICH_ESTIMATE_EUR.toFixed(2).replace(".", ",")} €) — déjà cherché le ${new Date(lead.enrichedAt).toLocaleDateString("fr-FR")}`
            : `Faire chercher les liens de cette maison par l'IA (~${LEAD_ENRICH_ESTIMATE_EUR.toFixed(2).replace(".", ",")} €)`
        }
        aria-label={`Chercher les liens de ${lead.name} avec l'IA`}
        style={{
          display: "inline-flex",
          padding: 3,
          border: "none",
          background: "none",
          cursor: enriching ? "wait" : "pointer",
          opacity: enriching ? 0.4 : 1,
          // Déjà cherché : l'étincelle s'éteint, sans disparaître — on peut
          // toujours relancer quand la fiche a bougé.
          color: lead.enrichedAt ? "var(--stone-400)" : "var(--amber-500)",
        }}
      >
        <Sparkles size={15} />
      </button>
      <button
        type="button"
        onClick={onEdit}
        title="Corriger les liens"
        aria-label={`Corriger les liens de ${lead.name}`}
        style={{ display: "inline-flex", padding: 3, marginLeft: 2, border: "none", background: "none", cursor: "pointer", color: "var(--stone-400)" }}
      >
        <Pencil size={13} />
      </button>
    </div>
  );
}

export function LeadLinksModal({
  lead,
  onClose,
  onSaved,
  onDismiss,
}: {
  lead: ProspectLeadRow;
  onClose: () => void;
  onSaved: (lead: ProspectLeadRow) => void;
  /** « Ce n'est pas eux » sur toute la ligne : l'écran parent ouvre l'écartement. */
  onDismiss: () => void;
}) {
  const [values, setValues] = React.useState<Record<LeadLinkField, string>>({
    website: lead.website ?? "",
    instagramUrl: lead.instagramUrl ?? "",
    facebookUrl: lead.facebookUrl ?? "",
  });
  const [busy, setBusy] = React.useState(false);
  const [searching, setSearching] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [suggestions, setSuggestions] = React.useState(lead.linkSuggestions ?? {});
  const [enrichedAt, setEnrichedAt] = React.useState(lead.enrichedAt);
  const [resolving, setResolving] = React.useState<LeadLinkField | null>(null);
  /** Un refus vient de tomber : c'est le moment de proposer d'écarter la fiche. */
  const [refused, setRefused] = React.useState(false);

  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const res = await updateProspectLeadLinks(lead.id, {
      website: values.website.trim() || null,
      instagramUrl: values.instagramUrl.trim() || null,
      facebookUrl: values.facebookUrl.trim() || null,
    });
    setBusy(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    onSaved(res.lead);
    onClose();
  };

  /**
   * Valider ou refuser une proposition. Les deux persistent immédiatement : le
   * « Utiliser » d'avant se contentait de recopier l'URL dans le champ, et il
   * fallait encore penser à Enregistrer.
   */
  const resolve = async (field: LeadLinkField, decision: "accept" | "reject") => {
    setError(null);
    setResolving(field);
    const res = await resolveLeadSuggestion(lead.id, field, decision);
    setResolving(null);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setSuggestions(res.lead.linkSuggestions ?? {});
    if (decision === "accept") {
      setValues((current) => ({ ...current, [field]: res.lead[field] ?? current[field] }));
    } else {
      setRefused(true);
    }
    onSaved(res.lead);
  };

  const runSearch = async () => {
    setError(null);
    setSearching(true);
    const res = await enrichProspectLead(lead.id);
    setSearching(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    // Ce dont le modèle était sûr est déjà en base : on recale les champs
    // dessus, sans écraser ce que l'admin est en train de taper.
    setValues((current) => ({
      website: current.website || res.lead.website || "",
      instagramUrl: current.instagramUrl || res.lead.instagramUrl || "",
      facebookUrl: current.facebookUrl || res.lead.facebookUrl || "",
    }));
    setSuggestions(res.lead.linkSuggestions ?? {});
    setEnrichedAt(res.lead.enrichedAt);
    setRefused(false);
    onSaved(res.lead);
  };

  return (
    <div onClick={onClose} style={{ position: "fixed", inset: 0, zIndex: 80, background: "rgba(20,18,16,0.5)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
      <form
        onClick={(e) => e.stopPropagation()}
        onSubmit={submit}
        // Deux blocs dans la même fenêtre : elle scrolle, plutôt que de pousser
        // le bouton « Enregistrer » sous le pli sur un portable.
        style={{ width: "min(520px, 100%)", maxHeight: "min(88vh, 940px)", overflowY: "auto", background: "var(--surface-card)", borderRadius: "var(--radius-lg)", boxShadow: "var(--shadow-lg)", padding: 24, display: "flex", flexDirection: "column", gap: 14 }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
          <h3 style={{ margin: 0, fontFamily: "var(--font-display)", textTransform: "uppercase", fontSize: 18, color: "var(--ink-900)" }}>{lead.name}</h3>
          <button type="button" onClick={onClose} aria-label="Fermer" style={{ border: "none", background: "none", cursor: "pointer", color: "var(--text-muted)", padding: 4 }}>
            <X size={18} />
          </button>
        </div>

        <p style={{ margin: 0, fontFamily: "var(--font-text)", fontSize: 13, color: "var(--text-muted)" }}>
          L&apos;extraction ne remonte pas les réseaux : c&apos;est ici qu&apos;on les ajoute. Un @pseudo suffit, le lien se reconstitue. Un
          prochain import ne les effacera pas.
        </p>

        {LEAD_LINK_FIELDS.map((field) => (
          <Input
            key={field}
            label={LEAD_LINK_LABELS[field]}
            value={values[field]}
            placeholder={field === "website" ? "pizzeria-du-coin.fr" : "@pizzeriaducoin"}
            onChange={(e) => setValues((current) => ({ ...current, [field]: e.target.value }))}
          />
        ))}

        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <Button type="button" variant="outline" size="sm" iconLeft={<Sparkles size={15} />} onClick={() => void runSearch()} disabled={searching || busy}>
              {searching ? "Recherche en cours…" : enrichedAt ? "Chercher à nouveau" : "Chercher pour moi"}
            </Button>
            <span style={{ fontFamily: "var(--font-text)", fontSize: 12, color: "var(--text-muted)" }}>
              Recherche Google relue par l&apos;IA · ~{LEAD_ENRICH_ESTIMATE_EUR.toFixed(2).replace(".", ",")} €
              {enrichedAt ? ` · déjà cherché le ${new Date(enrichedAt).toLocaleDateString("fr-FR")}` : ""}
            </span>
          </div>

          {LEAD_LINK_FIELDS.map((field) => {
            const found = suggestions[field];
            if (!found) return null;
            const pending = resolving === field;
            return (
              <div key={field} style={{ padding: "10px 12px", background: "var(--amber-100)", borderRadius: "var(--radius-sm)", fontFamily: "var(--font-text)", fontSize: 12.5, color: "var(--ink-800)", display: "flex", flexDirection: "column", gap: 8 }}>
                <strong>
                  {LEAD_LINK_LABELS[field]} — confiance {found.confidence}
                </strong>
                <a href={found.url} target="_blank" rel="noreferrer" style={{ color: "var(--ink-700)", wordBreak: "break-all" }}>
                  {found.url}
                </a>
                {found.why && <span style={{ color: "var(--text-muted)" }}>{found.why}</span>}
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <Button size="sm" variant="olive" iconLeft={<Check size={14} />} disabled={pending || busy} onClick={() => void resolve(field, "accept")}>
                    {pending ? "…" : "C'est bien eux"}
                  </Button>
                  <Button size="sm" variant="outline" iconLeft={<ThumbsDown size={14} />} disabled={pending || busy} onClick={() => void resolve(field, "reject")}>
                    Ce n&apos;est pas eux
                  </Button>
                </div>
              </div>
            );
          })}

          {refused && (
            <div style={{ padding: "10px 12px", background: "var(--cream-200)", borderRadius: "var(--radius-sm)", fontFamily: "var(--font-text)", fontSize: 12.5, color: "var(--ink-800)", display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
              <span>Cette maison ne mène nulle part ?</span>
              <Button size="sm" variant="outline" iconLeft={<Ban size={14} />} onClick={onDismiss} style={{ marginLeft: "auto" }}>
                Écarter ce lead
              </Button>
            </div>
          )}
        </div>

        {/* Le passage social s'enregistre à chaque clic, sans passer par
            « Enregistrer » : une case cochée qu'un Échap ferait disparaître
            serait un mensonge. */}
        <LeadSocialPanel lead={lead} onSaved={onSaved} />

        {error && (
          <div style={{ padding: "10px 14px", borderRadius: "var(--radius-sm)", background: "#fdeeea", color: "var(--tomato-600)", fontFamily: "var(--font-text)", fontSize: 13.5 }}>{error}</div>
        )}

        <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
          <Button type="button" variant="ghost" onClick={onClose} disabled={busy}>
            Annuler
          </Button>
          <Button type="submit" variant="primary" disabled={busy}>
            {busy ? "Enregistrement…" : "Enregistrer"}
          </Button>
        </div>
      </form>
    </div>
  );
}
