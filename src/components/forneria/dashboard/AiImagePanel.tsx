"use client";
import * as React from "react";
import { Check, ChevronDown, ChevronUp, ImageOff, RefreshCw, Sparkles } from "lucide-react";
import { Button } from "../ui";
import { AdminBadge } from "../AdminMark";
import { AI_IMAGE_STYLES, subjectForMenuType, type AiBackgroundConfig, type AiImageStyleId } from "@/lib/forneria/ai-image-styles";
import { removeAiBackground, setAiBackground, setAiBackgroundFocus } from "@/lib/forneria/actions/ai-backgrounds";
import { promoteMenuItemDrinkToLibrary } from "@/lib/forneria/actions/platform-drinks";
import { fileToCompressedDataUrl } from "@/lib/forneria/upload";
import { ImageFocusEditor } from "./ImageFocusEditor";
import type { AiImageVariant } from "@/lib/forneria/types";

export type ImageSource = { kind: "uploaded" } | { kind: "ai"; style: string };

/**
 * Section « Image sur la vitrine » de la fiche article : une vignette par
 * image possible — la photo du pizzaiolo, puis un style IA par case du
 * registre. Chaque vignette dit d'elle-même où elle en est : affichée sur la
 * vitrine, prête à choisir, en cours de génération, en échec, ou encore à
 * générer (le bouton est posé dessus). Choisir et générer se font au même
 * endroit, sans deux blocs séparés. Les libellés dépendent du type d'article
 * (une boisson n'est pas montrée « vue de dessus »).
 */
export function AiImagePanel({
  imageUrl,
  uploadedImageUrl,
  itemType,
  itemId = null,
  cuisine = "pizzeria",
  variants,
  launchingStyle,
  switching,
  onGenerate,
  onSelect,
  isAdmin = false,
  backgrounds = {},
}: {
  imageUrl?: string | null;
  uploadedImageUrl?: string | null;
  itemType?: string | null;
  /** Id de l'article — requis pour la promotion admin d'une boisson vers la bibliothèque. */
  itemId?: string | null;
  /** Type de resto : route le produit principal vers ses labels/sujets IA. */
  cuisine?: string | null;
  variants: AiImageVariant[];
  launchingStyle: string | null;
  switching: boolean;
  onGenerate: (style: AiImageStyleId) => void;
  onSelect: (source: ImageSource) => void;
  /** Admin plateforme : gestion du fond de référence global de chaque style. */
  isAdmin?: boolean;
  backgrounds?: Partial<Record<AiImageStyleId, AiBackgroundConfig>>;
}) {
  const subject = subjectForMenuType(itemType, cuisine);
  const byStyle = React.useMemo(() => new Map(variants.map((v) => [v.style, v])), [variants]);
  const doneVariants = variants.filter((v) => v.status === "done" && v.url);
  const failed = variants.find((v) => v.status === "failed");
  const anyInFlight = !!launchingStyle || variants.some((v) => v.status === "pending" || v.status === "processing");

  return (
    <div data-tour="ai-panel" className="forn-item-card" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 12 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
        <p className="forn-item-eyebrow">Image sur la vitrine</p>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 5, fontFamily: "var(--font-text)", fontSize: 12, fontWeight: 600, color: "var(--tomato-600)" }}>
          <Sparkles size={13} /> Visuels IA
        </span>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: `repeat(${1 + AI_IMAGE_STYLES.length}, minmax(0, 1fr))`, gap: 10 }}>
        {uploadedImageUrl && (
          <ImageTile
            label="Ma photo"
            url={uploadedImageUrl}
            state={imageUrl === uploadedImageUrl ? "shown" : "ready"}
            busy={switching}
            onSelect={() => onSelect({ kind: "uploaded" })}
          />
        )}
        {AI_IMAGE_STYLES.map((s) => {
          const v = byStyle.get(s.id);
          const inFlight = v?.status === "pending" || v?.status === "processing" || launchingStyle === s.id;
          const done = v?.status === "done" && !!v.url;
          const state = inFlight ? "inflight" : done ? (imageUrl === v?.url ? "shown" : "ready") : v?.status === "failed" ? "failed" : "none";
          return (
            <ImageTile
              key={s.id}
              label={s.label[subject]}
              url={done ? (v?.url as string) : (s.example[subject] ?? null)}
              state={state}
              busy={switching}
              onSelect={done ? () => onSelect({ kind: "ai", style: s.id }) : undefined}
              onGenerate={() => onGenerate(s.id)}
            />
          );
        })}
      </div>

      <p className="forn-item-hint">
        {failed && !anyInFlight
          ? `Échec de la génération${failed.error ? ` : ${failed.error}` : ""}. Tu peux relancer depuis la vignette.`
          : anyInFlight
            ? "Génération en cours, environ une minute — tu peux fermer la fiche, on te prévient quand c'est prêt."
            : doneVariants.length
              ? "Touche une vignette pour choisir l'image affichée sur ta vitrine. « Régénérer » relance un style avec ta photo actuelle."
              : "Une génération prend environ une minute, en arrière-plan : tu peux fermer la fiche, on te prévient."}
      </p>

      {isAdmin && (
        <AdminDisclosure label="Admin · fonds de référence des visuels IA">
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            {AI_IMAGE_STYLES.map((s) => (
              <div key={s.id} style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                <span style={{ fontFamily: "var(--font-text)", fontSize: 12.5, fontWeight: 600, color: "var(--ink-800)" }}>{s.label[subject]}</span>
                <AdminBackgroundControl style={s.id} initial={backgrounds[s.id] ?? null} />
              </div>
            ))}
            {/* Promotion admin : copie les variantes done de cette boisson vers la
                bibliothèque plateforme (copie storage, 0 appel OpenAI) — chaque
                pizzeria pourra ensuite l'appliquer gratuitement. */}
            {subject === "boisson" && itemId && doneVariants.length > 0 && <AdminPromoteDrinkControl itemId={itemId} />}
          </div>
        </AdminDisclosure>
      )}
    </div>
  );
}

