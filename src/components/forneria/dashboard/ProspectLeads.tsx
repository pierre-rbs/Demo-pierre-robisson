"use client";
/**
 * Forneria — onglet « Base » : le vivier de prospection, 6 000 fiches d'une
 * extraction Google Places + SIRENE, qu'on fouille pour en tirer des cartes.
 *
 * Les lignes ne traversent jamais le RSC (le payload serait de plusieurs Mo
 * même quand on reste sur le Pipeline) : elles arrivent par server action,
 * cinquante à la fois. Seules les facettes — une trentaine de nombres —
 * viennent du serveur au chargement de la page.
 */
import * as React from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, ArrowUpDown, Ban, History, MessageCircle, RotateCcw, Search, Sparkles, Upload } from "lucide-react";
import { Badge, Button, Card, Input, Select, Tabs, Tag } from "../ui";
import { ProspectLeadImport } from "./ProspectLeadImport";
import { LeadLinks, LeadLinksModal } from "./ProspectLeadLinks";
import { LeadDismissModal } from "./ProspectLeadDismiss";
import { LeadSocialCell } from "./ProspectLeadSocial";
import { DmStatsStrip, LeadDmCell } from "./ProspectLeadDm";
import { DM_VIEWS } from "@/lib/forneria/crm-dm";
import type { DmStats, DmView } from "@/lib/forneria/crm-dm";
import { LEAD_ENRICH_ESTIMATE_EUR } from "@/lib/forneria/api-pricing";
import {
  CONFIDENCE_COLUMN_HELP,
  CONFIDENCE_COLUMN_LABEL,
  LEAD_CONFIDENCE_UI,
  LEAD_NETWORKS_UI,
  LEAD_RECENT_VIEWS,
  LEAD_SCORE_UI,
  LEAD_SORTS,
  LEAD_SOURCES,
  LEAD_STATUSES,
  NO_REASON_KEY,
  OPENING_SORTS,
  SOCIAL_FILTERS,
  departmentLabel,
  formatActivityAt,
  formatLeadOpening,
  leadNetworkKey,
} from "@/lib/forneria/crm-leads";
import type { DismissReason, LeadRecentView, LeadSort, LeadStatus, ProspectLeadFacets, ProspectLeadQuery, ProspectLeadRow, ProspectLeadSource, SocialFilter } from "@/lib/forneria/crm-leads";
import { enrichProspectLead, promoteProspectLeads, restoreProspectLead, searchProspectLeads } from "@/lib/forneria/actions/crm-leads";

const DEFAULT_QUERY: ProspectLeadQuery = { status: "pending", source: "prospects", sort: "score", page: 0 };

/** Au-delà, on demande confirmation : créer trente cartes d'un geste se
 *  regrette vite. */
const CONFIRM_ABOVE = 20;

/** Ce que la colonne « Passage social » raconte. Partagé par l'en-tête et le
 *  filtre, pour que les deux disent la même chose. */
const SOCIAL_COLUMN_HELP =
  "S'abonner au compte de la maison et aimer sa dernière publication avant de lui écrire. « À faire » ne compte que les leads encore au vivier : une fiche écartée n'a plus personne à qui se présenter.";

/** Ce que la colonne « Séquence DM » raconte. */
const DM_COLUMN_HELP =
  "Le commentaire de la veille, le premier DM, deux relances, puis deux mois de pause : où en est chaque maison suivie sur Instagram. La routine s'en charge du mardi au vendredi ; une réponse arrive sur la carte du pipeline, avec la tâche « répondre dans l'heure ».";

/** Ce que mesure la ligne des réseaux : sur quel compte on peut se présenter, et
 *  donc combien de maisons relèvent du compte Instagram de Forneria, de sa Page
 *  Facebook, des deux. Quatre nombres exclusifs, recomptés à chaque
 *  chargement — un lien corrigé s'y voit tout de suite. */
const NETWORK_FACETS_HELP =
  "Les comptes qu'on a repérés sur les fiches encore vivantes (cartes du pipeline comprises, écartées exclues). Une maison n'est comptée qu'une fois : les quatre nombres s'additionnent au vivier vivant.";

/** Le bandeau de sélection est le seul fond sombre de l'écran, et les variants
 *  outline / ghost y sont noir sur noir : on leur repeint bordure et texte. */
const onDarkStyle: React.CSSProperties = { border: "1.5px solid var(--cream-300)", color: "var(--cream-50)" };

