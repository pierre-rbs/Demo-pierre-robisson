"use client";
/**
 * Forneria — espace « Contenu » : le planning éditorial Instagram, la doctrine
 * des six types et les règles, réunis dans le dashboard. Écran super admin :
 * la page RSC gate avec isPlatformAdmin, chaque action re-gate côté serveur.
 *
 * Rien n'est en dur ici — tout vient de la base, y compris les cadences qui
 * pilotent la génération du mois suivant.
 */
import * as React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Ban,
  CalendarClock,
  CalendarPlus,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  Facebook,
  Instagram,
  Megaphone,
  Plus,
  LayoutTemplate,
  RefreshCw,
  Sparkles,
  Trash2,
  Wand2,
  TriangleAlert,
} from "lucide-react";
import { Badge, Button, Card, IconButton, Input, Select, Switch, Tabs, Textarea } from "../ui";
import { Modal } from "../Modal";
import { SaveStatus } from "./SaveStatus";
import { PostAssistant } from "./PostAssistant";
import { PostVisuals } from "./PostVisuals";
import { ContentCalendar } from "./ContentCalendar";
import { RichTextEditor } from "./RichTextEditor";
import { useAutoSave } from "@/hooks/useAutoSave";
import { plainToRichHtml, richTextIsEmpty } from "@/lib/forneria/rich-text";
import { buildTemplateBrief, type BriefPost } from "@/lib/forneria/content-brief";
import {
  CAPTION_MAX,
  CONTENT_STATUSES,
  GUIDELINE_SECTIONS,
  POST_FORMATS,
  POST_MEDIA_FORMATS,
  publishStateLabel,
  statusLabel,
  type ContentGuidelineRow,
  type ContentPostRow,
  type ContentPostTypeRow,
  type ContentSlide,
  type ContentStatus,
  type ContentStoryboardShot,
  type GuidelineSection,
  type PostMediaFormat,
} from "@/lib/forneria/content-types";
import {
  isoDiffDays,
  monthLabel,
  nextMonthToPlan,
  todayIso,
  weekStartIso,
} from "@/lib/forneria/content-schedule";
import {
  cancelPublish,
  deleteGuideline,
  deletePost,
  disconnectForneriaMeta,
  duplicatePost,
  generateNextMonth,
  reorderGuidelines,
  reschedulePublish,
  schedulePublish,
  setPostStatus,
  updatePostType,
  upsertGuideline,
  upsertPost,
} from "@/lib/forneria/actions/content";
import { buildMediaPayload, DEFAULT_PUBLISH_TIME, facebookSkipReason, parisInstant, resolveFormat } from "@/lib/forneria/content-publish";
import type { PlatformMetaAccount } from "@/lib/forneria/platform-meta";

/** Le ton du badge de statut — la lib reste UI-agnostique, le mapping vit ici. */
const STATUS_TONE: Record<ContentStatus, "neutral" | "amber" | "basil"> = {
  a_faire: "neutral",
  pret: "amber",
  publie: "basil",
  abandonne: "neutral",
};

const TABS = [
  { value: "planning", label: "Planning" },
  { value: "types", label: "Types de posts" },
  { value: "regles", label: "Règles" },
];

const labelStyle: React.CSSProperties = {
  fontFamily: "var(--font-text)",
  fontSize: 12,
  color: "var(--text-muted)",
};
const cardTitleStyle: React.CSSProperties = {
  margin: 0,
  fontFamily: "var(--font-display)",
  textTransform: "uppercase",
  fontSize: 18,
  color: "var(--ink-900)",
};
const introStyle: React.CSSProperties = {
  margin: "4px 0 0",
  fontFamily: "var(--font-text)",
  fontSize: 13.5,
  color: "var(--text-muted)",
};

function Stat({ icon, label, value, delta, tone }: { icon: React.ReactNode; label: string; value: string; delta?: string; tone?: "basil" | "amber" }) {
  return (
    <Card padding="md">
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <span style={{ width: 38, height: 38, borderRadius: "var(--radius-sm)", display: "inline-flex", alignItems: "center", justifyContent: "center", background: "var(--cream-200)", color: "var(--ink-800)" }}>{icon}</span>
        {delta && <Badge tone={tone} dot>{delta}</Badge>}
      </div>
      <div style={{ fontFamily: "var(--font-display)", fontWeight: 700, fontSize: 32, color: "var(--ink-900)", marginTop: 14, lineHeight: 1 }}>{value}</div>
      <div style={{ ...introStyle, marginTop: 4 }}>{label}</div>
    </Card>
  );
}

/** La pastille de fond du type — c'est elle qui donne son rythme à la grille. */
function TypeDot({ hex, size = 12 }: { hex: string; size?: number }) {
  return (
    <span
      aria-hidden
      style={{ width: size, height: size, borderRadius: "50%", background: hex, border: "1px solid var(--border-hair)", flex: "none", display: "inline-block" }}
    />
  );
}

/** Le geste le plus fréquent de l'écran : récupérer la légende pour Instagram. */
function CopyButton({ value, label = "Copier la légende" }: { value: string; label?: string }) {
  const [copied, setCopied] = React.useState(false);
  return (
    <Button
      variant="outline"
      size="sm"
      disabled={!value}
      iconLeft={copied ? <Check size={14} /> : <Copy size={14} />}
      onClick={() => {
        navigator.clipboard?.writeText(value);
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      }}
    >
      {copied ? "Copié" : label}
    </Button>
  );
}

/**
 * Le brief de la planche : Claude Design n'a pas d'API qu'une app tierce
 * puisse appeler, donc on compose le message complet, on le met dans le
 * presse-papier et on ouvre le canvas. Il ne reste qu'à coller.
 */
function BriefButton({ type, post }: { type: ContentPostTypeRow; post: BriefPost }) {
  const [copied, setCopied] = React.useState(false);
  return (
    <Button
      variant="outline"
      size="sm"
      iconLeft={copied ? <Check size={14} /> : <LayoutTemplate size={14} />}
      onClick={() => {
        // Pas d'await avant window.open : un appel différé se ferait bloquer
        // par le popup blocker, qui n'accepte que le geste utilisateur direct.
        navigator.clipboard?.writeText(buildTemplateBrief(type, post));
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
        if (type.templateUrl) window.open(type.templateUrl, "_blank", "noopener");
      }}
    >
      {copied ? "Brief copié" : "Brief pour la planche"}
    </Button>
  );
}

/** La planche du type : le même geste depuis la fiche et depuis un post — on
 * ne quitte pas le planning pour aller chercher le lien dans l'onglet Types. */
function TemplateLink({ url, style }: { url: string; style?: React.CSSProperties }) {
  return (
    <a
      href={url}
      target="_blank"
      rel="noreferrer"
      style={{ display: "inline-flex", alignItems: "center", gap: 6, fontFamily: "var(--font-text)", fontSize: 13.5, fontWeight: 600, color: "var(--tomato-600)", textDecoration: "none", ...style }}
    >
      Ouvrir la planche <ExternalLink size={14} />
    </a>
  );
}

/** Bloc HTML : lecture par défaut, éditeur TipTap monté à la demande. */
function RichBlock({ label, html, onSave }: { label: string; html: string; onSave: (html: string) => void }) {
  const [editing, setEditing] = React.useState(false);
  if (editing) {
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        <RichTextEditor
          label={label}
          defaultHtml={plainToRichHtml(html)}
          onBlur={(next) => {
            onSave(next);
            setEditing(false);
          }}
          minHeight={110}
        />
        <span style={{ ...labelStyle, fontSize: 11.5 }}>Le texte s&apos;enregistre en quittant le champ.</span>
      </div>
    );
  }
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
      <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 10 }}>
        <span style={{ fontFamily: "var(--font-text)", fontWeight: 600, fontSize: 13.5, color: "var(--ink-800)" }}>{label}</span>
        <button
          type="button"
          onClick={() => setEditing(true)}
          style={{ border: "none", background: "transparent", color: "var(--tomato-600)", fontFamily: "var(--font-text)", fontSize: 12.5, fontWeight: 600, cursor: "pointer", padding: 0 }}
        >
          Modifier
        </button>
      </div>
      {richTextIsEmpty(html) ? (
        <p style={{ ...introStyle, margin: 0 }}>Rien pour l&apos;instant.</p>
      ) : (
        // Contenu écrit par le super admin lui-même (éditeur TipTap), stocké
        // derrière le gate admin — pas de contenu tiers.
        <div className="forn-richtext" dangerouslySetInnerHTML={{ __html: plainToRichHtml(html) }} />
      )}
    </div>
  );
}