type TileState = "shown" | "ready" | "inflight" | "failed" | "none";

/**
 * Une vignette d'image : la miniature, son nom, et son état en une ligne.
 * `shown` et `ready` se choisissent d'un toucher ; `none` et `failed`
 * portent le bouton de (re)génération sur la miniature ; `inflight` attend.
 */
function ImageTile({
  label,
  url,
  state,
  busy,
  onSelect,
  onGenerate,
}: {
  label: string;
  /** Image de la vignette — la variante prête, sinon l'exemple du style (null = aucune). */
  url: string | null;
  state: TileState;
  busy: boolean;
  onSelect?: () => void;
  onGenerate?: () => void;
}) {
  const selectable = !!onSelect && (state === "ready" || state === "shown");
  const active = state === "shown";
  const dimmed = state === "none" || state === "failed" || state === "inflight";
  const frame: React.CSSProperties = {
    position: "relative",
    display: "block",
    width: "100%",
    aspectRatio: "4 / 3",
    borderRadius: "var(--radius-sm)",
    overflow: "hidden",
    background: "var(--cream-200)",
    border: active ? "2px solid var(--tomato-600)" : "1px solid var(--border-hair)",
    boxShadow: active ? "0 0 0 3px rgba(198,61,38,0.15)" : "none",
  };
  const picture = url ? (
    <span aria-hidden style={{ position: "absolute", inset: 0, background: `center/cover url(${url})`, opacity: dimmed ? 0.45 : 1 }} />
  ) : (
    <span aria-hidden style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", color: "var(--stone-400)" }}>
      <ImageOff size={20} />
    </span>
  );
  const status =
    state === "shown" ? (
      <span style={{ color: "var(--tomato-600)", fontWeight: 600 }}>Affichée</span>
    ) : state === "ready" ? (
      <span style={{ display: "inline-flex", alignItems: "center", gap: 5, color: "var(--basil-600)", fontWeight: 600 }}>
        <span style={{ width: 6, height: 6, borderRadius: "50%", background: "currentColor" }} /> Prête
      </span>
    ) : state === "inflight" ? (
      <span style={{ display: "inline-flex", alignItems: "center", gap: 5, color: "var(--tomato-600)" }}>
        <Sparkles size={12} className="forn-spin" /> En cours…
      </span>
    ) : state === "failed" ? (
      <span style={{ color: "var(--tomato-600)" }}>Échec</span>
    ) : (
      <span>À générer</span>
    );

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 5, minWidth: 0 }}>
      {selectable ? (
        <button
          type="button"
          onClick={() => !active && onSelect?.()}
          disabled={busy}
          aria-pressed={active}
          aria-label={active ? `${label} — affichée sur la vitrine` : `Afficher ${label} sur la vitrine`}
          style={{ ...frame, padding: 0, cursor: busy || active ? "default" : "pointer" }}
        >
          {picture}
          {active && (
            <span style={{ position: "absolute", right: 6, top: 6, width: 22, height: 22, borderRadius: "50%", background: "var(--tomato-600)", color: "#fff", display: "flex", alignItems: "center", justifyContent: "center" }}>
              <Check size={13} strokeWidth={3} />
            </span>
          )}
        </button>
      ) : (
        <span style={frame}>
          {picture}
          {(state === "none" || state === "failed") && onGenerate && (
            <span style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center" }}>
              <Button variant="primary" size="sm" onClick={onGenerate} iconLeft={state === "failed" ? <RefreshCw size={13} /> : <Sparkles size={13} />} style={{ padding: "6px 11px", fontSize: 12.5 }}>
                {state === "failed" ? "Réessayer" : "Générer"}
              </Button>
            </span>
          )}
        </span>
      )}
      <span style={{ fontFamily: "var(--font-text)", fontSize: 12.5, fontWeight: 600, color: active ? "var(--tomato-600)" : "var(--ink-800)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{label}</span>
      <span style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6, fontFamily: "var(--font-text)", fontSize: 11.5, color: "var(--text-muted)", minWidth: 0 }}>
        {status}
        {(state === "ready" || state === "shown") && onGenerate && (
          <button
            type="button"
            onClick={onGenerate}
            disabled={busy}
            title="Régénérer ce style avec ta photo actuelle"
            style={{ background: "none", border: "none", padding: 0, cursor: "pointer", color: "var(--text-muted)", display: "inline-flex", alignItems: "center", gap: 3, fontFamily: "var(--font-text)", fontSize: 11.5, fontWeight: 600 }}
          >
            <RefreshCw size={11} /> Régénérer
          </button>
        )}
      </span>
    </div>
  );
}