const cellStyle: React.CSSProperties = {
  padding: "9px 8px",
  borderTop: "1px solid var(--border-hair)",
  fontFamily: "var(--font-text)",
  fontSize: 13.5,
  color: "var(--ink-800)",
  verticalAlign: "middle",
};
const headStyle: React.CSSProperties = {
  padding: "8px",
  textAlign: "left",
  fontFamily: "var(--font-display)",
  textTransform: "uppercase",
  letterSpacing: "0.04em",
  fontSize: 11.5,
  color: "var(--text-muted)",
  background: "var(--surface-card)",
  position: "sticky",
  top: 0,
  zIndex: 1,
};
const mutedStyle: React.CSSProperties = { fontSize: 12, color: "var(--text-muted)" };
const truncate: React.CSSProperties = { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" };

/* ------------------------------------------------------------------ URL */

function parseQuery(search: string): ProspectLeadQuery {
  const params = new URLSearchParams(search);
  const scores = (params.get("scores") ?? "")
    .split(",")
    .map((v) => Number.parseInt(v, 10))
    .filter((n) => Number.isFinite(n));
  const status = params.get("status") as LeadStatus | null;
  const sort = params.get("sort") as LeadSort | null;
  const source = params.get("source") as ProspectLeadSource | null;
  const social = params.get("social") as SocialFilter | null;
  const recent = params.get("vue") as LeadRecentView | null;
  const dm = params.get("dm") as DmView | null;
  return {
    q: params.get("q") || undefined,
    department: params.get("dep") || undefined,
    scores: scores.length ? scores : undefined,
    segment: params.get("segment") || undefined,
    confidence: params.get("confiance") || undefined,
    dismissReason: params.get("motif") || undefined,
    source: source === "prospects" || source === "reserve" ? source : DEFAULT_QUERY.source,
    withPhone: params.get("tel") === "1" || undefined,
    status: LEAD_STATUSES.some((s) => s.value === status) ? status! : DEFAULT_QUERY.status,
    social: SOCIAL_FILTERS.some((f) => f.value === social) ? social! : undefined,
    recent: LEAD_RECENT_VIEWS.some((v) => v.value === recent) ? recent! : undefined,
    dm: DM_VIEWS.some((v) => v.value === dm) ? dm! : undefined,
    sort: LEAD_SORTS.some((s) => s.value === sort) ? sort! : DEFAULT_QUERY.sort,
    page: Math.max(Number.parseInt(params.get("page") ?? "0", 10) || 0, 0),
  };
}

function serializeQuery(query: ProspectLeadQuery): string {
  const params = new URLSearchParams({ tab: "base" });
  if (query.q) params.set("q", query.q);
  if (query.department) params.set("dep", query.department);
  if (query.scores?.length) params.set("scores", query.scores.join(","));
  if (query.segment) params.set("segment", query.segment);
  if (query.confidence) params.set("confiance", query.confidence);
  if (query.dismissReason) params.set("motif", query.dismissReason);
  if (query.source) params.set("source", query.source);
  if (query.withPhone) params.set("tel", "1");
  if (query.social) params.set("social", query.social);
  if (query.recent) params.set("vue", query.recent);
  if (query.dm) params.set("dm", query.dm);
  if (query.status && query.status !== DEFAULT_QUERY.status) params.set("status", query.status);
  if (query.sort && query.sort !== DEFAULT_QUERY.sort) params.set("sort", query.sort);
  if (query.page) params.set("page", String(query.page));
  return params.toString();
}

function isDefault(query: ProspectLeadQuery): boolean {
  return serializeQuery(query) === serializeQuery(DEFAULT_QUERY);
}

/* ------------------------------------------------------------- Composant */

export function ProspectLeads({ facets, dismissReasons, dmStats }: { facets: ProspectLeadFacets; dismissReasons: DismissReason[]; dmStats: DmStats }) {
  const router = useRouter();
  const [initial] = React.useState<ProspectLeadQuery>(() =>
    typeof window === "undefined" ? DEFAULT_QUERY : parseQuery(window.location.search),
  );
  const [query, setQuery] = React.useState<ProspectLeadQuery>(initial);
  const [text, setText] = React.useState(initial.q ?? "");
  const [rows, setRows] = React.useState<ProspectLeadRow[]>([]);
  const [total, setTotal] = React.useState(0);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);
  const [selected, setSelected] = React.useState<Set<string>>(new Set());
  const [busy, setBusy] = React.useState(false);
  const [importing, setImporting] = React.useState(false);
  /** Lignes passées au pipeline depuis le dernier chargement : elles restent
   *  affichées, marquées, jusqu'au prochain changement de filtre. */
  const [justPromoted, setJustPromoted] = React.useState<Set<string>>(new Set());
  const [editingLinks, setEditingLinks] = React.useState<ProspectLeadRow | null>(null);
  /** Les leads en cours d'écartement — la modale demande les motifs. */
  const [dismissing, setDismissing] = React.useState<ProspectLeadRow[] | null>(null);
  /** Le catalogue de motifs, enrichi sans rechargement quand on en invente un. */
  const [reasons, setReasons] = React.useState(dismissReasons);
  const [enriching, setEnriching] = React.useState<{ done: number; total: number } | null>(null);
  const stopEnrich = React.useRef(false);
  const anchor = React.useRef<number | null>(null);
  const reqId = React.useRef(0);

  /** Un changement de filtre remet la page à 0 : sinon « page 12 » sur un
   *  résultat de trois pages affiche un tableau vide sans explication. */
  const patch = React.useCallback((p: Partial<ProspectLeadQuery>) => {
    setQuery((current) => ({ ...current, ...p, page: p.page ?? 0 }));
  }, []);

  /** Le tri en cours porte-t-il sur la date d'ouverture ? L'en-tête de la
   *  colonne s'allume, et le clic suivant inverse le sens. */
  const openingSort = (OPENING_SORTS as readonly string[]).includes(query.sort ?? "");

  // Le texte attend 300 ms ; les selects et les puces partent tout de suite.
  React.useEffect(() => {
    const timer = setTimeout(() => patch({ q: text.trim() || undefined }), 300);
    return () => clearTimeout(timer);
  }, [text, patch]);

  React.useEffect(() => {
    // Les server actions n'ont pas d'AbortSignal : sans ce garde, la réponse
    // d'une frappe « 3 » peut s'afficher sous la requête « 34 ».
    const id = ++reqId.current;
    setLoading(true);
    searchProspectLeads(query).then((res) => {
      if (id !== reqId.current) return;
      setLoading(false);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setError(null);
      setRows(res.rows);
      setTotal(res.total);
      setSelected(new Set());
      setJustPromoted(new Set());
      anchor.current = null;
    });
    if (typeof window !== "undefined") {
      // history natif plutôt que router.replace : celui-ci referait un
      // aller-retour RSC à chaque frappe.
      window.history.replaceState(null, "", `?${serializeQuery(query)}`);
    }
  }, [query]);

  const reload = React.useCallback(() => setQuery((current) => ({ ...current })), []);

  /** Le surlignage bleu que Maj+clic laisse derrière lui : on l'efface, sinon
   *  la moitié du tableau reste peinte et le geste a l'air d'avoir raté. */
  const dropTextSelection = () => {
    if (typeof window !== "undefined") window.getSelection()?.removeAllRanges();
  };

  const toggle = (index: number, id: string, shiftKey: boolean) => {
    if (shiftKey) dropTextSelection();
    setSelected((current) => {
      const next = new Set(current);
      const range = shiftKey && anchor.current !== null ? [Math.min(anchor.current, index), Math.max(anchor.current, index)] : [index, index];
      const adding = !current.has(id);
      for (let i = range[0]; i <= range[1]; i++) {
        const row = rows[i];
        if (!row) continue;
        if (adding) next.add(row.id);
        else next.delete(row.id);
      }
      return next;
    });
    anchor.current = index;
  };

  /** Maj+clic n'importe où sur la ligne, et pas seulement sur la case de treize
   *  pixels : le geste du gestionnaire de fichiers, qui prend tout entre la
   *  dernière case cochée et celle-ci. Un clic sans Maj ne coche rien — les
   *  lignes restent lisibles et leur texte copiable. */
  const extendFromRow = (index: number, event: React.MouseEvent<HTMLTableRowElement>) => {
    if (!event.shiftKey) return;
    // Les boutons, liens et cases gardent leur propre geste.
    if ((event.target as HTMLElement).closest("button, a, input, select, textarea, label")) return;
    event.preventDefault();
    dropTextSelection();
    const from = anchor.current ?? index;
    setSelected((current) => {
      const next = new Set(current);
      for (let i = Math.min(from, index); i <= Math.max(from, index); i++) {
        const row = rows[i];
        if (row) next.add(row.id);
      }
      return next;
    });
    anchor.current = index;
  };

  const promote = async (ids: string[]) => {
    if (ids.length > CONFIRM_ABOVE && !window.confirm(`Tu vas envoyer ${ids.length} fiches dans « À prospecter » — autant de cartes à traiter. Confirmer ?`)) return;
    setBusy(true);
    const res = await promoteProspectLeads(ids);
    setBusy(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setError(null);
    // La ligne ne s'évapore pas sous le curseur : elle se marque, et sortira au
    // prochain changement de filtre.
    setJustPromoted((current) => new Set([...current, ...ids]));
    setSelected(new Set());
    router.refresh();
  };

  /**
   * Cherche les liens de chaque lead sélectionné. Séquentiel et interruptible :
   * chaque passe coûte, l'admin doit pouvoir arrêter en cours de route sans
   * perdre ce qui est déjà trouvé.
   */
  const enrich = async (ids: string[]) => {
    const note = (ids.length * LEAD_ENRICH_ESTIMATE_EUR).toFixed(2).replace(".", ",");
    // Un clic sur une seule ligne : on nomme la maison, c'est elle qu'on a sous
    // les yeux — pas « 1 lead ».
    const who = ids.length === 1 ? rows.find((row) => row.id === ids[0])?.name : undefined;
    const what = who ?? `${ids.length} lead${ids.length > 1 ? "s" : ""}`;
    if (!window.confirm(`Chercher les liens de ${what} sur Google, relus par l'IA ?\nCoût estimé : ~${note} €.`)) return;
    setError(null);
    stopEnrich.current = false;
    setEnriching({ done: 0, total: ids.length });
    let applied = 0;
    let suggested = 0;
    let failed = 0;
    for (const [index, id] of ids.entries()) {
      if (stopEnrich.current) break;
      const res = await enrichProspectLead(id);
      setEnriching({ done: index + 1, total: ids.length });
      if (res.ok) {
        applied += res.applied;
        suggested += res.suggested;
        setRows((current) => current.map((row) => (row.id === res.lead.id ? res.lead : row)));
      } else {
        failed += 1;
        // Une clé manquante ou un refus d'authentification ne se règlent pas en
        // insistant quarante fois : on s'arrête au premier coup dur.
        if (index === 0) {
          setError(res.error);
          break;
        }
      }
    }
    setEnriching(null);
    setSelected(new Set());
    if (applied || suggested) {
      setError(null);
      setNotice(`${applied} lien${applied > 1 ? "s" : ""} ajouté${applied > 1 ? "s" : ""}, ${suggested} à valider${failed ? ` · ${failed} en échec` : ""}.`);
    } else if (!failed) {
      setError(null);
      setNotice(`Rien trouvé pour ${what} — la maison n'a peut-être vraiment rien en ligne.`);
    }
    router.refresh();
  };

  /** Ouvre la fenêtre des motifs : rien ne sort du vivier sans qu'on ait dit
   *  pourquoi. */
  const askDismiss = (leads: ProspectLeadRow[]) => {
    setError(null);
    setDismissing(leads);
  };

  const onDismissed = () => {
    setDismissing(null);
    setSelected(new Set());
    reload();
    router.refresh();
  };

  const restore = async (id: string) => {
    setBusy(true);
    const res = await restoreProspectLead(id);
    setBusy(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setError(null);
    reload();
    router.refresh();
  };

  const page = query.page ?? 0;
  const lastPage = Math.max(Math.ceil(total / 50) - 1, 0);
  const allOnPage = rows.length > 0 && rows.every((row) => selected.has(row.id));

  return (
    <div className="forn-leads" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 16, flexWrap: "wrap" }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 6, maxWidth: 620 }}>
          <p style={{ margin: 0, fontFamily: "var(--font-text)", fontSize: 13.5, color: "var(--text-muted)" }}>
            {facets.total.toLocaleString("fr-FR")} fiches en base · {facets.pending.toLocaleString("fr-FR")} jamais touchées ·{" "}
            {facets.promoted.toLocaleString("fr-FR")} devenues des cartes · {facets.dismissed.toLocaleString("fr-FR")} écartées. Le score 6 est le plus
            chaud : pas de site, et la maison vient d&apos;ouvrir.
          </p>
          <p
            style={{ margin: 0, fontFamily: "var(--font-text)", fontSize: 13.5, color: "var(--text-muted)" }}
            title={NETWORK_FACETS_HELP}
          >
            Réseaux repérés{" "}
            <span style={{ color: "var(--text-subtle)" }}>(écartées mises à part)</span> :{" "}
            {LEAD_NETWORKS_UI.map((n, i) => (
              <React.Fragment key={n.key}>
                {i > 0 ? " · " : ""}
                <strong style={{ fontWeight: 600, color: "var(--ink-700)" }}>{facets.network[n.key].toLocaleString("fr-FR")}</strong> {n.phrase}
              </React.Fragment>
            ))}
            .
          </p>
        </div>
        <Button variant="outline" size="sm" iconLeft={<Upload size={15} />} onClick={() => setImporting(true)}>
          Importer un fichier
        </Button>
      </div>

      {/* Ce que la routine quotidienne a fait, et donc à qui écrire. Une vue
          repart des filtres par défaut : c'est sur ce périmètre que son nombre
          est compté, et il doit tomber juste. */}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontFamily: "var(--font-text)", fontSize: 13, fontWeight: 600, color: "var(--ink-700)" }}>
          <History size={15} aria-hidden />
          Travail récent
        </span>
        {LEAD_RECENT_VIEWS.map((view) => {
          const on = query.recent === view.value;
          return (
            <Tag
              key={view.value}
              selected={on}
              title={view.help}
              onClick={() => {
                if (on) {
                  patch({ recent: undefined, sort: query.sort === view.kind ? DEFAULT_QUERY.sort : query.sort });
                  return;
                }
                setText("");
                setQuery({ ...DEFAULT_QUERY, recent: view.value, sort: view.kind });
              }}
            >
              {view.label} ({facets.recent[view.value].toLocaleString("fr-FR")})
            </Tag>
          );
        })}
      </div>

      {/* La séquence de DM : ses vues portent sur le vivier VIVANT, cartes
          comprises — une maison en séquence a sa carte au pipeline, et la vue
          « À traiter » la cacherait. Le statut passe donc à « Tous ». */}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontFamily: "var(--font-text)", fontSize: 13, fontWeight: 600, color: "var(--ink-700)" }}>
          <MessageCircle size={15} aria-hidden />
          Séquence de DM
        </span>
        {DM_VIEWS.map((view) => {
          const on = query.dm === view.value;
          return (
            <Tag
              key={view.value}
              selected={on}
              title={view.help}
              onClick={() => {
                if (on) {
                  patch({ dm: undefined, status: DEFAULT_QUERY.status, sort: query.sort === "dm" ? DEFAULT_QUERY.sort : query.sort });
                  return;
                }
                setText("");
                setQuery({ ...DEFAULT_QUERY, status: "all", dm: view.value, sort: view.value === "dm_a_commencer" ? DEFAULT_QUERY.sort : "dm" });
              }}
            >
              {view.label} ({facets.dm[view.value].toLocaleString("fr-FR")})
            </Tag>
          );
        })}
      </div>
      <DmStatsStrip stats={dmStats} />

      <Card style={{ padding: 14, display: "flex", flexDirection: "column", gap: 12 }}>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "flex-end" }}>
          <Input
            iconLeft={<Search size={16} />}
            placeholder="Nom, ville, code postal, adresse…"
            value={text}
            onChange={(e) => setText(e.target.value)}
            containerStyle={{ flex: 1, minWidth: 220 }}
          />
          <Select label="Département" value={query.department ?? ""} onChange={(e) => patch({ department: e.target.value || undefined })} containerStyle={{ minWidth: 190 }}>
            <option value="">Tous</option>
            {facets.byDepartment.map((d) => (
              <option key={d.code} value={d.code}>
                {departmentLabel(d.code)} ({d.count.toLocaleString("fr-FR")})
              </option>
            ))}
          </Select>
          <Select label="Présence en ligne" value={query.segment ?? ""} onChange={(e) => patch({ segment: e.target.value || undefined })} containerStyle={{ minWidth: 180 }}>
            <option value="">Toutes</option>
            {facets.bySegment.map((s) => (
              <option key={s.value} value={s.value}>
                {s.value} ({s.count.toLocaleString("fr-FR")})
              </option>
            ))}
          </Select>
          <Select
            label="Passage social"
            title={SOCIAL_COLUMN_HELP}
            value={query.social ?? ""}
            onChange={(e) => patch({ social: (e.target.value || undefined) as SocialFilter | undefined })}
            containerStyle={{ minWidth: 185 }}
          >
            <option value="">Tous</option>
            {SOCIAL_FILTERS.map((f) => (
              <option key={f.value} value={f.value}>
                {f.label}
              </option>
            ))}
          </Select>
          <Select
            label={CONFIDENCE_COLUMN_LABEL}
            title={CONFIDENCE_COLUMN_HELP}
            value={query.confidence ?? ""}
            onChange={(e) => patch({ confidence: e.target.value || undefined })}
            containerStyle={{ minWidth: 175 }}
          >
            <option value="">Toutes</option>
            {facets.byConfidence.map((c) => (
              <option key={c.value} value={c.value}>
                {LEAD_CONFIDENCE_UI[c.value]?.short ?? c.value} ({c.count.toLocaleString("fr-FR")})
              </option>
            ))}
          </Select>
          {/* Le motif ne veut rien dire ailleurs que dans la vue des écartés. */}
          {query.status === "dismissed" && (
            <Select label="Motif" value={query.dismissReason ?? ""} onChange={(e) => patch({ dismissReason: e.target.value || undefined })} containerStyle={{ minWidth: 210 }}>
              <option value="">Tous</option>
              {facets.byDismissReason.map((r) => (
                <option key={r.value} value={r.value}>
                  {r.value === NO_REASON_KEY ? "Sans motif" : r.value} ({r.count.toLocaleString("fr-FR")})
                </option>
              ))}
            </Select>
          )}
          <Select label="Trier par" value={query.sort ?? "score"} onChange={(e) => patch({ sort: e.target.value as LeadSort })} containerStyle={{ minWidth: 170 }}>
            {LEAD_SORTS.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </Select>
        </div>

        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          {facets.byScore.map((s) => {
            const on = query.scores?.includes(s.value) ?? false;
            return (
              <Tag
                key={s.value}
                selected={on}
                title={LEAD_SCORE_UI[s.value]?.label}
                onClick={() => {
                  const current = new Set(query.scores ?? []);
                  if (on) current.delete(s.value);
                  else current.add(s.value);
                  patch({ scores: current.size ? [...current].sort((a, b) => b - a) : undefined });
                }}
              >
                {s.value} ({s.count.toLocaleString("fr-FR")})
              </Tag>
            );
          })}
          <span style={{ width: 1, height: 22, background: "var(--border-hair)", margin: "0 4px" }} />
          {LEAD_SOURCES.map((s) => (
            <Tag key={s.value} selected={query.source === s.value} onClick={() => patch({ source: query.source === s.value ? undefined : s.value })}>
              {s.label}
            </Tag>
          ))}
          <Tag selected={!!query.withPhone} onClick={() => patch({ withPhone: query.withPhone ? undefined : true })}>
            Avec téléphone
          </Tag>
          <div style={{ marginLeft: "auto", display: "flex", gap: 8, alignItems: "center" }}>
            <Tabs
              items={LEAD_STATUSES.map((s) => ({ value: s.value, label: s.label }))}
              value={query.status ?? "pending"}
              // Le motif ne filtre que les écartés : le traîner ailleurs viderait
              // le tableau sans que rien ne l'explique.
              onChange={(v) => patch({ status: v as LeadStatus, dismissReason: v === "dismissed" ? query.dismissReason : undefined })}
            />
            {!isDefault(query) && (
              <Button
                variant="ghost"
                size="sm"
                iconLeft={<RotateCcw size={14} />}
                onClick={() => {
                  setText("");
                  setQuery({ ...DEFAULT_QUERY });
                }}
              >
                Réinitialiser
              </Button>
            )}
          </div>
        </div>
      </Card>

      {error && (
        <div style={{ padding: "10px 14px", borderRadius: "var(--radius-sm)", background: "#fdeeea", color: "var(--tomato-600)", fontFamily: "var(--font-text)", fontSize: 13.5 }}>{error}</div>
      )}

      {notice && (
        <div style={{ padding: "10px 14px", borderRadius: "var(--radius-sm)", background: "var(--basil-50)", color: "var(--basil-700)", fontFamily: "var(--font-text)", fontSize: 13.5, display: "flex", justifyContent: "space-between", gap: 12 }}>
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)} aria-label="Masquer" style={{ border: "none", background: "none", cursor: "pointer", color: "inherit" }}>
            ×
          </button>
        </div>
      )}

      {enriching && (
        <div role="status" aria-live="polite" style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 14px", background: "var(--cream-200)", borderRadius: "var(--radius-md)", fontFamily: "var(--font-text)", fontSize: 13.5 }}>
          <span>
            Recherche des liens — {enriching.done} / {enriching.total}
          </span>
          <Button size="sm" variant="ghost" onClick={() => (stopEnrich.current = true)} style={{ marginLeft: "auto" }}>
            Arrêter
          </Button>
        </div>
      )}

      {selected.size > 0 && (
        <div role="status" aria-live="polite" style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", padding: "10px 14px", background: "var(--ink-900)", color: "var(--cream-50)", borderRadius: "var(--radius-md)" }}>
          <strong style={{ fontFamily: "var(--font-text)", fontSize: 14 }}>
            {selected.size} lead{selected.size > 1 ? "s" : ""} sélectionné{selected.size > 1 ? "s" : ""}
          </strong>
          {/* Le geste ne se devine pas : on le dit une fois la barre ouverte. */}
          <span style={{ fontFamily: "var(--font-text)", fontSize: 12.5, color: "var(--cream-200)", opacity: 0.85 }}>
            Maj+clic sur une autre ligne pour prendre tout ce qui les sépare
          </span>
          <div style={{ marginLeft: "auto", display: "flex", gap: 8 }}>
            <Button size="sm" variant="olive" iconLeft={<ArrowRight size={14} />} disabled={busy} onClick={() => void promote([...selected])}>
              À prospecter ({selected.size})
            </Button>
            <Button size="sm" variant="outline" style={onDarkStyle} disabled={busy || !!enriching} iconLeft={<Sparkles size={14} />} onClick={() => void enrich([...selected])}>
              Chercher les liens
            </Button>
            <Button
              size="sm"
              variant="outline"
              style={onDarkStyle}
              iconLeft={<Ban size={14} />}
              disabled={busy || !!enriching}
              onClick={() => askDismiss(rows.filter((row) => selected.has(row.id)))}
            >
              Écarter
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())} style={{ color: "var(--cream-200)" }}>
              Annuler
            </Button>
          </div>
        </div>
      )}

      <Card style={{ padding: 0, overflow: "hidden" }}>
        <div className="forn-scroll-x" style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", minWidth: 1500, borderCollapse: "collapse", tableLayout: "fixed" }}>
            <colgroup>
              <col style={{ width: 34 }} />
              <col style={{ width: 54 }} />
              <col />
              <col style={{ width: 150 }} />
              <col style={{ width: 124 }} />
              <col style={{ width: 132 }} />
              <col style={{ width: 158 }} />
              <col style={{ width: 118 }} />
              <col style={{ width: 146 }} />
              <col style={{ width: 136 }} />
              {/* Deux boutons de plein droit : « écarter » n'est plus une icône
                  qu'on prenait pour « masquer ». */}
              <col style={{ width: 272 }} />
            </colgroup>
            <thead>
              <tr>
                <th scope="col" style={headStyle}>
                  <input
                    type="checkbox"
                    checked={allOnPage}
                    aria-label="Sélectionner les leads de la page"
                    onChange={() => setSelected(allOnPage ? new Set() : new Set(rows.map((r) => r.id)))}
                  />
                </th>
                <th scope="col" style={headStyle}>Score</th>
                <th scope="col" style={headStyle}>Nom</th>
                <th scope="col" style={headStyle}>Ville</th>
                {/* Le seul en-tête qui trie : c'est par cette colonne qu'on
                    remonte les maisons qui ouvrent bientôt. */}
                <th scope="col" style={headStyle} aria-sort={openingSort ? (query.sort === "recent" ? "descending" : "ascending") : "none"}>
                  <button
                    type="button"
                    onClick={() => patch({ sort: query.sort === "recent" ? "oldest" : "recent" })}
                    title="Trier par date d'ouverture — les ouvertures à venir en tête"
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 4,
                      border: "none",
                      background: "none",
                      padding: 0,
                      cursor: "pointer",
                      font: "inherit",
                      letterSpacing: "inherit",
                      textTransform: "inherit",
                      color: openingSort ? "var(--ink-800)" : "inherit",
                    }}
                  >
                    Ouverture
                    <ArrowUpDown size={12} aria-hidden style={{ opacity: openingSort ? 1 : 0.45 }} />
                    {openingSort && <span aria-hidden>{query.sort === "recent" ? "↓" : "↑"}</span>}
                  </button>
                </th>
                <th scope="col" style={headStyle}>Téléphone</th>
                <th scope="col" style={headStyle}>Présence en ligne</th>
                <th scope="col" style={headStyle} title={CONFIDENCE_COLUMN_HELP}>
                  {CONFIDENCE_COLUMN_LABEL}{" "}
                  <span aria-hidden style={{ borderBottom: "1px dotted currentColor", cursor: "help" }}>
                    ?
                  </span>
                </th>
                <th scope="col" style={headStyle} title={SOCIAL_COLUMN_HELP}>
                  Passage social{" "}
                  <span aria-hidden style={{ borderBottom: "1px dotted currentColor", cursor: "help" }}>
                    ?
                  </span>
                </th>
                <th scope="col" style={headStyle} title={DM_COLUMN_HELP}>
                  Séquence DM{" "}
                  <span aria-hidden style={{ borderBottom: "1px dotted currentColor", cursor: "help" }}>
                    ?
                  </span>
                </th>
                <th scope="col" style={headStyle} />
              </tr>
            </thead>
            <tbody>
              {rows.map((lead, index) => {
                const ui = lead.score ? LEAD_SCORE_UI[lead.score] : undefined;
                return (
                  <tr
                    key={lead.id}
                    onMouseDown={(e) => extendFromRow(index, e)}
                    style={{ background: selected.has(lead.id) ? "var(--cream-100)" : undefined }}
                  >
                    <td style={cellStyle}>
                      <input
                        type="checkbox"
                        checked={selected.has(lead.id)}
                        aria-label={`Sélectionner ${lead.name}`}
                        title="Maj+clic : prendre toutes les fiches depuis la dernière case cochée"
                        onChange={(e) => toggle(index, lead.id, (e.nativeEvent as MouseEvent).shiftKey)}
                      />
                    </td>
                    <td style={cellStyle}>
                      {lead.score ? (
                        <Badge tone={ui?.tone ?? "neutral"} solid={ui?.solid} title={ui?.label} aria-label={`Score ${lead.score} sur 6`}>
                          {lead.score}
                        </Badge>
                      ) : (
                        <span style={{ color: "var(--stone-400)" }}>—</span>
                      )}
                    </td>
                    <td style={cellStyle}>
                      <div style={{ ...truncate, fontWeight: 700, fontSize: 14, color: "var(--ink-900)" }} title={lead.name}>
                        {lead.name}
                      </div>
                      <div style={{ ...truncate, ...mutedStyle }}>
                        {lead.managerName ?? (lead.source === "reserve" ? "Réserve — à vérifier" : lead.address ?? "")}
                      </div>
                      {/* Pourquoi cette fiche a été écartée : l'information
                          n'était visible nulle part, pas même ici. */}
                      {lead.dismissedAt && (
                        <div style={{ display: "flex", gap: 4, flexWrap: "wrap", marginTop: 4 }}>
                          {lead.dismissedReasons.length ? (
                            lead.dismissedReasons.map((reason) => (
                              <Badge key={reason} tone="neutral" style={{ fontSize: 10.5, letterSpacing: "0.04em" }}>
                                {reason}
                              </Badge>
                            ))
                          ) : (
                            <span style={{ ...mutedStyle, fontStyle: "italic" }}>Écarté sans motif</span>
                          )}
                        </div>
                      )}
                    </td>
                    <td style={cellStyle}>
                      <div style={truncate} title={lead.city ?? ""}>{lead.city ?? "—"}</div>
                      <div style={{ ...mutedStyle, fontVariantNumeric: "tabular-nums" }}>{lead.postalCode ?? ""}</div>
                    </td>
                    <td style={{ ...cellStyle, fontVariantNumeric: "tabular-nums" }}>
                      {(() => {
                        const opening = formatLeadOpening(lead.openedOn);
                        if (!opening) return <span style={{ color: "var(--stone-400)" }} title="Date d'ouverture inconnue (absente de SIRENE)">—</span>;
                        return (
                          <>
                            <div>{opening.date}</div>
                            {opening.upcoming ? (
                              <Badge tone="tomato" solid style={{ marginTop: 2 }} title="La maison n'a pas encore ouvert : personne ne lui a encore vendu de site">
                                {opening.age}
                              </Badge>
                            ) : (
                              <div style={{ ...mutedStyle, color: opening.young ? "var(--tomato-700)" : "var(--text-muted)" }}>{opening.age}</div>
                            )}
                          </>
                        );
                      })()}
                    </td>
                    <td style={{ ...cellStyle, fontVariantNumeric: "tabular-nums" }}>
                      {lead.phone ? (
                        <a href={`tel:${lead.phone.replace(/\s/g, "")}`} style={{ color: "var(--ink-800)" }}>
                          {lead.phone}
                        </a>
                      ) : (
                        <span style={{ color: "var(--stone-400)" }}>—</span>
                      )}
                    </td>
                    <td style={cellStyle}>
                      <Badge tone={lead.segment === "Aucun site" ? "basil" : "neutral"} title={lead.linkDetail ? `Lien : ${lead.linkDetail}` : undefined}>
                        {lead.segment ?? "—"}
                      </Badge>
                      <div style={{ marginTop: 3 }}>
                        <LeadLinks
                          lead={lead}
                          onEdit={() => setEditingLinks(lead)}
                          onEnrich={() => void enrich([lead.id])}
                          enriching={!!enriching}
                        />
                      </div>
                      {query.sort === "links" && lead.enrichedAt && (
                        <div style={{ ...mutedStyle, marginTop: 2 }} title="Dernière recherche des comptes de cette maison, trouvés ou non">
                          fouillée {formatActivityAt(lead.enrichedAt)?.text}
                        </div>
                      )}
                      {lead.linkSuggestions && Object.keys(lead.linkSuggestions).length > 0 && (
                        // Un vrai bouton, et pas le lien discret d'avant : c'est
                        // le geste qui fait avancer la fiche, il doit se voir.
                        <button
                          type="button"
                          onClick={() => setEditingLinks(lead)}
                          aria-label={`Arbitrer les liens trouvés pour ${lead.name}`}
                          style={{ marginTop: 4, border: "none", background: "none", padding: 0, cursor: "pointer" }}
                        >
                          <Badge tone="amber" solid style={{ boxShadow: "var(--shadow-sm)", gap: 5 }}>
                            <Sparkles size={12} />
                            {Object.keys(lead.linkSuggestions).length} à valider
                          </Badge>
                        </button>
                      )}
                    </td>
                    <td style={cellStyle}>
                      {lead.confidence ? (
                        <Badge tone={LEAD_CONFIDENCE_UI[lead.confidence]?.tone ?? "neutral"} title={LEAD_CONFIDENCE_UI[lead.confidence]?.help ?? CONFIDENCE_COLUMN_HELP}>
                          {LEAD_CONFIDENCE_UI[lead.confidence]?.short ?? lead.confidence}
                        </Badge>
                      ) : (
                        <span style={{ color: "var(--stone-400)" }} title={CONFIDENCE_COLUMN_HELP}>
                          —
                        </span>
                      )}
                    </td>
                    <td style={cellStyle}>
                      <LeadSocialCell lead={lead} onOpen={() => setEditingLinks(lead)} />
                    </td>
                    <td style={cellStyle}>
                      <LeadDmCell lead={lead} />
                    </td>
                    <td style={{ ...cellStyle, textAlign: "right" }}>
                      {lead.prospectId || justPromoted.has(lead.id) ? (
                        <span style={{ fontSize: 12.5, color: "var(--basil-700)", fontFamily: "var(--font-text)" }} title="Une carte l'attend dans la colonne « À prospecter »">
                          Carte créée
                        </span>
                      ) : lead.dismissedAt ? (
                        <Button size="sm" variant="outline" disabled={busy} onClick={() => void restore(lead.id)}>
                          Ré-inclure
                        </Button>
                      ) : (
                        <div style={{ display: "inline-flex", gap: 6, alignItems: "center" }}>
                          <Button
                            size="sm"
                            variant="olive"
                            iconLeft={<ArrowRight size={14} />}
                            title="Envoie la fiche dans la colonne « À prospecter » du kanban"
                            disabled={busy}
                            onClick={() => void promote([lead.id])}
                          >
                            À prospecter
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            iconLeft={<Ban size={14} />}
                            title="Sort la fiche des listes de travail, en disant pourquoi"
                            disabled={busy}
                            onClick={() => askDismiss([lead])}
                          >
                            Écarter
                          </Button>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
              {!rows.length && (
                <tr>
                  <td colSpan={10} style={{ ...cellStyle, textAlign: "center", padding: "40px 8px", color: "var(--text-muted)" }}>
                    {loading ? "Chargement…" : facets.total === 0 ? "La base est vide — importe un fichier d'extraction pour la remplir." : "Aucun lead ne correspond à ces filtres."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>

      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 16 }}>
        <Button size="sm" variant="outline" disabled={page <= 0 || loading} onClick={() => patch({ page: page - 1 })}>
          ‹ Précédent
        </Button>
        <span style={{ fontFamily: "var(--font-text)", fontSize: 13, color: "var(--text-muted)" }} aria-live="polite">
          {total ? `${(page * 50 + 1).toLocaleString("fr-FR")}–${Math.min((page + 1) * 50, total).toLocaleString("fr-FR")} sur ${total.toLocaleString("fr-FR")}` : "—"}
        </span>
        <Button size="sm" variant="outline" disabled={page >= lastPage || loading} onClick={() => patch({ page: page + 1 })}>
          Suivant ›
        </Button>
      </div>

      {importing && <ProspectLeadImport onClose={() => setImporting(false)} onImported={reload} />}

      {editingLinks && (
        <LeadLinksModal
          lead={editingLinks}
          onClose={() => setEditingLinks(null)}
          onSaved={(saved) => {
            const before = rows.find((row) => row.id === saved.id);
            setRows((current) => current.map((row) => (row.id === saved.id ? saved : row)));
            setEditingLinks((current) => (current && current.id === saved.id ? saved : current));
            // Les compteurs du chapô viennent du serveur : un compte qui
            // apparaît ou disparaît ne s'y voit qu'après un rechargement. On ne
            // le paie que là — corriger un site web ou aimer une publication ne
            // déplace aucun de ces quatre nombres.
            if (!before || leadNetworkKey(before) !== leadNetworkKey(saved)) router.refresh();
          }}
          onDismiss={() => {
            const lead = editingLinks;
            setEditingLinks(null);
            askDismiss([lead]);
          }}
        />
      )}

      {dismissing && (
        <LeadDismissModal
          leadIds={dismissing.map((lead) => lead.id)}
          leadName={dismissing[0]?.name}
          reasons={reasons}
          onReasons={setReasons}
          onClose={() => setDismissing(null)}
          onDone={onDismissed}
        />
      )}
    </div>
  );
}