/**
 * Le découpage en slides — le même éditeur pour ce qui PART (les slides d'un
 * post) et pour ce qu'on PROPOSE (le découpage par défaut d'un type).
 *
 * Le renumérotage de `n` appartient à l'appelant : lui seul sait quand il
 * enregistre. `onCommit` sert aux appelants sans auto-save (la fiche du type),
 * il est appelé en quittant un champ et à chaque ajout ou retrait.
 */
function SlideRows({
  slides,
  onChange,
  onCommit,
  trailing,
}: {
  slides: ContentSlide[];
  onChange: (next: ContentSlide[]) => void;
  onCommit?: (next: ContentSlide[]) => void;
  trailing?: React.ReactNode;
}) {
  const edit = (i: number, patch: Partial<ContentSlide>) =>
    onChange(slides.map((s, k) => (k === i ? { ...s, ...patch } : s)));
  const structural = (next: ContentSlide[]) => {
    onChange(next);
    onCommit?.(next);
  };

  return (
    <>
      {slides.map((slide, i) => (
        <div key={i} style={{ display: "grid", gridTemplateColumns: "auto 1fr 1fr auto", gap: 8, alignItems: "end" }}>
          <span style={{ ...labelStyle, paddingBottom: 12, fontVariantNumeric: "tabular-nums" }}>{i + 1}</span>
          <Input
            aria-label={`Slide ${i + 1}`}
            value={slide.label}
            placeholder="ce que montre la slide"
            onChange={(e) => edit(i, { label: e.target.value })}
            onBlur={() => onCommit?.(slides)}
          />
          <Input
            aria-label={`Annotation de la slide ${i + 1}`}
            value={slide.note ?? ""}
            placeholder="l'annotation posée dessus"
            onChange={(e) => edit(i, { note: e.target.value })}
            onBlur={() => onCommit?.(slides)}
          />
          <IconButton variant="ghost" size="sm" label="Retirer la slide" onClick={() => structural(slides.filter((_, k) => k !== i))}>
            <Trash2 size={15} />
          </IconButton>
        </div>
      ))}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <Button variant="outline" size="sm" iconLeft={<Plus size={14} />} onClick={() => structural([...slides, { n: slides.length + 1, label: "" }])}>
          Ajouter une slide
        </Button>
        {trailing}
      </div>
    </>
  );
}

/** Les retours du parcours OAuth, en clair. */
const META_FLASH: Record<string, string> = {
  connected: "Compte Meta relié : les posts partiront sur la Page et sur Instagram.",
  noinsta: "Page reliée, mais aucun compte Instagram n'y est rattaché — les posts ne partiront que sur Facebook.",
  multi: "Plusieurs Pages ont été autorisées. Recommence en n'en sélectionnant qu'une seule, sinon impossible de savoir où publier.",
  nopage: "Aucune Page Facebook n'a été autorisée — ou Meta ne l'a pas listée malgré l'autorisation (renseigner FACEBOOK_PAGE_ID).",
  denied: "L'autorisation a été refusée.",
  error: "La liaison a échoué. Réessaie.",
  unconfigured: "L'app Meta n'est pas configurée (FACEBOOK_APP_ID / FACEBOOK_APP_SECRET).",
};

/**
 * Le compte qui publie : la Page Facebook de Forneria et le compte Instagram
 * qui lui est rattaché, sous une seule autorisation. Il vit ici, dans l'espace
 * Contenu, et pas dans les réglages d'une pizzeria : c'est le compte de
 * FORNERIA, pas celui d'un client — les confondre serait la première source de
 * bêtise.
 *
 * Relier passe par un aller-retour OAuth (une action serveur ne peut pas
 * rediriger vers Meta), délier est une simple action.
 */