/** Réglages admin repliés : une ligne violette, hors du chemin du pizzaiolo. */
function AdminDisclosure({ label, children }: { label: string; children: React.ReactNode }) {
  const [open, setOpen] = React.useState(false);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        style={{
          display: "flex",
          alignItems: "center",
          gap: 10,
          width: "100%",
          height: 38,
          padding: "0 14px",
          borderRadius: "var(--radius-sm)",
          border: "1px dashed var(--admin-300)",
          background: "var(--admin-50)",
          color: "var(--admin-600)",
          fontFamily: "var(--font-text)",
          fontSize: 12.5,
          fontWeight: 600,
          cursor: "pointer",
          textAlign: "left",
        }}
      >
        <AdminBadge compact />
        <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{label}</span>
        {open ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
      </button>
      {open && (
        <div style={{ border: "1.5px dashed var(--admin-300)", background: "var(--admin-50)", borderRadius: "var(--radius-sm)", padding: "12px 12px 10px" }}>{children}</div>
      )}
    </div>
  );
}

/** Lien admin « Promouvoir vers la bibliothèque » d'un article boisson. */
function AdminPromoteDrinkControl({ itemId }: { itemId: string }) {
  const [busy, setBusy] = React.useState(false);
  const [message, setMessage] = React.useState<string | null>(null);

  const promote = async () => {
    setBusy(true);
    setMessage(null);
    const res = await promoteMenuItemDrinkToLibrary(itemId);
    setBusy(false);
    setMessage(res.ok ? "Ajoutée à la bibliothèque de boissons." : res.error);
  };

  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
      <AdminBadge compact />
      <button
        type="button"
        disabled={busy}
        onClick={promote}
        style={{
          background: "none",
          border: "none",
          padding: 0,
          cursor: busy ? "default" : "pointer",
          fontFamily: "var(--font-text)",
          fontSize: 11.5,
          fontWeight: 600,
          color: "var(--admin-600)",
          opacity: busy ? 0.5 : 1,
        }}
      >
        {busy ? "…" : "Promouvoir vers la bibliothèque de boissons"}
      </button>
      {message && <span style={{ fontFamily: "var(--font-text)", fontSize: 11.5, color: "var(--text-muted)" }}>{message}</span>}
    </div>
  );
}

