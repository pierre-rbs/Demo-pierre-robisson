"use client";
/**
 * Forneria — panneau de détail d'une carte du kanban de prospection.
 *
 * Refonte du 25/09/2026 (maquette : canevas « Fiche prospect CRM ») : on lit
 * la fiche avant de l'éditer. En tête, qui et comment le joindre, l'étape du
 * pipeline en barre cliquable, les gestes rangés par usage (site démo,
 * contact, messages auto). Dessous, deux colonnes : à gauche le fil — la
 * prochaine action épinglée, la consignation en un bloc, l'historique rangé
 * par jour —, à droite la fiche en lecture, par blocs courts qu'un crayon
 * passe en édition ; ce qui sert rarement (témoignage, suppression) est
 * replié. Sous 960 px, les deux colonnes deviennent deux onglets.
 */
import * as React from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeftRight,
  CalendarClock,
  CalendarPlus,
  Check,
  ChevronRight,
  Copy,
  ExternalLink,
  FileText,
  Flag,
  Gift,
  Globe,
  Instagram,
  Mail,
  MessageCircle,
  MessageCircleOff,
  Paperclip,
  Pencil,
  Phone,
  RefreshCw,
  Send,
  Store,
  Target,
  Trash2,
  X,
} from "lucide-react";
import { Badge, Button, IconButton, Input, Select, Switch, Textarea } from "../ui";
import { MenuFileField } from "../onboarding/MenuFileField";
import { TaskLogModal } from "./TaskLogModal";
import { NextStepModal } from "./NextStepModal";
import { HoursEditor } from "./HoursEditor";
import { SaveStatus } from "./SaveStatus";
import { useAutoSave } from "@/hooks/useAutoSave";
import { DAYS, PROSPECT_DEFAULT_SCHEDULE } from "@/lib/forneria/defaults";
import { fmtSlots } from "@/lib/forneria/availability";
import type { WeekSchedule } from "@/lib/forneria/types";
import {
  createDemoPizzeriaForProspect,
  deleteProspect,
  deleteProspectEntry,
  getProspectCosts,
  getProspectEntries,
  getProspectInviteLink,
  getProspectLetters,
  getProspectScripts,
  logProspectEntry,
  moveProspect,
  sendProspectLetter,
  setProspectEntryDone,
  setProspectInviteTrial,
  setProspectSitePublished,
  updateProspect,
  updateProspectEntry,
} from "@/lib/forneria/actions/crm";
import { PROSPECT_OFFER_MONTHS, TRIAL_OFFER_MONTHS, trialOfferLabel } from "@/lib/forneria/subscription";
import { switchPizzeria } from "@/lib/forneria/actions/platform";
import {
  CONTACT_METHODS,
  ENTRY_KINDS,
  EVENT_TAGS,
  PROSPECT_STAGES,
  type ContactMethod,
  type ProspectCostBreakdown,
  type ProspectEmailRow,
  type ProspectEntryKind,
  type ProspectEntryRow,
  type ProspectLetterRow,
  type ProspectRow,
  type ProspectScriptRow,
  type ProspectStage,
} from "@/lib/forneria/crm-stages";
import { InlineEmailComposer, EmailViewModal, EmailDeliveryBadge } from "./ProspectEmailComposer";
import { getProspectEmails } from "@/lib/forneria/actions/crm-email";
import { getProspectLead, setProspectLeadDmStopped } from "@/lib/forneria/actions/crm-leads";
import { LEAD_SCORE_UI } from "@/lib/forneria/crm-leads";
import { DM_STAGE_UI, dmStage, dmStateLine } from "@/lib/forneria/crm-dm";
import type { ProspectLeadRow } from "@/lib/forneria/crm-leads";
import { emailExcerpt, mergeFeed, type FeedItem } from "@/lib/forneria/crm-feed";
import { plainToRichHtml, richTextIsEmpty } from "@/lib/forneria/rich-text";
import { uploadImage } from "@/lib/forneria/upload";
import { platformBaseUrl, prospectUnsubscribeUrl, publicBaseUrl } from "@/lib/forneria/public-url";
import { LETTER_DEFAULTS } from "@/lib/forneria/prospect-letter";
import { CUISINES, CUISINE_META, cuisineMeta } from "@/lib/forneria/cuisines";
import { fmtPrice } from "@/lib/forneria/format";

const fmtDateTime = (iso: string) =>
  `${new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" })} à ${new Date(iso).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}`;
const fmtTime = (iso: string) => new Date(iso).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
/** « mar. 13 oct., 14:30 » — une échéance, lue d'un coup d'œil. */
const fmtShortDateTime = (iso: string) =>
  `${new Date(iso).toLocaleDateString("fr-FR", { weekday: "short", day: "numeric", month: "short" })}, ${fmtTime(iso)}`;
const fmtShortDate = (iso: string) => new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "short" });

/** Clé du jour local d'une date : les titres du fil regroupent par jour. */
const dayKey = (iso: string) => {
  const d = new Date(iso);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
};