function MetaAccountBar({
  account,
  configured,
}: {
  account: PlatformMetaAccount | null;
  configured: boolean;
}) {
  const router = useRouter();
  const params = useSearchParams();
  const [busy, setBusy] = React.useState(false);
  const flash = META_FLASH[params.get("meta") ?? ""] ?? null;

  if (!configured) {
    return (
      <p style={{ ...labelStyle, marginBottom: 12 }}>
        Publication inactive — l&apos;app Meta n&apos;est pas configurée (FACEBOOK_APP_ID / FACEBOOK_APP_SECRET).
      </p>
    );
  }

  const expires = account?.userTokenExpiresAt
    ? new Intl.DateTimeFormat("fr-FR", { dateStyle: "long", timeZone: "Europe/Paris" }).format(
        new Date(account.userTokenExpiresAt),
      )
    : null;

  return (
    <div style={{ marginBottom: 14 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <span style={{ ...labelStyle, display: "inline-flex", alignItems: "center", gap: 6 }}>
          <Megaphone size={14} /> Comptes de publication
        </span>
        {account ? (
          <>
            <Badge tone="basil" dot>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                <Facebook size={12} /> {account.pageName || account.pageId}
              </span>
            </Badge>
            {account.igUserId ? (
              <Badge tone="basil" dot>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                  <Instagram size={12} /> @{account.igUsername || account.igUserId}
                </span>
              </Badge>
            ) : (
              <Badge tone="amber">aucun Instagram rattaché à la Page</Badge>
            )}
            {expires && <span style={labelStyle}>autorisation valable jusqu&apos;au {expires}</span>}
            <Button
              variant="ghost"
              size="sm"
              loading={busy}
              onClick={async () => {
                setBusy(true);
                await disconnectForneriaMeta();
                setBusy(false);
                router.refresh();
              }}
            >
              Délier
            </Button>
          </>
        ) : (
          <>
            <Badge tone="neutral">non reliés</Badge>
            <Button
              variant="outline"
              size="sm"
              iconLeft={<Facebook size={14} />}
              onClick={() => { window.location.href = "/api/platform/meta/connect"; }}
            >
              Relier la Page Forneria
            </Button>
            <span style={labelStyle}>Une seule autorisation couvre les deux réseaux.</span>
          </>
        )}
      </div>
      {flash && (
        <p style={{ margin: "8px 0 0", fontFamily: "var(--font-text)", fontSize: 13, color: "var(--text-muted)" }}>
          {flash}
        </p>
      )}
    </div>
  );
}

/**
 * Le découpage d'une animation. Mêmes gestes que SlideRows, quatre colonnes :
 * ce qu'on voit, combien de temps, ce qui est écrit dessus, ce qu'on entend.
 * Les clés sont celles du jsonb (texte_ecran) — le stockage fait foi.
 */
function StoryboardRows({
  shots,
  onChange,
}: {
  shots: ContentStoryboardShot[];
  onChange: (next: ContentStoryboardShot[]) => void;
}) {
  const edit = (i: number, patch: Partial<ContentStoryboardShot>) =>
    onChange(shots.map((s, k) => (k === i ? { ...s, ...patch } : s)));

  return (
    <>
      {shots.map((shot, i) => (
        <div key={i} style={{ display: "grid", gridTemplateColumns: "auto 2fr 1fr 2fr auto", gap: 8, alignItems: "end" }}>
          <span style={{ ...labelStyle, paddingBottom: 12, fontVariantNumeric: "tabular-nums" }}>{i + 1}</span>
          <Input
            aria-label={`Plan ${i + 1}`}
            value={shot.plan}
            placeholder="ce qu'on voit"
            onChange={(e) => edit(i, { plan: e.target.value })}
          />
          <Input
            aria-label={`Durée du plan ${i + 1}`}
            value={shot.duree ?? ""}
            placeholder="2 s"
            onChange={(e) => edit(i, { duree: e.target.value })}
          />
          <Input
            aria-label={`Texte à l'écran du plan ${i + 1}`}
            value={shot.texte_ecran ?? ""}
            placeholder="le texte incrusté"
            onChange={(e) => edit(i, { texte_ecran: e.target.value })}
          />
          <IconButton variant="ghost" size="sm" label="Retirer le plan" onClick={() => onChange(shots.filter((_, k) => k !== i))}>
            <Trash2 size={15} />
          </IconButton>
        </div>
      ))}
      <div>
        <Button variant="outline" size="sm" iconLeft={<Plus size={14} />} onClick={() => onChange([...shots, { n: shots.length + 1, plan: "" }])}>
          Ajouter un plan
        </Button>
      </div>
    </>
  );
}

/** Un instant ISO tel qu'on le lit à Paris — le seul fuseau du planning. */
const formatInstant = (iso: string) =>
  new Intl.DateTimeFormat("fr-FR", { dateStyle: "long", timeStyle: "short", timeZone: "Europe/Paris" }).format(
    new Date(iso),
  );

/** Ton du badge d'envoi — même posture que STATUS_TONE. */
const PUBLISH_TONE: Record<string, "neutral" | "amber" | "basil" | "tomato"> = {
  none: "neutral",
  queued: "amber",
  sending: "amber",
  sent: "basil",
  failed: "tomato",
};

/**
 * La programmation de l'envoi Instagram. Sans ce bloc, un post programmé
 * serait invisible depuis le dashboard et impossible à annuler — or c'est
 * exactement le moment où on veut pouvoir se raviser.
 *
 * L'heure est celle de Paris : parisInstant fait la conversion, la même
 * fonction que celle du serveur MCP.
 */
function PublishBlock({
  post,
  fbSkip,
  onChanged,
  onServerPatch,
}: {
  post: ContentPostRow;
  /** Pourquoi la Page Facebook ne portera pas ce post — null quand elle le porte. */
  fbSkip: string | null;
  onChanged: () => void;
  /** Ce que la reprogrammation a changé sur la ligne, à répercuter sur le
   * brouillon ouvert — sinon la prochaine sauvegarde le réécrirait par-dessus. */
  onServerPatch: (patch: Partial<ContentPostRow>) => void;
}) {
  // Un post déjà parti se renvoie à une date qui n'a plus rien à voir avec sa
  // case d'origine : le formulaire s'ouvre sur aujourd'hui, pas sur le passé.
  const [day, setDay] = React.useState(() =>
    post.publishState === "sent" ? todayIso(new Date()) : post.scheduledFor,
  );
  const [time, setTime] = React.useState(DEFAULT_PUBLISH_TIME);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  /** L'instant en attente de confirmation — la modale du renvoi. */
  const [confirmAt, setConfirmAt] = React.useState<string | null>(null);
  /** Meta a refusé le retrait Instagram : la modale passe à l'étape manuelle. */
  const [igBlocked, setIgBlocked] = React.useState(false);

  const run = async (fn: () => Promise<{ ok: boolean; error?: string }>) => {
    setBusy(true);
    setError(null);
    const res = await fn();
    setBusy(false);
    if (!res.ok) { setError(res.error ?? "Échec."); return; }
    onChanged();
  };

  const scheduled = post.publishAt ? formatInstant(post.publishAt) : null;

  /** Les réseaux où le post est réellement en ligne — ceux que le renvoi retire. */
  const onlineOn = [post.fbPostId ? "Facebook" : null, post.igMediaId ? "Instagram" : null]
    .filter(Boolean)
    .join(" et ");

  /**
   * Le renvoi lui-même, appelé depuis les deux états de la modale. Un refus de
   * Meta sur le retrait Instagram ne referme pas la modale : elle passe à
   * l'étape manuelle, seule façon d'aboutir tant que la liaison n'a pas la
   * permission du retrait.
   */
  const confirmReschedule = async (opts: { igAlreadyRemoved?: boolean }) => {
    if (!confirmAt) return;
    setBusy(true);
    setError(null);
    const res = await reschedulePublish(post.id, confirmAt, opts);
    setBusy(false);
    if (!res.ok) {
      setError(res.error);
      if (res.igDeleteRefused) { setIgBlocked(true); return; }
      setConfirmAt(null);
      return;
    }
    // Ce que le serveur vient d'écrire sur la ligne. L'éditeur au-dessus tient
    // un brouillon figé au moment de l'ouverture : sans ce report, sa prochaine
    // sauvegarde remettrait le post en « publié », à son ancienne date, avec
    // l'ancien permalien.
    onServerPatch({ status: "pret", scheduledFor: day, permalink: "", publishedAt: null });
    setConfirmAt(null);
    setIgBlocked(false);
    onChanged();
  };

  return (
    <div
      style={{
        border: `1px solid ${post.publishState === "failed" ? "var(--tomato-600)" : "var(--border-hair)"}`,
        borderRadius: "var(--radius-md, 14px)",
        padding: 14,
        display: "flex",
        flexDirection: "column",
        gap: 10,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <span style={{ fontFamily: "var(--font-text)", fontWeight: 600, fontSize: 13.5, color: "var(--ink-800)" }}>
          Publication Instagram
        </span>
        <Badge tone={PUBLISH_TONE[post.publishState] ?? "neutral"}>{publishStateLabel(post.publishState)}</Badge>
        {scheduled && <span style={labelStyle}>{post.publishState === "sent" ? "envoyé" : "prévu"} le {scheduled}</span>}
      </div>

      {post.publishError && (
        <p style={{ margin: 0, fontFamily: "var(--font-text)", fontSize: 13, color: "var(--tomato-600)" }}>
          {post.publishError}
        </p>
      )}

      {fbSkip && <p style={{ ...labelStyle, margin: 0 }}>{fbSkip}</p>}

      {/* Les deux réseaux se lisent séparément : un envoi peut être passé d'un
          côté et pas de l'autre, et c'est justement ce qu'il faut voir. */}
      {(post.fbPostId || post.igMediaId) && (
        <div style={{ display: "flex", gap: 14, flexWrap: "wrap" }}>
          <span style={{ ...labelStyle, display: "inline-flex", alignItems: "center", gap: 5 }}>
            <Facebook size={12} />
            {post.fbPermalink ? (
              <a href={post.fbPermalink} target="_blank" rel="noopener noreferrer" style={{ color: "var(--basil-700)" }}>
                voir le post <ExternalLink size={11} style={{ verticalAlign: "-1px" }} />
              </a>
            ) : post.fbPostId ? (
              "publié"
            ) : fbSkip ? (
              "non concerné"
            ) : (
              "pas encore parti"
            )}
          </span>
          <span style={{ ...labelStyle, display: "inline-flex", alignItems: "center", gap: 5 }}>
            <Instagram size={12} />
            {post.permalink && post.igMediaId ? (
              <a href={post.permalink} target="_blank" rel="noopener noreferrer" style={{ color: "var(--basil-700)" }}>
                voir le post <ExternalLink size={11} style={{ verticalAlign: "-1px" }} />
              </a>
            ) : post.igMediaId ? (
              "publié"
            ) : (
              "pas encore parti"
            )}
          </span>
        </div>
      )}

      {post.publishState === "sent" ? (
        /* Ni Instagram ni Facebook ne savent corriger la légende d'un post en
           ligne : reprogrammer, c'est retirer et renvoyer. D'où la modale — le
           geste est irréversible, il ne doit pas partir d'un clic distrait. */
        <div style={{ display: "flex", gap: 8, alignItems: "end", flexWrap: "wrap" }}>
          <Input label="Nouveau jour" type="date" value={day} onChange={(e) => setDay(e.target.value)} containerStyle={{ width: 170 }} />
          <Input label="Heure (Paris)" type="time" value={time} onChange={(e) => setTime(e.target.value)} containerStyle={{ width: 130 }} />
          <Button
            variant="outline"
            size="sm"
            loading={busy}
            iconLeft={<RefreshCw size={14} />}
            onClick={() => {
              const when = parisInstant(day, time);
              if (!when) { setError("Heure illisible."); return; }
              setError(null);
              setConfirmAt(when);
            }}
          >
            Reprogrammer
          </Button>
          <p style={{ ...labelStyle, margin: 0, flexBasis: "100%" }}>
            Le post en ligne est retiré tout de suite, puis renvoyé à cette date avec la légende et les
            visuels enregistrés ici.
          </p>
        </div>
      ) : post.publishState === "queued" || post.publishState === "sending" ? (
        <div>
          <Button
            variant="ghost"
            size="sm"
            loading={busy}
            disabled={post.publishState === "sending"}
            iconLeft={<Ban size={14} />}
            onClick={() => void run(() => cancelPublish(post.id))}
          >
            {post.publishState === "sending" ? "Envoi en cours…" : "Annuler la programmation"}
          </Button>
        </div>
      ) : (
        <div style={{ display: "flex", gap: 8, alignItems: "end", flexWrap: "wrap" }}>
          <Input label="Jour" type="date" value={day} onChange={(e) => setDay(e.target.value)} containerStyle={{ width: 170 }} />
          <Input label="Heure (Paris)" type="time" value={time} onChange={(e) => setTime(e.target.value)} containerStyle={{ width: 130 }} />
          <Button
            variant="outline"
            size="sm"
            loading={busy}
            iconLeft={<CalendarClock size={14} />}
            onClick={() => {
              const when = parisInstant(day, time);
              if (!when) { setError("Heure illisible."); return; }
              void run(() => schedulePublish(post.id, when));
            }}
          >
            Programmer
          </Button>
        </div>
      )}

      {error && (
        <p style={{ margin: 0, fontFamily: "var(--font-text)", fontSize: 13, color: "var(--tomato-600)" }}>{error}</p>
      )}

      {confirmAt && (
        <Modal
          title={igBlocked ? "Retire le post Instagram" : "Reprogrammer la publication ?"}
          onClose={() => { setConfirmAt(null); setIgBlocked(false); }}
          width={460}
          align="center"
          fullscreenMobile={false}
          admin
        >
          <div style={{ padding: 22, display: "flex", flexDirection: "column", gap: 12 }}>
            {igBlocked ? (
              /* Meta a refusé le DELETE — permission manquante sur la liaison.
                 Plutôt que de laisser la reprogrammation impossible (et le post
                 à moitié retiré, Facebook parti et Instagram encore en ligne),
                 on rend la main : l'auteur retire à la main, puis on reprend. */
              <>
                <p style={{ margin: 0, fontFamily: "var(--font-text)", fontSize: 14.5, color: "var(--ink-800)" }}>
                  Instagram a refusé le retrait par l&apos;API. Ouvre l&apos;application, supprime le post, puis
                  reviens confirmer : le renvoi partira comme prévu le{" "}
                  <strong>{formatInstant(confirmAt)}</strong>.
                </p>
                {post.permalink && (
                  <a
                    href={post.permalink}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{ fontFamily: "var(--font-text)", fontSize: 13.5, color: "var(--basil-700)" }}
                  >
                    ouvrir le post Instagram <ExternalLink size={12} style={{ verticalAlign: "-1px" }} />
                  </a>
                )}
                <p style={{ margin: 0, fontFamily: "var(--font-text)", fontSize: 13, color: "var(--text-muted)" }}>
                  Ne confirme que si le post n&apos;est plus en ligne : sinon le renvoi en fera un second.
                </p>
                <div style={{ display: "flex", gap: 12, justifyContent: "flex-end", marginTop: 4 }}>
                  <Button variant="outline" size="sm" disabled={busy} onClick={() => { setConfirmAt(null); setIgBlocked(false); }}>
                    Plus tard
                  </Button>
                  <Button
                    variant="primary"
                    size="sm"
                    loading={busy}
                    iconLeft={<RefreshCw size={14} />}
                    onClick={() => void confirmReschedule({ igAlreadyRemoved: true })}
                  >
                    Je l&apos;ai retiré, reprogrammer
                  </Button>
                </div>
              </>
            ) : (
              <>
                <p style={{ margin: 0, fontFamily: "var(--font-text)", fontSize: 14.5, color: "var(--ink-800)" }}>
                  Le post en ligne{onlineOn ? ` sur ${onlineOn}` : ""} sera <strong>supprimé maintenant</strong>, puis
                  republié le <strong>{formatInstant(confirmAt)}</strong>.
                </p>
                <p style={{ margin: 0, fontFamily: "var(--font-text)", fontSize: 13.5, color: "var(--text-muted)" }}>
                  Ses J&apos;aime, ses commentaires et son permalien seront perdus : l&apos;ancienne publication ne se
                  récupère pas. Le renvoi partira avec la légende et les visuels enregistrés ici — corrige-les avant
                  de confirmer.
                </p>
                <div style={{ display: "flex", gap: 12, justifyContent: "flex-end", marginTop: 4 }}>
                  <Button variant="outline" size="sm" disabled={busy} onClick={() => setConfirmAt(null)}>
                    Annuler
                  </Button>
                  <Button
                    variant="primary"
                    size="sm"
                    loading={busy}
                    iconLeft={<RefreshCw size={14} />}
                    onClick={() => void confirmReschedule({})}
                  >
                    Supprimer et reprogrammer
                  </Button>
                </div>
              </>
            )}
          </div>
        </Modal>
      )}
    </div>
  );
}

export function ContenuClient({
  posts,
  types,
  guidelines,
  meta,
  metaConfigured,
}: {
  posts: ContentPostRow[];
  types: ContentPostTypeRow[];
  guidelines: ContentGuidelineRow[];
  meta: PlatformMetaAccount | null;
  metaConfigured: boolean;
}) {
  const [tab, setTab] = React.useState("planning");

  return (
    <div>
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 16, flexWrap: "wrap", marginBottom: 18 }}>
        <div>
          <h2 style={{ ...cardTitleStyle, fontSize: 24 }}>Contenu</h2>
          <p style={introStyle}>Le planning Instagram de Forneria, les six types de posts et les règles à ne pas enfreindre.</p>
        </div>
      </div>
      <Tabs items={TABS} value={tab} onChange={setTab} style={{ marginBottom: 22 }} />
      {tab === "planning" && (
        <PlanningTab posts={posts} types={types} meta={meta} metaConfigured={metaConfigured} />
      )}
      {tab === "types" && <TypesTab types={types} />}
      {tab === "regles" && <ReglesTab guidelines={guidelines} />}
    </div>
  );
}

/* ------------------------------------------------------------- Planning */

const dayLabel = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Intl.DateTimeFormat("fr-FR", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" })
    .format(new Date(Date.UTC(y, m - 1, d)));
};

const weekLabel = (startIso: string) => {
  const [y, m, d] = startIso.split("-").map(Number);
  const start = new Date(Date.UTC(y, m - 1, d));
  const end = new Date(Date.UTC(y, m - 1, d + 6));
  const fmt = (date: Date, withMonth: boolean) =>
    new Intl.DateTimeFormat("fr-FR", withMonth ? { day: "numeric", month: "long", timeZone: "UTC" } : { day: "numeric", timeZone: "UTC" })
      .format(date);
  const sameMonth = start.getUTCMonth() === end.getUTCMonth();
  return `${fmt(start, !sameMonth)} – ${fmt(end, true)}`;
};

function PlanningTab({
  posts,
  types,
  meta,
  metaConfigured,
}: {
  posts: ContentPostRow[];
  types: ContentPostTypeRow[];
  meta: PlatformMetaAccount | null;
  metaConfigured: boolean;
}) {
  const router = useRouter();
  // Figé au premier rendu : le « aujourd'hui » ne doit pas bouger entre le SSR
  // et l'hydratation (il est calculé en Europe/Paris dans les deux cas).
  const [today] = React.useState(() => todayIso(new Date()));
  const [openId, setOpenId] = React.useState<string | null>(null);
  const [showPast, setShowPast] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [scrollTo, setScrollTo] = React.useState<string | null>(null);

  const typeById = React.useMemo(() => new Map(types.map((t) => [t.id, t])), [types]);
  const currentWeek = weekStartIso(today);

  const monthPrefix = today.slice(0, 7);
  const thisMonth = posts.filter((p) => p.scheduledFor.slice(0, 7) === monthPrefix);
  const count = (s: ContentStatus) => thisMonth.filter((p) => p.status === s).length;

  // Le prochain post encore à produire : c'est lui que l'alerte surveille.
  const upcoming = posts
    .filter((p) => p.status !== "publie" && p.status !== "abandonne" && isoDiffDays(today, p.scheduledFor) >= 0)
    .sort((a, b) => a.scheduledFor.localeCompare(b.scheduledFor));
  const next = upcoming[0] ?? null;
  const nextInDays = next ? isoDiffDays(today, next.scheduledFor) : null;
  const alert = next && nextInDays !== null && nextInDays <= 2 && next.status !== "pret" ? next : null;

  const weeks = React.useMemo(() => {
    const map = new Map<string, ContentPostRow[]>();
    for (const p of posts) {
      const key = weekStartIso(p.scheduledFor);
      map.set(key, [...(map.get(key) ?? []), p]);
    }
    return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [posts]);

  const pastWeeks = weeks.filter(([start]) => start < currentWeek);
  const liveWeeks = weeks.filter(([start]) => start >= currentWeek);

  const nextMonth = nextMonthToPlan(posts.map((p) => p.scheduledFor), today);

  // Une case du calendrier ouvre la ligne correspondante : le post d'une
  // semaine classée n'est déplié qu'après avoir rouvert les semaines passées.
  const revealPost = (id: string, scheduledFor: string) => {
    if (weekStartIso(scheduledFor) < currentWeek) setShowPast(true);
    setOpenId(id);
    setScrollTo(id);
  };

  /** Une case libre du calendrier : le post est créé vide, puis ouvert. */
  const createFromCalendar = async (scheduledFor: string, typeId: string) => {
    const res = await upsertPost({
      scheduledFor,
      typeId,
      status: "a_faire",
      headline: "",
      visualNote: "",
      caption: "",
      slides: null,
      permalink: "",
      notes: "",
      visualUrls: [],
    });
    if (res.ok && res.id) {
      revealPost(res.id, scheduledFor);
      router.refresh();
    }
    return res;
  };

  // `posts` en dépendance : la ligne d'un post tout juste créé n'existe pas
  // encore au moment du clic, elle arrive avec le refresh. L'effet repasse
  // alors et trouve l'ancre — sinon le nouveau post s'ouvrirait hors écran.
  React.useEffect(() => {
    if (!scrollTo) return;
    const el = document.getElementById(`content-post-${scrollTo}`);
    if (!el) return;
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    setScrollTo(null);
  }, [scrollTo, posts]);

  const run = async (fn: () => Promise<{ ok: boolean; error?: string }>) => {
    setBusy(true);
    setError(null);
    const res = await fn();
    setBusy(false);
    if (!res.ok) {
      setError(res.error ?? "Une erreur est survenue.");
      return;
    }
    router.refresh();
  };

  return (
    <div>
      <MetaAccountBar account={meta} configured={metaConfigured} />
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 16, marginBottom: 20 }}>
        <Stat icon={<Megaphone size={19} />} label="À faire ce mois" value={String(count("a_faire"))} />
        <Stat icon={<Sparkles size={19} />} label="Prêts à publier" value={String(count("pret"))} delta={count("pret") ? "en attente" : undefined} tone="amber" />
        <Stat icon={<Check size={19} />} label="Publiés ce mois" value={String(count("publie"))} delta={count("publie") ? "en ligne" : undefined} tone="basil" />
        <Stat
          icon={<CalendarPlus size={19} />}
          label="Prochain post"
          value={next ? dayLabel(next.scheduledFor) : "—"}
          delta={next ? statusLabel(next.status) : undefined}
          tone={next?.status === "pret" ? "basil" : "amber"}
        />
      </div>

      {alert && (
        <Card padding="md" style={{ marginBottom: 18, borderLeft: "4px solid var(--tomato-500)", background: "var(--tomato-50)" }}>
          <div style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
            <TriangleAlert size={18} style={{ flex: "none", color: "var(--tomato-600)", transform: "translateY(1px)" }} />
            <p style={{ margin: 0, fontFamily: "var(--font-text)", fontSize: 13.5, color: "var(--ink-800)" }}>
              {nextInDays === 0 ? "Le post du jour" : nextInDays === 1 ? "Le post de demain" : "Le prochain post"} n&apos;est pas prêt —{" "}
              <strong>{dayLabel(alert.scheduledFor)}</strong>, {alert.headline || "phrase à écrire"}.
            </p>
          </div>
        </Card>
      )}

      <ContentCalendar
        posts={posts}
        types={types}
        today={today}
        onPick={(post) => revealPost(post.id, post.scheduledFor)}
        onCreate={createFromCalendar}
      />

      {error && (
        <p style={{ margin: "0 0 14px", fontFamily: "var(--font-text)", fontSize: 13, color: "var(--tomato-600)" }}>{error}</p>
      )}

      {pastWeeks.length > 0 && (
        <div style={{ marginBottom: 14 }}>
          <button
            type="button"
            onClick={() => setShowPast((v) => !v)}
            style={{ display: "inline-flex", alignItems: "center", gap: 6, border: "none", background: "transparent", color: "var(--text-muted)", fontFamily: "var(--font-text)", fontSize: 13, cursor: "pointer", padding: 0 }}
          >
            {showPast ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
            {showPast ? "Masquer" : "Afficher"} les {pastWeeks.length} semaine{pastWeeks.length > 1 ? "s" : ""} passée{pastWeeks.length > 1 ? "s" : ""}
          </button>
        </div>
      )}

      {(showPast ? [...pastWeeks, ...liveWeeks] : liveWeeks).map(([start, weekPosts]) => (
        <div key={start} style={{ marginBottom: 22 }}>
          <div style={{ display: "flex", alignItems: "baseline", gap: 10, marginBottom: 8 }}>
            <h3 style={{ ...cardTitleStyle, fontSize: 15 }}>{start === currentWeek ? "Cette semaine" : weekLabel(start)}</h3>
            {start === currentWeek && <span style={labelStyle}>{weekLabel(start)}</span>}
          </div>
          <Card padding="none">
            {weekPosts.map((post, i) => (
              <PostLine
                key={post.id}
                post={post}
                type={typeById.get(post.typeId) ?? null}
                types={types}
                first={i === 0}
                open={openId === post.id}
                onToggle={() => setOpenId((id) => (id === post.id ? null : post.id))}
                onChanged={() => router.refresh()}
              />
            ))}
          </Card>
        </div>
      ))}

      {!posts.length && (
        <Card padding="lg" style={{ marginBottom: 18 }}>
          <p style={{ ...introStyle, margin: 0 }}>Aucun post au planning. Génère un mois pour démarrer.</p>
        </Card>
      )}

      <Button
        variant="secondary"
        iconLeft={<CalendarPlus size={16} />}
        loading={busy}
        onClick={() => void run(generateNextMonth)}
      >
        Générer {monthLabel(nextMonth.year, nextMonth.month)}
      </Button>
      <p style={{ ...introStyle, marginTop: 8 }}>
        Les lundis, mercredis et vendredis, aux cadences des fiches types. Les dates déjà occupées ne sont jamais écrasées.
      </p>
    </div>
  );
}

function PostLine({
  post,
  type,
  types,
  first,
  open,
  onToggle,
  onChanged,
}: {
  post: ContentPostRow;
  type: ContentPostTypeRow | null;
  types: ContentPostTypeRow[];
  first: boolean;
  open: boolean;
  onToggle: () => void;
  onChanged: () => void;
}) {
  const [pending, setPending] = React.useState(false);

  // Le statut se change sans ouvrir le post : c'est le geste hebdomadaire.
  // Action dédiée plutôt qu'un upsert de la ligne entière : réécrire tout le
  // post depuis la liste effacerait par omission ce que la liste ne porte pas
  // (le format, le storyboard).
  const setStatus = async (status: ContentStatus) => {
    setPending(true);
    await setPostStatus(post.id, status);
    setPending(false);
    onChanged();
  };

  return (
    <div id={`content-post-${post.id}`} style={{ borderTop: first ? "none" : "1px solid var(--border-hair)" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "12px 16px", flexWrap: "wrap" }}>
        <span style={{ ...labelStyle, minWidth: 82, fontVariantNumeric: "tabular-nums" }}>{dayLabel(post.scheduledFor)}</span>
        <TypeDot hex={type?.backgroundHex ?? "#C4BAA6"} />
        <button
          type="button"
          onClick={onToggle}
          style={{ flex: 1, minWidth: 180, textAlign: "left", border: "none", background: "transparent", cursor: "pointer", padding: 0, fontFamily: "var(--font-text)", fontSize: 14, fontWeight: 600, color: post.headline ? "var(--ink-900)" : "var(--text-muted)" }}
        >
          {post.headline || "Phrase à écrire"}
          <span style={{ ...labelStyle, fontWeight: 400, marginLeft: 8 }}>{post.typeId}</span>
        </button>
        {post.publishState !== "none" && (
          <span title={`Envoi Instagram : ${publishStateLabel(post.publishState)}`} style={{ display: "inline-flex", color: post.publishState === "failed" ? "var(--tomato-600)" : "var(--text-muted)" }}>
            <CalendarClock size={14} />
          </span>
        )}
        <Badge tone={STATUS_TONE[post.status]} dot={post.status !== "abandonne"}>{statusLabel(post.status)}</Badge>
        <Select
          aria-label="Statut du post"
          value={post.status}
          disabled={pending}
          onChange={(e) => void setStatus(e.target.value as ContentStatus)}
          containerStyle={{ width: 140 }}
        >
          {CONTENT_STATUSES.map((s) => (
            <option key={s.value} value={s.value}>{s.label}</option>
          ))}
        </Select>
        <IconButton variant="ghost" size="sm" label={open ? "Replier" : "Ouvrir le post"} onClick={onToggle}>
          {open ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
        </IconButton>
      </div>
      {open && <PostEditor post={post} type={type} types={types} onChanged={onChanged} />}
    </div>
  );
}

function PostEditor({
  post,
  type,
  types,
  onChanged,
}: {
  post: ContentPostRow;
  type: ContentPostTypeRow | null;
  types: ContentPostTypeRow[];
  onChanged: () => void;
}) {
  const router = useRouter();
  // `initial` figé : un router.refresh() ne doit pas réinitialiser le draft
  // en cours de frappe (même précaution que ProspectCardPanel).
  const [initial] = React.useState(post);
  const [draft, setDraft] = React.useState(post);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [assistantOpen, setAssistantOpen] = React.useState(false);

  // Le hook ne retient que le booléen : sans ça « Échec » s'affiche sans dire
  // pourquoi, et une colonne manquante ressemble à une panne réseau.
  const [saveError, setSaveError] = React.useState<string | null>(null);

  const { saveState, persist, markImmediate } = useAutoSave(
    draft,
    initial,
    async (d) => {
      const res = await upsertPost({
        id: d.id,
        scheduledFor: d.scheduledFor,
        typeId: d.typeId,
        status: d.status,
        headline: d.headline,
        visualNote: d.visualNote,
        caption: d.caption,
        slides: d.slides,
        format: d.format,
        storyboard: d.storyboard,
        permalink: d.permalink,
        notes: d.notes,
        visualUrls: d.visualUrls,
      });
      setSaveError(res.ok ? null : res.error);
      return res;
    },
    (ok) => {
      if (ok) router.refresh();
    },
  );

  // Le hook ne couvre pas le démontage : replier le post ne doit pas perdre
  // la frappe en cours.
  const stateRef = React.useRef(saveState);
  stateRef.current = saveState;
  React.useEffect(() => () => { if (stateRef.current === "dirty") void persist(); }, [persist]);

  const currentType = types.find((t) => t.id === draft.typeId) ?? type;
  // Le découpage en slides appartient au POST, pas au type : un P1 se publie
  // aussi bien en statique qu'en carrousel. Le format du type ne fait que
  // suggérer la valeur de départ.
  const slides = draft.slides ?? [];
  // Le format DÉCLARÉ prime ; sans lui, la règle historique (des slides →
  // carrousel) continue de s'appliquer. Même fonction que côté serveur.
  const format = currentType ? resolveFormat(draft, currentType) : (draft.format ?? "statique");
  const isCarousel = format === "carrousel";
  const isAnimation = format === "animation";
  // La même fonction que le cron : ce que la Page ne saura pas porter se lit
  // AVANT de programmer, pas après coup dans un message d'échec. Sur le
  // brouillon, pas sur la ligne enregistrée — un visuel ajouté compte déjà.
  const fbSkip = currentType ? facebookSkipReason(buildMediaPayload(draft, currentType)) : null;
  const storyboard = draft.storyboard ?? [];
  // Le découpage que la doctrine du type propose — vide sur les types qui
  // n'en ont pas décrit.
  const defaultSlides = currentType?.defaultSlides ?? [];

  /**
   * Répercute sur le brouillon une écriture que le SERVEUR vient de faire sur
   * la ligne (la reprogrammation). Sans ça, le brouillon — figé à l'ouverture
   * du post — renverrait l'ancien état par-dessus à la prochaine frappe : le
   * post redeviendrait « publié », à son ancienne date, avec l'ancien
   * permalien. L'auto-save repart aussitôt sur ces mêmes valeurs, ce qui ne
   * réécrit que ce qui est déjà en base.
   */
  const applyServerPatch = (patch: Partial<ContentPostRow>) => {
    setDraft((d) => ({ ...d, ...patch }));
  };

  const setSlides = (next: ContentSlide[]) => {
    markImmediate();
    setDraft((d) => ({ ...d, slides: next.length ? next.map((s, i) => ({ ...s, n: i + 1 })) : null }));
  };

  const setStoryboard = (next: ContentStoryboardShot[]) => {
    markImmediate();
    setDraft((d) => ({ ...d, storyboard: next.length ? next.map((s, i) => ({ ...s, n: i + 1 })) : null }));
  };

  const remove = async () => {
    setBusy(true);
    setError(null);
    const res = await deletePost(post.id);
    setBusy(false);
    if (!res.ok) { setError(res.error); return; }
    onChanged();
  };

  const duplicate = async () => {
    setBusy(true);
    setError(null);
    // Une semaine plus tard : la date se corrige ensuite d'un clic.
    const res = await duplicatePost(post.id, addWeek(post.scheduledFor));
    setBusy(false);
    if (!res.ok) { setError(res.error); return; }
    onChanged();
  };

  return (
    <div style={{ padding: "4px 16px 18px", borderTop: "1px solid var(--border-hair)", background: "var(--cream-50)" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap", padding: "12px 0" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <CopyButton value={draft.caption} />
          {currentType && (
            <BriefButton
              type={currentType}
              post={{ headline: draft.headline, visualNote: draft.visualNote, caption: draft.caption, slides: draft.slides }}
            />
          )}
          <Button
            variant={assistantOpen ? "secondary" : "outline"}
            size="sm"
            iconLeft={<Wand2 size={14} />}
            onClick={() => setAssistantOpen((v) => !v)}
          >
            Assistant
          </Button>
          <Button variant="ghost" size="sm" loading={busy} onClick={() => void duplicate()}>Dupliquer</Button>
          <Button variant="ghost" size="sm" loading={busy} iconLeft={<Trash2 size={14} />} onClick={() => void remove()}>Supprimer</Button>
        </div>
        <SaveStatus state={saveState} onRetry={persist} />
      </div>

      {(error || saveError) && (
        <p style={{ margin: "0 0 10px", fontFamily: "var(--font-text)", fontSize: 13, color: "var(--tomato-600)" }}>
          {error || saveError}
        </p>
      )}

      {assistantOpen && currentType && (
        <div style={{ marginBottom: 14 }}>
          <PostAssistant
            typeId={currentType.id}
            typeLabel={currentType.label}
            post={{ headline: draft.headline, caption: draft.caption, visualNote: draft.visualNote, slides: draft.slides }}
            // Le découpage passe par setSlides : lui seul tient l'invariant
            // « n suit le rang, et une liste vide vaut null en base ».
            onApply={({ slides: nextSlides, ...text }) => {
              markImmediate();
              setDraft((d) => ({ ...d, ...text }));
              if (nextSlides) setSlides(nextSlides);
            }}
          />
        </div>
      )}

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 200px), 1fr))", gap: 14, alignItems: "end", marginBottom: 14 }}>
        <Input
          label="Date de publication"
          type="date"
          value={draft.scheduledFor}
          onChange={(e) => { markImmediate(); setDraft((d) => ({ ...d, scheduledFor: e.target.value })); }}
        />
        <Select
          label="Type"
          value={draft.typeId}
          onChange={(e) => { markImmediate(); setDraft((d) => ({ ...d, typeId: e.target.value })); }}
        >
          {types.map((t) => (
            <option key={t.id} value={t.id}>{t.id} · {t.label}</option>
          ))}
        </Select>
        <Select
          label="Statut"
          value={draft.status}
          onChange={(e) => { markImmediate(); setDraft((d) => ({ ...d, status: e.target.value as ContentStatus })); }}
        >
          {CONTENT_STATUSES.map((s) => (
            <option key={s.value} value={s.value}>{s.label}</option>
          ))}
        </Select>
        <Select
          label="Format"
          value={draft.format ?? ""}
          onChange={(e) => {
            markImmediate();
            const next = (e.target.value || null) as PostMediaFormat | null;
            // Quitter l'animation vide son storyboard : le garder ferait
            // repartir un brief de planche avec un découpage vidéo.
            setDraft((d) => ({ ...d, format: next, storyboard: next === "animation" ? d.storyboard : null }));
          }}
          hint={draft.format ? undefined : `hérité : ${format}`}
        >
          <option value="">Hérité</option>
          {POST_MEDIA_FORMATS.map((f) => (
            <option key={f.value} value={f.value}>{f.label}</option>
          ))}
        </Select>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <Textarea
          // En carrousel, cette phrase ne s'ajoute pas aux slides : elle EST la
          // première. Le dire ici évite le post à 3 slides qui repart en 4.
          label={isCarousel ? "La phrase du visuel · slide 1" : "La phrase du visuel"}
          rows={2}
          value={draft.headline}
          onChange={(e) => setDraft((d) => ({ ...d, headline: e.target.value }))}
          hint={currentType ? `${currentType.label} — ${currentType.job}` : undefined}
        />
        <Input
          label="Note de visuel"
          value={draft.visualNote}
          placeholder="surtitre, taille de corps, consigne de mise en page"
          onChange={(e) => setDraft((d) => ({ ...d, visualNote: e.target.value }))}
        />

        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
            <span style={{ fontFamily: "var(--font-text)", fontWeight: 600, fontSize: 13.5, color: "var(--ink-800)" }}>
              {isCarousel ? `Slides · carrousel de ${slides.length}` : "Slides"}
            </span>
            {!isCarousel && (
              <span style={labelStyle}>
                Sans slide, le post part en visuel unique
                {currentType?.format === "carrousel"
                  ? " — or ce type se publie en carrousel."
                  : defaultSlides.length
                    ? " — ce type a un découpage carrousel prêt."
                    : "."}
              </span>
            )}
          </div>
          <SlideRows
            slides={slides}
            onChange={setSlides}
            trailing={
              // Le raccourci ne s'offre que sur un post encore entier : une
              // fois découpé, reprendre le modèle écraserait le travail fait.
              !slides.length && defaultSlides.length > 0 ? (
                <Button variant="ghost" size="sm" iconLeft={<LayoutTemplate size={14} />} onClick={() => setSlides(defaultSlides)}>
                  Reprendre le découpage du type
                </Button>
              ) : undefined
            }
          />
        </div>

        {isAnimation && (
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
              <span style={{ fontFamily: "var(--font-text)", fontWeight: 600, fontSize: 13.5, color: "var(--ink-800)" }}>
                Storyboard · {storyboard.length} plan(s)
              </span>
              <span style={labelStyle}>La phrase du visuel ouvre l&apos;animation — elle ne s&apos;ajoute pas en plan.</span>
            </div>
            <StoryboardRows shots={storyboard} onChange={setStoryboard} />
          </div>
        )}

        <div>
          <Textarea
            label="Légende"
            rows={10}
            value={draft.caption}
            placeholder="la légende, telle qu'elle sera collée dans Instagram"
            onChange={(e) => setDraft((d) => ({ ...d, caption: e.target.value }))}
            hint={currentType?.captionGuidance}
          />
          <div style={{ ...labelStyle, textAlign: "right", marginTop: 4, fontVariantNumeric: "tabular-nums", color: draft.caption.length > CAPTION_MAX ? "var(--tomato-600)" : "var(--text-muted)" }}>
            {draft.caption.length} / {CAPTION_MAX}
          </div>
        </div>

        <Input
          label="Permalien"
          value={draft.permalink}
          placeholder="https://www.instagram.com/p/…"
          onChange={(e) => setDraft((d) => ({ ...d, permalink: e.target.value }))}
        />
        <PostVisuals
          urls={draft.visualUrls}
          slides={draft.slides}
          onChange={(urls) => {
            markImmediate();
            // Déposer les visuels, c'est finir le post : « À faire » passe seul
            // en « Prêt » dès qu'il a son compte (un par slide décrite, sinon
            // un) — le moment où PostVisuals cesse de dire « il manque ». Seul
            // un AJOUT le déclenche : réordonner ou retirer ne touche pas au
            // statut, et un post publié ou abandonné garde le sien.
            setDraft((d) => {
              const complete = urls.length > d.visualUrls.length && urls.length >= Math.max(1, d.slides?.length ?? 0);
              return { ...d, visualUrls: urls, status: d.status === "a_faire" && complete ? "pret" : d.status };
            });
          }}
        />
        <PublishBlock post={post} fbSkip={fbSkip} onChanged={onChanged} onServerPatch={applyServerPatch} />
        <Textarea
          label="Notes"
          rows={3}
          value={draft.notes}
          placeholder="ce que tu observes après coup"
          onChange={(e) => setDraft((d) => ({ ...d, notes: e.target.value }))}
        />
        {draft.publishedAt && (
          <span style={labelStyle}>
            Publié le {new Intl.DateTimeFormat("fr-FR", { dateStyle: "long", timeStyle: "short", timeZone: "Europe/Paris" }).format(new Date(draft.publishedAt))}
          </span>
        )}
      </div>
    </div>
  );
}

/** Date ISO + 7 jours, pour la duplication. */
function addWeek(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  const next = new Date(Date.UTC(y, m - 1, d + 7));
  return `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, "0")}-${String(next.getUTCDate()).padStart(2, "0")}`;
}

/* ------------------------------------------------------- Types de posts */

function TypesTab({ types }: { types: ContentPostTypeRow[] }) {
  const [openId, setOpenId] = React.useState<string | null>(null);
  const total = types.reduce((sum, t) => sum + t.monthlyTarget, 0);

  return (
    <div>
      <p style={{ ...introStyle, marginBottom: 16 }}>
        La doctrine : ce que chaque type fait pour la conversion, et comment il s&apos;écrit.{" "}
        <strong>{total} posts par mois</strong> au total — c&apos;est cette cadence que suit la génération du planning.
      </p>
      <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
        {types.map((t) => (
          <TypeCard key={t.id} type={t} open={openId === t.id} onToggle={() => setOpenId((id) => (id === t.id ? null : t.id))} />
        ))}
      </div>
    </div>
  );
}

function TypeCard({ type, open, onToggle }: { type: ContentPostTypeRow; open: boolean; onToggle: () => void }) {
  const router = useRouter();
  const [error, setError] = React.useState<string | null>(null);
  // Le seul champ contrôlé de la fiche : une liste ne se pilote pas en
  // defaultValue. Il s'enregistre en quittant un champ, et tout de suite sur
  // un ajout ou un retrait.
  const [defaultSlides, setDefaultSlides] = React.useState<ContentSlide[]>(type.defaultSlides);

  const save = async (patch: Parameters<typeof updatePostType>[1]) => {
    setError(null);
    const res = await updatePostType(type.id, patch);
    if (!res.ok) { setError(res.error); return; }
    router.refresh();
  };

  return (
    <Card padding="lg">
      <div style={{ display: "flex", alignItems: "flex-start", gap: 12, flexWrap: "wrap" }}>
        <TypeDot hex={type.backgroundHex} size={18} />
        <div style={{ flex: 1, minWidth: 200 }}>
          <h3 style={cardTitleStyle}>{type.id} · {type.label}</h3>
          <p style={introStyle}>{type.job}</p>
        </div>
        <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
          <Badge>{type.format === "carrousel" ? "Carrousel" : "Statique"}</Badge>
          {type.format !== "carrousel" && type.defaultSlides.length > 0 && <Badge tone="basil">Carrousel possible</Badge>}
          <Badge tone="amber">{type.monthlyTarget}/mois</Badge>
          {type.boostable ? <Badge tone="basil" dot>Boostable</Badge> : <Badge>Non boostable</Badge>}
          <IconButton variant="ghost" size="sm" label={open ? "Replier la fiche" : "Ouvrir la fiche"} onClick={onToggle}>
            {open ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
          </IconButton>
        </div>
      </div>

      {open && (
        <div style={{ marginTop: 18, display: "flex", flexDirection: "column", gap: 18 }}>
          {error && <p style={{ margin: 0, fontFamily: "var(--font-text)", fontSize: 13, color: "var(--tomato-600)" }}>{error}</p>}

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 160px), 1fr))", gap: 12, alignItems: "end" }}>
            <Input label="Nom" defaultValue={type.label} onBlur={(e) => void save({ label: e.target.value })} />
            <Input label="Fond" defaultValue={type.background} onBlur={(e) => void save({ background: e.target.value })} />
            <Input label="Couleur" defaultValue={type.backgroundHex} onBlur={(e) => void save({ backgroundHex: e.target.value })} />
            <Select label="Format" defaultValue={type.format} onChange={(e) => void save({ format: e.target.value })}>
              {POST_FORMATS.map((f) => (
                <option key={f.value} value={f.value}>{f.label}</option>
              ))}
            </Select>
            <Input
              label="Posts par mois"
              type="number"
              min={0}
              defaultValue={type.monthlyTarget}
              onBlur={(e) => void save({ monthlyTarget: Number(e.target.value) })}
            />
          </div>

          <Textarea label="Le job du type" rows={2} defaultValue={type.job} onBlur={(e) => void save({ job: e.target.value })} />

          <Switch checked={type.boostable} onChange={(v) => void save({ boostable: v })} label="Utilisable en publicité" />

          <RichBlock label="Structure du visuel" html={type.structure} onSave={(html) => void save({ structure: html })} />
          <RichBlock
            label="Structure en carrousel"
            html={type.carouselStructure}
            onSave={(html) => void save({ carouselStructure: html })}
          />

          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
              <span style={{ fontFamily: "var(--font-text)", fontWeight: 600, fontSize: 13.5, color: "var(--ink-800)" }}>Découpage par défaut</span>
              <span style={labelStyle}>Ce qu&apos;un post propose de reprendre en un clic.</span>
            </div>
            <SlideRows
              slides={defaultSlides}
              onChange={setDefaultSlides}
              onCommit={(next) => void save({ defaultSlides: next })}
            />
          </div>

          <RichBlock label="Règles d'écriture" html={type.copyRules} onSave={(html) => void save({ copyRules: html })} />

          {type.examples.length > 0 && (
            <div>
              <span style={{ fontFamily: "var(--font-text)", fontWeight: 600, fontSize: 13.5, color: "var(--ink-800)" }}>Exemples</span>
              <ul style={{ margin: "8px 0 0", paddingLeft: 18, display: "flex", flexDirection: "column", gap: 8 }}>
                {type.examples.map((ex, i) => (
                  <li key={i} style={{ fontFamily: "var(--font-text)", fontSize: 13.5, color: "var(--ink-800)" }}>
                    <strong style={{ fontWeight: 600 }}>{ex.text}</strong>
                    {ex.note && <span style={{ color: "var(--text-muted)" }}> — {ex.note}</span>}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <Textarea
            label="Comment écrire la légende"
            rows={3}
            defaultValue={type.captionGuidance}
            onBlur={(e) => void save({ captionGuidance: e.target.value })}
          />

          <div style={{ display: "flex", gap: 12, alignItems: "end", flexWrap: "wrap" }}>
            <Input
              label="Lien vers la planche"
              defaultValue={type.templateUrl}
              onBlur={(e) => void save({ templateUrl: e.target.value })}
              containerStyle={{ flex: 1, minWidth: 220 }}
            />
            {type.templateUrl && <TemplateLink url={type.templateUrl} style={{ paddingBottom: 12 }} />}
          </div>
        </div>
      )}
    </Card>
  );
}

/* -------------------------------------------------------------- Règles */

function ReglesTab({ guidelines }: { guidelines: ContentGuidelineRow[] }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 26 }}>
      {GUIDELINE_SECTIONS.map((section) => (
        <GuidelineSectionBlock
          key={section.value}
          section={section.value}
          title={section.label}
          items={guidelines.filter((g) => g.section === section.value).sort((a, b) => a.position - b.position)}
        />
      ))}
    </div>
  );
}

function GuidelineSectionBlock({ section, title, items }: { section: GuidelineSection; title: string; items: ContentGuidelineRow[] }) {
  const router = useRouter();
  const [adding, setAdding] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const red = section === "regle_rouge";

  const run = async (fn: () => Promise<{ ok: boolean; error?: string }>) => {
    setError(null);
    const res = await fn();
    if (!res.ok) { setError(res.error ?? "Une erreur est survenue."); return; }
    router.refresh();
  };

  const move = (id: string, delta: number) => {
    const ids = items.map((g) => g.id);
    const i = ids.indexOf(id);
    const j = i + delta;
    if (i < 0 || j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    void run(() => reorderGuidelines(ids));
  };

  return (
    <div>
      <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 12, marginBottom: 12, flexWrap: "wrap" }}>
        <div>
          <h3 style={cardTitleStyle}>{title}</h3>
          {red && <p style={introStyle}>Ce qu&apos;on ne publie pas, et pourquoi.</p>}
        </div>
        <Button variant="outline" size="sm" iconLeft={<Plus size={14} />} onClick={() => setAdding(true)}>Ajouter</Button>
      </div>

      {error && <p style={{ margin: "0 0 10px", fontFamily: "var(--font-text)", fontSize: 13, color: "var(--tomato-600)" }}>{error}</p>}

      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        {items.map((g, i) => (
          <GuidelineCard
            key={g.id}
            guideline={g}
            index={i + 1}
            red={red}
            first={i === 0}
            last={i === items.length - 1}
            onMove={(delta) => move(g.id, delta)}
            onChanged={() => router.refresh()}
          />
        ))}
        {!items.length && !adding && (
          <Card padding="md"><p style={{ ...introStyle, margin: 0 }}>Aucune règle dans cette section.</p></Card>
        )}
        {adding && (
          <GuidelineForm
            section={section}
            onCancel={() => setAdding(false)}
            onSaved={() => { setAdding(false); router.refresh(); }}
          />
        )}
      </div>
    </div>
  );
}