/**
 * Contrôle admin (plateforme) du fond de référence GLOBAL d'un style : la
 * même image de décor est passée au modèle d'image (GPT_IMAGE_MODEL) pour toutes les générations
 * de ce style, tous tenants confondus — rendu uniforme (même fond, même
 * cadrage). « Cadrage » règle le point focal vitrine par défaut du fond,
 * copié sur l'article à chaque application d'une image IA. État local
 * optimiste (valeurs retournées par l'action), pas de refresh : le réglage
 * est global, pas lié à la fiche ouverte.
 */
function AdminBackgroundControl({ style, initial }: { style: AiImageStyleId; initial: AiBackgroundConfig | null }) {
  const [bg, setBg] = React.useState(initial);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [framing, setFraming] = React.useState(false);
  const inputRef = React.useRef<HTMLInputElement>(null);
  const url = bg?.url ?? null;

  const pick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const dataUrl = await fileToCompressedDataUrl(file, 1024);
      const res = await setAiBackground(style, dataUrl);
      // Nouveau fond = point focal recentré (l'action repart de 50/50).
      if (res.ok) setBg({ url: res.url, focusX: 50, focusY: 50 });
      else setError(res.error);
    } catch {
      setError("Envoi impossible, réessaie.");
    }
    setBusy(false);
  };

  const remove = async () => {
    setBusy(true);
    setError(null);
    const res = await removeAiBackground(style);
    if (res.ok) {
      setBg(null);
      setFraming(false);
    } else setError(res.error);
    setBusy(false);
  };

  // Optimiste : le repère bouge tout de suite, l'erreur éventuelle s'affiche.
  const setFocus = async (fx: number, fy: number) => {
    setBg((p) => (p ? { ...p, focusX: fx, focusY: fy } : p));
    const res = await setAiBackgroundFocus(style, fx, fy);
    if (!res.ok) setError(res.error);
  };

  const linkStyle: React.CSSProperties = {
    background: "none",
    border: "none",
    padding: 0,
    cursor: busy ? "default" : "pointer",
    fontFamily: "var(--font-text)",
    fontSize: 11.5,
    fontWeight: 600,
    color: "var(--admin-600)",
    opacity: busy ? 0.5 : 1,
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <AdminBadge compact label="Admin · Fond global" />
        {url ? (
          <span style={{ width: 28, height: 28, borderRadius: 4, flexShrink: 0, border: "1px solid var(--border-hair)", background: `url(${url}) ${bg?.focusX ?? 50}% ${bg?.focusY ?? 50}%/cover` }} />
        ) : null}
        <span style={{ fontFamily: "var(--font-text)", fontSize: 11.5, color: "var(--text-muted)" }}>
          {error ?? (url ? "Fond de référence (tous les comptes)" : "Aucun fond de référence — décor décrit par le prompt")}
        </span>
        <button type="button" disabled={busy} onClick={() => inputRef.current?.click()} style={linkStyle}>
          {busy ? "…" : url ? "Changer" : "Définir"}
        </button>
        {url && !busy && (
          <>
            <button type="button" onClick={() => setFraming((v) => !v)} style={{ ...linkStyle, color: framing ? "var(--ink-800)" : "var(--admin-600)" }}>
              Cadrage
            </button>
            <button type="button" onClick={remove} style={{ ...linkStyle, color: "var(--text-muted)" }}>
              Retirer
            </button>
          </>
        )}
        <input ref={inputRef} type="file" accept="image/png,image/jpeg,image/webp" onChange={pick} style={{ display: "none" }} />
      </div>
      {framing && url && (
        <ImageFocusEditor
          imageUrl={url}
          x={bg?.focusX ?? 50}
          y={bg?.focusY ?? 50}
          onChange={setFocus}
          title="Cadrage vitrine par défaut du fond"
          hint="Clique sur le fond pour choisir le point gardé centré sur les cartes vitrine. Appliqué à chaque image générée avec ce fond (tous les comptes) — les pizzerias n'ont plus à recadrer."
        />
      )}
    </div>
  );
}