/** « Aujourd'hui », « Hier », « Mardi 22 septembre » (l'année si elle diffère). */
function dayLabel(iso: string, now = new Date()): string {
  const d = new Date(iso);
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (dayKey(iso) === dayKey(now.toISOString())) return "Aujourd'hui";
  if (dayKey(iso) === dayKey(yesterday.toISOString())) return "Hier";
  const label = d.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", ...(d.getFullYear() !== now.getFullYear() ? { year: "numeric" } : {}) });
  return label.charAt(0).toUpperCase() + label.slice(1);
}
/** Valeur locale pour <input type="datetime-local"> (pas d'ISO : il est en UTC). */
const toLocalDateTimeInput = (d: Date) => {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

const sectionTitle: React.CSSProperties = {
  margin: "0 0 12px",
  fontFamily: "var(--font-display)",
  textTransform: "uppercase",
  fontSize: 14.5,
  letterSpacing: "0.04em",
  color: "var(--ink-900)",
};

/** Petites capitales des titres de bloc et de jour (Oswald). */
const eyebrowStyle: React.CSSProperties = {
  fontFamily: "var(--font-display)",
  fontSize: 12,
  fontWeight: 600,
  letterSpacing: "0.08em",
  textTransform: "uppercase",
  color: "var(--ink-600)",
};

/** Pill sélectionnable (issues du journal) — même couleurs que TaskLogModal, en plus compact. */
const tagPillStyle = (active: boolean): React.CSSProperties => ({
  height: 28,
  padding: "0 10px",
  borderRadius: 999,
  border: `1px solid ${active ? "var(--tomato-500)" : "var(--border-hair)"}`,
  background: active ? "var(--tomato-500)" : "var(--surface-card)",
  color: active ? "#fff" : "var(--ink-700)",
  fontFamily: "var(--font-text)",
  fontWeight: active ? 600 : 500,
  fontSize: 12.5,
  cursor: "pointer",
});

/** Un geste de la barre d'actions : fond crème, sans bordure, pour qu'une dizaine tienne sur une ligne. */
const shortcutStyle = (done?: boolean): React.CSSProperties => ({
  display: "inline-flex",
  alignItems: "center",
  gap: 6,
  height: 34,
  padding: "0 11px",
  borderRadius: 9,
  border: "none",
  background: done ? "var(--basil-50)" : "var(--cream-100)",
  color: done ? "var(--basil-700)" : "var(--ink-900)",
  fontFamily: "var(--font-text)",
  fontWeight: 600,
  fontSize: 13,
  cursor: "pointer",
  textDecoration: "none",
  whiteSpace: "nowrap",
});

/** Champ natif compact du bloc de consignation (le Select/Input du kit porte un libellé au-dessus). */
const compactFieldStyle: React.CSSProperties = {
  height: 32,
  boxSizing: "border-box",
  padding: "0 8px",
  border: "1px solid var(--border-strong)",
  borderRadius: 8,
  background: "var(--surface-card)",
  color: "var(--ink-900)",
  fontFamily: "var(--font-text)",
  fontSize: 13,
};

function ShortcutButton({ icon, label, onClick, href, done, title }: { icon: React.ReactNode; label: string; onClick?: () => void; href?: string; done?: boolean; title?: string }) {
  const style = shortcutStyle(done);
  if (href) {
    return (
      <a href={href} target="_blank" rel="noopener" style={style} title={title}>
        {icon} {label}
      </a>
    );
  }
  return (
    <button type="button" onClick={onClick} style={style} title={title}>
      {icon} {label}
    </button>
  );
}

/**
 * L'offre gratuite portée par le lien d'invitation : annoncée au prospect
 * (bandeau, popup, emails) et reprise au transfert pour l'essai — le mur
 * tombe au bout. Le lien ne change pas : un QR déjà imprimé suit la durée.
 */
function TrialOfferPicker({ value, busy, onChange }: { value: number; busy: boolean; onChange: (months: number) => void }) {
  const options: readonly number[] = (TRIAL_OFFER_MONTHS as readonly number[]).includes(value) ? TRIAL_OFFER_MONTHS : [...TRIAL_OFFER_MONTHS, value].sort((a, b) => a - b);
  return (
    <label style={{ ...shortcutStyle(), cursor: busy ? "progress" : "pointer" }} title="Offre annoncée par le lien d'invitation — l'essai démarre au transfert du site et le mur tombe à son terme">
      <Gift size={14} /> Offre
      <select
        value={String(value)}
        disabled={busy}
        onChange={(e) => onChange(Number(e.target.value))}
        style={{ border: "none", background: "transparent", font: "inherit", fontWeight: 700, color: "inherit", cursor: "inherit", padding: 0 }}
      >
        {options.map((m) => (
          <option key={m} value={String(m)}>
            {trialOfferLabel(m)}
          </option>
        ))}
      </select>
    </label>
  );
}

/**
 * Popup de création du site démo : mêmes champs que /onboarding (« Nouvelle
 * pizzeria ») — le FormData part dans le même flux serveur, donc mêmes
 * automatisations (lecture IA de la carte, photos Google Maps, carte de démo
 * sinon). Nom pré-rempli depuis la carte prospect.
 */
function CreateDemoModal({ prospect, onClose, onCreated }: { prospect: ProspectRow; onClose: () => void; onCreated: () => void }) {
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setPending(true);
    setError(null);
    const res = await createDemoPizzeriaForProspect(prospect.id, new FormData(e.currentTarget));
    setPending(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    onCreated();
    onClose();
  };

  return (
    <div onClick={onClose} style={{ position: "fixed", inset: 0, zIndex: 90, background: "rgba(20,18,16,0.5)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
      <form
        onClick={(e) => e.stopPropagation()}
        onSubmit={submit}
        style={{ width: "min(460px, 100%)", background: "var(--surface-card)", borderRadius: "var(--radius-lg)", boxShadow: "var(--shadow-lg)", padding: 24, display: "flex", flexDirection: "column", gap: 16, maxHeight: "90dvh", overflowY: "auto" }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <h3 style={{ margin: 0, fontFamily: "var(--font-display)", textTransform: "uppercase", fontSize: 18, color: "var(--ink-900)" }}>Créer le site démo</h3>
          <button type="button" onClick={onClose} aria-label="Fermer" style={{ border: "none", background: "transparent", color: "var(--text-muted)", cursor: "pointer", padding: 4, display: "inline-flex" }}>
            <X size={18} />
          </button>
        </div>
        <Input name="name" label="Nom de la pizzeria" defaultValue={prospect.name} required />
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <label style={{ fontFamily: "var(--font-text)", fontWeight: 600, fontSize: 13.5, color: "var(--ink-800)" }}>Adresse du site (optionnel)</label>
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <span style={{ fontFamily: "var(--font-text)", fontSize: 14, color: "var(--text-muted)", flex: "none" }}>forneria.app/</span>
            <Input name="slug" placeholder="chez-gino" containerStyle={{ flex: 1, minWidth: 0 }} />
          </div>
        </div>
        <MenuFileField />
        <Input
          name="google_maps_url"
          label="Lien de sa fiche Google Maps (optionnel)"
          type="url"
          placeholder="https://maps.app.goo.gl/…"
          hint={
            prospect.schedule
              ? "On y récupérera les photos des plats pour illustrer la carte automatiquement."
              : "On y reprend ses horaires d'ouverture et on y récupérera les photos des plats pour illustrer la carte."
          }
        />
        {error && <span style={{ fontFamily: "var(--font-text)", fontSize: 13, color: "var(--tomato-600)" }}>{error}</span>}
        <Button type="submit" loading={pending} fullWidth>
          Créer le site démo
        </Button>
      </form>
    </div>
  );
}

/**
 * Popup de consultation des trames d'appel pendant un appel : lecture seule,
 * une pill par trame. Chargement lazy via getProspectScripts (pas de prop
 * drilling depuis le kanban). La gestion vit dans l'onglet Trames du CRM.
 */
/** Contenu des trames (fetch + sélecteur en pills + objectif + corps),
 * partagé entre la colonne desktop du drawer et la modal mobile. */
function ProspectScriptsContent() {
  const [scripts, setScripts] = React.useState<ProspectScriptRow[] | null>(null);
  const [selectedId, setSelectedId] = React.useState<string | null>(null);

  React.useEffect(() => {
    getProspectScripts().then((res) => {
      if (!res.ok) return;
      setScripts(res.scripts);
      setSelectedId(res.scripts[0]?.id ?? null);
    });
  }, []);

  const selected = scripts?.find((s) => s.id === selectedId) ?? null;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      {!scripts && <p style={{ margin: 0, fontFamily: "var(--font-text)", fontSize: 13.5, color: "var(--text-muted)" }}>Chargement…</p>}
      {scripts && !scripts.length && (
        <p style={{ margin: 0, fontFamily: "var(--font-text)", fontSize: 13.5, color: "var(--text-muted)" }}>
          Aucune trame — crée-les dans l&apos;onglet Trames de la prospection.
        </p>
      )}
      {scripts && scripts.length > 1 && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
          {scripts.map((s) => {
            const active = s.id === selectedId;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => setSelectedId(s.id)}
                style={{
                  padding: "7px 12px",
                  borderRadius: 999,
                  border: `1px solid ${active ? "var(--tomato-500)" : "var(--border-strong)"}`,
                  background: active ? "var(--tomato-500)" : "var(--surface-card)",
                  color: active ? "#fff" : "var(--ink-900)",
                  fontFamily: "var(--font-text)",
                  fontWeight: 600,
                  fontSize: 13,
                  cursor: "pointer",
                }}
              >
                {s.title}
              </button>
            );
          })}
        </div>
      )}
      {selected && (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <p style={{ margin: 0, display: "flex", gap: 7, alignItems: "baseline", fontFamily: "var(--font-text)", fontSize: 13.5, color: "var(--ink-800)" }}>
            <Target size={13} style={{ flex: "none", transform: "translateY(2px)", color: "var(--tomato-500)" }} />
            <span>
              <strong>Objectif :</strong> {selected.objective || "—"}
            </span>
          </p>
          <div style={{ padding: "14px 16px", borderRadius: "var(--radius-sm)", border: "1px solid var(--border-hair)", background: "var(--cream-50)" }}>
            {scripts!.length === 1 && (
              <h4 style={{ margin: "0 0 8px", fontFamily: "var(--font-text)", fontWeight: 700, fontSize: 14, color: "var(--ink-900)" }}>{selected.title}</h4>
            )}
            {richTextIsEmpty(selected.body) ? (
              <p style={{ margin: 0, fontFamily: "var(--font-text)", fontSize: 13.5, color: "var(--text-muted)" }}>Cette trame est vide.</p>
            ) : (
              // Contenu écrit par le super admin lui-même (éditeur TipTap),
              // stocké derrière le gate admin — pas de contenu tiers.
              <div className="forn-richtext" dangerouslySetInnerHTML={{ __html: plainToRichHtml(selected.body) }} />
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/** Modal mobile : sous le breakpoint d'empilement du drawer, la colonne
 * n'aurait pas de place — la trame garde son popup plein écran. */
function ProspectScriptsModal({ onClose }: { onClose: () => void }) {
  return (
    <div onClick={onClose} style={{ position: "fixed", inset: 0, zIndex: 90, background: "rgba(20,18,16,0.5)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
      <div
        onClick={(e) => e.stopPropagation()}
        style={{ width: "min(620px, 100%)", background: "var(--surface-card)", borderRadius: "var(--radius-lg)", boxShadow: "var(--shadow-lg)", padding: 24, display: "flex", flexDirection: "column", gap: 14, maxHeight: "90dvh", overflowY: "auto" }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <h3 style={{ margin: 0, fontFamily: "var(--font-display)", textTransform: "uppercase", fontSize: 18, color: "var(--ink-900)" }}>Trame d&apos;appel</h3>
          <button type="button" onClick={onClose} aria-label="Fermer" style={{ border: "none", background: "transparent", color: "var(--text-muted)", cursor: "pointer", padding: 4, display: "inline-flex" }}>
            <X size={18} />
          </button>
        </div>
        <ProspectScriptsContent />
      </div>
    </div>
  );
}

/* ------------------------------------------------------------ Journal */

const entryCardStyle: React.CSSProperties = {
  background: "var(--surface-card)",
  border: "1px solid var(--border-hair)",
  borderRadius: "var(--radius-sm)",
  padding: "10px 14px",
};

/** true sur les écrans à souris (hover + pointeur fin) : icônes d'action
 * visibles dans la carte ; sur tactile, c'est le glissement qui les révèle. */
function useFinePointer() {
  const [fine, setFine] = React.useState(false);
  React.useEffect(() => {
    const mq = window.matchMedia("(hover: hover) and (pointer: fine)");
    const update = () => setFine(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);
  return fine;
}

/** Largeur des deux boutons révélés par le glissement (mobile). */
const SWIPE_ACTIONS_W = 132;

/** L'icône, la teinte et le nom d'une entrée du fil : on reconnaît le canal avant de lire. */
function entryMeta(entry: ProspectEntryRow): { label: string; icon: React.ReactNode; bg: string; fg: string } {
  if (entry.kind === "event") return { label: "Événement", icon: <Flag size={14} />, bg: "var(--stone-100)", fg: "var(--ink-600)" };
  if (entry.kind === "reminder") return { label: entry.doneAt ? "Tâche faite" : "Tâche", icon: <CalendarClock size={14} />, bg: "var(--tomato-50)", fg: "var(--tomato-700)" };
  const label = CONTACT_METHODS.find((m) => m.value === entry.method)?.label ?? "Contact";
  switch (entry.method) {
    case "instagram":
      return { label, icon: <Instagram size={14} />, bg: "var(--tomato-50)", fg: "var(--tomato-700)" };
    case "email":
      return { label, icon: <Mail size={14} />, bg: "var(--amber-100)", fg: "#6b440b" };
    case "courrier":
      return { label, icon: <FileText size={14} />, bg: "var(--basil-50)", fg: "var(--basil-700)" };
    case "visite":
      return { label, icon: <Store size={14} />, bg: "var(--basil-50)", fg: "var(--basil-700)" };
    default:
      return { label, icon: <Phone size={14} />, bg: "var(--basil-50)", fg: "var(--basil-700)" };
  }
}

const iconDotStyle = (bg: string, fg: string): React.CSSProperties => ({
  width: 30,
  height: 30,
  borderRadius: 999,
  background: bg,
  color: fg,
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  flex: "none",
});

/** L'issue d'un échange (EVENT_TAGS), en pastille. */
const tagChipStyle: React.CSSProperties = { padding: "1px 8px", borderRadius: 999, background: "var(--amber-100)", color: "#6b440b", fontSize: 11.5, fontWeight: 600 };

/** La ligne du dessus d'une entrée du fil : canal, heure, issue. */
const metaRowStyle: React.CSSProperties = { display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", fontFamily: "var(--font-text)", fontSize: 12.5, color: "var(--text-muted)" };

/** Une entrée du fil : la pastille du canal à gauche, le texte à droite. */
const feedRowStyle: React.CSSProperties = { display: "grid", gridTemplateColumns: "30px minmax(0, 1fr)", gap: 12, padding: "8px 4px" };

/**
 * Un email réel du fil (envoyé ou reçu) : objet, extrait, pièces jointes,
 * badge de livraison — toute la ligne ouvre la visionneuse (EmailViewModal).
 * Partagé entre les entrées du journal liées à un email et les emails
 * orphelins (sans entrée journal).
 */
function EmailEntryBody({
  email,
  onView,
  tag,
}: {
  email: ProspectEmailRow;
  onView: (email: ProspectEmailRow) => void;
  /** Issue de l'entrée journal liée, s'il y en a une. */
  tag?: string | null;
}) {
  const received = email.direction === "received";
  const excerpt = emailExcerpt(email);
  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={`Ouvrir l'email : ${email.subject || "(sans objet)"}`}
      onClick={() => onView(email)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onView(email);
        }
      }}
      style={{ ...feedRowStyle, cursor: "pointer" }}
    >
      <span style={iconDotStyle("var(--amber-100)", "#6b440b")}>
        <Mail size={14} />
      </span>
      <div style={{ minWidth: 0, display: "flex", flexDirection: "column", gap: 3 }}>
        <div style={metaRowStyle}>
          <span style={{ fontWeight: 600, color: "var(--ink-700)" }}>{received ? "Email reçu" : "Email envoyé"}</span>
          <span>{fmtTime(email.createdAt)}</span>
          {received ? null : <EmailDeliveryBadge delivery={email.delivery} />}
          {tag && <span style={tagChipStyle}>{tag}</span>}
        </div>
        <p style={{ margin: 0, fontFamily: "var(--font-text)", fontWeight: 600, fontSize: 13.5, color: "var(--ink-900)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          {email.subject || "(sans objet)"}
        </p>
        {excerpt && (
          <p
            style={{
              margin: 0,
              fontFamily: "var(--font-text)",
              fontSize: 13,
              lineHeight: 1.45,
              color: "var(--text-muted)",
              display: "-webkit-box",
              WebkitLineClamp: 2,
              WebkitBoxOrient: "vertical",
              overflow: "hidden",
            }}
          >
            {excerpt}
          </p>
        )}
        {email.attachments.length > 0 && (
          <span style={{ display: "inline-flex", alignItems: "center", gap: 5, fontFamily: "var(--font-text)", fontSize: 12.5, color: "var(--ink-800)" }}>
            <Paperclip size={13} /> {email.attachments.length} pièce{email.attachments.length > 1 ? "s" : ""} jointe{email.attachments.length > 1 ? "s" : ""}
          </span>
        )}
      </div>
    </div>
  );
}

function EntryCard({
  entry,
  faded,
  highlight,
  email,
  onViewEmail,
  onChanged,
  onAddEvent,
  onTaskClosed,
}: {
  entry: ProspectEntryRow;
  faded?: boolean;
  /** La prochaine tâche : bandeau en tête du fil, gestes en boutons. */
  highlight?: boolean;
  /** Email réel lié à l'entrée (envoi du composeur ou réponse reçue). */
  email?: ProspectEmailRow;
  onViewEmail?: (email: ProspectEmailRow) => void;
  onChanged: () => Promise<void>;
  /** Ouvre le popup « Consigner l'action » (contact ou événement lié). */
  onAddEvent?: () => void;
  /** Rafraîchit ET propose la suite (nouvelle tâche / déplacer le deal) —
   * appelé à la place d'onChanged quand la tâche vient d'être validée. */
  onTaskClosed?: () => Promise<void>;
}) {
  const finePointer = useFinePointer();
  const [editing, setEditing] = React.useState(false);
  const [confirmDelete, setConfirmDelete] = React.useState(false);
  const [pending, setPending] = React.useState<"save" | "delete" | "done" | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const done = !!entry.doneAt;
  const overdue = entry.kind === "reminder" && !done && new Date(entry.at).getTime() < Date.now();
  // Translation X du contenu (négative = boutons révélés), pilotée au doigt.
  const [offset, setOffset] = React.useState(0);
  const drag = React.useRef<{ startX: number; startY: number; base: number; active: boolean } | null>(null);

  // La demande de confirmation retombe toute seule (et en refermant le slide).
  React.useEffect(() => {
    if (!confirmDelete) return;
    const t = setTimeout(() => setConfirmDelete(false), 3500);
    return () => clearTimeout(t);
  }, [confirmDelete]);

  const remove = async () => {
    setPending("delete");
    setError(null);
    const res = await deleteProspectEntry(entry.id);
    setPending(null);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    await onChanged();
  };

  const save = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const atRaw = String(fd.get("at") || "");
    setPending("save");
    setError(null);
    const res = await updateProspectEntry(entry.id, {
      method: entry.kind === "contact" ? (String(fd.get("method")) as ContactMethod) : undefined,
      note: String(fd.get("note") || ""),
      at: atRaw ? new Date(atRaw).toISOString() : undefined,
      tag: entry.kind !== "reminder" ? String(fd.get("tag") || "") || null : undefined,
    });
    setPending(null);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setEditing(false);
    await onChanged();
  };

  const startEdit = () => {
    setOffset(0);
    setConfirmDelete(false);
    setEditing(true);
  };

  const toggleDone = async () => {
    setPending("done");
    setError(null);
    const res = await setProspectEntryDone(entry.id, !done);
    setPending(null);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    if (!done && onTaskClosed) await onTaskClosed();
    else await onChanged();
  };

  const onTouchStart = (e: React.TouchEvent) => {
    if (editing) return;
    const t = e.touches[0];
    drag.current = { startX: t.clientX, startY: t.clientY, base: offset, active: false };
  };
  const onTouchMove = (e: React.TouchEvent) => {
    const d = drag.current;
    if (!d) return;
    const t = e.touches[0];
    const dx = t.clientX - d.startX;
    const dy = t.clientY - d.startY;
    // Ne capture le geste qu'une fois clairement horizontal (le scroll vertical garde la main).
    if (!d.active) {
      if (Math.abs(dx) < 8 || Math.abs(dx) < Math.abs(dy)) return;
      d.active = true;
    }
    setOffset(Math.max(-SWIPE_ACTIONS_W, Math.min(0, d.base + dx)));
  };
  const onTouchEnd = () => {
    const d = drag.current;
    drag.current = null;
    if (!d?.active) return;
    setOffset((o) => {
      const open = o < -SWIPE_ACTIONS_W / 2;
      if (!open) setConfirmDelete(false);
      return open ? -SWIPE_ACTIONS_W : 0;
    });
  };

  // Entrée adossée à un email réel : carte email cliquable (visionneuse),
  // sans édition ni suppression ni swipe — un email parti ou reçu est un fait
  // d'historique, pas une note modifiable.
  if (email && onViewEmail) {
    return (
      <div style={{ opacity: faded ? 0.55 : 1 }}>
        <EmailEntryBody email={email} onView={onViewEmail} tag={entry.tag} />
      </div>
    );
  }

  if (editing) {
    return (
      <form onSubmit={save} style={{ ...entryCardStyle, display: "flex", flexDirection: "column", gap: 10, borderColor: "var(--border-strong)" }}>
        <div style={{ display: "grid", gridTemplateColumns: entry.kind === "reminder" ? "minmax(0,1fr)" : "minmax(0,1fr) minmax(0,1fr)", gap: 10 }}>
          {entry.kind === "contact" && (
            <Select name="method" label="Méthode" defaultValue={entry.method ?? "tel"}>
              {CONTACT_METHODS.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </Select>
          )}
          {entry.kind !== "reminder" && (
            <Select name="tag" label="Issue" defaultValue={entry.tag ?? ""}>
              <option value="">— Sans issue —</option>
              {EVENT_TAGS.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </Select>
          )}
          <Input
            name="at"
            label={entry.kind === "reminder" ? "Date et heure de la tâche" : "Date et heure"}
            type="datetime-local"
            required
            defaultValue={toLocalDateTimeInput(new Date(entry.at))}
          />
        </div>
        <Textarea name="note" label="Note" rows={3} defaultValue={entry.note ?? ""} />
        {error && <span style={{ fontFamily: "var(--font-text)", fontSize: 12.5, color: "var(--tomato-600)" }}>{error}</span>}
        <div style={{ display: "flex", gap: 8 }}>
          <Button type="submit" size="sm" loading={pending === "save"}>
            Enregistrer
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => setEditing(false)}>
            Annuler
          </Button>
        </div>
      </form>
    );
  }

  const swipeBtnStyle: React.CSSProperties = {
    flex: 1,
    border: "none",
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    gap: 3,
    fontFamily: "var(--font-text)",
    fontWeight: 600,
    fontSize: 11,
    cursor: "pointer",
  };

  const meta = entryMeta(entry);
  const openTask = entry.kind === "reminder" && !done;
  const deleteButton = (
    <button
      type="button"
      onClick={confirmDelete ? remove : () => setConfirmDelete(true)}
      aria-label={confirmDelete ? "Confirmer la suppression" : "Supprimer"}
      title={confirmDelete ? "Clique à nouveau pour confirmer" : "Supprimer"}
      style={{
        border: "none",
        background: "transparent",
        cursor: "pointer",
        padding: 4,
        display: "inline-flex",
        alignItems: "center",
        gap: 4,
        color: confirmDelete ? "var(--tomato-600)" : "var(--text-muted)",
        fontFamily: "var(--font-text)",
        fontWeight: 600,
        fontSize: 11.5,
      }}
    >
      <Trash2 size={14} /> {pending === "delete" ? "…" : confirmDelete ? "Sûr ?" : null}
    </button>
  );
  const highlightButton: React.CSSProperties = {
    display: "inline-flex",
    alignItems: "center",
    gap: 6,
    height: 36,
    padding: "0 13px",
    borderRadius: 10,
    fontFamily: "var(--font-text)",
    fontSize: 13,
    fontWeight: 600,
    cursor: "pointer",
  };

  return (
    <div style={{ position: "relative", borderRadius: highlight ? "var(--radius-md)" : "var(--radius-sm)", overflow: "hidden" }}>
      {/* Boutons derrière la ligne, révélés par le glissement (tactile). */}
      <div style={{ position: "absolute", top: 0, right: 0, bottom: 0, width: SWIPE_ACTIONS_W, display: "flex" }}>
        <button type="button" onClick={startEdit} style={{ ...swipeBtnStyle, background: "var(--cream-200)", color: "var(--ink-900)" }}>
          <Pencil size={15} /> Modifier
        </button>
        <button
          type="button"
          onClick={confirmDelete ? remove : () => setConfirmDelete(true)}
          style={{ ...swipeBtnStyle, background: "var(--tomato-500)", color: "#fff" }}
        >
          <Trash2 size={15} /> {pending === "delete" ? "…" : confirmDelete ? "Sûr ?" : "Supprimer"}
        </button>
      </div>

      <div
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
        style={{
          position: "relative",
          // Fond opaque : les boutons de swipe restent cachés derrière.
          background: highlight ? "var(--tomato-50)" : "var(--cream-50)",
          border: highlight ? "1px solid var(--tomato-100)" : "none",
          borderRadius: "inherit",
          transform: `translateX(${offset}px)`,
          transition: drag.current?.active ? "none" : "transform 0.18s var(--ease-out)",
          touchAction: "pan-y",
        }}
      >
        {highlight ? (
          <div style={{ display: "flex", alignItems: "center", gap: 14, padding: "14px 16px", flexWrap: "wrap" }}>
            <span style={{ width: 38, height: 38, borderRadius: 10, background: "var(--tomato-500)", color: "var(--cream-50)", display: "inline-flex", alignItems: "center", justifyContent: "center", flex: "none" }}>
              <CalendarClock size={18} />
            </span>
            <div style={{ flex: "1 1 220px", minWidth: 0, display: "flex", flexDirection: "column", gap: 2 }}>
              <span style={{ ...eyebrowStyle, fontSize: 11.5, color: "var(--tomato-700)" }}>
                {overdue ? "En retard" : "Prochaine action"} · {fmtShortDateTime(entry.at)}
              </span>
              <span style={{ fontFamily: "var(--font-text)", fontSize: 15, fontWeight: 600, lineHeight: 1.35, color: "var(--ink-900)", whiteSpace: "pre-wrap" }}>
                {entry.note || "Tâche sans note"}
              </span>
              {error && <span style={{ fontFamily: "var(--font-text)", fontSize: 12.5, color: "var(--tomato-600)" }}>{error}</span>}
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginLeft: "auto" }}>
              <button type="button" onClick={toggleDone} disabled={pending === "done"} style={{ ...highlightButton, border: "none", background: "var(--ink-900)", color: "var(--cream-50)" }}>
                <Check size={14} strokeWidth={2.6} /> Fait
              </button>
              {onAddEvent && (
                <button
                  type="button"
                  onClick={onAddEvent}
                  title="Consigner ce qui s'est passé (appel, NRP…) et, au besoin, clore la tâche"
                  style={{ ...highlightButton, border: "1px solid var(--tomato-100)", background: "var(--surface-card)", color: "var(--tomato-700)" }}
                >
                  Consigner
                </button>
              )}
              <button type="button" onClick={startEdit} title="Changer la date ou la note" style={{ ...highlightButton, border: "none", background: "transparent", color: "var(--tomato-700)" }}>
                Reporter
              </button>
              {finePointer && deleteButton}
            </div>
          </div>
        ) : (
          // Estompe le contenu seulement : une opacité sur la ligne rendrait
          // son fond translucide et révélerait les boutons de swipe derrière.
          <div style={{ ...feedRowStyle, opacity: faded ? 0.55 : 1 }}>
            {entry.kind === "reminder" ? (
              <span style={{ display: "inline-flex", justifyContent: "center", paddingTop: 2 }}>
                <button
                  type="button"
                  onClick={toggleDone}
                  aria-label={done ? "Remettre à faire" : "Marquer comme faite"}
                  title={done ? "Remettre à faire" : "Marquer comme faite"}
                  style={{
                    flex: "none",
                    width: 22,
                    height: 22,
                    padding: 0,
                    borderRadius: 999,
                    border: `1.5px solid ${done ? "var(--basil-500)" : "var(--border-strong)"}`,
                    background: done ? "var(--basil-500)" : "var(--surface-card)",
                    color: "#fff",
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    cursor: "pointer",
                  }}
                >
                  {pending === "done" ? null : done ? <Check size={12} strokeWidth={3} /> : null}
                </button>
              </span>
            ) : (
              <span style={iconDotStyle(meta.bg, meta.fg)}>{meta.icon}</span>
            )}
            <div style={{ minWidth: 0, display: "flex", flexDirection: "column", gap: 3 }}>
              <div style={metaRowStyle}>
                <span style={{ fontWeight: 600, color: "var(--ink-700)" }}>{meta.label}</span>
                <span>{openTask ? fmtShortDateTime(entry.at) : fmtTime(entry.at)}</span>
                {overdue && (
                  <Badge tone="tomato" dot>
                    En retard
                  </Badge>
                )}
                {entry.tag && <span style={tagChipStyle}>{entry.tag}</span>}
                {openTask && onAddEvent && (
                  <button
                    type="button"
                    onClick={onAddEvent}
                    aria-label="Consigner l'action"
                    title="Consigner l'action (appel passé, NRP…)"
                    style={{
                      flex: "none",
                      width: 22,
                      height: 22,
                      padding: 0,
                      borderRadius: "var(--radius-xs)",
                      border: "1px solid var(--border-strong)",
                      background: "var(--surface-card)",
                      color: "var(--ink-700)",
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                      cursor: "pointer",
                    }}
                  >
                    <CalendarPlus size={13} />
                  </button>
                )}
                {finePointer && (
                  <span style={{ marginLeft: "auto", display: "inline-flex", gap: 2 }}>
                    <button
                      type="button"
                      onClick={startEdit}
                      aria-label="Modifier"
                      title="Modifier"
                      style={{ border: "none", background: "transparent", cursor: "pointer", padding: 4, display: "inline-flex", color: "var(--text-muted)" }}
                    >
                      <Pencil size={14} />
                    </button>
                    {deleteButton}
                  </span>
                )}
              </div>
              {entry.note && (
                <p
                  style={{
                    margin: 0,
                    fontFamily: "var(--font-text)",
                    fontSize: 13.5,
                    lineHeight: 1.45,
                    color: "var(--ink-800)",
                    whiteSpace: "pre-wrap",
                    textDecoration: done ? "line-through" : undefined,
                  }}
                >
                  {entry.note}
                </p>
              )}
              {error && <p style={{ margin: 0, fontFamily: "var(--font-text)", fontSize: 12.5, color: "var(--tomato-600)" }}>{error}</p>}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/* --------------------------------------------------------------- Fiche */

const linkButtonStyle: React.CSSProperties = {
  padding: 0,
  border: "none",
  background: "transparent",
  color: "var(--tomato-600)",
  fontFamily: "var(--font-text)",
  fontSize: 13,
  fontWeight: 600,
  cursor: "pointer",
};

/** Un bloc de la fiche : titre, crayon (ou « Terminé » en édition), contenu. */
function FicheCard({
  title,
  aside,
  editing,
  onToggleEdit,
  editLabel,
  children,
}: {
  title: string;
  aside?: React.ReactNode;
  editing?: boolean;
  onToggleEdit?: () => void;
  editLabel?: string;
  children: React.ReactNode;
}) {
  return (
    <section style={{ padding: "10px 16px 8px", borderRadius: "var(--radius-md)", background: "var(--surface-card)", border: "1px solid var(--border-hair)" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, minHeight: 34, marginBottom: 2 }}>
        <h3 style={{ ...eyebrowStyle, margin: 0, fontSize: 13, color: "var(--ink-900)" }}>{title}</h3>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 8, minWidth: 0 }}>
          {aside}
          {onToggleEdit &&
            (editing ? (
              <Button size="sm" variant="ghost" onClick={onToggleEdit}>
                Terminé
              </Button>
            ) : (
              <IconButton variant="ghost" size="sm" label={editLabel ?? `Modifier : ${title}`} onClick={onToggleEdit}>
                <Pencil size={14} />
              </IconButton>
            ))}
        </span>
      </div>
      {children}
    </section>
  );
}

/** Une ligne de la fiche : le libellé à gauche, la valeur à droite, un filet entre les lignes. */
function FactRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div style={{ display: "grid", gridTemplateColumns: "104px minmax(0, 1fr)", gap: 10, padding: "7px 0", borderTop: "1px solid var(--stone-100)", fontFamily: "var(--font-text)", fontSize: 13.5, lineHeight: 1.45 }}>
      <span style={{ color: "var(--text-muted)", fontSize: 12.5, paddingTop: 1 }}>{label}</span>
      <div style={{ minWidth: 0, color: "var(--ink-800)", overflowWrap: "anywhere" }}>{children}</div>
    </div>
  );
}

/** Un champ vide tient sur une ligne : un tiret, et de quoi le remplir. */
function EmptyValue({ onAdd }: { onAdd?: () => void }) {
  return (
    <span style={{ color: "var(--text-muted)" }}>
      —{" "}
      {onAdd && (
        <button type="button" onClick={onAdd} style={linkButtonStyle}>
          Ajouter
        </button>
      )}
    </span>
  );
}

/** Une ligne repliée de la fiche (témoignage, suppression) : titre, état en une phrase, chevron. */
function DisclosureRow({ title, subtitle, open, onToggle, first, children }: { title: string; subtitle: string; open: boolean; onToggle: () => void; first?: boolean; children: React.ReactNode }) {
  return (
    <div style={{ borderTop: first ? "none" : "1px solid var(--stone-100)" }}>
      <button
        type="button"
        aria-expanded={open}
        onClick={onToggle}
        style={{ width: "100%", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, minHeight: 50, padding: "0 16px", border: "none", background: "transparent", cursor: "pointer", textAlign: "left" }}
      >
        <span style={{ display: "flex", flexDirection: "column", fontFamily: "var(--font-text)" }}>
          <span style={{ fontSize: 13.5, fontWeight: 600, color: "var(--ink-900)" }}>{title}</span>
          <span style={{ fontSize: 12.5, color: "var(--text-muted)" }}>{subtitle}</span>
        </span>
        <ChevronRight size={16} style={{ flex: "none", color: "var(--text-muted)", transform: open ? "rotate(90deg)" : "none", transition: "transform 0.15s var(--ease-out)" }} />
      </button>
      {open && <div style={{ padding: "0 16px 16px" }}>{children}</div>}
    </div>
  );
}

/** Le lien d'un site tel qu'on le lit : sans protocole ni « www. ». */
const shortUrl = (url: string) => url.replace(/^https?:\/\//i, "").replace(/^www\./i, "").replace(/\/$/, "");
const absoluteUrl = (url: string) => (/^https?:\/\//i.test(url) ? url : `https://${url}`);

/**
 * Coût du lead : total et ventilation des dépenses d'acquisition de la carte
 * (journal platform_cost — courriers, images IA, import de carte, photos
 * Google). Chargement lazy comme le journal ; null tant que rien n'est lu.
 */
function useProspectCosts(prospectId: string): ProspectCostBreakdown | null {
  const [costs, setCosts] = React.useState<ProspectCostBreakdown | null>(null);
  React.useEffect(() => {
    let cancelled = false;
    setCosts(null);
    getProspectCosts(prospectId).then((res) => {
      if (!cancelled && res.ok) setCosts(res.costs);
    });
    return () => {
      cancelled = true;
    };
  }, [prospectId]);
  return costs;
}

/**
 * Ligne « Courriers » du bloc Prospection : les PDF de prospection
 * archivés par /api/export-pdf (une ligne par génération — qui et quand),
 * consultables sans régénérer via /api/prospect-letter/[id], et envoyables
 * par la poste quand Merci Facteur est configuré. Chargement lazy comme le
 * journal ; la config du prestataire arrive avec la liste (pas de prop
 * drilling depuis le kanban).
 */
function LettersSection({ prospect, onSent }: { prospect: ProspectRow; onSent?: () => void }) {
  const router = useRouter();
  const [letters, setLetters] = React.useState<ProspectLetterRow[] | null>(null);
  const [postal, setPostal] = React.useState({ enabled: false, sandbox: false });
  const [confirmLetter, setConfirmLetter] = React.useState<ProspectLetterRow | null>(null);
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const reload = React.useCallback(async () => {
    const res = await getProspectLetters(prospect.id);
    if (!res.ok) return;
    setLetters(res.letters);
    setPostal({ enabled: res.postalSendEnabled, sandbox: res.postalSandbox });
  }, [prospect.id]);

  React.useEffect(() => {
    setLetters(null);
    reload();
  }, [reload]);

  const send = async () => {
    if (!confirmLetter) return;
    setPending(true);
    setError(null);
    const res = await sendProspectLetter(confirmLetter.id);
    setPending(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setConfirmLetter(null);
    await reload();
    // L'envoi a consigné une entrée au journal : le faire recharger sans
    // fermer/rouvrir le drawer.
    onSent?.();
    // La carte a pu passer en « Relance / contact ».
    router.refresh();
  };

  // Rien à montrer tant qu'aucun courrier ne peut exister (pas de site démo).
  if (!prospect.pizzeriaId && !letters?.length) return null;

  const addressComplete = !!(prospect.address?.trim() && prospect.city?.trim() && /^\d{5}$/.test(prospect.postalCode?.trim() ?? ""));
  const author = (email: string) => email.split("@")[0] || email;

  return (
    <>
      <FactRow label="Courriers">
        <div style={{ display: "flex", alignItems: "flex-start", gap: 6 }}>
          <div style={{ flexGrow: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 4 }}>
            {letters === null && <span style={{ color: "var(--text-muted)" }}>Chargement…</span>}
            {letters !== null && !letters.length && <span style={{ color: "var(--text-muted)" }}>Aucun — le bouton « Courrier » en génère un.</span>}
            {(letters ?? []).map((l) => (
              <div key={l.id} style={{ display: "flex", alignItems: "center", gap: 8 }} title={`Généré par ${author(l.generatedByEmail)}${l.sentByEmail ? `, posté par ${author(l.sentByEmail)}` : ""}`}>
                <span style={{ flexGrow: 1, minWidth: 0 }}>
                  {fmtShortDate(l.generatedAt)}
                  <span style={{ color: "var(--text-muted)", fontSize: 12.5 }}>
                    {" · "}
                    {l.sendStatus === "sent" ? `posté${l.sentAt ? ` le ${fmtShortDate(l.sentAt)}` : ""}` : l.sendStatus === "failed" ? "échec d'envoi" : "pas encore posté"}
                    {l.sendPriceTtc != null && ` · ${fmtPrice(l.sendPriceTtc)}`}
                  </span>
                </span>
                {postal.enabled && l.sendStatus !== "sent" && (
                  <IconButton size="sm" shape="square" variant="outline" label="Envoyer par la poste" onClick={() => setConfirmLetter(l)}>
                    <Send size={14} />
                  </IconButton>
                )}
                <a
                  href={`/api/prospect-letter/${l.id}`}
                  target="_blank"
                  rel="noopener"
                  aria-label="Ouvrir le courrier"
                  style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", width: 32, height: 32, borderRadius: 8, color: "var(--ink-700)" }}
                >
                  <ExternalLink size={14} />
                </a>
              </div>
            ))}
          </div>
          <button
            type="button"
            onClick={reload}
            aria-label="Actualiser la liste des courriers"
            style={{ flex: "none", border: "none", background: "transparent", color: "var(--text-muted)", cursor: "pointer", padding: 4, display: "inline-flex" }}
          >
            <RefreshCw size={13} />
          </button>
        </div>
      </FactRow>

      {confirmLetter && (
        <div onClick={() => !pending && setConfirmLetter(null)} style={{ position: "fixed", inset: 0, zIndex: 90, background: "rgba(20,18,16,0.5)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
          <div
            onClick={(e) => e.stopPropagation()}
            style={{ width: "min(460px, 100%)", background: "var(--surface-card)", borderRadius: "var(--radius-lg)", boxShadow: "var(--shadow-lg)", padding: 24, display: "flex", flexDirection: "column", gap: 14 }}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
              <h3 style={{ margin: 0, fontFamily: "var(--font-display)", textTransform: "uppercase", fontSize: 18, color: "var(--ink-900)" }}>
                Envoyer par la poste
              </h3>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                {postal.sandbox && <Badge tone="neutral">Sandbox</Badge>}
                <button type="button" onClick={() => setConfirmLetter(null)} aria-label="Fermer" style={{ border: "none", background: "transparent", color: "var(--text-muted)", cursor: "pointer", padding: 4, display: "inline-flex" }}>
                  <X size={18} />
                </button>
              </span>
            </div>
            <p style={{ margin: 0, fontFamily: "var(--font-text)", fontSize: 13.5, color: "var(--ink-800)" }}>
              Le courrier généré le {fmtDateTime(confirmLetter.generatedAt)} sera imprimé et posté en Lettre verte à :
            </p>
            <div style={{ padding: "12px 14px", borderRadius: "var(--radius-sm)", background: "var(--cream-100)", border: "1px solid var(--border-hair)", fontFamily: "var(--font-text)", fontSize: 13.5, color: "var(--ink-900)", lineHeight: 1.5 }}>
              <strong>{prospect.name}</strong>
              <br />
              {prospect.address}
              <br />
              {prospect.postalCode} {prospect.city}
            </div>
            {!addressComplete && (
              <p style={{ margin: 0, fontFamily: "var(--font-text)", fontSize: 13, color: "var(--tomato-600)" }}>
                Adresse incomplète : renseigne l&apos;adresse, le code postal (5 chiffres) et la ville dans Coordonnées avant d&apos;envoyer.
              </p>
            )}
            {error && <p style={{ margin: 0, fontFamily: "var(--font-text)", fontSize: 13, color: "var(--tomato-600)" }}>{error}</p>}
            <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
              <Button size="sm" variant="ghost" onClick={() => setConfirmLetter(null)} disabled={pending}>
                Annuler
              </Button>
              {addressComplete && (
                <Button size="sm" variant="primary" iconLeft={<Send size={14} />} loading={pending} onClick={send}>
                  {postal.sandbox ? "Simuler l'envoi" : "Confirmer l'envoi (facturé)"}
                </Button>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}

const isOpenTask = (item: FeedItem) => item.kind === "entry" && item.entry.kind === "reminder" && !item.entry.doneAt;

/** Le sélecteur de consignation parle d'une entrée : « Contact », pas « Contacts ». */
const ENTRY_KIND_SINGULAR: Record<ProspectEntryKind, string> = { contact: "Contact", event: "Événement", reminder: "Tâche" };

function EntryLog({ prospect, refreshToken = 0 }: { prospect: ProspectRow; refreshToken?: number }) {
  const prospectId = prospect.id;
  const router = useRouter();
  const [tab, setTab] = React.useState<ProspectEntryKind>("contact");
  // Méthode contrôlée : « email » bascule le formulaire en composeur.
  const [method, setMethod] = React.useState<ContactMethod>("tel");
  // Méthode email : envoyer un VRAI email (composeur) ou consigner à la main
  // un échange parti hors CRM. Un prospect désinscrit ne peut que consigner.
  const [emailMode, setEmailMode] = React.useState<"send" | "log">(prospect.unsubscribedAt ? "log" : "send");
  // Issue prédéfinie (EVENT_TAGS) — contacts et événements, comme dans le
  // popup « Consigner l'action » d'une tâche.
  const [tag, setTag] = React.useState<string | null>(null);
  const [entries, setEntries] = React.useState<ProspectEntryRow[] | null>(null);
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  // Tâche dont on consigne l'issue (popup « Consigner l'action »).
  const [eventTask, setEventTask] = React.useState<ProspectEntryRow | null>(null);
  // Popup « Et ensuite ? » après la clôture de la dernière tâche en cours.
  const [nextStepOpen, setNextStepOpen] = React.useState(false);
  // Fil d'emails réels (envoyés/reçus) : les entrées du journal liées à un
  // email deviennent consultables (visionneuse + badge de livraison).
  const [emails, setEmails] = React.useState<ProspectEmailRow[]>([]);
  const [emailsError, setEmailsError] = React.useState(false);
  const [viewEmail, setViewEmail] = React.useState<ProspectEmailRow | null>(null);

  const reload = React.useCallback(async () => {
    const [res, mails] = await Promise.all([getProspectEntries(prospectId), getProspectEmails(prospectId)]);
    if (mails.ok) {
      setEmails(mails.emails);
      setEmailsError(false);
    } else {
      setEmailsError(true);
    }
    if (!res.ok) return null;
    setEntries(res.entries);
    return res.entries;
  }, [prospectId]);

  const emailByContact = React.useMemo(
    () => new Map(emails.filter((e) => e.contactId).map((e) => [e.contactId as string, e])),
    [emails]
  );

  // Après la validation d'une tâche : rafraîchit, et s'il ne reste aucune
  // tâche en cours (hors deal déjà gagné/perdu), propose la suite (nouvelle
  // tâche ou déplacer le deal).
  const closed = prospect.stage === "gagne" || prospect.stage === "perdu";
  const afterTaskClosed = React.useCallback(async () => {
    const fresh = await reload();
    router.refresh();
    if (!closed && fresh && !fresh.some((e) => e.kind === "reminder" && !e.doneAt)) setNextStepOpen(true);
  }, [reload, router, closed]);

  React.useEffect(() => {
    setEntries(null);
    reload();
  }, [reload]);

  // Rechargement demandé par une autre section du drawer (ex : envoi postal
  // qui consigne un contact) — sans repasser par « Chargement… ».
  React.useEffect(() => {
    if (refreshToken > 0) reload();
  }, [refreshToken, reload]);

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const fd = new FormData(form);
    const atRaw = String(fd.get("at") || "");
    setPending(true);
    setError(null);
    const res = await logProspectEntry(prospectId, {
      kind: tab,
      method: tab === "contact" ? method : undefined,
      note: String(fd.get("note") || ""),
      at: atRaw ? new Date(atRaw).toISOString() : undefined,
      tag: tab !== "reminder" ? (tag ?? undefined) : undefined,
    });
    setPending(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    form.reset();
    setTag(null);
    await reload();
    router.refresh();
  };

  // Fil unifié (module pur crm-feed) : tâches en cours épinglées, puis
  // entrées et emails orphelins entremêlés du plus récent au plus ancien.
  const feed = React.useMemo(() => mergeFeed(entries ?? [], emails), [entries, emails]);

  // La première tâche en cours devient le bandeau « Prochaine action » ; les
  // suivantes restent en tête du fil ; le reste se range par jour.
  const openTasks = feed.filter(isOpenTask);
  const nextTask = openTasks[0]?.kind === "entry" ? openTasks[0].entry : null;
  const days = React.useMemo(() => {
    const groups: { key: string; label: string; items: FeedItem[] }[] = [];
    for (const item of feed) {
      if (isOpenTask(item)) continue;
      const at = item.kind === "entry" ? item.entry.at : item.email.createdAt;
      const key = dayKey(at);
      const last = groups[groups.length - 1];
      if (last?.key === key) last.items.push(item);
      else groups.push({ key, label: dayLabel(at), items: [item] });
    }
    return groups;
  }, [feed]);

  // Le composeur remplace le formulaire de consignation quand on envoie.
  const emailSend = tab === "contact" && method === "email" && emailMode === "send";

  const renderItem = (item: FeedItem, highlight = false) =>
    item.kind === "entry" ? (
      <EntryCard
        key={item.entry.id}
        entry={item.entry}
        faded={item.faded}
        highlight={highlight}
        email={emailByContact.get(item.entry.id)}
        onViewEmail={setViewEmail}
        onChanged={async () => {
          await reload();
          router.refresh();
        }}
        onAddEvent={item.entry.kind === "reminder" && !item.entry.doneAt ? () => setEventTask(item.entry) : undefined}
        onTaskClosed={item.entry.kind === "reminder" ? afterTaskClosed : undefined}
      />
    ) : (
      // Email sans entrée journal (consigne best-effort échouée, entrée
      // supprimée…) : ligne autonome, sinon il serait invisible.
      <EmailEntryBody key={item.email.id} email={item.email} onView={setViewEmail} />
    );

  const dayHeader = (label: string) => (
    <div style={{ display: "flex", alignItems: "center", gap: 10, margin: "4px 0 2px" }}>
      <span style={eyebrowStyle}>{label}</span>
      <span style={{ flexGrow: 1, height: 1, background: "var(--border-hair)" }} />
    </div>
  );

  const kindSwitch = (
    <div role="tablist" aria-label="Type d'entrée" style={{ display: "flex", gap: 2, padding: 3, borderRadius: 10, background: "var(--cream-200)" }}>
      {ENTRY_KINDS.map((k) => {
        const active = k.value === tab;
        return (
          <button
            key={k.value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => {
              setTab(k.value);
              setTag(null);
            }}
            style={{
              height: 30,
              padding: "0 12px",
              border: "none",
              borderRadius: 8,
              background: active ? "var(--surface-card)" : "transparent",
              boxShadow: active ? "0 1px 2px rgba(20,18,16,0.12)" : "none",
              color: active ? "var(--ink-900)" : "var(--ink-600)",
              fontFamily: "var(--font-text)",
              fontSize: 13,
              fontWeight: active ? 600 : 500,
              cursor: "pointer",
            }}
          >
            {ENTRY_KIND_SINGULAR[k.value]}
          </button>
        );
      })}
    </div>
  );
  const methodSelect = (
    <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontFamily: "var(--font-text)", fontSize: 12.5, color: "var(--text-muted)" }}>
      Par
      <select value={method} onChange={(e) => setMethod(e.target.value as ContactMethod)} style={{ ...compactFieldStyle, fontWeight: 600 }}>
        {CONTACT_METHODS.map((m) => (
          <option key={m.value} value={m.value}>
            {m.label}
          </option>
        ))}
      </select>
    </label>
  );
  // Méthode email : envoyer pour de vrai, ou consigner un échange parti
  // hors CRM (boîte perso via « Ouvrir dans mon mail », historique…).
  const emailToggle = tab === "contact" && method === "email" && (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
      <button type="button" onClick={() => setEmailMode("send")} style={tagPillStyle(emailMode === "send")}>
        Envoyer un email
      </button>
      <button type="button" onClick={() => setEmailMode("log")} style={tagPillStyle(emailMode === "log")}>
        Consigner sans envoyer
      </button>
    </div>
  );
  const composerStyle: React.CSSProperties = { display: "flex", flexDirection: "column", gap: 10, padding: 12, borderRadius: "var(--radius-md)", background: "var(--surface-card)", border: "1px solid var(--border-hair)" };
  const composerTop = (withDate: boolean) => (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
      {kindSwitch}
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        {tab === "contact" && methodSelect}
        {withDate && (
          <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontFamily: "var(--font-text)", fontSize: 12.5, color: "var(--text-muted)" }}>
            {tab === "reminder" ? "Pour le" : "Le"}
            <input
              key={tab}
              name="at"
              type="datetime-local"
              required={tab === "reminder"}
              defaultValue={tab === "reminder" ? "" : toLocalDateTimeInput(new Date())}
              style={compactFieldStyle}
            />
          </label>
        )}
      </div>
    </div>
  );

  return (
    <section aria-label="Journal" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      {nextTask && openTasks[0] && renderItem(openTasks[0], true)}

      {emailSend ? (
        <div style={composerStyle}>
          {composerTop(false)}
          {emailToggle}
          <InlineEmailComposer
            prospect={prospect}
            onSent={async () => {
              await reload();
              router.refresh();
            }}
          />
        </div>
      ) : (
        <form onSubmit={submit} style={composerStyle}>
          {composerTop(true)}
          {emailToggle}
          {tab !== "reminder" && (
            <div role="group" aria-label="Issue" style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
              {EVENT_TAGS.map((t) => (
                <button key={t} type="button" aria-pressed={t === tag} onClick={() => setTag(t === tag ? null : t)} style={tagPillStyle(t === tag)}>
                  {t}
                </button>
              ))}
            </div>
          )}
          <div style={{ display: "flex", alignItems: "flex-end", gap: 8 }}>
            <textarea
              name="note"
              rows={2}
              aria-label="Note"
              placeholder={
                tab === "contact"
                  ? "Ce qui s'est dit, en une ou deux phrases…"
                  : tab === "event"
                    ? "A consulté le site démo, travaux devant la boutique…"
                    : "Rappeler après le service du midi…"
              }
              style={{
                flexGrow: 1,
                minWidth: 0,
                minHeight: 40,
                boxSizing: "border-box",
                padding: "9px 10px",
                border: "1px solid var(--border-strong)",
                borderRadius: 10,
                background: "var(--cream-50)",
                color: "var(--ink-900)",
                fontFamily: "var(--font-text)",
                fontSize: 13.5,
                lineHeight: 1.4,
                resize: "vertical",
              }}
            />
            <Button type="submit" size="sm" loading={pending}>
              {tab === "reminder" ? "Planifier" : "Consigner"}
            </Button>
          </div>
          {error && <span style={{ fontFamily: "var(--font-text)", fontSize: 12.5, color: "var(--tomato-600)" }}>{error}</span>}
        </form>
      )}

      {entries === null && <p style={{ margin: 0, fontFamily: "var(--font-text)", fontSize: 13.5, color: "var(--text-muted)" }}>Chargement…</p>}
      {emailsError && (
        <p style={{ fontFamily: "var(--font-text)", fontSize: 12.5, color: "var(--tomato-600)", margin: 0 }}>
          Le chargement des emails a échoué — certaines entrées s&apos;affichent sans leur contenu.{" "}
          <button type="button" onClick={reload} style={{ border: "none", background: "transparent", padding: 0, cursor: "pointer", color: "inherit", font: "inherit", textDecoration: "underline" }}>
            Réessayer
          </button>
        </p>
      )}
      {entries !== null && !feed.length && (
        <p style={{ margin: 0, fontFamily: "var(--font-text)", fontSize: 13.5, color: "var(--text-muted)" }}>Rien dans le journal pour le moment.</p>
      )}

      {openTasks.length > 1 && (
        <div style={{ display: "flex", flexDirection: "column" }}>
          {dayHeader("À faire ensuite")}
          {openTasks.slice(1).map((item) => renderItem(item))}
        </div>
      )}
      {days.map((group) => (
        <div key={group.key} style={{ display: "flex", flexDirection: "column" }}>
          {dayHeader(group.label)}
          {group.items.map((item) => renderItem(item))}
        </div>
      ))}

      {viewEmail && <EmailViewModal email={viewEmail} onClose={() => setViewEmail(null)} />}

      {eventTask && (
        <TaskLogModal
          prospectId={prospectId}
          taskId={eventTask.id}
          taskNote={eventTask.note}
          onClose={() => setEventTask(null)}
          onCreated={async (taskClosed) => {
            if (taskClosed) {
              await afterTaskClosed();
              return;
            }
            await reload();
            router.refresh();
          }}
        />
      )}
      {nextStepOpen && (
        <NextStepModal
          prospectId={prospectId}
          prospectName={prospect.name}
          currentStage={prospect.stage}
          onClose={() => setNextStepOpen(false)}
          onDone={async () => {
            await reload();
            router.refresh();
          }}
        />
      )}
    </section>
  );
}

/* ------------------------------------------------------------- Horaires */

/** Adresses par jour vides : la clé ne part pas en DB (même règle que les réglages). */
const cleanDayAddresses = (s: WeekSchedule): WeekSchedule =>
  Object.fromEntries(
    Object.entries(s).map(([k, day]) => {
      const { address, ...rest } = day;
      return [k, address?.trim() ? { ...rest, address: address.trim() } : rest];
    }),
  );

/** Les jours consécutifs aux mêmes horaires se lisent sur une ligne : « Mar – sam ». */
function compactSchedule(schedule: WeekSchedule): { days: string; slots: string }[] {
  const rows: { from: string; to: string | null; slots: string }[] = [];
  for (const [key, label] of DAYS) {
    const slots = fmtSlots(schedule[key]);
    const short = label.slice(0, 3).toLowerCase();
    const last = rows[rows.length - 1];
    if (last && last.slots === slots) last.to = short;
    else rows.push({ from: short, to: null, slots });
  }
  return rows.map((r) => {
    const days = r.to ? `${r.from} – ${r.to}` : r.from;
    return { days: days.charAt(0).toUpperCase() + days.slice(1), slots: r.slots };
  });
}

/** Horaires du bloc « La maison » : résumé regroupé en lecture, éditeur
 * complet quand le bloc passe en édition. Les horaires d'un prospect démarrent
 * inconnus (null en DB) — l'éditeur part alors de PROSPECT_DEFAULT_SCHEDULE
 * (ouvert le soir 18h–21h partout, le profil pizzeria le plus courant) : on
 * n'ajuste que les écarts constatés au lieu de tout ouvrir jour par jour. */
function ProspectHours({ prospect, foodTruck, editing, onEdit }: { prospect: ProspectRow; foodTruck: boolean; editing: boolean; onEdit: () => void }) {
  const router = useRouter();
  // Référence figée au montage : les router.refresh() des autres champs du
  // drawer changeraient la prop et écraseraient une édition en cours.
  const [initial] = React.useState<WeekSchedule | null>(() => prospect.schedule);
  const [draft, setDraft] = React.useState<WeekSchedule | null>(initial);
  const { saveState, persist } = useAutoSave(
    draft,
    initial,
    (s) => (s ? updateProspect(prospect.id, { schedule: cleanDayAddresses(s) }) : Promise.resolve({ ok: true })),
    (ok) => {
      if (ok) router.refresh();
    },
  );
  // Fermer le drawer démonte le bloc avant la fin du debounce (beforeunload ne
  // couvre pas l'unmount) : on flushe la sauvegarde en attente.
  const stateRef = React.useRef(saveState);
  stateRef.current = saveState;
  React.useEffect(
    () => () => {
      if (stateRef.current === "dirty") void persist();
    },
    [persist],
  );

  if (editing) {
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, minHeight: 28 }}>
          <span style={{ fontFamily: "var(--font-text)", fontSize: 13.5, fontWeight: 600, color: "var(--ink-900)" }}>Horaires</span>
          {saveState !== "saved" && <SaveStatus state={saveState} onRetry={persist} />}
        </div>
        <HoursEditor schedule={draft ?? PROSPECT_DEFAULT_SCHEDULE} onChange={setDraft} showAddresses={foodTruck} />
      </div>
    );
  }

  return (
    <FactRow label="Horaires">
      {draft ? (
        <div style={{ display: "grid", gridTemplateColumns: "72px minmax(0, 1fr)", rowGap: 2, fontVariantNumeric: "tabular-nums" }}>
          {compactSchedule(draft).map((row) => (
            <React.Fragment key={row.days}>
              <span style={{ color: "var(--ink-600)" }}>{row.days}</span>
              <span style={{ color: row.slots === "Fermé" ? "var(--text-muted)" : "var(--ink-800)" }}>{row.slots}</span>
            </React.Fragment>
          ))}
        </div>
      ) : (
        <EmptyValue onAdd={onEdit} />
      )}
      {saveState !== "saved" && <SaveStatus state={saveState} onRetry={persist} />}
    </FactRow>
  );
}

/* ------------------------------------------------------------- Panneau */

/** true sous le breakpoint où la grille du drawer s'empile (cf. media query
 * de .forn-grid-collapse-lg) : la trame d'appel repasse alors en modal
 * plutôt qu'en colonne. */
function useNarrowDrawer() {
  const [narrow, setNarrow] = React.useState(false);
  React.useEffect(() => {
    const mq = window.matchMedia("(max-width: 960px)");
    const update = () => setNarrow(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);
  return narrow;
}

export function ProspectCardPanel({ prospect, onClose }: { prospect: ProspectRow; onClose: () => void }) {
  const router = useRouter();
  const [busy, setBusy] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [copied, setCopied] = React.useState(false);
  const [confirmDelete, setConfirmDelete] = React.useState(false);
  const [demoOpen, setDemoOpen] = React.useState(false);
  const [scriptsOpen, setScriptsOpen] = React.useState(false);
  const narrow = useNarrowDrawer();
  // Desktop : la trame s'ouvre en colonne à gauche du journal (le drawer
  // s'élargit) ; mobile/tablette empilés : elle garde sa modal.
  const scriptsColumn = scriptsOpen && !narrow;
  // Optimiste : le switch bascule tout de suite, retour arrière si l'action échoue.
  const [foodTruck, setFoodTruck] = React.useState(prospect.isFoodTruck);
  // Incrémenté quand une autre section du drawer écrit au journal (envoi
  // postal) : le journal recharge sans fermer/rouvrir le panneau.
  const [journalRefresh, setJournalRefresh] = React.useState(0);
  // La fiche du vivier dont la carte est tirée (null sinon) : score, gérant,
  // réseaux, et la séquence de DM automatique qu'on coupe depuis la barre.
  const [lead, setLead] = React.useState<ProspectLeadRow | null>(null);
  // Le bloc de la fiche en édition (un seul à la fois), la ligne repliée
  // ouverte, et l'onglet affiché sous 960 px.
  const [editing, setEditing] = React.useState<"coord" | "maison" | "lettre" | null>(null);
  const [openSection, setOpenSection] = React.useState<"temoignage" | "zone" | null>(null);
  const [mobileTab, setMobileTab] = React.useState<"journal" | "fiche">("journal");
  const toggleEdit = (block: "coord" | "maison" | "lettre") => setEditing((v) => (v === block ? null : block));
  const costs = useProspectCosts(prospect.id);

  React.useEffect(() => {
    let cancelled = false;
    setLead(null);
    getProspectLead(prospect.id).then((res) => {
      if (!cancelled && res.ok) setLead(res.lead);
    });
    return () => {
      cancelled = true;
    };
  }, [prospect.id]);

  const dmNow = lead ? dmStage(lead) : null;
  const dmUi = dmNow ? DM_STAGE_UI[dmNow] : null;

  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const saveField = async (field: "name" | "city" | "address" | "postalCode" | "phone" | "email" | "notes" | "website", value: string) => {
    if ((prospect[field] ?? "") === value.trim()) return;
    const res = await updateProspect(prospect.id, { [field]: value });
    if (!res.ok) setError(res.error);
    else router.refresh();
  };

  const saveFoodTruck = async (value: boolean) => {
    setFoodTruck(value);
    const res = await updateProspect(prospect.id, { isFoodTruck: value });
    if (!res.ok) {
      setFoodTruck(!value);
      setError(res.error);
    } else router.refresh();
  };

  // Chiffres du calcul de la lettre — champ vidé = retour à la moyenne du secteur.
  const saveLetterField = async (
    field: "letterOrdersPerNight" | "letterNightsPerMonth" | "letterOnlineRatio" | "letterBasketUplift",
    raw: string,
  ) => {
    const parsed = raw.trim() === "" ? null : Number(raw.trim().replace(",", "."));
    if (parsed !== null && (!Number.isFinite(parsed) || parsed <= 0)) return;
    if ((prospect[field] ?? null) === parsed) return;
    const res = await updateProspect(prospect.id, { [field]: parsed });
    if (!res.ok) setError(res.error);
    else router.refresh();
  };

  // Témoignage de la page de vente — switch optimiste, textes en onBlur.
  const [testimonialEnabled, setTestimonialEnabled] = React.useState(prospect.testimonialEnabled);
  const [testimonialLogo, setTestimonialLogo] = React.useState(prospect.testimonialLogoUrl);
  const [logoBusy, setLogoBusy] = React.useState(false);
  const logoInputRef = React.useRef<HTMLInputElement>(null);

  const saveTestimonialEnabled = async (value: boolean) => {
    setTestimonialEnabled(value);
    const res = await updateProspect(prospect.id, { testimonialEnabled: value });
    if (!res.ok) {
      setTestimonialEnabled(!value);
      setError(res.error);
    } else router.refresh();
  };

  const saveTestimonialField = async (
    field: "testimonialMetric" | "testimonialMetricLabel" | "testimonialQuote" | "testimonialAuthor" | "testimonialUrl",
    value: string,
  ) => {
    if ((prospect[field] ?? "") === value.trim()) return;
    const res = await updateProspect(prospect.id, { [field]: value });
    if (!res.ok) setError(res.error);
    else router.refresh();
  };

  const saveTestimonialLogo = async (url: string | null) => {
    const prev = testimonialLogo;
    setTestimonialLogo(url);
    const res = await updateProspect(prospect.id, { testimonialLogoUrl: url });
    if (!res.ok) {
      setTestimonialLogo(prev);
      setError(res.error);
    } else router.refresh();
  };

  const onTestimonialLogoFile = async (file: File | undefined) => {
    if (!file) return;
    setLogoBusy(true);
    setError(null);
    const url = await uploadImage(file, "testimonials", 400);
    setLogoBusy(false);
    if (!url) {
      setError("Le logo n'a pas pu être envoyé (PNG, JPEG ou WebP uniquement).");
      return;
    }
    await saveTestimonialLogo(url);
  };

  // Optimiste, comme le food truck : la démo créée ensuite héritera de la cuisine.
  const [cuisineValue, setCuisineValue] = React.useState<string>(prospect.cuisine);
  const saveCuisine = async (value: string) => {
    const prev = cuisineValue;
    setCuisineValue(value);
    const res = await updateProspect(prospect.id, { cuisine: value });
    if (!res.ok) {
      setCuisineValue(prev);
      setError(res.error);
    } else router.refresh();
  };

  const run = async (key: string, fn: () => Promise<{ ok: boolean; error?: string }>) => {
    setBusy(key);
    setError(null);
    const res = await fn();
    setBusy(null);
    if (!res.ok) setError(res.error ?? "Une erreur est survenue.");
    return res.ok;
  };

  // Optimiste : le sélecteur bascule tout de suite, revient en cas d'échec.
  const [trialMonths, setTrialMonths] = React.useState(prospect.inviteTrialMonths ?? PROSPECT_OFFER_MONTHS);
  const saveTrialMonths = (months: number) => {
    const prev = trialMonths;
    setTrialMonths(months);
    void run("trial", async () => {
      const res = await setProspectInviteTrial(prospect.id, months);
      if (res.ok) router.refresh();
      else setTrialMonths(prev);
      return res;
    });
  };

  const copyInvite = () =>
    run("invite", async () => {
      const res = await getProspectInviteLink(prospect.id);
      if (res.ok) {
        await navigator.clipboard.writeText(res.url);
        setCopied(true);
        setTimeout(() => setCopied(false), 2500);
        router.refresh();
      }
      return res;
    });

  // Bascule la pizzeria active du super admin sur la démo (cookie, comme le
  // switcher de la sidebar) et ouvre son dashboard. Échoue naturellement si
  // elle a déjà été transférée au client (ownership vérifié par l'action).
  const switchToDemo = () =>
    run("switch", async () => {
      if (!prospect.pizzeriaId) return { ok: false, error: "Pas de site démo lié." };
      const res = await switchPizzeria(prospect.pizzeriaId);
      if (res.ok) {
        router.push("/dashboard");
        router.refresh();
      }
      return res;
    });

  // Un appel, une visite, une réponse par email : la routine Instagram ne doit
  // plus écrire à cette maison. Réversible, d'où l'absence de confirmation.
  const toggleDmStopped = () =>
    run("dm", async () => {
      if (!lead) return { ok: false, error: "Cette carte n'est pas tirée de la Base : aucune séquence de DM." };
      const res = await setProspectLeadDmStopped(lead.id, !lead.dmStoppedAt);
      if (res.ok) {
        setLead(res.lead);
        setJournalRefresh((v) => v + 1);
        router.refresh();
      }
      return res;
    });

  // La barre d'étapes : un clic range la carte en tête de la colonne choisie.
  const moveTo = (stage: ProspectStage) =>
    run("stage", async () => {
      const res = await moveProspect(prospect.id, stage);
      if (res.ok) router.refresh();
      return res;
    });

  const markLost = () =>
    run("lost", async () => {
      const res = await moveProspect(prospect.id, "perdu", [prospect.id]);
      if (res.ok) {
        router.refresh();
        onClose();
      }
      return res;
    });

  // Rouvre (ou referme) le site démo d'une carte perdue sans la sortir de sa
  // colonne — le passage en « perdu » l'a fermé automatiquement.
  const toggleSite = () =>
    run("site", async () => {
      const res = await setProspectSitePublished(prospect.id, prospect.pizzeriaPublished === false);
      if (res.ok) router.refresh();
      return res;
    });

  const remove = () =>
    run("delete", async () => {
      const res = await deleteProspect(prospect.id);
      if (res.ok) {
        router.refresh();
        onClose();
      }
      return res;
    });

  const lost = prospect.stage === "perdu";
  const won = prospect.stage === "gagne";
  const steps = PROSPECT_STAGES.filter((st) => st.value !== "perdu");
  const current = steps.findIndex((st) => st.value === prospect.stage);
  const postal = prospect.postalCode?.trim() ?? "";
  const place = prospect.city ? `${prospect.city}${/^\d{5}$/.test(postal) ? ` (${postal.slice(0, 2)})` : ""}` : null;
  const scoreUi = lead?.score ? LEAD_SCORE_UI[lead.score] : null;
  const scoreChip = scoreUi?.tone === "tomato" ? { bg: "var(--tomato-50)", fg: "var(--tomato-700)" } : scoreUi?.tone === "amber" ? { bg: "var(--amber-100)", fg: "#6b440b" } : { bg: "var(--cream-200)", fg: "var(--ink-700)" };
  const phoneHref = prospect.phone?.trim() ? `tel:${prospect.phone.replace(/[^\d+]/g, "")}` : null;
  const igUrl = lead?.instagramUrl ?? null;
  const fbUrl = lead?.facebookUrl ?? null;
  const siteUrl = prospect.website?.trim() ? absoluteUrl(prospect.website.trim()) : null;
  const address = [prospect.address?.trim(), [prospect.postalCode?.trim(), prospect.city?.trim()].filter(Boolean).join(" ")].filter(Boolean).join(", ");
  // La fiche exacte quand la démo en a reçu une ; sinon une recherche nom + adresse,
  // qui ouvre la fiche dès qu'elle est sans ambiguïté. Sans adresse ni ville, le nom
  // seul ne désigne rien : pas de lien.
  const mapsUrl =
    (prospect.googleMapsUrl?.trim() ? absoluteUrl(prospect.googleMapsUrl.trim()) : null) ??
    (address ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${prospect.name}, ${address}`)}` : null);
  const letterCustom = [prospect.letterOrdersPerNight, prospect.letterNightsPerMonth, prospect.letterOnlineRatio, prospect.letterBasketUplift].some((v) => v != null);
  const showDm = !!lead && (!!lead.dmStoppedAt || !!lead.instagramUrl) && !won;
  const link: React.CSSProperties = { color: "var(--tomato-600)", fontWeight: 500 };
  const squareLink: React.CSSProperties = {
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    width: 40,
    height: 40,
    borderRadius: 10,
    border: "1px solid var(--border-strong)",
    background: "var(--surface-card)",
    color: "var(--ink-900)",
  };
  const groupLabel: React.CSSProperties = { ...eyebrowStyle, fontSize: 11.5, color: "var(--text-muted)", marginRight: 4 };
  const mobileContacts = [
    phoneHref && { key: "tel", href: phoneHref, label: "Appeler", icon: <Phone size={16} />, primary: true, external: false },
    igUrl && { key: "ig", href: igUrl, label: "Insta", icon: <Instagram size={16} />, primary: false, external: true },
    prospect.pizzeriaSlug && { key: "demo", href: `/${prospect.pizzeriaSlug}`, label: "Démo", icon: <Store size={16} />, primary: false, external: true },
  ].filter((c): c is { key: string; href: string; label: string; icon: React.ReactElement; primary: boolean; external: boolean } => !!c);

  return (
    <>
      <div onClick={onClose} style={{ position: "fixed", inset: 0, zIndex: 80, background: "rgba(20,18,16,0.45)" }} />
      <aside
        style={{
          position: "fixed",
          top: 0,
          right: 0,
          bottom: 0,
          zIndex: 81,
          width: scriptsColumn ? "min(1600px, 100vw)" : "min(1240px, 100vw)",
          transition: "width 0.25s ease",
          background: "var(--cream-50)",
          boxShadow: "var(--shadow-lg)",
          display: "flex",
          flexDirection: "column",
          overflowY: "auto",
          padding: narrow ? "12px 16px calc(24px + var(--safe-b, 0px))" : "20px 28px calc(24px + var(--safe-b, 0px))",
        }}
      >
        {/* Qui, où, et comment le joindre. */}
        <header style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 16, marginBottom: 14 }}>
          <div style={{ minWidth: 0, display: "flex", flexDirection: "column", gap: 6, paddingTop: narrow ? 6 : 0 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", fontFamily: "var(--font-text)", fontSize: 13, color: "var(--text-muted)" }}>
              <span style={{ fontWeight: 600, color: "var(--ink-600)" }}>
                {cuisineMeta(cuisineValue).label}
                {foodTruck ? " · food truck" : ""}
              </span>
              {place && (
                <>
                  <span aria-hidden>·</span>
                  <span>{place}</span>
                </>
              )}
              {scoreUi && (
                <span title={scoreUi.label} style={{ padding: "2px 8px", borderRadius: 6, background: scoreChip.bg, color: scoreChip.fg, fontWeight: 600, fontSize: 12 }}>
                  Score {lead?.score}/6
                </span>
              )}
              {prospect.pizzeriaPublished === false && <Badge tone="neutral">Site fermé</Badge>}
              {prospect.unsubscribedAt && <Badge tone="neutral">Désinscrit</Badge>}
            </div>
            <h2 style={{ margin: 0, fontFamily: "var(--font-display)", fontWeight: 600, textTransform: "uppercase", fontSize: narrow ? 26 : 28, lineHeight: 1.05, color: "var(--ink-900)" }}>{prospect.name}</h2>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flex: "none" }}>
            {!narrow && phoneHref && (
              <a
                href={phoneHref}
                style={{ display: "inline-flex", alignItems: "center", gap: 8, height: 40, padding: "0 14px", borderRadius: 10, background: "var(--ink-900)", color: "var(--cream-50)", textDecoration: "none", fontFamily: "var(--font-text)", fontWeight: 600, fontSize: 14, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}
              >
                <Phone size={15} /> {prospect.phone}
              </a>
            )}
            {!narrow && igUrl && (
              <a href={igUrl} target="_blank" rel="noreferrer" aria-label="Ouvrir le compte Instagram" title="Instagram" style={squareLink}>
                <Instagram size={16} />
              </a>
            )}
            {!narrow && siteUrl && (
              <a href={siteUrl} target="_blank" rel="noopener" aria-label="Ouvrir le site actuel de la pizzeria" title={shortUrl(prospect.website ?? "")} style={squareLink}>
                <Globe size={16} />
              </a>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Fermer"
              style={{ width: narrow ? 44 : 40, height: narrow ? 44 : 40, border: "none", borderRadius: 10, background: "transparent", color: "var(--text-muted)", cursor: "pointer", display: "inline-flex", alignItems: "center", justifyContent: "center" }}
            >
              <X size={20} />
            </button>
          </div>
        </header>

        {narrow && mobileContacts.length > 0 && (
          <div style={{ display: "grid", gridTemplateColumns: `repeat(${mobileContacts.length}, minmax(0, 1fr))`, gap: 8, marginBottom: 14 }}>
            {mobileContacts.map((c) => (
              <a
                key={c.key}
                href={c.href}
                {...(c.external ? { target: "_blank", rel: "noopener" } : {})}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 8,
                  height: 48,
                  borderRadius: 12,
                  border: c.primary ? "none" : "1px solid var(--border-strong)",
                  background: c.primary ? "var(--ink-900)" : "var(--surface-card)",
                  color: c.primary ? "var(--cream-50)" : "var(--ink-900)",
                  textDecoration: "none",
                  fontFamily: "var(--font-text)",
                  fontWeight: 600,
                  fontSize: 14.5,
                }}
              >
                {c.icon} {c.label}
              </a>
            ))}
          </div>
        )}

        {error && (
          <div style={{ marginBottom: 14, padding: "10px 14px", borderRadius: "var(--radius-sm)", background: "#fdeeea", color: "var(--tomato-600)", fontFamily: "var(--font-text)", fontSize: 13.5 }}>
            {error}
          </div>
        )}

        {/* L'étape du pipeline : on voit où on en est, un clic la change. */}
        <nav aria-label="Étape du pipeline" style={{ display: "flex", alignItems: "center", gap: 14, marginBottom: 14 }}>
          <ol style={{ margin: 0, padding: 0, listStyle: "none", flexGrow: 1, display: "grid", gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))`, gap: 4 }}>
            {steps.map((st, i) => {
              const isCurrent = !lost && i === current;
              const isDone = !lost && i < current;
              return (
                <li key={st.value} style={{ display: "flex" }}>
                  <button
                    type="button"
                    onClick={() => moveTo(st.value)}
                    disabled={isCurrent || busy === "stage"}
                    aria-current={isCurrent ? "step" : undefined}
                    title={isCurrent ? undefined : lost ? `Rouvrir la carte en « ${st.label} »` : `Passer en « ${st.label} »`}
                    style={{ flexGrow: 1, display: "flex", flexDirection: "column", gap: 7, padding: "4px 0", border: "none", background: "transparent", cursor: isCurrent ? "default" : "pointer", textAlign: "left" }}
                  >
                    <span style={{ display: "block", height: 5, borderRadius: 3, background: isCurrent ? "var(--tomato-500)" : isDone ? "var(--ink-700)" : "var(--stone-200)" }} />
                    <span style={{ fontFamily: "var(--font-text)", fontSize: 12.5, fontWeight: isCurrent ? 700 : 500, color: isCurrent ? "var(--tomato-600)" : isDone ? "var(--ink-600)" : "var(--text-muted)" }}>{st.label}</span>
                  </button>
                </li>
              );
            })}
          </ol>
          {lost ? (
            <Badge tone="neutral">Perdu</Badge>
          ) : (
            !won && (
              <Button size="sm" variant="outline" loading={busy === "lost"} onClick={markLost} style={{ flex: "none" }}>
                Marquer perdu
              </Button>
            )
          )}
        </nav>

        {/* Les gestes, rangés par usage ; la routine Instagram au bout. */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap", padding: "8px 10px", marginBottom: 18, border: "1px solid var(--border-hair)", borderRadius: "var(--radius-md)", background: "var(--surface-card)" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
            <div role="group" aria-label="Site démo" style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
              <span style={groupLabel}>Site démo</span>
              {!prospect.pizzeriaId && <ShortcutButton icon={<Store size={14} />} label="Créer le site démo" onClick={() => setDemoOpen(true)} />}
              {prospect.pizzeriaSlug && <ShortcutButton icon={<ExternalLink size={14} />} label="Voir" href={`/${prospect.pizzeriaSlug}`} />}
              {prospect.pizzeriaId && !won && (
                <ShortcutButton icon={<ArrowLeftRight size={14} />} label={busy === "switch" ? "Bascule…" : "Basculer dessus"} onClick={switchToDemo} />
              )}
              {prospect.pizzeriaId && !won && (
                <ShortcutButton
                  icon={copied ? <Check size={14} /> : <Copy size={14} />}
                  label={copied ? "Lien copié !" : "Lien d'invitation"}
                  title="Copier le lien d'invitation"
                  onClick={copyInvite}
                  done={copied}
                />
              )}
              {prospect.pizzeriaId && !won && <TrialOfferPicker value={trialMonths} busy={busy === "trial"} onChange={saveTrialMonths} />}
            </div>
            {!won && (
              <div role="group" aria-label="Contact" style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                <span style={groupLabel}>Contact</span>
                <ShortcutButton icon={<Phone size={14} />} label="Trame d'appel" onClick={() => setScriptsOpen((v) => !v)} done={scriptsOpen} />
                {prospect.pizzeriaId && (
                  <ShortcutButton icon={<FileText size={14} />} label="Courrier" title="Générer le courrier de prospection (PDF)" href={`/api/export-pdf?pizzeriaId=${prospect.pizzeriaId}`} />
                )}
              </div>
            )}
          </div>
          {/* La séquence de DM n'existe que pour une fiche de la Base qui a un Instagram. */}
          {showDm && lead && (
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <span title={dmStateLine(lead)} style={{ display: "inline-flex", alignItems: "center", gap: 7, fontFamily: "var(--font-text)", fontSize: 13, color: "var(--ink-600)" }}>
                {lead.dmStoppedAt ? <MessageCircleOff size={15} /> : <MessageCircle size={15} />}
                {lead.dmStoppedAt ? (
                  <strong style={{ color: "var(--ink-900)" }}>Messages auto coupés</strong>
                ) : (
                  <span>
                    Séquence DM · <strong style={{ color: "var(--ink-900)" }}>{dmNow === "jamais" ? "pas commencée" : dmUi?.short}</strong>
                  </span>
                )}
              </span>
              <button
                type="button"
                onClick={toggleDmStopped}
                title={
                  lead.dmStoppedAt
                    ? `${dmStateLine(lead)}.\nReprendre : la séquence repart où elle en était — une relance en retard part au prochain passage de la routine.`
                    : `La routine Instagram écrit d'elle-même à cette maison : commentaire, premier DM, relances à J+3 et J+8, retour après deux mois de pause.\nCouper : plus aucun message automatique (une réponse par DM reste consignée).\nAujourd'hui : ${dmStateLine(lead)}.`
                }
                style={{ height: 34, padding: "0 12px", border: "1px solid var(--border-strong)", borderRadius: 9, background: "var(--surface-card)", color: "var(--ink-900)", fontFamily: "var(--font-text)", fontSize: 13, fontWeight: 600, cursor: "pointer", whiteSpace: "nowrap" }}
              >
                {busy === "dm" ? (lead.dmStoppedAt ? "Reprise…" : "Coupure…") : lead.dmStoppedAt ? "Reprendre" : "Couper"}
              </button>
            </div>
          )}
        </div>

        {/* Sous 960 px, le fil et la fiche deviennent deux onglets. */}
        {narrow && (
          <div role="tablist" aria-label="Contenu de la fiche" style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 3, padding: 3, marginBottom: 16, borderRadius: 12, background: "var(--cream-200)" }}>
            {(["journal", "fiche"] as const).map((t) => {
              const active = mobileTab === t;
              return (
                <button
                  key={t}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setMobileTab(t)}
                  style={{ height: 40, border: "none", borderRadius: 9, background: active ? "var(--surface-card)" : "transparent", boxShadow: active ? "0 1px 2px rgba(20,18,16,0.12)" : "none", color: "var(--ink-900)", fontFamily: "var(--font-text)", fontSize: 14, fontWeight: 600, cursor: "pointer" }}
                >
                  {t === "journal" ? "Journal" : "Fiche"}
                </button>
              );
            })}
          </div>
        )}

        {/* Deux colonnes : le fil à gauche, la fiche en lecture à droite.
            Trame d'appel ouverte (desktop) : troisième colonne en tête, à gauche du fil. */}
        <div
          className="forn-grid-collapse-lg"
          style={{ "--cols": scriptsColumn ? "minmax(0, 0.95fr) minmax(0, 1.35fr) minmax(0, 1fr)" : "minmax(0, 1.45fr) minmax(0, 1fr)", gap: 28, alignItems: "start" } as React.CSSProperties}
        >
          {scriptsColumn && (
            <section>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 12 }}>
                <h3 style={{ ...sectionTitle, margin: 0 }}>Trame d&apos;appel</h3>
                <button type="button" onClick={() => setScriptsOpen(false)} aria-label="Fermer la trame" style={{ border: "none", background: "transparent", color: "var(--text-muted)", cursor: "pointer", padding: 4, display: "inline-flex" }}>
                  <X size={16} />
                </button>
              </div>
              <ProspectScriptsContent />
            </section>
          )}

          {/* Masqués plutôt que démontés : le fil garde sa saisie en cours d'un onglet à l'autre. */}
          <div style={{ minWidth: 0, display: narrow && mobileTab !== "journal" ? "none" : "block" }}>
            <EntryLog prospect={prospect} refreshToken={journalRefresh} />
          </div>

          <div style={{ minWidth: 0, display: narrow && mobileTab !== "fiche" ? "none" : "flex", flexDirection: "column", gap: 12 }}>
            <FicheCard title="Coordonnées" editing={editing === "coord"} onToggleEdit={() => toggleEdit("coord")} editLabel="Modifier les coordonnées">
              {editing === "coord" ? (
                <div style={{ display: "flex", flexDirection: "column", gap: 10, padding: "4px 0 8px" }}>
                  <Input label="Nom" defaultValue={prospect.name} onBlur={(e) => saveField("name", e.target.value)} />
                  <Input label="Adresse" defaultValue={prospect.address ?? ""} onBlur={(e) => saveField("address", e.target.value)} />
                  {/* minmax(0,1fr) : 1fr seul ne rétrécit pas sous la largeur du contenu. */}
                  <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) minmax(0,1fr)", gap: 10 }}>
                    <Input label="Code postal" inputMode="numeric" placeholder="34480" defaultValue={prospect.postalCode ?? ""} onBlur={(e) => saveField("postalCode", e.target.value)} />
                    <Input label="Ville" defaultValue={prospect.city ?? ""} onBlur={(e) => saveField("city", e.target.value)} />
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) minmax(0,1fr)", gap: 10 }}>
                    <Input label="Téléphone" inputMode="tel" defaultValue={prospect.phone ?? ""} onBlur={(e) => saveField("phone", e.target.value)} />
                    <Input label="Email" inputMode="email" defaultValue={prospect.email ?? ""} onBlur={(e) => saveField("email", e.target.value)} />
                  </div>
                  <Input label="Site web actuel" placeholder="pizzeria-chez-tony.fr" defaultValue={prospect.website ?? ""} onBlur={(e) => saveField("website", e.target.value)} />
                </div>
              ) : (
                <>
                  <FactRow label="Adresse">{address || <EmptyValue onAdd={() => setEditing("coord")} />}</FactRow>
                  <FactRow label="Téléphone">
                    {prospect.phone ? <span style={{ fontVariantNumeric: "tabular-nums" }}>{prospect.phone}</span> : <EmptyValue onAdd={() => setEditing("coord")} />}
                  </FactRow>
                  <FactRow label="Email">
                    {prospect.email ? (
                      <a href={`mailto:${prospect.email}`} style={link}>
                        {prospect.email}
                      </a>
                    ) : (
                      <EmptyValue onAdd={() => setEditing("coord")} />
                    )}
                  </FactRow>
                  <FactRow label="En ligne">
                    {siteUrl || mapsUrl || igUrl || fbUrl ? (
                      <span style={{ display: "flex", flexWrap: "wrap", gap: "4px 12px" }}>
                        {siteUrl && (
                          <a href={siteUrl} target="_blank" rel="noopener" style={link}>
                            {shortUrl(prospect.website ?? "")}
                          </a>
                        )}
                        {mapsUrl && (
                          <a href={mapsUrl} target="_blank" rel="noreferrer" style={link}>
                            Google Maps
                          </a>
                        )}
                        {igUrl && (
                          <a href={igUrl} target="_blank" rel="noreferrer" style={link}>
                            Instagram
                          </a>
                        )}
                        {fbUrl && (
                          <a href={fbUrl} target="_blank" rel="noreferrer" style={link}>
                            Facebook
                          </a>
                        )}
                      </span>
                    ) : (
                      <EmptyValue onAdd={() => setEditing("coord")} />
                    )}
                  </FactRow>
                </>
              )}
            </FicheCard>

            <FicheCard
              title="La maison"
              aside={lead?.source === "reserve" ? <Badge tone="neutral">Réserve à vérifier</Badge> : null}
              editing={editing === "maison"}
              onToggleEdit={() => toggleEdit("maison")}
              editLabel="Modifier la maison"
            >
              {editing === "maison" && (
                <div style={{ display: "flex", flexDirection: "column", gap: 12, padding: "4px 0 12px" }}>
                  <Select label="Type de resto" value={cuisineValue} onChange={(e) => saveCuisine(e.target.value)}>
                    {CUISINES.map((c) => (
                      <option key={c} value={c}>
                        {CUISINE_META[c].label}
                      </option>
                    ))}
                  </Select>
                  <Switch
                    checked={foodTruck}
                    onChange={saveFoodTruck}
                    label={
                      <span>
                        Food truck
                        <span style={{ display: "block", fontSize: 12.5, color: "var(--text-muted)" }}>Emplacements multiples : les horaires du site démo sont affichés par lieu.</span>
                      </span>
                    }
                  />
                </div>
              )}
              {/* Une seule instance, en lecture comme en édition : elle garde sa sauvegarde en cours. */}
              <ProspectHours key={prospect.pizzeriaId ?? "sans-demo"} prospect={prospect} foodTruck={foodTruck} editing={editing === "maison"} onEdit={() => setEditing("maison")} />
              {editing === "maison" ? (
                <div style={{ padding: "12px 0 8px" }}>
                  <Textarea label="Notes" rows={3} defaultValue={prospect.notes ?? ""} onBlur={(e) => saveField("notes", e.target.value)} />
                </div>
              ) : (
                <>
                  {(lead?.managerName || lead?.openedOn) && (
                    <FactRow label={lead?.managerName ? "Gérant" : "Ouverture"}>
                      {lead?.managerName}
                      {lead?.openedOn && (
                        <span style={{ color: "var(--text-muted)" }}>
                          {lead?.managerName ? " · ouvert en " : ""}
                          {new Date(lead.openedOn).toLocaleDateString("fr-FR", { month: "long", year: "numeric" })}
                        </span>
                      )}
                    </FactRow>
                  )}
                  {lead?.siret && (
                    <FactRow label="SIRET">
                      <span style={{ fontVariantNumeric: "tabular-nums" }}>{lead.siret}</span>
                    </FactRow>
                  )}
                  {lead?.segment && (
                    <FactRow label="Présence">
                      {lead.linkDetail ? `${lead.segment} (${lead.linkDetail})` : lead.segment}
                      {lead.confidence && <span style={{ color: "var(--text-muted)" }}> · confiance {lead.confidence}</span>}
                    </FactRow>
                  )}
                  <FactRow label="Notes">
                    {prospect.notes ? <span style={{ whiteSpace: "pre-wrap" }}>{prospect.notes}</span> : <EmptyValue onAdd={() => setEditing("maison")} />}
                  </FactRow>
                </>
              )}
            </FicheCard>

            <FicheCard
              title="Prospection"
              aside={
                costs?.lines.length ? (
                  <span style={{ fontFamily: "var(--font-text)", fontSize: 12.5, color: "var(--text-muted)" }}>
                    Coût du lead <strong style={{ color: "var(--ink-900)", fontVariantNumeric: "tabular-nums" }}>{fmtPrice(costs.totalEur)}</strong>
                  </span>
                ) : null
              }
            >
              {/* Courriers de prospection archivés (générés par le bouton « Courrier »). */}
              <LettersSection prospect={prospect} onSent={() => setJournalRefresh((v) => v + 1)} />
              {/* Chiffres du calcul « ce que ça donne chez toi » de la lettre. */}
              <FactRow label="Lettre">
                {editing === "lettre" ? (
                  <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                    <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) minmax(0,1fr)", gap: 8 }}>
                      <Input
                        label="Commandes / soir"
                        inputMode="numeric"
                        placeholder={String(LETTER_DEFAULTS.ordersPerNight)}
                        defaultValue={prospect.letterOrdersPerNight ?? ""}
                        onBlur={(e) => saveLetterField("letterOrdersPerNight", e.target.value)}
                      />
                      <Input
                        label="Soirs / mois"
                        inputMode="numeric"
                        placeholder={String(LETTER_DEFAULTS.nightsPerMonth)}
                        defaultValue={prospect.letterNightsPerMonth ?? ""}
                        onBlur={(e) => saveLetterField("letterNightsPerMonth", e.target.value)}
                      />
                      <Input
                        label="1 client sur… en ligne"
                        inputMode="numeric"
                        placeholder={String(LETTER_DEFAULTS.onlineRatio)}
                        defaultValue={prospect.letterOnlineRatio ?? ""}
                        onBlur={(e) => saveLetterField("letterOnlineRatio", e.target.value)}
                      />
                      <Input
                        label="Panier moyen (+ €)"
                        inputMode="decimal"
                        placeholder={LETTER_DEFAULTS.basketUplift.toFixed(2).replace(".", ",")}
                        defaultValue={prospect.letterBasketUplift ?? ""}
                        onBlur={(e) => saveLetterField("letterBasketUplift", e.target.value)}
                      />
                    </div>
                    <span style={{ fontSize: 12.5, color: "var(--text-muted)" }}>
                      Vide = moyenne du secteur.{" "}
                      <button type="button" onClick={() => setEditing(null)} style={linkButtonStyle}>
                        Terminé
                      </button>
                    </span>
                  </div>
                ) : (
                  <span>
                    {letterCustom
                      ? `${prospect.letterOrdersPerNight ?? LETTER_DEFAULTS.ordersPerNight} commandes/soir · ${prospect.letterNightsPerMonth ?? LETTER_DEFAULTS.nightsPerMonth} soirs/mois · 1 client sur ${prospect.letterOnlineRatio ?? LETTER_DEFAULTS.onlineRatio} en ligne · +${(prospect.letterBasketUplift ?? LETTER_DEFAULTS.basketUplift).toFixed(2).replace(".", ",")} € de panier`
                      : "Moyenne du secteur"}{" "}
                    <button type="button" onClick={() => toggleEdit("lettre")} style={linkButtonStyle}>
                      {letterCustom ? "Modifier" : "Personnaliser"}
                    </button>
                  </span>
                )}
              </FactRow>
              {costs?.lines.length ? (
                <FactRow label="Dépenses">
                  <span style={{ fontSize: 12.5, color: "var(--ink-600)", fontVariantNumeric: "tabular-nums" }}>
                    {costs.lines.map((l) => `${l.label}${l.count > 1 ? ` ×${l.count}` : ""} ${fmtPrice(l.amountEur)}`).join(" · ")}
                  </span>
                </FactRow>
              ) : null}
              {prospect.inviteUrl && (
                <FactRow label="Invitation">
                  <a href={prospect.inviteUrl} target="_blank" rel="noopener" style={{ ...link, display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {shortUrl(prospect.inviteUrl)}
                  </a>
                </FactRow>
              )}
            </FicheCard>

            {/* Ce qui sert rarement : replié, une ligne chacun. */}
            <div style={{ borderRadius: "var(--radius-md)", background: "var(--surface-card)", border: "1px solid var(--border-hair)", overflow: "hidden" }}>
              <DisclosureRow
                first
                title="Témoignage"
                subtitle={testimonialEnabled ? "Affiché sur la page de vente" : "Pas affiché sur la page de vente"}
                open={openSection === "temoignage"}
                onToggle={() => setOpenSection((v) => (v === "temoignage" ? null : "temoignage"))}
              >
                <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  <Switch
                    checked={testimonialEnabled}
                    onChange={saveTestimonialEnabled}
                    label={
                      <span>
                        Afficher sur la page de vente
                        <span style={{ display: "block", fontSize: 12.5, color: "var(--text-muted)" }}>
                          Section « Ça marche déjà chez eux » de la landing — métrique et citation obligatoires, sinon la carte est ignorée.
                        </span>
                      </span>
                    }
                  />
                  {testimonialEnabled && (
                    <>
                      <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) minmax(0,1.4fr)", gap: 10 }}>
                        <Input label="Métrique" placeholder="+ 1 900 €" defaultValue={prospect.testimonialMetric ?? ""} onBlur={(e) => saveTestimonialField("testimonialMetric", e.target.value)} />
                        <Input
                          label="Libellé de la métrique"
                          placeholder="de chiffre d'affaires par mois"
                          defaultValue={prospect.testimonialMetricLabel ?? ""}
                          onBlur={(e) => saveTestimonialField("testimonialMetricLabel", e.target.value)}
                        />
                      </div>
                      <Textarea
                        label="Citation"
                        rows={3}
                        placeholder="En ligne, les clients ajoutent le tiramisu tout seuls…"
                        defaultValue={prospect.testimonialQuote ?? ""}
                        onBlur={(e) => saveTestimonialField("testimonialQuote", e.target.value)}
                      />
                      <Input label="Prénom" placeholder="Thomas" defaultValue={prospect.testimonialAuthor ?? ""} onBlur={(e) => saveTestimonialField("testimonialAuthor", e.target.value)} />
                      <div>
                        <Input
                          label="Lien du site"
                          iconLeft={<Globe size={14} />}
                          placeholder="https://…"
                          defaultValue={prospect.testimonialUrl ?? ""}
                          onBlur={(e) => saveTestimonialField("testimonialUrl", e.target.value)}
                        />
                        <p style={{ margin: "4px 0 0", fontFamily: "var(--font-text)", fontSize: 12.5, color: "var(--text-muted)" }}>Vide : le site lié à la carte est utilisé, s&apos;il est publié.</p>
                      </div>
                      <p style={{ margin: 0, fontFamily: "var(--font-text)", fontSize: 12.5, color: "var(--text-muted)" }}>
                        Nom, ville et logo affichés viennent du site lié quand il y en a un — ce logo ne sert qu&apos;aux cartes sans site.
                      </p>
                      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                        {testimonialLogo && (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={testimonialLogo}
                            alt="Logo du témoignage"
                            style={{ width: 40, height: 40, borderRadius: "50%", objectFit: "cover", border: "1px solid var(--border-hair)", background: "var(--surface-card)", flex: "none" }}
                          />
                        )}
                        <Button size="sm" variant="outline" loading={logoBusy} onClick={() => logoInputRef.current?.click()}>
                          {testimonialLogo ? "Changer le logo" : "Ajouter un logo"}
                        </Button>
                        {testimonialLogo && (
                          <Button size="sm" variant="ghost" onClick={() => saveTestimonialLogo(null)}>
                            Retirer
                          </Button>
                        )}
                        <input
                          ref={logoInputRef}
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          style={{ display: "none" }}
                          onChange={(e) => {
                            onTestimonialLogoFile(e.target.files?.[0]);
                            e.target.value = "";
                          }}
                        />
                      </div>
                    </>
                  )}
                </div>
              </DisclosureRow>
              <DisclosureRow
                title={lost && prospect.pizzeriaId ? "Site démo et suppression" : "Suppression"}
                subtitle={lost && prospect.pizzeriaId ? (prospect.pizzeriaPublished === false ? "Site fermé — le rouvrir, ou supprimer la carte" : "Fermer le site, ou supprimer la carte") : "Supprimer la carte et son journal"}
                open={openSection === "zone"}
                onToggle={() => setOpenSection((v) => (v === "zone" ? null : "zone"))}
              >
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  {lost && prospect.pizzeriaId && (
                    <Button size="sm" variant="outline" iconLeft={<Globe size={14} />} loading={busy === "site"} onClick={toggleSite}>
                      {prospect.pizzeriaPublished === false ? "Remettre le site en ligne" : "Fermer le site"}
                    </Button>
                  )}
                  {confirmDelete ? (
                    <Button size="sm" variant="primary" iconLeft={<Trash2 size={14} />} loading={busy === "delete"} onClick={remove}>
                      Confirmer la suppression
                    </Button>
                  ) : (
                    <Button size="sm" variant="ghost" iconLeft={<Trash2 size={14} />} onClick={() => setConfirmDelete(true)}>
                      Supprimer la carte
                    </Button>
                  )}
                </div>
                <p style={{ margin: "8px 0 0", fontFamily: "var(--font-text)", fontSize: 12.5, color: "var(--text-muted)" }}>Le journal part avec la carte ; le site démo lié, lui, n&apos;est pas supprimé.</p>
              </DisclosureRow>
            </div>
          </div>
        </div>

        {demoOpen && <CreateDemoModal prospect={prospect} onClose={() => setDemoOpen(false)} onCreated={() => router.refresh()} />}
        {scriptsOpen && narrow && <ProspectScriptsModal onClose={() => setScriptsOpen(false)} />}
      </aside>
    </>
  );
}