function GuidelineCard({
  guideline,
  index,
  red,
  first,
  last,
  onMove,
  onChanged,
}: {
  guideline: ContentGuidelineRow;
  index: number;
  red: boolean;
  first: boolean;
  last: boolean;
  onMove: (delta: number) => void;
  onChanged: () => void;
}) {
  const [error, setError] = React.useState<string | null>(null);

  const save = async (patch: { title?: string; body?: string }) => {
    setError(null);
    const res = await upsertGuideline({
      id: guideline.id,
      section: guideline.section,
      title: patch.title ?? guideline.title,
      body: patch.body ?? guideline.body,
    });
    if (!res.ok) { setError(res.error); return; }
    onChanged();
  };

  const remove = async () => {
    setError(null);
    const res = await deleteGuideline(guideline.id);
    if (!res.ok) { setError(res.error); return; }
    onChanged();
  };

  return (
    <Card padding="lg" style={red ? { borderLeft: "4px solid var(--tomato-500)", background: "var(--tomato-50)" } : undefined}>
      <div style={{ display: "flex", gap: 12, alignItems: "flex-start" }}>
        {red && (
          <span style={{ fontFamily: "var(--font-display)", fontWeight: 700, fontSize: 22, color: "var(--tomato-600)", lineHeight: 1, minWidth: 22, fontVariantNumeric: "tabular-nums" }}>
            {index}
          </span>
        )}
        <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 12 }}>
          <Input aria-label="Titre de la règle" defaultValue={guideline.title} onBlur={(e) => void save({ title: e.target.value })} />
          <RichBlock label="Texte" html={guideline.body} onSave={(html) => void save({ body: html })} />
          {error && <p style={{ margin: 0, fontFamily: "var(--font-text)", fontSize: 13, color: "var(--tomato-600)" }}>{error}</p>}
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
          <IconButton variant="ghost" size="sm" label="Monter" disabled={first} onClick={() => onMove(-1)}><ChevronUp size={15} /></IconButton>
          <IconButton variant="ghost" size="sm" label="Descendre" disabled={last} onClick={() => onMove(1)}><ChevronDown size={15} /></IconButton>
          <IconButton variant="ghost" size="sm" label="Supprimer" onClick={() => void remove()}><Trash2 size={15} /></IconButton>
        </div>
      </div>
    </Card>
  );
}

function GuidelineForm({ section, onCancel, onSaved }: { section: GuidelineSection; onCancel: () => void; onSaved: () => void }) {
  const [title, setTitle] = React.useState("");
  const [body, setBody] = React.useState("");
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const submit = async () => {
    setPending(true);
    setError(null);
    const res = await upsertGuideline({ section, title, body });
    setPending(false);
    if (!res.ok) { setError(res.error); return; }
    onSaved();
  };

  return (
    <Card padding="lg">
      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <Input label="Titre" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Le nom de la règle" />
        <RichTextEditor label="Texte" onChange={setBody} minHeight={110} />
        {error && <p style={{ margin: 0, fontFamily: "var(--font-text)", fontSize: 13, color: "var(--tomato-600)" }}>{error}</p>}
        <div style={{ display: "flex", gap: 8 }}>
          <Button size="sm" loading={pending} onClick={() => void submit()}>Ajouter</Button>
          <Button variant="ghost" size="sm" onClick={onCancel}>Annuler</Button>
        </div>
      </div>
    </Card>
  );
}
